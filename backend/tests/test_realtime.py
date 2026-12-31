"""Stop reports from vehiclePositions.pb and KV15 alerts from alerts.pb.

Trip 50f0 in the synthetic network: at A 12:00, B 12:03-12:03:30, C 12:06:30,
1000m apart. NOW is 12:00.
"""
import time
from types import SimpleNamespace

from fastapi.testclient import TestClient
from google.transit import gtfs_realtime_pb2 as g

from app import main
from app.limits import TTLCache
from app.positions import MetroData
from app.realtime import _parse, _parse_alerts, _parse_vehicles, _split_languages
from app.travel import _lines_of_stations, alerts, journeys
from tests.conftest import NOW


def _train(metro, rt, at, trip_id="50f0"):
    return next(t for t in metro.trains(rt, now=at) if t.id == trip_id)


def _seen(rt, stop, status, ts, trip_id="50f0"):
    rt.vehicle_stops[trip_id] = {"stop_id": stop, "status": status, "ts": ts}


# --- parsing -------------------------------------------------------------------

def _vehicle_feed():
    feed = g.FeedMessage()
    feed.header.gtfs_realtime_version = "2.0"
    feed.header.timestamp = int(NOW)
    for eid, trip, stop, status, ts in (
        ("2026-10-22:GVB:50:1", "50f0", "B50f", g.VehiclePosition.STOPPED_AT, NOW - 5),
        ("2026-10-22:GVB:50:2", "50f1", "A50f", g.VehiclePosition.IN_TRANSIT_TO, NOW - 9),
        ("2026-10-22:GVB:17:3", "tram", "X", g.VehiclePosition.STOPPED_AT, NOW),
        ("2026-10-22:GVB:50:4", "50f2", "", g.VehiclePosition.STOPPED_AT, NOW),
    ):
        v = feed.entity.add(id=eid).vehicle
        v.trip.trip_id = trip
        if stop:
            v.stop_id = stop
        v.current_status = status
        v.timestamp = int(ts)
    return feed.SerializeToString()


def test_vehicle_parse_keeps_metro_trips_with_a_stop():
    out = _parse_vehicles(_vehicle_feed(), {"50f0", "50f1", "50f2"})
    assert out == {
        "50f0": {"stop_id": "B50f", "status": "at", "ts": int(NOW - 5)},
        "50f1": {"stop_id": "A50f", "status": "to", "ts": int(NOW - 9)},
    }


def test_split_languages():
    assert _split_languages("Metro 52 rijdt niet. -- Metro 52 is not running.") == {
        "nl": "Metro 52 rijdt niet.", "en": "Metro 52 is not running."}
    assert _split_languages("Alleen Nederlands") == {"nl": "Alleen Nederlands", "en": None}
    # As GVB actually sends it: "|" line breaks, "--|" between the languages.
    assert _split_languages(
        "Rituitval M52| door technisch defect.| Details: gvb.nl --| Gap in M52 service|due to technical defect.| Details: gvb.nl"
    ) == {
        "nl": "Rituitval M52 door technisch defect. Details: gvb.nl",
        "en": "Gap in M52 service due to technical defect. Details: gvb.nl",
    }


def test_split_languages_on_a_single_dash():
    # GVB's notice of 9 Nov 2026 for the test weekend, as sent.
    assert _split_languages(
        "Op 14 en 15 nov. zijn de routes en tijden aangepast. Details: gvb.nl - "
        "On 14 and 15 Nov. the routes and timetables will be adjusted. Details: gvb.nl"
    ) == {
        "nl": "Op 14 en 15 nov. zijn de routes en tijden aangepast. Details: gvb.nl",
        "en": "On 14 and 15 Nov. the routes and timetables will be adjusted. Details: gvb.nl",
    }
    # A dash inside Dutch text is not a language break.
    for dutch in (
        "Metro 50 rijdt alleen Isolatorweg - Gaasperplas.",
        "Werkzaamheden 14 nov. - 15 nov. Details: gvb.nl",
        "Lift buiten gebruik. - Gebruik de lift aan de overkant.",
    ):
        assert _split_languages(dutch) == {"nl": dutch, "en": None}


