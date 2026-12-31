"""The first and last metro on the station pages (make_first_last.py)."""
from make_first_last import clock, day_type, first_last

GEIN, BULLEWIJK, ISOLATORWEG = "Amsterdam, Gein", "Amsterdam, Bullewijk", "Amsterdam, Isolatorweg"
GAASPERPLAS = "Amsterdam, Gaasperplas"
H = 3600


def trip(service, dep, stations=(GEIN, BULLEWIJK, ISOLATORWEG)):
    return {"line": "50", "service_id": service, "stops": [(s, dep + i * 600) for i, s in enumerate(stations)]}


# Three working weeks, with a holiday on Friday 1 January.
WORKDAYS = ["20270104", "20270105", "20270106", "20270107", "20270108", "20270111", "20270112"]
DATES = {"work": WORKDAYS, "holiday": ["20270101"], "sat": ["20270102", "20270109"], "works": ["20270116"]}


def test_service_day_times_become_clock_times():
    assert clock(6 * H + 4 * 60) == "6:04"
    assert clock(24 * H + 42 * 60) == "0:42"


def test_day_types():
    assert [day_type(d) for d in ("20270104", "20270108", "20270109", "20270110")] == [
        "weekday", "weekday", "saturday", "sunday"]


def test_first_and_last_per_kind_of_day():
    out = first_last([trip("work", 6 * H), trip("work", 12 * H), trip("work", 24 * H + 60), trip("sat", 7 * H)], DATES)
    assert out[BULLEWIJK] == [
        {"line": "50", "to": ISOLATORWEG, "weekday": ["6:10", "0:11"], "saturday": ["7:10", "7:10"]}]
    assert ISOLATORWEG not in out  # nothing leaves from where the line ends


def test_a_holiday_does_not_set_the_times():
    out = first_last([trip("work", 6 * H), trip("holiday", 9 * H)], DATES)
    assert out[GEIN][0]["weekday"] == ["6:00", "6:00"]


def test_a_weekend_of_works_adds_no_diverted_line():
    diverted = trip("works", 6 * H, (GAASPERPLAS, ISOLATORWEG))
    out = first_last([trip("sat", 7 * H), diverted], DATES)
    assert GAASPERPLAS not in out
    assert out[GEIN][0]["saturday"] == ["7:00", "7:00"]


def test_a_metro_that_stops_halfway_is_not_the_last_one_to_the_terminus():
    out = first_last([trip("work", 6 * H), trip("work", 24 * H, (GEIN, BULLEWIJK))], DATES)
    assert out[GEIN][0]["weekday"] == ["6:00", "6:00"]
