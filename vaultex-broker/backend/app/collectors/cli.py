"""Outils en ligne de commande pour les données.

    python -m app.collectors.cli backfill --days 730 --timeframes 1h
    python -m app.collectors.cli status
"""
import argparse
import logging

from app.collectors.candles import CandleCollector
from app.collectors.exchange import create_market_data_exchange
from app.config import get_settings
from app.db import candles_repo
from app.db.session import get_session_factory


def cmd_backfill(args: argparse.Namespace) -> None:
    settings = get_settings()
    collector = CandleCollector(create_market_data_exchange(settings), get_session_factory())
    pairs = args.pairs.split(",") if args.pairs else settings.pairs
    timeframes = args.timeframes.split(",") if args.timeframes else settings.timeframes
    for pair in pairs:
        for tf in timeframes:
            n = collector.backfill(pair, tf, args.days)
            print(f"{pair:<12} {tf:<4} {n:>7} bougies téléchargées")


def cmd_status(_: argparse.Namespace) -> None:
    settings = get_settings()
    exchange = settings.exchange_id
    print(f"{'Paire':<12} {'UT':<4} {'Bougies':>8}  {'Début':<25} {'Fin':<25} Trous")
    with get_session_factory()() as session:
        for pair in settings.pairs:
            for tf in settings.timeframes:
                df = candles_repo.load_candles(session, exchange, pair, tf)
                if df.empty:
                    print(f"{pair:<12} {tf:<4} {0:>8}")
                    continue
                gaps = candles_repo.find_gaps(df.index, tf)
                print(f"{pair:<12} {tf:<4} {len(df):>8}  {str(df.index[0]):<25} {str(df.index[-1]):<25} {len(gaps)}")


def main() -> None:
    logging.basicConfig(level=get_settings().log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(prog="vaultex-data")
    sub = parser.add_subparsers(dest="command", required=True)
    bf = sub.add_parser("backfill", help="Télécharge l'historique des bougies")
    bf.add_argument("--days", type=int, default=get_settings().backfill_days)
    bf.add_argument("--pairs", help="Ex. BTC/USDT,ETH/USDT (défaut : PAIRS)")
    bf.add_argument("--timeframes", help="Ex. 1h,4h (défaut : TIMEFRAMES)")
    bf.set_defaults(func=cmd_backfill)
    st = sub.add_parser("status", help="Résumé des données en base")
    st.set_defaults(func=cmd_status)
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
