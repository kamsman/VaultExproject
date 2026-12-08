"""Indicateurs techniques (pandas/numpy). Voir docs/decisions.md D3 et D6.

Toutes les fonctions sont causales : la valeur à l'instant t n'utilise que les données <= t
(sauf `pivots`, dont le décalage de confirmation est explicite).
"""
import numpy as np
import pandas as pd


def rma(series: pd.Series, period: int) -> pd.Series:
    """Moyenne lissée de Wilder, amorcée par la moyenne simple des `period` premières valeurs valides."""
    values = series.to_numpy(dtype=float)
    out = np.full(values.shape, np.nan)
    valid = np.flatnonzero(~np.isnan(values))
    if len(valid) < period:
        return pd.Series(out, index=series.index)
    first = valid[0]
    seed_end = first + period  # exclu
    # Amorçage : moyenne des valeurs valides de la première fenêtre
    out[seed_end - 1] = np.nanmean(values[first:seed_end])
    alpha = 1.0 / period
    for i in range(seed_end, len(values)):
        v = values[i]
        out[i] = out[i - 1] if np.isnan(v) else out[i - 1] + alpha * (v - out[i - 1])
    return pd.Series(out, index=series.index)


def ema(series: pd.Series, period: int) -> pd.Series:
    """Moyenne mobile exponentielle (alpha = 2 / (period + 1))."""
    return series.ewm(span=period, adjust=False, min_periods=period).mean()


def rsi(close: pd.Series, period: int = 14) -> pd.Series:
    """RSI de Wilder (0–100)."""
    delta = close.diff()
    gain = rma(delta.clip(lower=0), period)
    loss = rma((-delta).clip(lower=0), period)
    with np.errstate(divide="ignore", invalid="ignore"):
        rs = gain / loss
        out = 100 - 100 / (1 + rs)
    # Aucune perte : RSI = 100 ; aucun mouvement : RSI = 50
    out = out.where(loss != 0, 100.0)
    out = out.where(~((gain == 0) & (loss == 0)), 50.0)
    return out.where(gain.notna())


def macd(close: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9) -> pd.DataFrame:
    line = ema(close, fast) - ema(close, slow)
    signal_line = line.ewm(span=signal, adjust=False, min_periods=signal).mean()
    return pd.DataFrame({"macd": line, "macd_signal": signal_line, "macd_hist": line - signal_line})


def bollinger(close: pd.Series, period: int = 20, num_std: float = 2.0) -> pd.DataFrame:
    mid = close.rolling(period).mean()
    std = close.rolling(period).std(ddof=0)
    upper, lower = mid + num_std * std, mid - num_std * std
    width = upper - lower
    with np.errstate(divide="ignore", invalid="ignore"):
        percent_b = (close - lower) / width.replace(0, np.nan)
        bandwidth = width / mid
    return pd.DataFrame(
        {"bb_mid": mid, "bb_upper": upper, "bb_lower": lower, "bb_bandwidth": bandwidth, "bb_percent_b": percent_b}
    )


def true_range(high: pd.Series, low: pd.Series, close: pd.Series) -> pd.Series:
    prev_close = close.shift(1)
    ranges = pd.concat([high - low, (high - prev_close).abs(), (low - prev_close).abs()], axis=1)
    return ranges.max(axis=1, skipna=True)


def atr(high: pd.Series, low: pd.Series, close: pd.Series, period: int = 14) -> pd.Series:
    return rma(true_range(high, low, close), period)


