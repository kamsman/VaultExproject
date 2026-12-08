"""Volume anormal : volume 15 min > 3 × la moyenne des 24 h précédentes."""
import pandas as pd

from app.strategies._helpers import fill_signals
from app.strategies.base import Detector, MarketData, empty_signals, fmt_price


class AbnormalVolumeDetector(Detector):
    name = "abnormal_volume"
    label = "Volume anormal"
    timeframe = "15m"

    def __init__(self, threshold: float = 3.0):
        self.threshold = threshold

    def signals(self, md: MarketData) -> pd.DataFrame:
        df = self.frame(md)
        sig = empty_signals(df.index)
        rv = df["rel_volume"]
        spike = rv > self.threshold
        bullish = spike & (df["close"] > df["open"])
        bearish = spike & (df["close"] < df["open"])
        strength = 50 + (rv - self.threshold) * 10
        fill_signals(
            sig, bullish, 1, strength, df["low"],
            reason=lambda i: f"Volume {rv.iat[i]:.1f}× la moyenne 24 h sur une bougie haussière",
            invalidation=lambda i: f"Retour sous le bas de la bougie ({fmt_price(df['low'].iat[i])})",
        )
        fill_signals(
            sig, bearish, -1, strength, df["high"],
            reason=lambda i: f"Volume {rv.iat[i]:.1f}× la moyenne 24 h sur une bougie baissière",
            invalidation=lambda i: f"Retour au-dessus du haut de la bougie ({fmt_price(df['high'].iat[i])})",
        )
        return sig
