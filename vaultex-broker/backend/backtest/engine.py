"""Moteur de backtest : génération des trades par détecteur, puis simulation de portefeuille.

Hypothèses (prudentes) :
- signal à la clôture de la bougie t, entrée au marché à l'ouverture de t+1 (slippage défavorable) ;
- stop et objectif vérifiés sur les plus hauts/bas ; si les deux sont touchés dans la même bougie, le stop d'abord ;
- gap sous le stop : sortie au prix d'ouverture ;
- objectif 1 = ordre limite (pas de slippage, frais oui) ; stops = ordres au marché (slippage) ;
- spot uniquement : seuls les signaux d'ACHAT sont tradés (pas de vente à découvert, voir decisions.md D8) ;
- risque 1 % du capital par trade, 3 positions max, pas de levier (notionnel <= liquidités disponibles).
"""
from dataclasses import dataclass, field

import numpy as np
import pandas as pd

from app.regime import regime_for
from app.strategies.base import Detector, Direction, MarketData, align_higher_timeframe
from app.strategies.levels import TREND_FILTER_OVERRIDE_SCORE, TradeLevels, compute_levels


@dataclass(frozen=True)
class CostModel:
    fee: float = 0.001  # 0,1 % par exécution
    slippage: float = 0.0005  # 0,05 % sur les ordres au marché


@dataclass
class Trade:
    detector: str
    pair: str
    timeframe: str
    signal_time: pd.Timestamp
    entry_time: pd.Timestamp
    exit_time: pd.Timestamp
    entry_price: float
    stop: float
    target1: float
    exit_reason: str
    strength: float
    pnl_per_unit: float  # net de frais, pour 1 unité achetée
    bars_held: int

    @property
    def risk_per_unit(self) -> float:
        return self.entry_price - self.stop

    @property
    def r_multiple(self) -> float:
        return self.pnl_per_unit / self.risk_per_unit


def simulate_long(
    o: np.ndarray, h: np.ndarray, lo: np.ndarray, c: np.ndarray, entry_idx: int, levels: TradeLevels,
    costs: CostModel, max_bars: int | None = None,
) -> tuple[int, float, str]:
    """Simule une position acheteuse ouverte à l'ouverture de `entry_idx`. Renvoie (indice de sortie, pnl/unité, motif)."""
    entry = levels.entry
    stop = levels.stop
    remaining = 1.0
    proceeds = 0.0
    target_hit = False
    highest = entry
    reason = "fin des données"
    last = len(c) - 1
    j = entry_idx
    while j <= last:
        # 1. Stop (prioritaire, prudence)
        if lo[j] <= stop:
            fill = min(o[j], stop) * (1 - costs.slippage)
            proceeds += remaining * fill * (1 - costs.fee)
            remaining = 0.0
            reason = "stop suiveur" if target_hit else "stop"
            break
        # 2. Objectif 1 : vente partielle, puis stop suiveur sur le reste
        if not target_hit and h[j] >= levels.target1:
            fill = max(o[j], levels.target1)
            part = levels.target1_fraction
            proceeds += part * fill * (1 - costs.fee)
            remaining -= part
            target_hit = True
            highest = h[j]
            stop = max(stop, highest - levels.trail_distance)
        elif target_hit:
            if h[j] > highest:
                highest = h[j]
                stop = max(stop, highest - levels.trail_distance)
        # 3. Durée maximale
        if max_bars is not None and j - entry_idx + 1 >= max_bars:
            proceeds += remaining * c[j] * (1 - costs.slippage) * (1 - costs.fee)
            remaining = 0.0
            reason = "durée max"
            break
        j += 1
    if remaining > 0:  # position encore ouverte à la fin des données : clôturée au dernier prix
        j = last
        proceeds += remaining * c[last] * (1 - costs.slippage) * (1 - costs.fee)
    pnl = proceeds - entry * (1 + costs.fee)
    return j, pnl, reason


