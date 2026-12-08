"""Lance le backtest et écrit le rapport.

    python -m backtest.run --source db --years 3               # bougies réelles en base
    python -m backtest.run --source synthetic --years 2        # démonstration du moteur
"""
import argparse
import csv
import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pandas as pd

from app.config import get_settings
from backtest.data import load_from_db, prepare, synthetic_market
from backtest.engine import CostModel
from backtest.report import render_html
from backtest.runner import BacktestResult, run_backtest, status_payload


def write_outputs(result: BacktestResult, out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    report = out_dir / "backtest.html"
    report.write_text(render_html(result), encoding="utf-8")
    (out_dir / "strategy_status.json").write_text(
        json.dumps(status_payload(result), indent=2, ensure_ascii=False), encoding="utf-8")
    with (out_dir / "trades.csv").open("w", newline="", encoding="utf-8") as fh:
        writer = csv.writer(fh)
        writer.writerow(["detector", "pair", "entry_time", "exit_time", "entry", "stop", "target1", "exit_reason",
                         "r_multiple", "quantity", "pnl"])
        for s in result.strategies:
            for t in (s.portfolio.trades if s.portfolio else []):
                tr = t.trade
                writer.writerow([tr.detector, tr.pair, tr.entry_time.isoformat(), tr.exit_time.isoformat(),
                                 f"{tr.entry_price:.6f}", f"{tr.stop:.6f}", f"{tr.target1:.6f}", tr.exit_reason,
                                 f"{tr.r_multiple:.4f}", f"{t.quantity:.8f}", f"{t.pnl:.4f}"])
    return report


def main() -> None:
    parser = argparse.ArgumentParser(prog="vaultex-backtest")
    parser.add_argument("--source", choices=["db", "synthetic"], default="db")
    parser.add_argument("--years", type=float, default=2.0)
    parser.add_argument("--pairs", help="Ex. BTC/USDT,ETH/USDT (défaut : PAIRS)")
    parser.add_argument("--out", default="reports")
    parser.add_argument("--fee", type=float, default=0.001)
    parser.add_argument("--slippage", type=float, default=0.0005)
    args = parser.parse_args()
    logging.basicConfig(level="INFO", format="%(asctime)s %(levelname)s %(message)s")

    settings = get_settings()
    pairs = args.pairs.split(",") if args.pairs else list(settings.pairs)
    if "BTC/USDT" not in pairs:
        pairs.insert(0, "BTC/USDT")
    days = int(args.years * 365)

    if args.source == "db":
        from app.db.session import get_session_factory

        end = datetime.now(UTC)
        start = end - timedelta(days=days)
        with get_session_factory()() as session:
            raw = load_from_db(session, settings.exchange_id, pairs, start)
        missing = [p for p in pairs if p not in raw or "4h" not in raw[p]]
        if missing:
            raise SystemExit(f"Données manquantes pour {missing} : lancer d'abord le backfill (voir README).")
        first = min(frames["1h"].index[0] for frames in raw.values() if "1h" in frames)
        if first > pd.Timestamp(start):
            logging.warning("Historique disponible depuis %s seulement : la période effective est plus courte. "
                            "Pour %s an(s), télécharger au moins %d jours.", first.date(), args.years, days + 60)
    else:
        raw = synthetic_market(pairs, days=days + 60)
        end = raw["BTC/USDT"]["15m"].index[-1].to_pydatetime() + timedelta(minutes=15)
        start = end - timedelta(days=days)

    logging.info("Calcul des indicateurs…")
    prepared = prepare(raw)
    logging.info("Backtest des détecteurs…")
    result = run_backtest(prepared, pd.Timestamp(start), pd.Timestamp(end), args.source,
                          CostModel(args.fee, args.slippage))
    report = write_outputs(result, Path(args.out))
    if args.source != "db":
        print("⚠ DONNÉES SYNTHÉTIQUES : résultats de démonstration, aucune stratégie n'est réellement activée.\n")
    for s in result.strategies:
        print(f"{s.label:<22} {s.verdict}")
    if not result.any_positive:
        print("\n⚠ Aucune stratégie n'a une espérance positive après frais : voir les ajustements proposés dans le rapport.")
    print(f"\nRapport : {report.resolve()}")


if __name__ == "__main__":
    main()
