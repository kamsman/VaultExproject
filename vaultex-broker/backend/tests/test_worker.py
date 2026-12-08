import json

import fakeredis

from app.collectors.candles import CandleCollector
from app.config import Settings
from app.worker import sync_all
from tests.conftest import HOUR_MS, FakeExchange

START = 1_700_000_000_000


def test_sync_all_stores_and_publishes(session_factory):
    now = START + 10 * HOUR_MS
    ex = FakeExchange(START, now)
    col = CandleCollector(ex, session_factory, clock_ms=lambda: now, sleep=lambda _: None)
    settings = Settings(_env_file=None, pairs=["BTC/USDT", "ETH/USDT"], timeframes=["1h"], backfill_days=1)
    cache = fakeredis.FakeRedis()
    assert sync_all(col, settings, cache) == 20
    payload = json.loads(cache.get("last_close:fakex:BTC/USDT:1h"))
    assert payload["close"] > 0


def test_sync_all_isolates_failures(session_factory):
    now = START + 10 * HOUR_MS
    ex = FakeExchange(START, now)
    original = ex.fetch_ohlcv

    def flaky(symbol, *a, **k):
        if symbol == "ETH/USDT":
            raise ValueError("paire cassée")
        return original(symbol, *a, **k)

    ex.fetch_ohlcv = flaky
    col = CandleCollector(ex, session_factory, clock_ms=lambda: now, sleep=lambda _: None)
    settings = Settings(_env_file=None, pairs=["ETH/USDT", "BTC/USDT"], timeframes=["1h"], backfill_days=1)
    assert sync_all(col, settings, None) == 10  # BTC synchronisé malgré l'échec d'ETH
