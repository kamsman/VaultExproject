"""Métriques de performance."""
from dataclasses import asdict, dataclass

import numpy as np
import pandas as pd

from backtest.engine import PortfolioResult


@dataclass
class Metrics:
    trades: int
    win_rate: float  # 0–1
    avg_win_r: float
    avg_loss_r: float  # positif
    expectancy_r: float  # (taux de réussite × gain moyen) − (taux d'échec × perte moyenne), en R
    expectancy_pct: float  # idem, en % du capital par trade
    profit_factor: float
    total_return: float
    max_drawdown: float  # positif, 0–1
    sharpe: float
    avg_hours_held: float
    skipped: int

    def to_dict(self) -> dict:
        return {k: (None if isinstance(v, float) and not np.isfinite(v) else v) for k, v in asdict(self).items()}


def expectancy(values: np.ndarray) -> tuple[float, float, float, float]:
    """Renvoie (taux de réussite, gain moyen, perte moyenne, espérance) selon la formule du cahier des charges."""
    if len(values) == 0:
        return 0.0, 0.0, 0.0, 0.0
    wins, losses = values[values > 0], values[values <= 0]
    win_rate = len(wins) / len(values)
    avg_win = wins.mean() if len(wins) else 0.0
    avg_loss = -losses.mean() if len(losses) else 0.0
    return win_rate, avg_win, avg_loss, win_rate * avg_win - (1 - win_rate) * avg_loss


def max_drawdown(curve: pd.Series) -> float:
    if curve.empty:
        return 0.0
    peak = curve.cummax()
    return float(((peak - curve) / peak).max())


def sharpe_ratio(curve: pd.Series, start: pd.Timestamp | None = None, end: pd.Timestamp | None = None) -> float:
    """Sharpe annualisé (365 j) sur les rendements quotidiens du capital réalisé. Taux sans risque = 0."""
    if len(curve) < 2:
        return 0.0
    curve = curve.groupby(level=0).last()
    daily = curve.resample("1D").last()
    if start is not None or end is not None:
        days = pd.date_range((start or daily.index[0]).floor("D"), (end or daily.index[-1]).floor("D"),
                             freq="1D", tz=daily.index.tz)
        daily = daily.reindex(days.union(daily.index))
    daily = daily.ffill().bfill()
    rets = daily.pct_change().dropna()
    if rets.std() == 0 or len(rets) < 2:
        return 0.0
    return float(rets.mean() / rets.std() * np.sqrt(365))


def compute_metrics(result: PortfolioResult, start=None, end=None) -> Metrics:
    trades = result.trades
    r = np.array([t.trade.r_multiple for t in trades], dtype=float)
    roe = np.array([t.return_on_equity for t in trades], dtype=float)
    win_rate, avg_win, avg_loss, exp_r = expectancy(r)
    _, _, _, exp_pct = expectancy(roe)
    gains = sum(t.pnl for t in trades if t.pnl > 0)
    losses = -sum(t.pnl for t in trades if t.pnl <= 0)
    curve = result.equity_curve
    hours = [(t.trade.exit_time - t.trade.entry_time).total_seconds() / 3600 for t in trades]
    return Metrics(
        trades=len(trades),
        win_rate=win_rate,
        avg_win_r=avg_win,
        avg_loss_r=avg_loss,
        expectancy_r=exp_r,
        expectancy_pct=exp_pct,
        profit_factor=(gains / losses) if losses > 0 else (float("inf") if gains > 0 else 0.0),
        total_return=(curve.iloc[-1] / result.initial_equity - 1) if len(curve) else 0.0,
        max_drawdown=max_drawdown(curve),
        sharpe=sharpe_ratio(curve, start, end),
        avg_hours_held=float(np.mean(hours)) if hours else 0.0,
        skipped=result.skipped,
    )


def split_expectancy(result: PortfolioResult, split_time: pd.Timestamp) -> tuple[tuple[int, float], tuple[int, float]]:
    """Espérance (en R) avant / après `split_time` : (nb, espérance) pour chaque période."""
    before = np.array([t.trade.r_multiple for t in result.trades if t.trade.entry_time < split_time])
    after = np.array([t.trade.r_multiple for t in result.trades if t.trade.entry_time >= split_time])
    return (len(before), expectancy(before)[3]), (len(after), expectancy(after)[3])
