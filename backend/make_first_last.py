"""Writes frontend/src/data/first-last.json: the first and last scheduled metro
at every station, per line and direction, for Monday to Friday, Saturday and
Sunday. The site's build puts these times on the station pages.

    python make_first_last.py path/to/gtfs-nl.zip

Run it when the timetable changes, and at the latest before `valid_until` in
the file: after that day the site stops showing the times. The zip is OVapi's
national timetable (GTFS_STATIC_URL in app/config.py, about 230 MB).
"""
import json
import sys
import zipfile
from collections import Counter, defaultdict
from datetime import date, datetime
from pathlib import Path
from typing import Dict, List, Tuple

from app.config import METRO_LINES
from app.gtfs_static import TZ, _hms_to_seconds, _line_termini, _name_has_terminus, _rows

OUT = Path(__file__).resolve().parent.parent / "frontend" / "src" / "data" / "first-last.json"
DAYS = ("weekday", "saturday", "sunday")


def day_type(yyyymmdd: str) -> str:
    n = datetime.strptime(yyyymmdd, "%Y%m%d").weekday()
    return DAYS[max(0, n - 4)]


def clock(seconds: int) -> str:
    """24:42 of a service day is 0:42 on the clock."""
    return f"{seconds // 3600 % 24}:{seconds // 60 % 60:02d}"


def first_last(trips: List[dict], dates: Dict[str, List[str]]) -> Dict[str, List[dict]]:
    """station -> [{line, to, weekday: [first, last], saturday, sunday}].

    trips: {line, service_id, stops: [(station, departure seconds)]} in running
    order. Only trips that reach one of the line's own termini count: a last
    metro that stops halfway would strand someone who reads "towards Gein".
    Each kind of day gets what most of its dates have, so a holiday or a
    weekend of works does not set the times, nor add a diverted line.
    """
    days = sorted({d for ds in dates.values() for d in ds})
    # (station, line, terminus) -> date -> [first, last]
    seen: Dict[Tuple[str, str, str], Dict[str, List[int]]] = defaultdict(dict)
    for t in trips:
        to = t["stops"][-1][0]
        if not any(_name_has_terminus(to, x) for x in _line_termini(t["line"])):
            continue
        for day in dates.get(t["service_id"], ()):
            for station, dep in t["stops"][:-1]:
                fl = seen[(station, t["line"], to)].setdefault(day, [dep, dep])
                fl[0], fl[1] = min(fl[0], dep), max(fl[1], dep)
    out: Dict[str, List[dict]] = defaultdict(list)
    for (station, line, to), per_day in sorted(seen.items()):
        row = {"line": line, "to": to}
        for kind in DAYS:
            usual = Counter(tuple(per_day.get(day, ())) for day in days if day_type(day) == kind)
            times = usual.most_common(1)[0][0] if usual else ()
            if times:
                row[kind] = [clock(s) for s in times]
        if len(row) > 2:
            out[station].append(row)
    return dict(out)


def read_zip(path: Path) -> Tuple[List[dict], Dict[str, List[str]]]:
    with zipfile.ZipFile(path) as zf:
        gvb = {r["agency_id"] for r in _rows(zf, "agency.txt") if "GVB" in r.get("agency_name", "").upper()}
        lines = {
            r["route_id"]: r["route_short_name"]
            for r in _rows(zf, "routes.txt")
            if r.get("route_type") == "1" and r.get("agency_id") in gvb and r.get("route_short_name") in METRO_LINES
        }
        trips = {
            r["trip_id"]: {"line": lines[r["route_id"]], "service_id": r["service_id"], "stops": []}
            for r in _rows(zf, "trips.txt")
            if r["route_id"] in lines
        }
        services = {t["service_id"] for t in trips.values()}
        dates: Dict[str, List[str]] = defaultdict(list)
        for r in _rows(zf, "calendar_dates.txt"):
            if r["service_id"] in services and r.get("exception_type", "1") == "1":
                dates[r["service_id"]].append(r["date"])
        for r in _rows(zf, "stop_times.txt"):
            t = trips.get(r["trip_id"])
            if t:
                t["stops"].append((int(r["stop_sequence"]), r["stop_id"], _hms_to_seconds(r["departure_time"])))
        used = {s[1] for t in trips.values() for s in t["stops"]}
        names = {r["stop_id"]: r["stop_name"] for r in _rows(zf, "stops.txt") if r["stop_id"] in used}
    for t in trips.values():
        t["stops"] = [(names[stop], dep) for _, stop, dep in sorted(t["stops"])]
    return [t for t in trips.values() if t["stops"]], dates


def main(path: Path) -> None:
    trips, dates = read_zip(path)
    last = max(d for t in trips for d in dates.get(t["service_id"], ()))
    data = {
        "made": datetime.now(TZ).date().isoformat(),
        "valid_until": date(int(last[:4]), int(last[4:6]), int(last[6:])).isoformat(),
        "stations": first_last(trips, dates),
    }
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    # One direction per line, so a changed time shows as one changed line.
    text = text.replace('"stations":{', '"stations":{\n').replace("[{", "[\n{").replace("},{", "},\n{").replace("}],", "}],\n")
    OUT.write_text(text + "\n", encoding="utf-8", newline="\n")
    print(f"{OUT}: {len(data['stations'])} stations, valid until {data['valid_until']}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
