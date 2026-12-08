import numpy as np
import pandas as pd
import pytest

from app.indicators import add_indicators, core

# Exemple de référence publié pour le RSI de Wilder (StockCharts, « RSI calculation »).
# Le tableau publié arrondit les moyennes intermédiaires à 2 décimales : tolérance de 0,1 point.
RSI_CLOSES = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08,
              45.89, 46.03, 45.61, 46.28, 46.28, 46.00, 46.03, 46.41, 46.22, 45.64]
RSI_EXPECTED = {14: 70.53, 15: 66.32, 16: 66.55, 17: 69.41, 18: 66.36, 19: 57.97}


def ohlcv(close, spread=1.0, volume=None):
    close = pd.Series(close, dtype=float)
    idx = pd.date_range("2024-01-01", periods=len(close), freq="h", tz="UTC")
    df = pd.DataFrame({"open": close.shift(1).fillna(close.iloc[0]).values, "high": (close + spread).values,
                       "low": (close - spread).values, "close": close.values,
                       "volume": volume if volume is not None else np.full(len(close), 10.0)}, index=idx)
    return df


def random_walk(n=600, seed=1):
    rng = np.random.default_rng(seed)
    return 100 * np.exp(np.cumsum(rng.normal(0, 0.01, n)))


def test_rsi_matches_wilder_reference():
    out = core.rsi(pd.Series(RSI_CLOSES), 14)
    assert out.iloc[:14].isna().all()
    for i, expected in RSI_EXPECTED.items():
        assert out.iloc[i] == pytest.approx(expected, abs=0.1)
    # Valeur exacte : moyenne des gains 3,34 / 14, moyenne des pertes 1,40 / 14
    rs = (3.34 / 14) / (1.40 / 14)
    assert out.iloc[14] == pytest.approx(100 - 100 / (1 + rs), abs=1e-9)


def test_rsi_edge_cases():
    assert core.rsi(pd.Series(np.arange(1, 40, dtype=float))).iloc[-1] == 100
    assert core.rsi(pd.Series(np.arange(40, 1, -1, dtype=float))).iloc[-1] == pytest.approx(0)
    assert core.rsi(pd.Series(np.full(30, 5.0))).iloc[-1] == 50
    values = core.rsi(pd.Series(random_walk())).dropna()
    assert ((values >= 0) & (values <= 100)).all()


def test_rma_seed_and_recursion():
    s = pd.Series([1, 2, 3, 4, 5, 6], dtype=float)
    out = core.rma(s, 3)
    assert out.iloc[:2].isna().all()
    assert out.iloc[2] == 2.0
    assert out.iloc[3] == pytest.approx(2 + (4 - 2) / 3)


def test_ema():
    assert core.ema(pd.Series(np.full(50, 7.0)), 20).dropna().eq(7.0).all()
    s = pd.Series([1.0, 2.0, 3.0])
    out = core.ema(s, 2)  # alpha = 2/3
    assert np.isnan(out.iloc[0])
    assert out.iloc[2] == pytest.approx((1 + 2 / 3 * (2 - 1)) + 2 / 3 * (3 - (1 + 2 / 3)))


def test_macd_relationships():
    close = pd.Series(random_walk())
    m = core.macd(close)
    np.testing.assert_allclose(m["macd_hist"].dropna(), (m["macd"] - m["macd_signal"]).dropna())
    expected = close.ewm(span=12, adjust=False).mean() - close.ewm(span=26, adjust=False).mean()
    np.testing.assert_allclose(m["macd"].iloc[30:], expected.iloc[30:])
    # Tendance haussière régulière : MACD positif
    assert core.macd(pd.Series(np.linspace(100, 200, 100)))["macd"].iloc[-1] > 0


def test_bollinger():
    flat = core.bollinger(pd.Series(np.full(30, 10.0)))
    assert flat["bb_upper"].iloc[-1] == flat["bb_lower"].iloc[-1] == 10.0
    close = pd.Series(random_walk())
    bb = core.bollinger(close)
    window = close.iloc[-20:]
    assert bb["bb_mid"].iloc[-1] == pytest.approx(window.mean())
    assert bb["bb_upper"].iloc[-1] == pytest.approx(window.mean() + 2 * window.std(ddof=0))
    pb = bb["bb_percent_b"].iloc[-1]
    assert pb == pytest.approx((close.iloc[-1] - bb["bb_lower"].iloc[-1]) /
                               (bb["bb_upper"].iloc[-1] - bb["bb_lower"].iloc[-1]))


