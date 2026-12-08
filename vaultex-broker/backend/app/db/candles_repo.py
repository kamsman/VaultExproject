"""Accès aux bougies : insertion idempotente, lecture, contrôle des trous."""
from collections.abc import Iterable, Sequence
from datetime import UTC, datetime

import pandas as pd
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from app.config import timeframe_ms
from app.db.models import Candle

OHLCV_COLUMNS = ["open", "high", "low", "close", "volume"]
_CHUNK = 1000


def _as_utc(value: datetime) -> datetime:
    # SQLite renvoie des dates naïves : on les considère comme UTC
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def ohlcv_to_rows(exchange: str, symbol: str, timeframe: str, ohlcv: Iterable[Sequence]) -> list[dict]:
    """Convertit le format CCXT [ms, o, h, l, c, v] en lignes pour la table `candles`."""
    return [
        {
            "exchange": exchange,
            "symbol": symbol,
            "timeframe": timeframe,
            "open_time": datetime.fromtimestamp(row[0] / 1000, tz=UTC),
            "open": float(row[1]),
            "high": float(row[2]),
            "low": float(row[3]),
            "close": float(row[4]),
            "volume": float(row[5] or 0.0),
        }
        for row in ohlcv
    ]


def upsert_candles(session: Session, rows: list[dict]) -> int:
    """Insère ou met à jour les bougies (clé : exchange, symbol, timeframe, open_time). Renvoie le nombre de lignes."""
    if not rows:
        return 0
    dialect = session.get_bind().dialect.name
    insert_fn = {"postgresql": pg_insert, "sqlite": sqlite_insert}.get(dialect)
    if insert_fn is None:
        raise RuntimeError(f"Dialecte non supporté : {dialect}")
    for start in range(0, len(rows), _CHUNK):
        stmt = insert_fn(Candle).values(rows[start : start + _CHUNK])
        stmt = stmt.on_conflict_do_update(
            index_elements=["exchange", "symbol", "timeframe", "open_time"],
            set_={col: getattr(stmt.excluded, col) for col in OHLCV_COLUMNS},
        )
        session.execute(stmt)
    session.commit()
    return len(rows)


def _filters(exchange: str, symbol: str, timeframe: str):
    return (Candle.exchange == exchange, Candle.symbol == symbol, Candle.timeframe == timeframe)


def last_open_time(session: Session, exchange: str, symbol: str, timeframe: str) -> datetime | None:
    value = session.scalar(select(func.max(Candle.open_time)).where(*_filters(exchange, symbol, timeframe)))
    return _as_utc(value) if value else None


def latest_close(session: Session, exchange: str, symbol: str, timeframe: str) -> tuple[datetime, float] | None:
    row = session.execute(
        select(Candle.open_time, Candle.close)
        .where(*_filters(exchange, symbol, timeframe))
        .order_by(Candle.open_time.desc())
        .limit(1)
    ).first()
    return (_as_utc(row[0]), float(row[1])) if row else None


def count_candles(session: Session, exchange: str, symbol: str, timeframe: str) -> int:
    return session.scalar(select(func.count()).select_from(Candle).where(*_filters(exchange, symbol, timeframe))) or 0


def load_candles(
    session: Session,
    exchange: str,
    symbol: str,
    timeframe: str,
    start: datetime | None = None,
    end: datetime | None = None,
) -> pd.DataFrame:
    """Charge les bougies en DataFrame indexé par `open_time` (UTC, trié)."""
    query = select(Candle.open_time, *(getattr(Candle, c) for c in OHLCV_COLUMNS)).where(
        *_filters(exchange, symbol, timeframe)
    )
    if start is not None:
        query = query.where(Candle.open_time >= start)
    if end is not None:
        query = query.where(Candle.open_time < end)
    rows = session.execute(query.order_by(Candle.open_time)).all()
    df = pd.DataFrame(rows, columns=["open_time", *OHLCV_COLUMNS])
    df["open_time"] = pd.to_datetime(df["open_time"], utc=True)
    return df.set_index("open_time")


def find_gaps(index: pd.DatetimeIndex, timeframe: str) -> list[tuple[pd.Timestamp, pd.Timestamp]]:
    """Renvoie les intervalles manquants (début, fin exclus) entre bougies consécutives."""
    if len(index) < 2:
        return []
    step = pd.Timedelta(milliseconds=timeframe_ms(timeframe))
    deltas = index.to_series().diff()
    gaps = deltas[deltas > step]
    return [(ts - delta + step, ts) for ts, delta in gaps.items()]
