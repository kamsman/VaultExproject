"""Force relative : le ratio ALT/BTC progresse sur 24 h (paire en surperformance)."""
import pandas as pd

from app.strategies._helpers import fill_signals
from app.strategies.base import Detector, MarketData, empty_signals, fmt_price, fresh


class RelativeStrengthDetector(Detector):
    name = "relative_strength"
    label = "Force relative"
    timeframe = "1h"

    def __init__(self, min_change_24h: float = 0.03):
        self.min_change = min_change_24h

    def signals(self, md: MarketData) -> pd.DataFrame:
        df = self.frame(md)
        sig = empty_signals(df.index)
        btc = md.btc_frames.get(self.timeframe)
        if md.base_asset == "BTC" or btc is None:
            return sig
        ratio = df["close"] / btc["close"].reindex(df.index)
        change = ratio / ratio.shift(24) - 1
        cond = fresh((change > self.min_change) & (ratio > ratio.shift(1)) & (df["close"] > df["ema_50"]))
        weak = fresh((change < -self.min_change) & (ratio < ratio.shift(1)) & (df["close"] < df["ema_50"]))
        strength = 50 + change.abs().clip(0, 0.1) * 400
        fill_signals(
            sig, cond, 1, strength, df["ema_50"],
            reason=lambda i: f"Surperforme BTC de {change.iat[i] * 100:+.1f} % sur 24 h",
            invalidation=lambda i: f"Clôture 1 h sous l'EMA 50 ({fmt_price(df['ema_50'].iat[i])})",
        )
        fill_signals(
            sig, weak, -1, strength, df["ema_50"],
            reason=lambda i: f"Sous-performe BTC de {change.iat[i] * 100:+.1f} % sur 24 h",
            invalidation=lambda i: f"Clôture 1 h au-dessus de l'EMA 50 ({fmt_price(df['ema_50'].iat[i])})",
        )
        return sig
