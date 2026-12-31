"""Counts how often live data gets corrected, for one log line every few minutes.

The solver moves a train that a stop report contradicts, and ignores a live
time too far off its schedule (positions.py). Both are normal now and then;
many at once, or all on one line, mean something is wrong with the feed or
with the solver.
"""
from collections import Counter
from typing import Dict, Optional, Set, Tuple

CORRECTIONS_LOG_SECONDS = 300


class CorrectionLog:
    """Filled by the regular train snapshot only. Each train and each live time
    counts once per log line, however many snapshots see it.

    Ignored times also count for runs not on the map (yet, or any more): a live
    time that is thrown away can be why a train is missing."""

    def __init__(self) -> None:
        self._since: Optional[float] = None
        self._clear()

    def _clear(self) -> None:
        self._trains: Set[str] = set()  # trip ids on the map
        self._corrected: Dict[str, str] = {}  # trip id -> line
        self._ignored: Set[Tuple[str, int, str]] = set()  # trip id, stop, "arr" | "dep"

    def train(self, trip_id: str) -> None:
        self._trains.add(trip_id)

    def corrected(self, trip_id: str, line: str) -> None:
        self._corrected[trip_id] = line

    def ignored(self, trip_id: str, seq: int, kind: str) -> None:
        # Without the time itself: a stop whose time is off gets a slightly
        # different one with every poll, and that is still the same problem.
        self._ignored.add((trip_id, seq, kind))

    def report(self) -> str:
        per_line = sorted(Counter(self._corrected.values()).items())
        lines = " (%s)" % ", ".join("line %s: %d" % p for p in per_line) if per_line else ""
        return "Live data, last %d min: %d trains, %d corrected%s, %d live times ignored" % (
            CORRECTIONS_LOG_SECONDS // 60, len(self._trains), len(self._corrected), lines, len(self._ignored),
        )

    def due(self, now: float) -> Optional[str]:
        """The line to log once the period is over, and a fresh start; else None."""
        if self._since is None:
            self._since = now
        if now - self._since < CORRECTIONS_LOG_SECONDS:
            return None
        line = self.report()
        self._clear()
        self._since = now
        return line
