import numpy as np
import pandas as pd
import pytest

from app.indicators import add_indicators
from app.regime import compute_regime, regime_for
from app.strategies.base import Direction
from app.strategies.levels import compute_levels, trend_filter_allows
from tests.helpers_market import frame_from_closes


def regime_of(closes, spread=0.002):
    return compute_regime(add_indicators(frame_from_closes(closes, "4h", spread=spread), "4h"))


def test_regime_bull_bear_range():
    rng = np.random.default_rng(1)
    bull = 100 * np.exp(np.cumsum(0.004 + rng.normal(0, 0.003, 400)))
    assert regime_of(bull).iloc[-1] == "BULL"
    bear = 100 * np.exp(np.cumsum(-0.004 + rng.normal(0, 0.003, 400)))
    assert regime_of(bear).iloc[-1] == "BEAR"
    flat = 100 + np.sin(np.arange(400) / 2)
    assert regime_of(flat).iloc[-1] == "RANGE"


def test_regime_panic_on_crash():
    rng = np.random.default_rng(2)
    closes = 100 * np.exp(np.cumsum(0.001 + rng.normal(0, 0.003, 400)))
    closes = np.concatenate([closes, closes[-1] * np.exp(np.linspace(-0.03, -0.18, 6))])
    assert regime_of(closes).iloc[-1] == "PANIC"


def test_regime_unknown_during_warmup():
    reg = regime_of(100 + np.arange(150, dtype=float))
    assert (reg.iloc[:150] == "UNKNOWN").all()


def test_regime_for_lower_timeframe_without_lookahead():
    idx4 = pd.date_range("2024-01-01", periods=2, freq="4h", tz="UTC")
    reg = pd.Series(["BULL", "PANIC"], index=idx4, name="regime")
    base = pd.DataFrame(index=pd.date_range("2024-01-01", periods=8, freq="1h", tz="UTC"))
    out = regime_for(base, "1h", reg)
    assert out.iloc[0] == "UNKNOWN"
    assert out.iloc[3] == "BULL"
    assert out.iloc[7] == "PANIC"


def test_levels_long():
    lv = compute_levels(100.0, 2.0)
    assert lv.stop == pytest.approx(97.0)  # 1,5 × ATR
    assert lv.target1 == pytest.approx(106.0)  # 2 × la distance du stop
    assert lv.trail_distance == pytest.approx(2.0)
    assert lv.target1_fraction == 0.5
    assert lv.risk_per_unit == pytest.approx(3.0)


def test_levels_short_and_errors():
    lv = compute_levels(100.0, 2.0, Direction.SHORT)
    assert lv.stop == pytest.approx(103.0) and lv.target1 == pytest.approx(94.0)
    with pytest.raises(ValueError):
        compute_levels(100.0, 0.0)
    with pytest.raises(ValueError):
        compute_levels(1.0, 1.0)  # stop négatif


def test_trend_filter():
    assert trend_filter_allows(Direction.LONG, 110, 100, 60)
    assert not trend_filter_allows(Direction.LONG, 90, 100, 85)
    assert trend_filter_allows(Direction.LONG, 90, 100, 86)
    assert not trend_filter_allows(Direction.LONG, 110, float("nan"), 99)
    assert trend_filter_allows(Direction.SHORT, 90, 100, 10)
