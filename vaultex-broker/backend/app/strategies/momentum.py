"""Momentum : EMA 20 > EMA 50 > EMA 200 et RSI entre 55 et 70 (miroir pour la vente)."""
import pandas as pd

from app.strategies._helpers import fill_signals
from app.strategies.base import Detector, MarketData, Regime, empty_signals, fmt_price, fresh


class MomentumDetector(Detector):
    name = "momentum"
    label = "Momentum"
    timeframe = "1h"
    allowed_regimes = frozenset({Regime.BULL, Regime.BEAR})

    def signals(self, md: MarketData) -> pd.DataFrame:
        df = self.frame(md)
        sig = empty_signals(df.index)
        e20, e50, e200, rsi = df["ema_20"], df["ema_50"], df["ema_200"], df["rsi_14"]
        up = fresh((e20 > e50) & (e50 > e200) & rsi.between(55, 70))
        down = fresh((e20 < e50) & (e50 < e200) & rsi.between(30, 45))
        spread = ((e20 - e200).abs() / e200 * 100).clip(0, 10)
        strength = 55 + spread * 2 + (df["adx"] - 20).clip(0, 15)
        fill_signals(
            sig, up, 1, strength, e50,
            reason=lambda i: f"EMA 20 > 50 > 200 alignées, RSI {rsi.iat[i]:.0f}",
            invalidation=lambda i: f"Clôture 1 h sous l'EMA 50 ({fmt_price(e50.iat[i])})",
        )
        fill_signals(
            sig, down, -1, strength, e50,
            reason=lambda i: f"EMA 20 < 50 < 200 alignées à la baisse, RSI {rsi.iat[i]:.0f}",
            invalidation=lambda i: f"Clôture 1 h au-dessus de l'EMA 50 ({fmt_price(e50.iat[i])})",
        )
        return sig