def test_the_same_message_in_kv15_and_siri_is_shown_once(metro, rt):
    text = {"nl": "Rituitval M52.", "en": "Gap in M52 service."}
    base = {"header": text, "description": text, "periods": [], "cause": "", "effect": ""}
    rt.alerts = [
        {**base, "id": "SIRIGM:1006", "route_ids": [], "stop_ids": ["D52f"]},
        {**base, "id": "KV15:GVB:1006", "route_ids": ["r52"], "stop_ids": ["E52f"]},
    ]
    out = alerts(metro, rt, now=NOW)
    assert len(out) == 1
    assert out[0]["lines"] == ["52"] and out[0]["stations"] == ["D", "E"]
    # Line 52 also calls at B, so this is not the whole line yet.
    assert out[0]["whole_line"] is False
    rt.alerts[1]["stop_ids"] = ["B52f", "E52f"]
    assert alerts(metro, rt, now=NOW)[0]["whole_line"] is True


def _stops_only(text, stop_ids, effect="UNKNOWN_EFFECT"):
    return {"id": "KV15:GVB:20261231:1027", "header": {"nl": text, "en": None},
            "description": {"nl": "", "en": None}, "periods": [], "cause": "",
            "effect": effect, "route_ids": [], "stop_ids": stop_ids}


def test_a_message_naming_every_stop_of_a_line_is_about_that_line(metro, rt):
    # GVB, 31 Dec 2026: line 52's eight stations and no route, in both copies.
    text = "Rituitval M52 door technisch defect. Details: gvb.nl"
    rt.alerts = [_stops_only(text, ["B52f", "D52f", "E52f"])]
    a = alerts(metro, rt, now=NOW)[0]
    assert a["lines"] == ["52"] and a["whole_line"] is True
    assert a["stations"] == ["B", "D", "E"]


def test_a_message_naming_part_of_a_line_gets_no_line(metro, rt):
    rt.alerts = [_stops_only("Rituitval M52.", ["B52f", "D52f"])]
    a = alerts(metro, rt, now=NOW)[0]
    assert a["lines"] == [] and a["whole_line"] is False


def test_a_lift_message_never_becomes_a_line_message(metro, rt):
    rt.alerts = [_stops_only("Liften buiten gebruik.", ["B52f", "D52f", "E52f"], "ACCESSIBILITY_ISSUE")]
    assert alerts(metro, rt, now=NOW)[0]["lines"] == []


def test_a_line_only_covered_by_two_others_is_left_out():
    on_line = {"50": {"A", "B"}, "54": {"C", "D"}, "51": {"B", "C"}}
    every = ["A", "B", "C", "D"]
    assert _lines_of_stations(on_line, every, "Rituitval M50 en M54") == ["50", "54"]
    # The text names a line whose stations are not all there: don't guess another.
    assert _lines_of_stations(on_line, ["A", "B"], "Storing M54") == []
    # The text names no line: all three are covered.
    assert _lines_of_stations(on_line, every, "Storing") == ["50", "51", "54"]


def test_train_messages_at_a_metro_station_are_left_out():
    feed = g.FeedMessage()
    feed.header.gtfs_realtime_version = "2.0"
    # NS's id forms, 31 Dec 2026, next to the two GVB uses.
    for eid, route in (
        ("8047534", ""), ("I+:8048086", ""), ("I+:1", "r52"),
        ("KV15:GVB:20261231:1027", ""), ("SIRIGM:2162301-1-1027-2", ""),
    ):
        a = feed.entity.add(id=eid).alert
        a.informed_entity.add(route_id=route, stop_id="B50f")
        a.header_text.translation.add(text="Bericht", language="nl")
    out = _parse_alerts(feed.SerializeToString(), (frozenset({"r52"}), frozenset({"B50f"})))
    assert [a["id"] for a in out] == ["I+:1", "KV15:GVB:20261231:1027", "SIRIGM:2162301-1-1027-2"]


