"""News : événement fort (listing, partenariat, hack, régulation) dans l'heure.

Classement par mots-clés en phase 2 ; le score de sentiment FinBERT/LLM arrive en phase 3.
Pas d'historique de news : ce détecteur n'est pas backtestable et reste désactivé tant qu'il n'a pas
fait ses preuves en paper.
"""
import re
from datetime import UTC, datetime, timedelta

import pandas as pd

from app.strategies.base import Detector, Direction, MarketData, Opportunity, empty_signals

CATEGORIES: dict[str, tuple[int, float, tuple[str, ...]]] = {
    # catégorie : (direction, force, mots-clés)
    "hack": (-1, 85, ("hack", "hacked", "exploit", "drained", "piratage", "piraté", "stolen")),
    "regulation": (-1, 70, ("sec sues", "lawsuit", "ban", "banned", "interdiction", "poursuite", "delist")),
    "listing": (1, 75, ("will list", "listing", "lists", "now available on", "cotation")),
    "partnership": (1, 65, ("partnership", "partners with", "partenariat", "integrates", "collaboration")),
}
LABELS = {"hack": "piratage", "regulation": "régulation défavorable", "listing": "listing", "partnership": "partenariat"}


def classify_headline(title: str) -> tuple[str, int, float] | None:
    """Renvoie (catégorie, direction, force) ou None. Les catégories négatives sont testées en premier."""
    text = title.lower()
    for category, (direction, strength, keywords) in CATEGORIES.items():
        if any(re.search(rf"\b{re.escape(k)}\b", text) for k in keywords):
            return category, direction, strength
    return None


class NewsDetector(Detector):
    name = "news"
    label = "News"
    timeframe = "15m"
    backtestable = False

    def __init__(self, window_minutes: int = 60):
        self.window = timedelta(minutes=window_minutes)

    def signals(self, md: MarketData) -> pd.DataFrame:
        return empty_signals(pd.DatetimeIndex([], tz="UTC"))

    def detect(self, md: MarketData) -> Opportunity | None:
        now = md.now or datetime.now(UTC)
        best = None
        for event in md.news:
            if md.base_asset not in event.symbols or not (now - self.window <= event.timestamp <= now):
                continue
            found = classify_headline(event.title)
            if found and (best is None or found[2] > best[1][2]):
                best = (event, found)
        if best is None:
            return None
        event, (category, direction, strength) = best
        return Opportunity(
            pair=md.pair,
            direction=Direction.LONG if direction > 0 else Direction.SHORT,
            strength=strength,
            reason=f"News ({LABELS[category]}) : {event.title}",
            invalidation="Démenti ou absence de réaction du prix dans l'heure",
            invalidation_price=None,
            detector=self.name,
            timeframe=self.timeframe,
            timestamp=event.timestamp,
        )
