import numpy as np
import pandas as pd
import pytest

from app.strategies.levels import compute_levels
from backtest.engine import CostModel, Trade, run_portfolio, simulate_long
from backtest.metrics import expectancy, max_drawdown, sharpe_ratio

NO_COST = CostModel(fee=0.0, slippage=0.0)


def arrays(rows):
    a = np.array(rows, dtype=float)
    return a[:, 0], a[:, 1], a[:, 2], a[:, 3]


def test_stop_hit():
    o, h, lo, c = arrays([[100, 101, 99, 100], [100, 100.5, 96, 97]])
    lv = compute_levels(100, 2)  # stop 97, objectif 106
    j, pnl, reason = simulate_long(o, h, lo, c, 0, lv, NO_COST)
    assert (j, reason) == (1, "stop") and pnl == pytest.approx(-3.0)


def test_gap_below_stop_fills_at_open():
    o, h, lo, c = arrays([[100, 101, 99, 100], [95, 96, 94, 95]])
    _, pnl, _ = simulate_long(o, h, lo, c, 0, compute_levels(100, 2), NO_COST)
    assert pnl == pytest.approx(-5.0)


def test_same_bar_stop_and_target_is_stop_first():
    o, h, lo, c = arrays([[100, 107, 96, 100]])
    _, pnl, reason = simulate_long(o, h, lo, c, 0, compute_levels(100, 2), NO_COST)
    assert reason == "stop" and pnl == pytest.approx(-3.0)


def test_target_then_trailing_stop():
    # Objectif 106 touché (50 %), plus haut 110 -> stop suiveur 108, touché ensuite
    o, h, lo, c = arrays([[100, 101, 99, 100], [101, 106.5, 100.5, 106], [106, 110, 105, 109], [109, 109, 107, 107.5]])
    j, pnl, reason = simulate_long(o, h, lo, c, 0, compute_levels(100, 2), NO_COST)
    assert reason == "stop suiveur" and j == 3
    assert pnl == pytest.approx(0.5 * 106 + 0.5 * 108 - 100)


def test_costs_are_applied():
    o, h, lo, c = arrays([[100, 101, 99, 100], [100, 100.5, 96, 97]])
    costs = CostModel(fee=0.001, slippage=0.0005)
    _, pnl, _ = simulate_long(o, h, lo, c, 0, compute_levels(100, 2), costs)
    assert pnl == pytest.approx(97 * 0.9995 * 0.999 - 100 * 1.001)


def test_max_bars_and_end_of_data():
    o, h, lo, c = arrays([[100, 101, 99.5, 100.5]] * 5)
    j, pnl, reason = simulate_long(o, h, lo, c, 0, compute_levels(100, 2), NO_COST, max_bars=3)
    assert (j, reason) == (2, "durée max") and pnl == pytest.approx(0.5)
    j, _, reason = simulate_long(o, h, lo, c, 0, compute_levels(100, 2), NO_COST)
    assert (j, reason) == (4, "fin des données")


def make_trade(entry_h, exit_h, pnl_unit=3.0, entry=100.0, stop=97.0, pair="BTC/USDT"):
    t0 = pd.Timestamp("2024-01-01", tz="UTC")
    return Trade("x", pair, "1h", t0 + pd.Timedelta(hours=entry_h - 1), t0 + pd.Timedelta(hours=entry_h),
                 t0 + pd.Timedelta(hours=exit_h), entry, stop, 106.0, "stop", 60.0, pnl_unit, exit_h - entry_h)


def test_portfolio_sizing_risk_one_percent():
    res = run_portfolio([make_trade(0, 5, pnl_unit=-3.0)], initial_equity=10_000, fee=0.0, risk_pct=0.01)
    t = res.trades[0]
    # Risque 1 % = 100 $ pour 3 $ de risque par unité -> 33,3 unités, perte exacte de 100 $
    assert t.quantity == pytest.approx(100 / 3)
    assert t.pnl == pytest.approx(-100.0)
    assert res.equity_curve.iloc[-1] == pytest.approx(9_900.0)


def test_portfolio_never_exceeds_cash_or_max_positions():
    # Stop très serré : la taille "1 % de risque" dépasserait le capital -> plafonnée par les liquidités
    trades = [make_trade(i, 100, pnl_unit=0.0, stop=99.9, pair=f"P{i}/USDT") for i in range(5)]
    res = run_portfolio(trades, initial_equity=10_000, fee=0.0, max_positions=3)
    assert len(res.trades) <= 3
    notional = sum(t.quantity * t.trade.entry_price for t in res.trades)
    assert notional <= 10_000 + 1e-6
    assert res.skipped == 5 - len(res.trades)


def test_portfolio_reuses_slots_after_exit():
    trades = [make_trade(0, 2), make_trade(1, 3), make_trade(2, 4), make_trade(3, 6), make_trade(5, 8)]
    res = run_portfolio(trades, initial_equity=10_000, fee=0.0, max_positions=1)
    assert [t.trade.entry_time.hour for t in res.trades] == [0, 2, 5]


def test_expectancy_formula():
    wr, avg_w, avg_l, e = expectancy(np.array([2.0, 2.0, -1.0, -1.0, -1.0]))
    assert (wr, avg_w, avg_l) == (0.4, 2.0, 1.0)
    assert e == pytest.approx(0.4 * 2 - 0.6 * 1)
    assert expectancy(np.array([]))[3] == 0


def test_drawdown_and_sharpe():
    curve = pd.Series([100, 120, 90, 130.0], index=pd.date_range("2024-01-01", periods=4, freq="D", tz="UTC"))
    assert max_drawdown(curve) == pytest.approx(0.25)
    assert sharpe_ratio(pd.Series([100.0, 100.0], index=curve.index[:2])) == 0
    rising = pd.Series(np.linspace(100, 200, 50) * (1 + 0.01 * np.sin(np.arange(50))),
                       index=pd.date_range("2024-01-01", periods=50, freq="D", tz="UTC"))
    assert sharpe_ratio(rising) > 1