def _alert_feed():
    feed = g.FeedMessage()
    feed.header.gtfs_realtime_version = "2.0"
    for eid, route, stop, text in (
        ("KV15:GVB:1", "r52", "", "Metro 52 rijdt niet. -- Metro 52 is not running."),
        ("KV15:GVB:2", "r50", "B50f", "Lift buiten gebruik. -- Lift out of service."),
        ("KV15:GVB:3", "bus36", "X", "Bus 36 stopt hier niet. -- Not served by bus 36."),
    ):
        a = feed.entity.add(id=eid).alert
        ie = a.informed_entity.add(route_id=route)
        if stop:
            ie.stop_id = stop
        a.header_text.translation.add(text=text, language="nl")
        a.description_text.translation.add(text=text + "\n", language="nl")
        a.active_period.add(start=int(NOW) - 60, end=0)
    return feed.SerializeToString()


def test_alert_parse_keeps_only_metro_routes_and_stops():
    out = _parse_alerts(_alert_feed(), (frozenset({"r50", "r52"}), frozenset({"B50f"})))
    assert [a["id"] for a in out] == ["KV15:GVB:1", "KV15:GVB:2"]
    assert out[1]["stop_ids"] == ["B50f"] and out[1]["header"]["en"] == "Lift out of service."


def test_alerts_map_to_lines_and_stations_and_drop_expired(metro, rt):
    rt.alerts = _parse_alerts(_alert_feed(), (frozenset({"r50", "r52"}), frozenset({"B50f"})))
    rt.alerts[0]["periods"] = [(int(NOW) - 600, int(NOW) - 60)]  # already over
    out = alerts(metro, rt, now=NOW)
    assert len(out) == 1
    a = out[0]
    assert a["lines"] == ["50"] and a["stations"] == ["B"]
    # Description repeats the header, so it is not sent twice.
    assert a["description"] is None and a["end_ts"] is None


def test_alerts_endpoint(subset, monkeypatch, rt):
    monkeypatch.setattr(main, "static", main._prepare(subset))
    rt.alerts = _parse_alerts(_alert_feed(), (frozenset({"r50", "r52"}), frozenset({"B50f"})))
    monkeypatch.setattr(main.realtime, "state", rt)
    monkeypatch.setattr("app.travel.time", SimpleNamespace(time=lambda: NOW))
    main._alerts_cache.clear()
    r = TestClient(main.app).get("/api/alerts")
    assert r.status_code == 200
    # The line-wide alert leads.
    assert [a["lines"] for a in r.json()] == [["52"], ["50"]]


def test_alerts_are_built_once_for_all_visitors(subset, monkeypatch):
    monkeypatch.setattr(main, "static", main._prepare(subset))
    monkeypatch.setattr(main, "_alerts_cache", TTLCache(1))
    clock, built = [NOW], []
    monkeypatch.setattr(main, "time", SimpleNamespace(time=lambda: clock[0], monotonic=time.monotonic))
    monkeypatch.setattr(main.travel, "alerts", lambda *a: built.append(1) or [{"id": str(len(built))}])
    client = TestClient(main.app)
    ids = lambda: [a["id"] for a in client.get("/api/alerts").json()]
    assert ids() == ids() == ids() == ["1"]
    # A new message is on the site within seconds.
    clock[0] += main.ALERTS_TTL_SECONDS + 1
    assert ids() == ["2"]
    etag = client.get("/api/alerts").headers["etag"]
    assert client.get("/api/alerts", headers={"if-none-match": etag}).status_code == 304


# --- confirmed stops in the solver --------------------------------------------

def test_without_a_report_the_position_is_a_schedule_estimate(metro, rt):
    tr = _train(metro, rt, NOW + 230)
    assert tr.confidence == "schedule" and tr.status == "moving" and tr.seen_station is None


def test_report_consistent_with_the_clock_leaves_it_alone(metro, rt):
    # Seen at B 40s ago (feed lag); the clock has it 20s out of B. Both agree.
    _seen(rt, "B50f", "at", NOW + 190)
    tr = _train(metro, rt, NOW + 230)
    assert tr.status == "moving" and tr.next_station == "C" and tr.distance_m > 1000
    assert tr.confidence == "confirmed" and tr.seen_station == "B" and tr.seen_status == "at"


def test_train_seen_ahead_of_the_clock_is_moved_up(metro, rt):
    # The clock has it a third of the way to B; it is already standing at B.
    _seen(rt, "B50f", "at", NOW + 25)
    tr = _train(metro, rt, NOW + 60)
    assert tr.status == "dwelling" and tr.prev_station == "B"


