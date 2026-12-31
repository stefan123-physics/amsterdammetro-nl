"""Live times around midnight, from another service day, and on the nights the
clocks change (_align_rt_epoch in app/positions.py)."""
from datetime import datetime

import pytest

from app.corrections import CorrectionLog
from app.gtfs_static import TZ, service_date_epoch
from app.positions import MetroData, _align_rt_epoch


def at(text: str) -> float:
    """'2026-12-31 23:58' in Amsterdam -> epoch seconds."""
    return datetime.fromisoformat(text).replace(tzinfo=TZ).timestamp()


@pytest.mark.parametrize("sched, live, expected", [
    # The live time is right as it is, on the other side of midnight.
    pytest.param("2026-12-31 23:58", "2027-01-01 00:03", "2027-01-01 00:03", id="late, past midnight"),
    pytest.param("2027-01-01 00:03", "2026-12-31 23:58", "2026-12-31 23:58", id="early, before midnight"),
    pytest.param("2026-12-31 23:50", "2026-12-31 23:55", "2026-12-31 23:55", id="late, same day"),
    # OVapi sends times stamped with a previous service day.
    pytest.param("2026-12-31 12:00", "2026-12-30 12:04", "2026-12-31 12:04", id="previous day"),
    pytest.param("2026-12-31 12:00", "2026-12-28 12:04", "2026-12-31 12:04", id="three days old"),
    pytest.param("2026-12-31 12:00", "2027-01-01 12:04", "2026-12-31 12:04", id="a day ahead"),
    pytest.param("2026-12-31 23:58", "2026-12-31 00:03", "2027-01-01 00:03", id="previous day, late past midnight"),
    pytest.param("2027-01-01 00:03", "2026-12-30 23:58", "2026-12-31 23:58", id="previous day, early before midnight"),
    # Clocks back, Sunday 25 October 2026 at 03:00: a day of 25 hours.
    pytest.param("2026-10-24 23:58", "2026-10-25 00:03", "2026-10-25 00:03", id="October, eve, past midnight"),
    pytest.param("2026-10-25 23:58", "2026-10-26 00:03", "2026-10-26 00:03", id="October, day itself, past midnight"),
    pytest.param("2026-10-25 12:00", "2026-10-24 12:04", "2026-10-25 12:04", id="October, previous day"),
    pytest.param("2026-10-25 23:58", "2026-10-25 00:03", "2026-10-26 00:03", id="October, previous day and past midnight"),
    pytest.param("2026-10-26 00:03", "2026-10-24 23:58", "2026-10-25 23:58", id="October, previous day and before midnight"),
    # Clocks forward, Sunday 28 March 2027 at 02:00: a day of 23 hours.
    pytest.param("2027-03-27 23:58", "2027-03-28 00:03", "2027-03-28 00:03", id="March, eve, past midnight"),
    pytest.param("2027-03-28 23:58", "2027-03-29 00:03", "2027-03-29 00:03", id="March, day itself, past midnight"),
    pytest.param("2027-03-28 12:00", "2027-03-27 12:04", "2027-03-28 12:04", id="March, previous day"),
    pytest.param("2027-03-28 23:58", "2027-03-28 00:03", "2027-03-29 00:03", id="March, previous day and past midnight"),
    pytest.param("2027-03-29 00:03", "2027-03-27 23:58", "2027-03-28 23:58", id="March, previous day and before midnight"),
])
def test_a_live_time_lands_on_the_nearest_day(sched, live, expected):
    assert _align_rt_epoch(at(live), at(sched)) == at(expected)


def test_the_repeated_hour_in_october_keeps_its_place():
    # 02:30 comes twice that night, an hour apart. A live time that is already
    # close is used as it is, so the two are never mixed up.
    first = at("2026-10-25 02:30")
    for live in (first + 300, first + 3600, first - 300):
        assert _align_rt_epoch(live, first) == live


@pytest.mark.parametrize("hours, used", [(6, True), (6.01, False), (12, False), (18, True), (17.99, False)])
def test_the_six_hour_limit_stays(hours, used):
    # 18 hours late is 6 hours early on the next day, so still just in reach.
    sched = at("2026-12-15 12:00")
    assert (_align_rt_epoch(sched + hours * 3600, sched) is not None) is used


def _late_train(subset, sched_s: int, delay: int):
    """Trip 50f0 moved to run just before midnight, every stop `delay` late."""
    trip = subset["trips"]["50f0"]
    move = sched_s - trip["stops"][0][3]
    trip["stops"] = [[q, s, a + move, d + move, m] for q, s, a, d, m in trip["stops"]]
    metro = MetroData(subset)
    base = service_date_epoch("20261022")
    stops = {
        q: {"arr": base + a + delay, "dep": base + d + delay, "delay": 0, "skipped": False}
        for q, _s, a, d, _m in trip["stops"]
    }
    return metro, base, {"50f0": {"stops": stops, "ts": base}}


def test_a_late_train_stays_on_the_map_past_midnight(subset, rt):
    # Planned at A 23:52, B 23:55, C 23:58:30, and five minutes late.
    metro, base, rt.trip_updates = _late_train(subset, 23 * 3600 + 52 * 60, 300)
    log = CorrectionLog()
    now = base + 24 * 3600 + 60  # 00:01: gone by the timetable, really on its way to C
    train = next(t for t in metro.trains(rt, now, log) if t.id == "50f0")
    assert (train.status, train.next_station) == ("moving", "C")
    assert train.next_arrival_ts == base + 24 * 3600 + 3 * 60 + 30
    assert log.report().endswith(" 0 live times ignored")


def test_the_board_gives_a_late_departure_after_midnight(subset, rt):
    # B is planned at 23:58:30 and leaves at 00:03:30.
    metro, base, rt.trip_updates = _late_train(subset, 23 * 3600 + 55 * 60, 300)
    (dep,) = [d for d in metro.departures("B", rt, now=base + 24 * 3600) if d["trip_id"] == "50f0"]
    assert dep["departure_ts"] == base + 24 * 3600 + 3 * 60 + 30
    assert dep["scheduled_ts"] == base + 23 * 3600 + 58 * 60 + 30
