"""Tests d'intégration sur un vrai PostgreSQL : pytest -m postgres (TEST_DATABASE_URL requis)."""
import os

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from app.collectors.candles import CandleCollector
from app.db import candles_repo
from tests.conftest import HOUR_MS, FakeExchange

pytestmark = pytest.mark.postgres
URL = os.environ.get("TEST_DATABASE_URL")


@pytest.fixture
def pg_engine():
    if not URL:
        pytest.skip("TEST_DATABASE_URL non défini")
    cfg = Config(os.path.join(os.path.dirname(__file__), "..", "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(os.path.dirname(__file__), "..", "alembic"))
    cfg.set_main_option("sqlalchemy.url", URL)
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
    engine = create_engine(URL)
    yield engine
    engine.dispose()
    command.downgrade(cfg, "base")


def test_migration_creates_candles_table(pg_engine):
    insp = inspect(pg_engine)
    assert "candles" in insp.get_table_names()
    assert any(c["name"] == "uq_candle" for c in insp.get_unique_constraints("candles"))


def test_collector_on_postgres(pg_engine):
    start = 1_700_000_000_000
    now = start + 730 * 24 * HOUR_MS
    factory = sessionmaker(bind=pg_engine, expire_on_commit=False)
    col = CandleCollector(FakeExchange(start, now, max_limit=1000), factory, clock_ms=lambda: now,
                          sleep=lambda _: None)
    assert col.backfill("BTC/USDT", "1h", 730) == 17_520
    assert col.backfill("BTC/USDT", "1h", 730) == 17_520  # idempotent
    with factory() as s:
        assert candles_repo.count_candles(s, "fakex", "BTC/USDT", "1h") == 17_520
        df = candles_repo.load_candles(s, "fakex", "BTC/USDT", "1h")
        assert candles_repo.find_gaps(df.index, "1h") == []
        assert s.execute(text("SELECT data_type FROM information_schema.columns "
                              "WHERE table_name='candles' AND column_name='open_time'")).scalar() \
            == "timestamp with time zone"
