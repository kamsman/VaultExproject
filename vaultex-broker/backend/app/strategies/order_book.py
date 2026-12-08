"""Carnet d'ordres : ratio volume acheteur / vendeur > 2 dans ±1 % du prix.

Nécessite le carnet en direct : non backtestable, désactivé tant qu'il n'a pas fait ses preuves en paper.
"""
import pandas as pd

from app.strategies.base import Detector, Direction, MarketData, Opportunity, empty_signals, fmt_price


def depth_ratio(order_book: dict, band: float = 0.01) -> tuple[float, float] | None:
    """Renvoie (ratio bid/ask en valeur, prix médian) dans ±band autour du prix médian."""
    bids, asks = order_book.get("bids") or [], order_book.get("asks") or []
    if not bids or not asks:
        return None
    mid = (bids[0][0] + asks[0][0]) / 2
    bid_value = sum(p * q for p, q, *_ in bids if p >= mid * (1 - band))
    ask_value = sum(p * q for p, q, *_ in asks if p <= mid * (1 + band))
    if ask_value == 0 or bid_value == 0:
        return None
    return bid_value / ask_value, mid


class OrderBookDetector(Detector):
    name = "order_book"
    label = "Carnet d'ordres"
    timeframe = "15m"
    backtestable = False

    def __init__(self, threshold: float = 2.0):
        self.threshold = threshold

    def signals(self, md: MarketData) -> pd.DataFrame:
        return empty_signals(pd.DatetimeIndex([], tz="UTC"))

    def detect(self, md: MarketData) -> Opportunity | None:
        if not md.order_book:
            return None
        found = depth_ratio(md.order_book)
        if found is None:
            return None
        ratio, mid = found
        if ratio > self.threshold:
            direction, shown = Direction.LONG, ratio
            reason = f"Acheteurs {ratio:.1f}× plus nombreux que les vendeurs à ±1 %"
        elif ratio < 1 / self.threshold:
            direction, shown = Direction.SHORT, 1 / ratio
            reason = f"Vendeurs {1 / ratio:.1f}× plus nombreux que les acheteurs à ±1 %"
        else:
            return None
        return Opportunity(
            pair=md.pair,
            direction=direction,
            strength=min(100.0, 50 + (shown - self.threshold) * 10),
            reason=reason,
            invalidation=f"Déséquilibre résorbé (ratio < {self.threshold:g}) autour de {fmt_price(mid)}",
            invalidation_price=None,
            detector=self.name,
            timeframe=self.timeframe,
            timestamp=md.now,
        )
