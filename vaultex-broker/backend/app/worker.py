"""Worker : backfill au démarrage puis synchronisation des bougies clôturées chaque minute."""
import json
import logging

import redis
from apscheduler.schedulers.blocking import BlockingScheduler

from app.collectors.candles import CandleCollector
from app.collectors.exchange import create_market_data_exchange
from app.config import Settings, get_settings
from app.db.session import get_session_factory

log = logging.getLogger("vaultex.worker")


def sync_all(collector: CandleCollector, settings: Settings, cache: redis.Redis | None) -> int:
    """Synchronise toutes les paires/UT. Une erreur sur une paire n'arrête pas les autres."""
    total = 0
    for pair in settings.pairs:
        for tf in settings.timeframes:
            try:
                total += collector.sync_latest(pair, tf, settings.backfill_days)
                last = collector.latest_close(pair, tf)
                if cache is not None and last is not None:
                    cache.set(
                        f"last_close:{collector.exchange_name}:{pair}:{tf}",
                        json.dumps({"open_time": last[0].isoformat(), "close": last[1]}),
                    )
            except Exception:  # noqa: BLE001 — on journalise et on continue
                log.exception("Synchronisation échouée pour %s %s", pair, tf)
    return total


def main() -> None:
    settings = get_settings()
    logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    log.info("Worker démarré (mode %s, testnet=%s)", settings.trading_mode, settings.exchange_testnet)
    collector = CandleCollector(create_market_data_exchange(settings), get_session_factory())
    cache = redis.Redis.from_url(settings.redis_url)

    # Premier passage : backfill complet si la base est vide
    log.info("Synchronisation initiale : %d bougies", sync_all(collector, settings, cache))

    scheduler = BlockingScheduler(timezone="UTC")
    scheduler.add_job(
        sync_all, "cron", second=5, args=[collector, settings, cache], max_instances=1, coalesce=True
    )
    scheduler.start()


if __name__ == "__main__":
    main()
