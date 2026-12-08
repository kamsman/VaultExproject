"""Chargement des données de backtest : base PostgreSQL (réelles) ou générateur synthétique (tests, démo)."""
from datetime import UTC, datetime, timedelta

import numpy as np
import pandas as pd
from sqlalchemy.orm import Session

from app.db import candles_repo
from app.indicators import add_indicators

TIMEFRAMES = ("15m", "1h", "4h")
WARMUP_DAYS = 60  # historique supplémentaire pour amorcer l'EMA 200 en 4 h


def load_from_db(
    session: Session, exchange: str, pairs: list[str], start: datetime, end: datetime | None = None
) -> dict[str, dict[str, pd.DataFrame]]:
    data: dict[str, dict[str, pd.DataFrame]] = {}
    for pair in pairs:
        frames = {}
        for tf in TIMEFRAMES:
            df = candles_repo.load_candles(session, exchange, pair, tf, start=start - timedelta(days=WARMUP_DAYS),
                                           end=end)
            if not df.empty:
                frames[tf] = df
        if frames:
            data[pair] = frames
    return data


def resample_ohlcv(df: pd.DataFrame, rule: str) -> pd.DataFrame:
    agg = df.resample(rule, label="left", closed="left").agg(
        {"open": "first", "high": "max", "low": "min", "close": "last", "volume": "sum"}
    )
    return agg.dropna()


def synthetic_market(
    pairs: list[str], days: int = 730, seed: int = 42, end: datetime | None = None
) -> dict[str, dict[str, pd.DataFrame]]:
    """Marché fictif à régimes (tendance haussière/baissière, range, krach), BTC corrélé aux altcoins.

    Sert uniquement aux tests et à la démonstration du rapport : aucune conclusion de rentabilité ne doit en être tirée.
    """
    rng = np.random.default_rng(seed)
    n = days * 96
    end = (end or datetime(2026, 12, 1, tzinfo=UTC)).replace(minute=0, second=0, microsecond=0)
    index = pd.date_range(end=end - timedelta(minutes=15), periods=n, freq="15min", tz="UTC")

    # Régimes : segments de 5 à 40 jours
    drift = np.empty(n)
    vol = np.empty(n)
    i = 0
    while i < n:
        length = int(rng.integers(5, 40)) * 96
        kind = rng.choice(["bull", "bear", "range", "crash"], p=[0.35, 0.25, 0.35, 0.05])
        mu, sigma = {"bull": (4e-5, 0.0028), "bear": (-4e-5, 0.0032), "range": (0.0, 0.0022),
                     "crash": (-3e-4, 0.007)}[kind]
        if kind == "crash":
            length = int(rng.integers(1, 4)) * 96
        drift[i : i + length] = mu
        vol[i : i + length] = sigma
        i += length

    btc_ret = drift + vol * rng.standard_t(4, n) / np.sqrt(2)
    data: dict[str, dict[str, pd.DataFrame]] = {}
    base_prices = {"BTC": 60_000.0, "ETH": 3_000.0, "SOL": 140.0, "BNB": 550.0, "LINK": 15.0}
    for k, pair in enumerate(pairs):
        asset = pair.split("/")[0]
        if asset == "BTC":
            ret = btc_ret
        else:
            beta = 1.1 + 0.2 * k
            ret = beta * btc_ret + 0.0018 * rng.standard_t(4, n) / np.sqrt(2)
        close = base_prices.get(asset, 50.0) * np.exp(np.cumsum(ret))
        open_ = np.concatenate([[close[0]], close[:-1]])
        wick = np.abs(rng.normal(0, vol * 0.6, n))
        high = np.maximum(open_, close) * (1 + wick)
        low = np.minimum(open_, close) * (1 - np.abs(rng.normal(0, vol * 0.6, n)))
        volume = rng.lognormal(3, 0.4, n) * (1 + 150 * np.abs(ret))
        df15 = pd.DataFrame({"open": open_, "high": high, "low": low, "close": close, "volume": volume}, index=index)
        data[pair] = {"15m": df15, "1h": resample_ohlcv(df15, "1h"), "4h": resample_ohlcv(df15, "4h")}
    return data


def prepare(data: dict[str, dict[str, pd.DataFrame]]) -> dict[str, dict[str, pd.DataFrame]]:
    """Ajoute les indicateurs à chaque unité de temps."""
    return {pair: {tf: add_indicators(df, tf) for tf, df in frames.items()} for pair, frames in data.items()}
