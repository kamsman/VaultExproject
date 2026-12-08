import pytest

from app.collectors.candles import CandleCollector
from app.db import candles_repo
from tests.conftest import HOUR_MS, FakeExchange

START = 1_700_000_000_000  # aligné sur l'heure
DAY = 24 * HOUR_MS


def make_collector(exchange, session_factory, now_ms):
    return CandleCollector(
        exchange, session_factory, page_limit=500, retry_base_delay=0, clock_ms=lambda: now_ms, sleep=lambda _: None
    )


def test_backfill_paginates_and_excludes_open_candle(session_factory):
    now = START + 30 * DAY + HOUR_MS // 2  # au milieu d'une bougie
    ex = FakeExchange(START, now, max_limit=500)
    col = make_collector(ex, session_factory, now)
    stored = col.backfill("BTC/USDT", "1h", days=30)
    # Fenêtre [now - 30 j, now] : 719 bougies entières clôturées ; la bougie en cours est exclue
    assert stored == 719
    assert ex.calls >= 2  # pagination effective
    with session_factory() as s:
        df = candles_repo.load_candles(s, "fakex", "BTC/USDT", "1h")
        assert len(df) == 719
        assert candles_repo.find_gaps(df.index, "1h") == []
        last_ms = int(df.index[-1].timestamp() * 1000)
        assert last_ms + HOUR_MS <= now


def test_two_years_backfill(session_factory):
    now = START + 730 * DAY
    ex = FakeExchange(START, now, max_limit=1000)
    col = CandleCollector(ex, session_factory, clock_ms=lambda: now, sleep=lambda _: None)
    assert col.backfill("ETH/USDT", "1h", days=730) == 730 * 24


def test_sync_latest_is_incremental(session_factory):
    now = START + 2 * DAY
    ex = FakeExchange(START, now)
    col = make_collector(ex, session_factory, now)
    assert col.sync_latest("BTC/USDT", "1h", default_days=2) == 48  # base vide -> backfill
    # Trois heures plus tard : seulement 3 nouvelles bougies
    later = now + 3 * HOUR_MS
    ex.now_ms = later
    col.clock_ms = lambda: later
    assert col.sync_latest("BTC/USDT", "1h", default_days=2) == 3
    assert col.sync_latest("BTC/USDT", "1h", default_days=2) == 0
    with session_factory() as s:
        assert candles_repo.count_candles(s, "fakex", "BTC/USDT", "1h") == 51
    ts, close = col.latest_close("BTC/USDT", "1h")
    assert int(ts.timestamp() * 1000) == later - HOUR_MS


def test_retries_on_network_error(session_factory):
    now = START + DAY
    ex = FakeExchange(START, now, fail_times=2)
    col = make_collector(ex, session_factory, now)
    assert col.backfill("BTC/USDT", "1h", days=1) == 24


def test_gives_up_after_max_retries(session_factory):
    now = START + DAY
    ex = FakeExchange(START, now, fail_times=99)
    col = make_collector(ex, session_factory, now)
    with pytest.raises(RuntimeError, match="après 5 essais"):
        col.backfill("BTC/USDT", "1h", days=1)


def test_empty_exchange_response(session_factory):
    now = START + DAY
    ex = FakeExchange(START, now)
    ex.fetch_ohlcv = lambda *a, **k: []
    col = make_collector(ex, session_factory, now)
    assert col.backfill("BTC/USDT", "1h", days=1) == 0
