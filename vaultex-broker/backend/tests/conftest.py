import math

import ccxt
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.base import Base
from app.db import models  # noqa: F401

HOUR_MS = 3_600_000


@pytest.fixture
def engine():
    eng = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(eng)
    yield eng
    eng.dispose()


@pytest.fixture
def session_factory(engine):
    return sessionmaker(bind=engine, expire_on_commit=False)


class FakeExchange:
    """Exchange simulé : bougies déterministes de `start_ms` à `now_ms` (bougie en cours incluse)."""

    id = "fakex"

    def __init__(self, start_ms: int, now_ms: int, timeframe_ms: int = HOUR_MS, max_limit: int = 500,
                 fail_times: int = 0):
        self.start_ms = start_ms
        self.now_ms = now_ms
        self.tf_ms = timeframe_ms
        self.max_limit = max_limit
        self.fail_times = fail_times
        self.calls = 0

    def candle(self, ts: int) -> list:
        i = (ts - self.start_ms) // self.tf_ms
        price = 100 + 10 * math.sin(i / 10)
        return [ts, price, price + 1, price - 1, price + 0.5, 10 + i % 7]

    def fetch_ohlcv(self, symbol, timeframe, since=None, limit=None):
        self.calls += 1
        if self.fail_times > 0:
            self.fail_times -= 1
            raise ccxt.NetworkError("coupure simulée")
        limit = min(limit or self.max_limit, self.max_limit)
        since = max(since or self.start_ms, self.start_ms)
        # Aligne sur la grille des bougies
        first = self.start_ms + -(-(since - self.start_ms) // self.tf_ms) * self.tf_ms
        out = []
        ts = first
        while ts <= self.now_ms and len(out) < limit:
            out.append(self.candle(ts))
            ts += self.tf_ms
        return out
