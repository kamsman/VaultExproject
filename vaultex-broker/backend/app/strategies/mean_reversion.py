"""Retour à la moyenne : RSI < 30 en 15 min alors que le prix est au-dessus de l'EMA 200 en 4 h."""
import pandas as pd

from app.strategies._helpers import fill_signals
from app.strategies.base import Detector, MarketData, Regime, align_higher_timeframe, empty_signals, fmt_price, fresh


class MeanReversionDetector(Detector):
    name = "mean_reversion"
    label = "Retour à la moyenne"
    timeframe = "15m"
    allowed_regimes = frozenset({Regime.RANGE})

    def signals(self, md: MarketData) -> pd.DataFrame:
        df = self.frame(md)
        sig = empty_signals(df.index)
        if "4h" not in md.frames:
            return sig
        h4 = align_higher_timeframe(df, "15m", md.frames["4h"][["close", "ema_200"]], "4h")
        rsi = df["rsi_14"]
        cond = fresh((rsi < 30) & (h4["close"] > h4["ema_200"]))
        recent_low = df["low"].rolling(20, min_periods=1).min()
        strength = 50 + (30 - rsi).clip(0, 20) * 2
        fill_signals(
            sig, cond, 1, strength, recent_low,
            reason=lambda i: f"RSI 15 min à {rsi.iat[i]:.0f} (survente) dans une tendance 4 h haussière",
            invalidation=lambda i: f"Nouveau plus bas sous {fmt_price(recent_low.iat[i])}",
        )
        return sig
