from datetime import UTC, datetime

import pandas as pd

from app.db import candles_repo


def _rows(n, start=1_700_000_000_000, step=3_600_000, price=100.0):
    ohlcv = [[start + i * step, price + i, price + i + 1, price + i - 1, price + i + 0.5, 5.0] for i in range(n)]
    return candles_repo.ohlcv_to_rows("fakex", "BTC/USDT", "1h", ohlcv)


def test_upsert_is_idempotent_and_updates(session_factory):
    with session_factory() as s:
        assert candles_repo.upsert_candles(s, _rows(10)) == 10
        candles_repo.upsert_candles(s, _rows(10))
        assert candles_repo.count_candles(s, "fakex", "BTC/USDT", "1h") == 10
        # Une mise à jour d'une bougie existante remplace ses valeurs
        candles_repo.upsert_candles(s, _rows(1, price=500.0))
        df = candles_repo.load_candles(s, "fakex", "BTC/USDT", "1h")
        assert df["close"].iloc[0] == 500.5
        assert len(df) == 10


def test_upsert_empty(session_factory):
    with session_factory() as s:
        assert candles_repo.upsert_candles(s, []) == 0


def test_load_candles_sorted_utc_and_filtered(session_factory):
    with session_factory() as s:
        candles_repo.upsert_candles(s, list(reversed(_rows(5))))
        df = candles_repo.load_candles(s, "fakex", "BTC/USDT", "1h")
        assert df.index.is_monotonic_increasing
        assert str(df.index.tz) == "UTC"
        assert list(df.columns) == ["open", "high", "low", "close", "volume"]
        start = df.index[1].to_pydatetime()
        end = df.index[3].to_pydatetime()
        assert len(candles_repo.load_candles(s, "fakex", "BTC/USDT", "1h", start=start, end=end)) == 2
        # Autres paires / UT non mélangées
        assert candles_repo.load_candles(s, "fakex", "ETH/USDT", "1h").empty


def test_last_open_time_and_latest_close(session_factory):
    with session_factory() as s:
        assert candles_repo.last_open_time(s, "fakex", "BTC/USDT", "1h") is None
        assert candles_repo.latest_close(s, "fakex", "BTC/USDT", "1h") is None
        candles_repo.upsert_candles(s, _rows(3))
        last = candles_repo.last_open_time(s, "fakex", "BTC/USDT", "1h")
        assert last == datetime.fromtimestamp((1_700_000_000_000 + 2 * 3_600_000) / 1000, tz=UTC)
        ts, close = candles_repo.latest_close(s, "fakex", "BTC/USDT", "1h")
        assert ts == last and close == 102.5


def test_find_gaps():
    idx = pd.DatetimeIndex(
        ["2024-01-01 00:00", "2024-01-01 01:00", "2024-01-01 04:00", "2024-01-01 05:00"], tz="UTC"
    )
    gaps = candles_repo.find_gaps(idx, "1h")
    assert gaps == [(pd.Timestamp("2024-01-01 02:00", tz="UTC"), pd.Timestamp("2024-01-01 04:00", tz="UTC"))]
    assert candles_repo.find_gaps(idx[:2], "1h") == []