def test_true_range_and_atr():
    df = pd.DataFrame({"high": [10, 12, 11.0], "low": [9, 10, 8.0], "close": [9.5, 11, 9.0]})
    tr = core.true_range(df.high, df.low, df.close)
    assert list(tr) == [1.0, 2.5, 3.0]  # gap pris en compte (|12 - 9.5| = 2.5)
    df = ohlcv(np.full(40, 100.0), spread=2.0)  # range constant de 4
    assert core.atr(df.high, df.low, df.close).iloc[-1] == pytest.approx(4.0)


def test_adx_trend_vs_range():
    up = ohlcv(np.linspace(100, 200, 120), spread=0.5)
    a = core.adx(up.high, up.low, up.close)
    assert a["adx"].iloc[-1] > 25
    assert a["plus_di"].iloc[-1] > a["minus_di"].iloc[-1]
    flat = ohlcv(100 + np.tile([0.0, 1.0], 60), spread=0.5)
    assert core.adx(flat.high, flat.low, flat.close)["adx"].iloc[-1] < 20
    values = core.adx(*[ohlcv(random_walk())[c] for c in ("high", "low", "close")])["adx"].dropna()
    assert ((values >= 0) & (values <= 100)).all()


def test_adx_perfectly_flat_market_does_not_crash():
    flat = ohlcv(np.full(60, 100.0), spread=0.0)
    out = core.adx(flat.high, flat.low, flat.close)
    assert out["adx"].iloc[-1] == 0


def test_relative_volume_excludes_current_bar():
    vol = pd.Series([10.0] * 96 + [30.0])
    rv = core.relative_volume(vol, 96)
    assert rv.iloc[-1] == pytest.approx(3.0)
    assert rv.iloc[:96].isna().all()


def test_pivots_detects_extrema():
    high = pd.Series([1, 2, 3, 2, 1, 2, 5, 2, 1, 1, 1.0])
    low = high - 0.5
    p = core.pivots(high, low, left=2, right=2)
    assert p["pivot_high"].dropna().to_dict() == {2: 3.0, 6: 5.0}
    assert p["pivot_low"].dropna().to_dict() == {4: 0.5, 8: 0.5}  # plateau : première bougie


def test_nearest_levels_are_causal():
    close = pd.Series(random_walk(300, seed=3))
    df = ohlcv(close)
    full = core.nearest_levels(df.high, df.low, df.close)
    # Les valeurs à t ne changent pas si on retire les données futures
    for t in (50, 150, 299):
        partial = core.nearest_levels(df.high[: t + 1], df.low[: t + 1], df.close[: t + 1])
        pd.testing.assert_series_equal(partial.iloc[-1], full.iloc[t], check_names=False)
    valid = full.dropna()
    assert (valid["nearest_support"] < df.close.loc[valid.index]).all()
    assert (valid["nearest_resistance"] > df.close.loc[valid.index]).all()


def test_nearest_levels_waits_for_confirmation():
    high = pd.Series([1, 2, 3, 2, 1, 1, 1, 1.0])
    low = high - 0.5
    close = pd.Series([1.0] * 8)
    lv = core.nearest_levels(high, low, close, left=2, right=2)
    assert np.isnan(lv["nearest_resistance"].iloc[3])  # pivot de l'indice 2 pas encore confirmé
    assert lv["nearest_resistance"].iloc[4] == 3.0


def test_add_indicators_columns_and_no_lookahead():
    df = ohlcv(random_walk(500), volume=np.random.default_rng(0).uniform(5, 15, 500))
    out = add_indicators(df, "15m")
    expected = {"rsi_14", "macd", "macd_signal", "macd_hist", "ema_20", "ema_50", "ema_200", "bb_mid", "bb_upper",
                "bb_lower", "bb_bandwidth", "bb_percent_b", "atr_14", "adx", "plus_di", "minus_di", "rel_volume",
                "nearest_support", "nearest_resistance"}
    assert expected <= set(out.columns)
    assert out.iloc[-1][sorted(expected)].notna().all()
    truncated = add_indicators(df.iloc[:400], "15m")
    pd.testing.assert_series_equal(truncated.iloc[-1], out.iloc[399], check_names=False)
    assert "rsi_14" not in df.columns  # pas de modification en place


def test_add_indicators_requires_ohlcv():
    with pytest.raises(ValueError, match="volume"):
        add_indicators(pd.DataFrame({"open": [1], "high": [1], "low": [1], "close": [1]}), "1h")