def test_train_that_reaches_its_stop_late_gets_there_when_the_report_says(metro, rt):
    # The clock has it past B (12:03); at 12:04:50 it was still heading there.
    _seen(rt, "B50f", "to", NOW + 290)
    tr = _train(metro, rt, NOW + 300)
    assert tr.status == "dwelling" and tr.prev_station == "B" and tr.distance_m == 1000
    # 110s late at B, so 110s late at C (12:06:30) too.
    assert tr.next_arrival_ts == NOW + 390 + 110


def test_a_late_train_keeps_moving_and_never_jumps_when_the_report_ages(metro, rt):
    # It used to wait at B until the report was 60s old, then jump hundreds of
    # metres to where the clock had it.
    _seen(rt, "B50f", "to", NOW + 220)  # the clock had it at B at +180
    seen = [_train(metro, rt, NOW + s) for s in range(220, 340, 2)]
    steps = [b.distance_m - a.distance_m for a, b in zip(seen, seen[1:])]
    pace = 1000 / 180  # m/s on the way to C
    assert min(steps) >= 0 and max(steps) <= 2 * pace + 0.01
    assert seen[-1].distance_m > 1300
    # The times on the train's card agree with where it is drawn.
    on_the_way = seen[-1]
    share = (NOW + 338 - on_the_way.prev_departure_ts) / (on_the_way.next_arrival_ts - on_the_way.prev_departure_ts)
    assert abs((on_the_way.distance_m - 1000) / 1000 - share) < 0.01


def test_a_train_seen_standing_after_the_clock_had_it_gone_left_later(metro, rt):
    # The clock has it leave B at 12:03:30; at 12:04:00 it was still there.
    _seen(rt, "B50f", "at", NOW + 240)
    assert _train(metro, rt, NOW + 240).distance_m == 1000
    tr = _train(metro, rt, NOW + 270)
    assert tr.status == "moving" and tr.next_station == "C"
    assert abs(tr.distance_m - (1000 + 30 / 180 * 1000)) < 1


def test_gvbs_second_heading_report_just_before_arrival_changes_nothing(metro, rt):
    # Sent 4s before it arrives; predictions already have the arrival right.
    _seen(rt, "B50f", "to", NOW + 176)
    with_report = [_train(metro, rt, NOW + s).distance_m for s in range(176, 290, 5)]
    rt.vehicle_stops.clear()
    assert with_report == [_train(metro, rt, NOW + s).distance_m for s in range(176, 290, 5)]


def test_an_early_train_is_moved_up_but_not_past_the_reported_stop(metro, rt):
    # Trip 50f1 is due at B at 12:13, yet heading for C already at 12:12.
    _seen(rt, "C50f", "to", NOW + 720, "50f1")
    for s in range(720, 840, 5):
        assert 1000 <= _train(metro, rt, NOW + s, "50f1").distance_m <= 2000


def test_older_heading_report_no_longer_holds_it_back(metro, rt):
    # 90s on, it may have reached B and left again: the clock decides.
    _seen(rt, "B50f", "to", NOW + 210)
    tr = _train(metro, rt, NOW + 300)
    assert tr.next_station == "C" and tr.distance_m > 1000


def test_train_reported_under_way_leaves_the_platform(metro, rt):
    # The clock still has it dwelling at B; it has already left for C.
    _seen(rt, "C50f", "to", NOW + 185)
    tr = _train(metro, rt, NOW + 190)
    assert tr.status == "moving" and tr.prev_station == "B" and tr.next_station == "C"
    # Under way for the 5s since the report.
    assert abs(tr.distance_m - (1000 + 5 / 180 * 1000)) < 1 and tr.speed_m_s > 0


def test_stale_report_is_shown_but_not_steered_by(metro, rt):
    _seen(rt, "B50f", "at", NOW + 30)
    tr = _train(metro, rt, NOW + 60 + 200)
    assert tr.confidence == "schedule" and tr.seen_station == "B"


