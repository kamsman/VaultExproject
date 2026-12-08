"""Construction de marchés de test."""
import numpy as np
import pandas as pd

from app.indicators import add_indicators
from backtest.data import resample_ohlcv


def frame_from_closes(closes, freq="1h", start="2024-01-01", spread=0.002, volume=None):
    closes = np.asarray(closes, dtype=float)
    idx = pd.date_range(start, periods=len(closes), freq=freq, tz="UTC")
    opens = np.concatenate([[closes[0]], closes[:-1]])
    return pd.DataFrame({
        "open": opens, "high": np.maximum(opens, closes) * (1 + spread),
        "low": np.minimum(opens, closes) * (1 - spread), "close": closes,
        "volume": np.full(len(closes), 10.0) if volume is None else np.asarray(volume, dtype=float),
    }, index=idx)


def prepared_from_15m(df15: pd.DataFrame) -> dict[str, pd.DataFrame]:
    raw = {"15m": df15, "1h": resample_ohlcv(df15, "1h"), "4h": resample_ohlcv(df15, "4h")}
    return {tf: add_indicators(df, tf) for tf, df in raw.items()}
