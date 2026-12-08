import pytest
from pydantic import ValidationError

from app.config import Settings, timeframe_ms


def test_defaults_are_safe(monkeypatch):
    for var in ("TRADING_MODE", "EXCHANGE_TESTNET", "LIVE_TRADING_CONFIRMED"):
        monkeypatch.delenv(var, raising=False)
    s = Settings(_env_file=None)
    assert s.trading_mode == "paper"
    assert s.exchange_testnet is True
    assert s.is_paper
    assert s.pairs == ["BTC/USDT", "ETH/USDT", "SOL/USDT", "BNB/USDT", "LINK/USDT"]


def test_live_requires_explicit_confirmation():
    with pytest.raises(ValidationError, match="LIVE_TRADING_CONFIRMED"):
        Settings(_env_file=None, trading_mode="live")
    s = Settings(_env_file=None, trading_mode="live", live_trading_confirmed=True)
    assert not s.is_paper


def test_csv_parsing_from_env(monkeypatch):
    monkeypatch.setenv("PAIRS", "BTC/USDT, ETH/USDT")
    monkeypatch.setenv("TIMEFRAMES", "1h,4h")
    s = Settings(_env_file=None)
    assert s.pairs == ["BTC/USDT", "ETH/USDT"]
    assert s.timeframes == ["1h", "4h"]


@pytest.mark.parametrize("pair", ["BTCUSDT", "BTC/EUR", "/USDT"])
def test_rejects_non_usdt_spot_pairs(pair):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, pairs=[pair])


def test_rejects_unknown_timeframe():
    with pytest.raises(ValidationError):
        Settings(_env_file=None, timeframes=["7m"])


def test_secrets_are_masked():
    s = Settings(_env_file=None, binance_api_key="abc123")
    assert "abc123" not in repr(s)


def test_timeframe_ms():
    assert timeframe_ms("15m") == 900_000
    assert timeframe_ms("4h") == 14_400_000
