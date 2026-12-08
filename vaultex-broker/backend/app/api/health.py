"""Route de santé : vérifie la base et Redis."""
from functools import lru_cache

import redis
from fastapi import APIRouter, Depends, Response
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.session import get_db

router = APIRouter()


@lru_cache
def get_redis() -> redis.Redis:
    return redis.Redis.from_url(get_settings().redis_url, socket_connect_timeout=2, socket_timeout=2)


@router.get("/health")
def health(response: Response, db: Session = Depends(get_db), cache: redis.Redis = Depends(get_redis)) -> dict:
    settings = get_settings()
    checks = {"database": False, "redis": False}
    try:
        db.execute(text("SELECT 1"))
        checks["database"] = True
    except Exception:  # noqa: BLE001
        pass
    try:
        checks["redis"] = bool(cache.ping())
    except Exception:  # noqa: BLE001
        pass
    ok = all(checks.values())
    if not ok:
        response.status_code = 503
    return {
        "status": "ok" if ok else "degraded",
        "checks": checks,
        "trading_mode": settings.trading_mode,
        "exchange_testnet": settings.exchange_testnet,
    }
