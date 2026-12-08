"""Création des clients CCXT."""
import ccxt

from app.config import Settings


def create_market_data_exchange(settings: Settings) -> ccxt.Exchange:
    """Client public, sans clé, pour les données de marché (voir docs/decisions.md D2)."""
    exchange_class = getattr(ccxt, settings.exchange_id)
    return exchange_class({"enableRateLimit": True, "options": {"defaultType": "spot"}})


def create_trading_exchange(settings: Settings) -> ccxt.Exchange:
    """Client authentifié pour les ordres (phase 4). Testnet tant que EXCHANGE_TESTNET=true."""
    exchange_class = getattr(ccxt, settings.exchange_id)
    exchange = exchange_class(
        {
            "apiKey": settings.binance_api_key.get_secret_value(),
            "secret": settings.binance_api_secret.get_secret_value(),
            "enableRateLimit": True,
            "options": {"defaultType": "spot"},
        }
    )
    if settings.exchange_testnet:
        exchange.set_sandbox_mode(True)
    return exchange
