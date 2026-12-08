"""Interface commune des détecteurs d'opportunités.

Chaque détecteur expose :
- `signals(md)` : calcul vectorisé sur tout l'historique (une ligne par bougie, causal) — utilisé par le backtest ;
- `detect(md)` : l'opportunité sur la dernière bougie clôturée — utilisé en temps réel.
`detect` s'appuie sur `signals` : le backtest et le temps réel suivent exactement la même logique.
"""
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from enum import StrEnum

import numpy as np
import pandas as pd

from app.config import timeframe_ms


class Direction(StrEnum):
    LONG = "LONG"
    SHORT = "SHORT"


class Regime(StrEnum):
    BULL = "BULL"
    BEAR = "BEAR"
    RANGE = "RANGE"
    PANIC = "PANIC"
    UNKNOWN = "UNKNOWN"  # historique insuffisant : aucun signal


TRADABLE_REGIMES = frozenset({Regime.BULL, Regime.BEAR, Regime.RANGE})


@dataclass(frozen=True)
class Opportunity:
    pair: str
    direction: Direction
    strength: float  # 0–100
    reason: str  # texte en français
    invalidation: str  # condition lisible
    invalidation_price: float | None
    detector: str
    timeframe: str
    timestamp: datetime | None = None


@dataclass
class NewsEvent:
    timestamp: datetime
    title: str
    symbols: tuple[str, ...]  # ex. ("SOL",)
    source: str = ""


@dataclass
class MarketData:
    """Données disponibles pour une paire. Les DataFrames contiennent OHLCV + indicateurs (`add_indicators`)."""

    pair: str
    frames: dict[str, pd.DataFrame]
    btc_frames: dict[str, pd.DataFrame] = field(default_factory=dict)
    order_book: dict | None = None  # {"bids": [[prix, qté], ...], "asks": [...]}
    news: list[NewsEvent] = field(default_factory=list)
    now: datetime | None = None

    @property
    def base_asset(self) -> str:
        return self.pair.split("/")[0]


SIGNAL_COLUMNS = ["direction", "strength", "invalidation_price", "reason", "invalidation"]


def empty_signals(index: pd.Index) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "direction": np.zeros(len(index), dtype=int),
            "strength": np.zeros(len(index)),
            "invalidation_price": np.full(len(index), np.nan),
            "reason": [""] * len(index),
            "invalidation": [""] * len(index),
        },
        index=index,
    )


def fresh(condition: pd.Series) -> pd.Series:
    """Vrai uniquement sur la première bougie où la condition devient vraie (évite un signal à chaque bougie)."""
    cond = condition.fillna(False).astype(bool)
    return cond & ~cond.shift(1, fill_value=False)


def align_higher_timeframe(base: pd.DataFrame, base_tf: str, higher: pd.DataFrame, higher_tf: str) -> pd.DataFrame:
    """Aligne une UT supérieure sur l'UT de base, sans regard vers le futur.

    Une bougie supérieure ouverte à h n'est connue qu'à sa clôture (h + durée). La décision sur une bougie de base
    ouverte à t est prise à sa clôture (t + durée de base). On utilise donc la dernière bougie supérieure telle que
    h + durée_sup <= t + durée_base.
    """
    shift = pd.Timedelta(milliseconds=timeframe_ms(higher_tf) - timeframe_ms(base_tf))
    shifted = higher.copy()
    shifted.index = shifted.index + shift
    left = pd.DataFrame(index=base.index).reset_index(names="t")
    right = shifted.reset_index(names="t")
    merged = pd.merge_asof(left.sort_values("t"), right.sort_values("t"), on="t", direction="backward")
    return merged.set_index("t").reindex(base.index)


class Detector(ABC):
    name: str = ""
    label: str = ""  # nom affiché en français
    timeframe: str = "1h"
    allowed_regimes: frozenset[Regime] = TRADABLE_REGIMES
    backtestable: bool = True

    @abstractmethod
    def signals(self, md: MarketData) -> pd.DataFrame:
        """Colonnes SIGNAL_COLUMNS, index = bougies de `self.timeframe`. direction : +1 achat, -1 vente, 0 rien."""

    def detect(self, md: MarketData) -> Opportunity | None:
        sig = self.signals(md)
        if sig.empty:
            return None
        last = sig.iloc[-1]
        if last["direction"] == 0:
            return None
        return Opportunity(
            pair=md.pair,
            direction=Direction.LONG if last["direction"] > 0 else Direction.SHORT,
            strength=float(np.clip(last["strength"], 0, 100)),
            reason=str(last["reason"]),
            invalidation=str(last["invalidation"]),
            invalidation_price=None if pd.isna(last["invalidation_price"]) else float(last["invalidation_price"]),
            detector=self.name,
            timeframe=self.timeframe,
            timestamp=sig.index[-1].to_pydatetime(),
        )

    def frame(self, md: MarketData) -> pd.DataFrame:
        if self.timeframe not in md.frames:
            raise KeyError(f"{self.name} : unité de temps {self.timeframe} absente pour {md.pair}")
        return md.frames[self.timeframe]


def fmt_price(value: float) -> str:
    """Format français : 3 482,10 ; 0,1642."""
    decimals = 2 if abs(value) >= 100 else 4 if abs(value) >= 1 else 6
    text = f"{value:,.{decimals}f}".replace(",", " ").replace(".", ",")
    return text
