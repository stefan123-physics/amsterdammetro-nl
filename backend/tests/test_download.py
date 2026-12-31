"""The timetable download: a limit on its size, and nothing left after a failure."""
import httpx
import pytest

from app import gtfs_static
from app.gtfs_static import StaticDownloadError, download_static


@pytest.fixture
def served(tmp_path, monkeypatch):
    """Point the download at a fake server; returns a function to set its answer."""
    monkeypatch.setattr(gtfs_static, "GTFS_STATIC_ZIP", tmp_path / "gtfs.zip")
    monkeypatch.setattr(gtfs_static, "GTFS_ZIP_MAX_BYTES", 3_000_000)
    answer = {}
    client = httpx.Client(transport=httpx.MockTransport(lambda request: answer["handler"](request)))
    monkeypatch.setattr(gtfs_static.httpx, "stream", client.stream)

    def serve(handler):
        answer["handler"] = handler
        return tmp_path
    return serve


def test_a_normal_timetable_is_saved(served):
    folder = served(lambda r: httpx.Response(200, content=b"z" * 2_900_000))
    assert download_static().stat().st_size == 2_900_000
    assert [p.name for p in folder.iterdir()] == ["gtfs.zip"]


def test_an_oversized_file_is_stopped_and_the_old_one_kept(served):
    sent = []

    def endless():
        for _ in range(1000):
            sent.append(1)
            yield b"z" * 1_000_000
    folder = served(lambda r: httpx.Response(200, content=endless()))
    (folder / "gtfs.zip").write_bytes(b"yesterday")
    with pytest.raises(StaticDownloadError, match="larger than 3 MB"):
        download_static(force=True)
    assert len(sent) < 10  # stopped at the limit, not after the whole file
    assert (folder / "gtfs.zip").read_bytes() == b"yesterday"
    assert [p.name for p in folder.iterdir()] == ["gtfs.zip"]


def test_a_refusal_keeps_its_retry_time(served):
    served(lambda r: httpx.Response(429, headers={"retry-after": "120"}))
    with pytest.raises(StaticDownloadError) as e:
        download_static()
    assert e.value.retry_after == 120


def test_a_broken_connection_leaves_no_half_file(served):
    def cut():
        yield b"z" * 1_000_000
        raise httpx.ReadError("cut off")
    folder = served(lambda r: httpx.Response(200, content=cut()))
    with pytest.raises(StaticDownloadError, match="ReadError"):
        download_static()
    assert list(folder.iterdir()) == []
