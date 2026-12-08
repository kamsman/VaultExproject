import argparse

from app.collectors import cli
from app.config import Settings
from tests.conftest import HOUR_MS, FakeExchange

START = 1_700_000_000_000


def test_backfill_then_status(monkeypatch, session_factory, capsys):
    now = START + 48 * HOUR_MS
    settings = Settings(_env_file=None, pairs=["BTC/USDT"], timeframes=["1h"], exchange_id="binance")
    ex = FakeExchange(START, now)
    ex.id = "binance"
    monkeypatch.setattr(cli, "get_settings", lambda: settings)
    monkeypatch.setattr(cli, "get_session_factory", lambda: session_factory)
    monkeypatch.setattr(cli, "create_market_data_exchange", lambda _: ex)
    monkeypatch.setattr("app.collectors.candles._now_ms", lambda: now)
    cli.cmd_backfill(argparse.Namespace(days=1, pairs=None, timeframes=None))
    assert "24 bougies" in capsys.readouterr().out
    cli.cmd_status(argparse.Namespace())
    out = capsys.readouterr().out
    assert "BTC/USDT" in out and "24" in out
