"""Application FastAPI (phase 1 : santé du service)."""
from fastapi import FastAPI

from app.api.health import router as health_router

RISK_WARNING = "Le trading crypto comporte un risque de perte en capital."

app = FastAPI(title="Vaultex Broker", version="0.1.0", description=RISK_WARNING)
app.include_router(health_router)
