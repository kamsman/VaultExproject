import json

import pandas as pd

from app.strategies.registry import enabled_detectors, load_status
from backtest.data import prepare, synthetic_market
from backtest.metrics import Metrics
from backtest.report import render_html
from backtest.run import write_outputs
from backtest.runner import decide, run_backtest, status_payload


def metrics(trades=100, exp=0.1):
    return Metrics(trades, 0.5, 1, 1, exp, 0.001, 1.2, 0.1, 0.1, 1.0, 10, 0)


def test_decide_rules():
    assert decide(metrics(10), (5, 0.2))[0] is False
    assert decide(metrics(exp=-0.01), (50, 0.2)) == (False, "Désactivée : espérance négative après frais (-0.010 R)")
    assert decide(metrics(), (5, 0.2))[0] is False
    assert decide(metrics(), (40, -0.05))[0] is False
    assert decide(metrics(), (40, 0.05))[0] is True


def test_end_to_end_synthetic(tmp_path):
    pairs = ["BTC/USDT", "SOL/USDT"]
    prepared = prepare(synthetic_market(pairs, days=200, seed=7))
    end = prepared["BTC/USDT"]["15m"].index[-1] + pd.Timedelta(minutes=15)
    start = end - pd.Timedelta(days=140)
    result = run_backtest(prepared, start, end, "synthetic")
    names = [s.name for s in result.strategies]
    assert len(names) == 7
    for s in result.strategies:
        if s.backtestable:
            assert s.metrics is not None
            for t in s.portfolio.trades:
                assert start <= t.trade.entry_time < end
                assert t.trade.stop < t.trade.entry_price < t.trade.target1
        else:
            assert not s.enabled and "paper" in s.verdict
    report = write_outputs(result, tmp_path)
    text = report.read_text(encoding="utf-8")
    assert "DONNÉES SYNTHÉTIQUES" in text and "risque de perte en capital" in text
    status = json.loads((tmp_path / "strategy_status.json").read_text())
    assert status["data_source"] == "synthetic"
    assert (tmp_path / "trades.csv").exists()
    # Un backtest synthétique n'active jamais rien
    assert not any(load_status(tmp_path / "strategy_status.json").values())


def test_report_flags_when_nothing_is_positive():
    prepared = prepare(synthetic_market(["BTC/USDT"], days=120, seed=3))
    end = prepared["BTC/USDT"]["15m"].index[-1]
    result = run_backtest(prepared, end - pd.Timedelta(days=60), end, "db")
    for s in result.strategies:
        s.enabled = False
    html = render_html(result)
    assert "Aucune stratégie n'a une espérance positive après frais" in html
    assert "Ajustements proposés" in html


def test_registry(tmp_path):
    path = tmp_path / "strategy_status.json"
    assert not any(load_status(path).values())  # pas de rapport : tout désactivé
    path.write_text(json.dumps({"data_source": "db", "strategies": {"momentum": {"enabled": True}}}))
    status = load_status(path)
    assert status["momentum"] is True and status["breakout"] is False
    assert [d.name for d in enabled_detectors(path)] == ["momentum"]


def test_status_payload_is_json_serialisable():
    prepared = prepare(synthetic_market(["BTC/USDT"], days=120, seed=4))
    end = prepared["BTC/USDT"]["15m"].index[-1]
    result = run_backtest(prepared, end - pd.Timedelta(days=60), end, "synthetic")
    json.dumps(status_payload(result))
