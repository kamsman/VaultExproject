"""Niveaux d'un signal : stop, objectif 1, stop suiveur, et filtre de tendance 4 h."""
from dataclasses import dataclass

from app.strategies.base import Direction

STOP_ATR_MULT = 1.5
TARGET_R_MULT = 2.0
TRAIL_ATR_MULT = 1.0
TARGET1_FRACTION = 0.5
TREND_FILTER_OVERRIDE_SCORE = 85.0


@dataclass(frozen=True)
class TradeLevels:
    direction: Direction
    entry: float
    stop: float
    target1: float
    target1_fraction: float
    trail_distance: float

    @property
    def risk_per_unit(self) -> float:
        return abs(self.entry - self.stop)


def compute_levels(
    entry: float,
    atr: float,
    direction: Direction = Direction.LONG,
    stop_mult: float = STOP_ATR_MULT,
    target_r: float = TARGET_R_MULT,
    trail_mult: float = TRAIL_ATR_MULT,
) -> TradeLevels:
    """Stop à 1,5 × ATR, objectif 1 à 2 × la distance du stop (50 %), puis stop suiveur à 1 × ATR."""
    if entry <= 0 or atr <= 0:
        raise ValueError("Entrée et ATR doivent être positifs")
    sign = 1 if direction == Direction.LONG else -1
    stop_distance = stop_mult * atr
    stop = entry - sign * stop_distance
    if stop <= 0:
        raise ValueError("Stop négatif : volatilité trop forte pour ce prix")
    return TradeLevels(
        direction=direction,
        entry=entry,
        stop=stop,
        target1=entry + sign * target_r * stop_distance,
        target1_fraction=TARGET1_FRACTION,
        trail_distance=trail_mult * atr,
    )


def trend_filter_allows(direction: Direction, close_4h: float, ema200_4h: float, score: float) -> bool:
    """Pas d'achat sous l'EMA 200 en 4 h, sauf score > 85. Sans EMA 200 connue : refus (prudence)."""
    if direction != Direction.LONG:
        return True
    if ema200_4h != ema200_4h:  # NaN
        return False
    return close_4h >= ema200_4h or score > TREND_FILTER_OVERRIDE_SCORE