def test_report_for_a_stop_off_the_trip_is_ignored(metro, rt):
    _seen(rt, "D52f", "at", NOW + 225)
    tr = _train(metro, rt, NOW + 230)
    assert tr.confidence == "schedule" and tr.status == "moving"


def _delayed(rt):
    rt.trip_updates["50f0"] = {"stops": {1: {"arr": None, "dep": None, "delay": 120, "skipped": False}}, "ts": NOW}


def test_stale_feed_falls_back_to_the_timetable(metro, rt):
    _delayed(rt)
    live = next(d for d in metro.departures("A", rt, now=NOW) if d["trip_id"] == "50f0")
    assert live["realtime"] and live["delay_s"] == 120
    # OVapi stopped answering 4 minutes ago: the old prediction is a guess now.
    rt.last_success_ts = int(time.time()) - 240
    stale = next(d for d in metro.departures("A", rt, now=NOW) if d["trip_id"] == "50f0")
    assert not stale["realtime"] and stale["delay_s"] == 0
    assert not _train(metro, rt, NOW + 60).realtime


def test_feed_whose_own_clock_stopped_is_stale_too(metro, rt):
    # Polls succeed (304s), but the feed content has not moved for 4 minutes.
    _delayed(rt)
    rt.feed_ts = int(time.time()) - 240
    assert not rt.is_live and rt.live_updates() == {}
    rt.feed_ts = int(time.time()) - 45
    assert rt.is_live and "50f0" in rt.live_updates()


def test_known_cancellations_survive_a_stale_feed(metro, rt):
    from tests.conftest import DATE
    rt.cancelled["50f0"] = {DATE}
    rt.last_success_ts = int(time.time()) - 240
    assert all(d["trip_id"] != "50f0" for d in metro.departures("A", rt, now=NOW))


def test_estimate_never_wraps_to_the_far_terminus():
    # RT can make arr[0] later than dep[0]; times[-1] must not be used.
    times = [(100.0, 50.0, 0.0, 0), (200.0, 200.0, 1000.0, 0), (300.0, 300.0, 2000.0, 0)]
    assert MetroData._estimate(times, 75.0) == ("dwelling", 0, 0.0, 0.0)


# --- NO_DATA: an update that says there is no prediction -----------------------

_Stop = g.TripUpdate.StopTimeUpdate


def _load_update(metro, rt, relationships, delay=0):
    feed = g.FeedMessage()
    feed.header.gtfs_realtime_version = "2.0"
    feed.header.timestamp = int(NOW)
    tu = feed.entity.add(id="1").trip_update
    tu.trip.trip_id = "50f0"
    tu.trip.start_date = "20261022"
    for seq, relationship in enumerate(relationships, start=1):
        u = tu.stop_time_update.add(stop_sequence=seq, schedule_relationship=relationship)
        u.arrival.delay = u.departure.delay = delay
    rt.trip_updates, rt.cancelled, _ = _parse(feed.SerializeToString(), set(metro.trips))


def _shown_as_live(metro, rt):
    board = next(d for d in metro.departures("A", rt, now=NOW, limit=50) if d["trip_id"] == "50f0")
    leg = next(leg for j in journeys(metro, rt, "A", "C", now=NOW) for leg in j["legs"] if leg["trip_id"] == "50f0")
    train = _train(metro, rt, NOW + 60)
    return board["realtime"], leg["realtime"], train.realtime, train.confidence


def test_a_trip_without_a_prediction_is_not_called_live(metro, rt):
    _load_update(metro, rt, [_Stop.NO_DATA] * 3)
    assert _shown_as_live(metro, rt) == (False, False, False, "schedule")


def test_a_trip_with_a_prediction_for_some_stops_is_live(metro, rt):
    _load_update(metro, rt, [_Stop.SCHEDULED, _Stop.SCHEDULED, _Stop.NO_DATA])
    assert _shown_as_live(metro, rt) == (True, True, True, "live")


def test_only_the_label_changes_not_the_times(metro, rt):
    _load_update(metro, rt, [_Stop.NO_DATA] * 3, delay=120)
    board = next(d for d in metro.departures("A", rt, now=NOW, limit=50) if d["trip_id"] == "50f0")
    assert board["departure_ts"] == NOW + 120 and board["realtime"] is False
