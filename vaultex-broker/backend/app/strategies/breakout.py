"""Cassure : clôture 1 h au-dessus d'une résistance (pivot confirmé) avec volume en hausse."""
import pandas as pd

from app.strategies._helpers import fill_signals
from app.strategies.base import Detector, MarketData, Regime, empty_signals, fmt_price


class BreakoutDetector(Detector):
    name = "breakout"
    label = "Cassure"
    timeframe = "1h"
    allowed_regimes = frozenset({Regime.BULL, Regime.BEAR})

    def signals(self, md: MarketData) -> pd.DataFrame:
        df = self.frame(md)
        sig = empty_signals(df.index)
        close, prev_close = df["close"], df["close"].shift(1)
        # Niveaux connus AVANT la bougie de cassure
        resistance = df["nearest_resistance"].shift(1)
        support = df["nearest_support"].shift(1)
        volume_up = (df["volume"] > df["volume"].shift(1)) & (df["rel_volume"] > 1.0)
        up = (close > resistance) & (prev_close <= resistance) & volume_up
        down = (close < support) & (prev_close >= support) & volume_up
        strength = 55 + (df["rel_volume"] - 1).clip(0, 3) * 10 + (df["adx"] - 20).clip(0, 15)
        fill_signals(
            sig, up, 1, strength, resistance,
            reason=lambda i: (f"Cassure de la résistance {fmt_price(resistance.iat[i])} "
                              f"avec volume ×{df['rel_volume'].iat[i]:.1f}"),
            invalidation=lambda i: f"Clôture 1 h sous {fmt_price(resistance.iat[i])} (retour dans le range)",
        )
        fill_signals(
            sig, down, -1, strength, support,
            reason=lambda i: (f"Cassure du support {fmt_price(support.iat[i])} "
                              f"avec volume ×{df['rel_volume'].iat[i]:.1f}"),
            invalidation=lambda i: f"Clôture 1 h au-dessus de {fmt_price(support.iat[i])}",
        )
        return sig
