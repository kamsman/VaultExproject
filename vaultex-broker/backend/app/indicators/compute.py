"""Ajout de l'ensemble des indicateurs à un DataFrame OHLCV."""
import pandas as pd

from app.config import TIMEFRAME_SECONDS
from app.indicators import core


def add_indicators(df: pd.DataFrame, timeframe: str) -> pd.DataFrame:
    """Renvoie une copie de `df` (colonnes open, high, low, close, volume) enrichie des indicateurs.

    Volume relatif : volume de la bougie / moyenne sur les 24 h précédentes.
    """
    required = {"open", "high", "low", "close", "volume"}
    missing = required - set(df.columns)
    if missing:
        raise ValueError(f"Colonnes manquantes : {sorted(missing)}")
    out = df.copy()
    high, low, close = out["high"], out["low"], out["close"]

    out["rsi_14"] = core.rsi(close, 14)
    out = out.join(core.macd(close, 12, 26, 9))
    for period in (20, 50, 200):
        out[f"ema_{period}"] = core.ema(close, period)
    out = out.join(core.bollinger(close, 20, 2.0))
    out["atr_14"] = core.atr(high, low, close, 14)
    out = out.join(core.adx(high, low, close, 14))
    bars_per_day = max(1, 86_400 // TIMEFRAME_SECONDS[timeframe])
    out["rel_volume"] = core.relative_volume(out["volume"], bars_per_day)
    out = out.join(core.nearest_levels(high, low, close))
    return out