def generate_trades(
    detector: Detector,
    md: MarketData,
    regime_4h: pd.Series,
    costs: CostModel = CostModel(),
    start: pd.Timestamp | None = None,
    max_bars: int | None = None,
    use_trend_filter: bool = True,
) -> list[Trade]:
    """Trades d'un détecteur seul sur une paire (une position à la fois)."""
    df = detector.frame(md)
    sig = detector.signals(md)
    regimes = regime_for(df, detector.timeframe, regime_4h).to_numpy()
    allowed = {r.value for r in detector.allowed_regimes}
    if use_trend_filter and "4h" in md.frames:
        h4 = align_higher_timeframe(df, detector.timeframe, md.frames["4h"][["close", "ema_200"]], "4h")
        above = (h4["close"] >= h4["ema_200"]).to_numpy()
        ema_known = h4["ema_200"].notna().to_numpy()
    else:
        above = np.ones(len(df), dtype=bool)
        ema_known = np.ones(len(df), dtype=bool)

    o, h, lo, c = (df[col].to_numpy(dtype=float) for col in ("open", "high", "low", "close"))
    atr = df["atr_14"].to_numpy(dtype=float)
    direction = sig["direction"].to_numpy()
    strength = sig["strength"].to_numpy(dtype=float)
    index = df.index
    first = 0 if start is None else int(index.searchsorted(start))

    trades: list[Trade] = []
    i = first
    n = len(df)
    while i < n - 1:
        if direction[i] <= 0 or regimes[i] not in allowed or not np.isfinite(atr[i]) or atr[i] <= 0:
            i += 1
            continue
        if not ema_known[i] or (not above[i] and strength[i] <= TREND_FILTER_OVERRIDE_SCORE):
            i += 1
            continue
        entry = o[i + 1] * (1 + costs.slippage)
        try:
            levels = compute_levels(entry, atr[i], Direction.LONG)
        except ValueError:
            i += 1
            continue
        exit_idx, pnl, reason = simulate_long(o, h, lo, c, i + 1, levels, costs, max_bars)
        trades.append(Trade(
            detector=detector.name, pair=md.pair, timeframe=detector.timeframe, signal_time=index[i],
            entry_time=index[i + 1], exit_time=index[exit_idx], entry_price=entry, stop=levels.stop,
            target1=levels.target1, exit_reason=reason, strength=float(strength[i]), pnl_per_unit=pnl,
            bars_held=exit_idx - i,
        ))
        i = exit_idx + 1  # pas de nouvelle entrée tant que la position est ouverte
    return trades


@dataclass
class PortfolioTrade:
    trade: Trade
    quantity: float
    equity_before: float
    pnl: float

    @property
    def return_on_equity(self) -> float:
        return self.pnl / self.equity_before


@dataclass
class PortfolioResult:
    initial_equity: float
    trades: list[PortfolioTrade] = field(default_factory=list)
    skipped: int = 0
    equity_curve: pd.Series = field(default_factory=lambda: pd.Series(dtype=float))


def run_portfolio(
    trades: list[Trade],
    initial_equity: float = 10_000.0,
    risk_pct: float = 0.01,
    max_positions: int = 3,
    min_notional: float = 10.0,
    fee: float = CostModel().fee,
) -> PortfolioResult:
    """Capital partagé entre paires : taille = risque / distance du stop, limitée par les liquidités disponibles."""
    result = PortfolioResult(initial_equity=initial_equity)
    equity = initial_equity
    open_positions: list[tuple[pd.Timestamp, PortfolioTrade, float]] = []  # (sortie, trade, notionnel)
    curve_times: list[pd.Timestamp] = []
    curve_values: list[float] = []
    if trades:
        curve_times.append(min(t.entry_time for t in trades))
        curve_values.append(equity)

    def close_until(time: pd.Timestamp | None) -> None:
        nonlocal equity
        open_positions.sort(key=lambda x: x[0])
        while open_positions and (time is None or open_positions[0][0] <= time):
            exit_time, ptrade, _ = open_positions.pop(0)
            equity += ptrade.pnl
            curve_times.append(exit_time)
            curve_values.append(equity)

    for trade in sorted(trades, key=lambda t: (t.entry_time, -t.strength)):
        close_until(trade.entry_time)
        if len(open_positions) >= max_positions:
            result.skipped += 1
            continue
        free_cash = equity - sum(notional for _, _, notional in open_positions)
        unit_cost = trade.entry_price * (1 + fee)
        qty = min(equity * risk_pct / trade.risk_per_unit, free_cash / unit_cost)
        if qty <= 0 or qty * trade.entry_price < min_notional:
            result.skipped += 1
            continue
        ptrade = PortfolioTrade(trade=trade, quantity=qty, equity_before=equity, pnl=qty * trade.pnl_per_unit)
        result.trades.append(ptrade)
        open_positions.append((trade.exit_time, ptrade, qty * unit_cost))
    close_until(None)
    result.equity_curve = pd.Series(curve_values, index=pd.DatetimeIndex(curve_times), dtype=float)
    return result
