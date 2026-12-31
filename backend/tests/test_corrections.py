"""The log line that says how often live data was corrected.

Trip 50f0 in the synthetic network: at A 12:00, B 12:03-12:03:30, C 12:06:30.
NOW is 12:00.
"""
from types import SimpleNamespace

import pytest

from app import main
from app.corrections import CORRECTIONS_LOG_SECONDS, CorrectionLog
from tests.conftest import NOW


def _seen(rt, stop, status, ts, trip_id="50f0"):
    rt.vehicle_stops[trip_id] = {"stop_id": stop, "status": status, "ts": ts}


def _live(rt, arr, dep, trip_id="50f0", seq=2):
    rt.trip_updates[trip_id] = {
        "stops": {seq: {"arr": arr, "dep": dep, "delay": 0, "skipped": False}}, "ts": NOW,
    }


def test_a_train_moved_by_a_stop_report_counts_once_for_its_line(metro, rt):
    log = CorrectionLog()
    _seen(rt, "B50f", "at", NOW + 60)
    for s in range(60, 70):  # ten snapshots of the same correction
        metro.trains(rt, NOW + s, log)
    on_map = len(metro.trains(rt, NOW + 60))
    assert log.report() == f"Live data, last 5 min: {on_map} trains, 1 corrected (line 50: 1), 0 live times ignored"


def test_a_report_that_agrees_with_the_clock_is_no_correction(metro, rt):
    log = CorrectionLog()
    _seen(rt, "B50f", "to", NOW + 60)
    metro.trains(rt, NOW + 60, log)
    assert ", 0 corrected, " in log.report()


def test_corrections_are_split_by_line(metro, rt):
    log = CorrectionLog()
    _seen(rt, "B50f", "at", NOW + 300)
    _seen(rt, "C50f", "at", NOW + 300)
    _seen(rt, "D52f", "at", NOW + 300, "52f0")
    metro.trains(rt, NOW + 300, log)
    assert "2 corrected (line 50: 1, line 52: 1)" in log.report()


def test_an_impossible_live_time_counts_once_though_each_poll_changes_it(metro, rt):
    log = CorrectionLog()
    for s in range(5):
        _live(rt, NOW + 8 * 3600 + s, NOW + 8 * 3600 + 30 + s)
        metro.trains(rt, NOW + s, log)
    # Arrival and departure of one stop: two live times.
    assert log.report().endswith("0 corrected, 2 live times ignored")


@pytest.mark.parametrize("off", [0, 240, 86400, -86400])
def test_a_live_time_that_is_used_is_not_ignored(metro, rt, off):
    # On time, late, and stamped a day off (as OVapi does): all are used.
    log = CorrectionLog()
    _live(rt, NOW + 180 + off, NOW + 210 + off)
    metro.trains(rt, NOW, log)
    assert log.report().endswith(" 0 live times ignored")


def test_counting_never_changes_the_trains(metro, rt):
    _seen(rt, "B50f", "at", NOW + 60)
    _live(rt, NOW + 8 * 3600, NOW + 8 * 3600)
    for s in range(0, 900, 20):
        assert metro.trains(rt, NOW + s, CorrectionLog()) == metro.trains(rt, NOW + s)


def test_one_line_per_period_and_then_a_fresh_start(metro, rt):
    log = CorrectionLog()
    _seen(rt, "B50f", "at", NOW + 60)
    metro.trains(rt, NOW + 60, log)
    assert log.due(NOW + 60) is None
    assert log.due(NOW + 59 + CORRECTIONS_LOG_SECONDS) is None
    assert "1 corrected" in log.due(NOW + 60 + CORRECTIONS_LOG_SECONDS)
    assert log.due(NOW + 61 + CORRECTIONS_LOG_SECONDS) is None
    assert log.report() == "Live data, last 5 min: 0 trains, 0 corrected, 0 live times ignored"


def test_the_snapshot_counts_and_logs_and_a_visitor_request_does_not(metro, rt, monkeypatch):
    clock = [NOW + 60]
    lines = []
    monkeypatch.setattr(main, "corrections", CorrectionLog())
    monkeypatch.setattr(main.realtime, "state", rt)
    monkeypatch.setattr(main.time, "time", lambda: clock[0])
    monkeypatch.setattr(main.logger, "info", lambda msg, *a: lines.append(msg % a if a else msg))
    rt.last_success_ts = int(NOW)
    _seen(rt, "B50f", "at", NOW + 60)
    metro.departures("B", rt, now=NOW + 60)
    assert "0 trains" in main.corrections.report()
    data = SimpleNamespace(metro=metro)
    main._solve_snapshot(data, 1)
    assert lines == [] and "1 corrected (line 50: 1)" in main.corrections.report()
    clock[0] += CORRECTIONS_LOG_SECONDS
    main._solve_snapshot(data, 2)
    assert len(lines) == 1 and lines[0].startswith("Live data, last 5 min: ")
