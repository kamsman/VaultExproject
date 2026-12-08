"""Backtest de chaque détecteur seul et décision d'activation."""
from dataclasses import dataclass, field

import pandas as pd

from app.regime import compute_regime
from app.strategies.base import Detector, MarketData
from app.strategies.registry import all_detectors
from backtest.engine import CostModel, PortfolioResult, Trade, generate_trades, run_portfolio
from backtest.metrics import Metrics, compute_metrics, split_expectancy

MIN_TRADES = 30
OOS_FRACTION = 0.3  # les 30 % les plus récents de la période servent de contrôle hors échantillon
MIN_OOS_TRADES = 10


@dataclass
class StrategyReport:
    name: str
    label: str
    timeframe: str
    backtestable: bool
    metrics: Metrics | None = None
    in_sample: tuple[int, float] = (0, 0.0)
    out_of_sample: tuple[int, float] = (0, 0.0)
    per_pair: dict[str, Metrics] = field(default_factory=dict)
    portfolio: PortfolioResult | None = None
    enabled: bool = False
    verdict: str = ""


@dataclass
class BacktestResult:
    start: pd.Timestamp
    end: pd.Timestamp
    split: pd.Timestamp
    pairs: list[str]
    data_source: str
    costs: CostModel
    strategies: list[StrategyReport]
    buy_and_hold: dict[str, tuple[float, float]]  # paire -> (rendement, drawdown max)
    regime_share: dict[str, float]

    @property
    def any_positive(self) -> bool:
        return any(s.enabled for s in self.strategies)


def decide(metrics: Metrics, oos: tuple[int, float]) -> tuple[bool, str]:
    if metrics.trades < MIN_TRADES:
        return False, f"Désactivée : seulement {metrics.trades} trades (minimum {MIN_TRADES})"
    if metrics.expectancy_r <= 0:
        return False, f"Désactivée : espérance négative après frais ({metrics.expectancy_r:+.3f} R)"
    if oos[0] < MIN_OOS_TRADES:
        return False, f"Désactivée : pas assez de trades hors échantillon ({oos[0]})"
    if oos[1] <= 0:
        return False, f"Désactivée : espérance négative hors échantillon ({oos[1]:+.3f} R)"
    return True, f"Active : espérance {metrics.expectancy_r:+.3f} R, confirmée hors échantillon ({oos[1]:+.3f} R)"


def run_backtest(
    prepared: dict[str, dict[str, pd.DataFrame]],
    start: pd.Timestamp,
    end: pd.Timestamp,
    data_source: str,
    costs: CostModel = CostModel(),
    detectors: list[Detector] | None = None,
    initial_equity: float = 10_000.0,
    max_bars: int | None = None,
) -> BacktestResult:
    """`prepared` : {paire: {UT: DataFrame avec indicateurs}}. BTC/USDT est requis (régime, force relative)."""
    if "BTC/USDT" not in prepared:
        raise ValueError("BTC/USDT est requis pour le régime de marché")
    btc = prepared["BTC/USDT"]
    regime_4h = compute_regime(btc["4h"])
    split = start + (end - start) * (1 - OOS_FRACTION)
    pairs = list(prepared)
    reports: list[StrategyReport] = []

    for det in detectors or all_detectors():
        rep = StrategyReport(det.name, det.label, det.timeframe, det.backtestable)
        if not det.backtestable:
            rep.verdict = "Désactivée : pas d'historique pour la backtester (à valider en paper)"
            reports.append(rep)
            continue
        all_trades: list[Trade] = []
        for pair, frames in prepared.items():
            if det.timeframe not in frames:
                continue
            md = MarketData(pair=pair, frames=frames, btc_frames=btc)
            pair_trades = [t for t in generate_trades(det, md, regime_4h, costs, start=start, max_bars=max_bars)
                           if t.entry_time < end]
            all_trades.extend(pair_trades)
            rep.per_pair[pair] = compute_metrics(run_portfolio(pair_trades, initial_equity, fee=costs.fee),
                                                 start, end)
        rep.portfolio = run_portfolio(all_trades, initial_equity, fee=costs.fee)
        rep.metrics = compute_metrics(rep.portfolio, start, end)
        rep.in_sample, rep.out_of_sample = split_expectancy(rep.portfolio, split)
        rep.enabled, rep.verdict = decide(rep.metrics, rep.out_of_sample)
        reports.append(rep)

    bh = {}
    for pair, frames in prepared.items():
        closes = frames["1h"]["close"].loc[start:end] if "1h" in frames else pd.Series(dtype=float)
        if len(closes) > 1:
            peak = closes.cummax()
            bh[pair] = (closes.iloc[-1] / closes.iloc[0] - 1, float(((peak - closes) / peak).max()))
    window = regime_4h.loc[start:end]
    share = window.value_counts(normalize=True).to_dict() if len(window) else {}
    return BacktestResult(start, end, split, pairs, data_source, costs, reports, bh, share)


def status_payload(result: BacktestResult) -> dict:
    """Contenu de `strategy_status.json` (lu par app.strategies.registry)."""
    return {
        "generated_for": {"start": result.start.isoformat(), "end": result.end.isoformat()},
        "data_source": result.data_source,
        "costs": {"fee": result.costs.fee, "slippage": result.costs.slippage},
        "strategies": {
            s.name: {
                "enabled": s.enabled,
                "verdict": s.verdict,
                "metrics": s.metrics.to_dict() if s.metrics else None,
                "out_of_sample": {"trades": s.out_of_sample[0], "expectancy_r": s.out_of_sample[1]},
            }
            for s in result.strategies
        },
    }
