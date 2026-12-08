"""Configuration centralisée (variables d'environnement / fichier .env)."""
from functools import lru_cache
from typing import Annotated, Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

TIMEFRAME_SECONDS: dict[str, int] = {
    "1m": 60, "5m": 300, "15m": 900, "30m": 1800,
    "1h": 3600, "4h": 14400, "1d": 86400,
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "sqlite:///./vaultex.db"
    redis_url: str = "redis://localhost:6379/0"

    # Sécurité par défaut : paper + testnet
    trading_mode: Literal["paper", "live"] = "paper"
    live_trading_confirmed: bool = False
    exchange_testnet: bool = True

    exchange_id: Literal["binance", "bybit"] = "binance"
    pairs: Annotated[list[str], NoDecode] = Field(
        default_factory=lambda: ["BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", "LINK/USDT"]
    )
    timeframes: Annotated[list[str], NoDecode] = Field(default_factory=lambda: ["15m", "1h", "4h"])
    backfill_days: int = Field(default=730, ge=1, le=3650)

    binance_api_key: SecretStr = SecretStr("")
    binance_api_secret: SecretStr = SecretStr("")

    log_level: str = "INFO"

    @field_validator("pairs", "timeframes", mode="before")
    @classmethod
    def _split_csv(cls, value):
        # Accepte "BTC/USDT,ETH/USDT" depuis l'environnement
        if isinstance(value, str):
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @field_validator("pairs")
    @classmethod
    def _check_pairs(cls, value: list[str]) -> list[str]:
        for pair in value:
            base, sep, quote = pair.partition("/")
            if not sep or not base or quote != "USDT":
                raise ValueError(f"Paire invalide (spot USDT uniquement) : {pair}")
        return value

    @field_validator("timeframes")
    @classmethod
    def _check_timeframes(cls, value: list[str]) -> list[str]:
        unknown = [tf for tf in value if tf not in TIMEFRAME_SECONDS]
        if unknown:
            raise ValueError(f"Unités de temps non supportées : {unknown}")
        return value

    @model_validator(mode="after")
    def _guard_live_mode(self) -> "Settings":
        # Le mode réel doit être confirmé explicitement
        if self.trading_mode == "live" and not self.live_trading_confirmed:
            raise ValueError(
                "TRADING_MODE=live exige LIVE_TRADING_CONFIRMED=true. Le serveur refuse de démarrer en réel."
            )
        return self

    @property
    def is_paper(self) -> bool:
        return self.trading_mode == "paper"


@lru_cache
def get_settings() -> Settings:
    return Settings()


def timeframe_ms(timeframe: str) -> int:
    return TIMEFRAME_SECONDS[timeframe] * 1000