def adx(high: pd.Series, low: pd.Series, close: pd.Series, period: int = 14) -> pd.DataFrame:
    """ADX de Wilder avec +DI / -DI."""
    up = high.diff()
    down = -low.diff()
    plus_dm = pd.Series(np.where((up > down) & (up > 0), up, 0.0), index=high.index)
    minus_dm = pd.Series(np.where((down > up) & (down > 0), down, 0.0), index=high.index)
    # Première bougie : pas de mouvement directionnel défini
    plus_dm.iloc[0] = minus_dm.iloc[0] = np.nan
    tr = true_range(high, low, close)
    tr.iloc[0] = np.nan
    atr_ = rma(tr, period)
    with np.errstate(divide="ignore", invalid="ignore"):
        # Marché parfaitement plat (ATR = 0) : aucune direction
        plus_di = (100 * rma(plus_dm, period) / atr_).where(atr_ != 0, 0.0).where(atr_.notna())
        minus_di = (100 * rma(minus_dm, period) / atr_).where(atr_ != 0, 0.0).where(atr_.notna())
        di_sum = plus_di + minus_di
        dx = (100 * (plus_di - minus_di).abs() / di_sum).where(di_sum != 0, 0.0)
    dx = dx.where(plus_di.notna())
    return pd.DataFrame({"adx": rma(dx, period), "plus_di": plus_di, "minus_di": minus_di})


def relative_volume(volume: pd.Series, window: int) -> pd.Series:
    """Volume de la bougie / moyenne des `window` bougies précédentes (bougie courante exclue)."""
    baseline = volume.shift(1).rolling(window).mean()
    with np.errstate(divide="ignore", invalid="ignore"):
        return volume / baseline.replace(0, np.nan)


def pivots(high: pd.Series, low: pd.Series, left: int = 5, right: int = 5) -> pd.DataFrame:
    """Pivots hauts/bas. Un pivot sur la bougie i est un extremum strict sur [i-left, i+right].

    Colonnes renvoyées (alignées sur la bougie du pivot, donc NON causales) :
    `pivot_high`, `pivot_low` (prix ou NaN). Utiliser `nearest_levels` pour un usage causal.
    """
    window = left + right + 1
    roll_max = high.rolling(window, center=False).max().shift(-right)
    roll_min = low.rolling(window, center=False).min().shift(-right)
    # Extremum strict : unique sur la fenêtre, pour éviter les doublons sur les plateaux
    count_max = high.rolling(window).apply(lambda w: (w == w.max()).sum(), raw=True).shift(-right)
    count_min = low.rolling(window).apply(lambda w: (w == w.min()).sum(), raw=True).shift(-right)
    is_high = (high == roll_max) & (count_max == 1)
    is_low = (low == roll_min) & (count_min == 1)
    return pd.DataFrame({"pivot_high": high.where(is_high), "pivot_low": low.where(is_low)})


def nearest_levels(
    high: pd.Series,
    low: pd.Series,
    close: pd.Series,
    left: int = 5,
    right: int = 5,
    max_levels: int = 20,
) -> pd.DataFrame:
    """Résistance la plus proche au-dessus et support le plus proche en dessous du prix de clôture.

    Causal : un pivot de la bougie i n'est utilisé qu'à partir de la bougie i + right (confirmation).
    On garde les `max_levels` derniers pivots confirmés de chaque type.
    """
    piv = pivots(high, low, left, right)
    highs = piv["pivot_high"].to_numpy()
    lows = piv["pivot_low"].to_numpy()
    closes = close.to_numpy(dtype=float)
    n = len(closes)
    support = np.full(n, np.nan)
    resistance = np.full(n, np.nan)
    known_highs: list[float] = []
    known_lows: list[float] = []
    for t in range(n):
        confirmed = t - right
        if confirmed >= 0:
            if not np.isnan(highs[confirmed]):
                known_highs = (known_highs + [highs[confirmed]])[-max_levels:]
            if not np.isnan(lows[confirmed]):
                known_lows = (known_lows + [lows[confirmed]])[-max_levels:]
        price = closes[t]
        levels = known_highs + known_lows  # un ancien support cassé devient résistance, et inversement
        above = [lv for lv in levels if lv > price]
        below = [lv for lv in levels if lv < price]
        if above:
            resistance[t] = min(above)
        if below:
            support[t] = max(below)
    return pd.DataFrame({"nearest_support": support, "nearest_resistance": resistance}, index=close.index)
