"""Régime de marché à partir de BTC en 4 h : BULL, BEAR, RANGE, PANIC.

Règles (dans cet ordre) :
1. PANIC : BTC perd plus de 10 % en 24 h, ou ATR% > 2 × sa médiane sur 30 jours avec prix sous l'EMA 50.
2. BULL  : ADX >= 20, prix > EMA 200 et EMA 50 > EMA 200.
3. BEAR  : ADX >= 20, prix < EMA 200 et EMA 50 < EMA 200.
4. RANGE : sinon.
Historique insuffisant (indicateurs non calculés) : UNKNOWN, aucun signal.
"""
from dataclasses import dataclass

import numpy as np
import pandas as pd

from app.strategies.base import Regime, align_higher_timeframe


@dataclass(frozen=True)
class RegimeParams:
    adx_trend: float = 20.0
    panic_drop_24h: float = -0.10
    panic_atr_ratio: float = 2.0
    atr_median_bars: int = 180  # 30 jours en 4 h


def compute_regime(btc_4h: pd.DataFrame, params: RegimeParams = RegimeParams()) -> pd.Series:
    """`btc_4h` doit contenir close, atr_14, adx, ema_50, ema_200 (voir add_indicators)."""
    close = btc_4h["close"]
    atr_pct = btc_4h["atr_14"] / close
    atr_ratio = atr_pct / atr_pct.rolling(params.atr_median_bars, min_periods=30).median()
    ret_24h = close / close.shift(6) - 1
    ema50, ema200, adx = btc_4h["ema_50"], btc_4h["ema_200"], btc_4h["adx"]

    panic = (ret_24h < params.panic_drop_24h) | ((atr_ratio > params.panic_atr_ratio) & (close < ema50))
    bull = (adx >= params.adx_trend) & (close > ema200) & (ema50 > ema200)
    bear = (adx >= params.adx_trend) & (close < ema200) & (ema50 < ema200)
    unknown = ema200.isna() | adx.isna()

    out = np.select(
        [unknown, panic, bull, bear],
        [Regime.UNKNOWN.value, Regime.PANIC.value, Regime.BULL.value, Regime.BEAR.value],
        default=Regime.RANGE.value,
    )
    return pd.Series(out, index=btc_4h.index, name="regime")


def regime_for(base: pd.DataFrame, base_tf: str, regime_4h: pd.Series) -> pd.Series:
    """Régime connu à la clôture de chaque bougie de l'UT de base (sans regard vers le futur)."""
    aligned = align_higher_timeframe(base, base_tf, regime_4h.to_frame(), "4h")["regime"]
    return aligned.fillna(Regime.UNKNOWN.value)
