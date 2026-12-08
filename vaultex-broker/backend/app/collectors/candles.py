"""Collecteur de bougies : historique paginé + synchronisation incrémentale.

Seules les bougies clôturées sont enregistrées (une bougie en cours fausserait les indicateurs).
"""
import logging
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime

import ccxt
from sqlalchemy.orm import Session, sessionmaker

from app.config import timeframe_ms
from app.db import candles_repo

log = logging.getLogger(__name__)


def _now_ms() -> int:
    return int(time.time() * 1000)


@dataclass
class CandleCollector:
    exchange: ccxt.Exchange
    session_factory: sessionmaker[Session]
    page_limit: int = 1000
    max_retries: int = 5
    retry_base_delay: float = 1.0
    clock_ms: Callable[[], int] = field(default=lambda: _now_ms())
    sleep: Callable[[float], None] = time.sleep
    exchange_name: str = field(init=False)

    def __post_init__(self) -> None:
        self.exchange_name = self.exchange.id

    # --- Accès exchange -------------------------------------------------

    def _fetch_page(self, symbol: str, timeframe: str, since: int) -> list[list]:
        """Une page de bougies, avec reprise exponentielle sur les erreurs réseau."""
        for attempt in range(self.max_retries):
            try:
                return self.exchange.fetch_ohlcv(symbol, timeframe, since=since, limit=self.page_limit)
            except (ccxt.NetworkError, ccxt.RateLimitExceeded) as exc:
                delay = self.retry_base_delay * 2**attempt
                log.warning("fetch_ohlcv %s %s échoue (%s), nouvel essai dans %.1fs", symbol, timeframe, exc, delay)
                self.sleep(delay)
        raise RuntimeError(f"Échec de fetch_ohlcv {symbol} {timeframe} après {self.max_retries} essais")

    def fetch_closed(self, symbol: str, timeframe: str, since_ms: int, until_ms: int | None = None) -> list[list]:
        """Récupère toutes les bougies clôturées entre since_ms et until_ms (pagination)."""
        step = timeframe_ms(timeframe)
        now = self.clock_ms()
        until = min(until_ms or now, now)
        result: list[list] = []
        cursor = since_ms
        while cursor < until:
            page = self._fetch_page(symbol, timeframe, cursor)
            if not page:
                break
            for candle in page:
                # Fermée si open_time + durée <= maintenant ; et dans la fenêtre demandée
                if candle[0] >= cursor and candle[0] < until and candle[0] + step <= now:
                    result.append(candle)
            next_cursor = page[-1][0] + step
            if next_cursor <= cursor:  # garde-fou contre une boucle infinie
                break
            cursor = next_cursor
            if len(page) < self.page_limit and cursor >= now - step:
                break
        # Dédoublonnage par horodatage (sécurité si l'exchange renvoie des recouvrements)
        return list({c[0]: c for c in result}.values())

    # --- Stockage -------------------------------------------------------

    def _store(self, symbol: str, timeframe: str, ohlcv: list[list]) -> int:
        rows = candles_repo.ohlcv_to_rows(self.exchange_name, symbol, timeframe, ohlcv)
        with self.session_factory() as session:
            return candles_repo.upsert_candles(session, rows)

    def backfill(self, symbol: str, timeframe: str, days: int) -> int:
        """Télécharge `days` jours d'historique (idempotent)."""
        since = self.clock_ms() - days * 86_400_000
        candles = self.fetch_closed(symbol, timeframe, since)
        stored = self._store(symbol, timeframe, candles)
        log.info("Backfill %s %s : %d bougies", symbol, timeframe, stored)
        return stored

    def sync_latest(self, symbol: str, timeframe: str, default_days: int) -> int:
        """Ajoute les bougies clôturées depuis la dernière en base (ou backfill si la base est vide)."""
        with self.session_factory() as session:
            last = candles_repo.last_open_time(session, self.exchange_name, symbol, timeframe)
        if last is None:
            return self.backfill(symbol, timeframe, default_days)
        since = int(last.timestamp() * 1000) + timeframe_ms(timeframe)
        candles = self.fetch_closed(symbol, timeframe, since)
        return self._store(symbol, timeframe, candles)

    def latest_close(self, symbol: str, timeframe: str) -> tuple[datetime, float] | None:
        with self.session_factory() as session:
            return candles_repo.latest_close(session, self.exchange_name, symbol, timeframe)
