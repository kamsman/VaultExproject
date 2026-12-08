from datetime import UTC, datetime, timedelta

import numpy as np
import pandas as pd
import pytest

from app.indicators import add_indicators
from app.strategies.abnormal_volume import AbnormalVolumeDetector
from app.strategies.base import Direction, MarketData, NewsEvent
from app.strategies.breakout import BreakoutDetector
from app.strategies.mean_reversion import MeanReversionDetector
from app.strategies.momentum import MomentumDetector
from app.strategies.news import NewsDetector, classify_headline
from app.strategies.order_book import OrderBookDetector, depth_ratio
from app.strategies.registry import all_detectors
from app.strategies.relative_strength import RelativeStrengthDetector
from tests.helpers_market import frame_from_closes, prepared_from_15m


def test_all_detectors_have_unique_names_and_labels():
    dets = all_detectors()
    assert len(dets) == 7
    assert len({d.name for d in dets}) == 7
    assert all(d.label and d.timeframe in {"15m", "1h", "4h"} for d in dets)


def test_abnormal_volume():
    n = 200
    closes = 100 + np.sin(np.arange(n) / 5)
    vol = np.full(n, 10.0)
    vol[150] = 50.0  # 5× la moyenne
    closes[150] = closes[149] + 1  # bougie haussière
    df = add_indicators(frame_from_closes(closes, "15min", volume=vol), "15m")
    md = MarketData("SOL/USDT", {"15m": df})
    sig = AbnormalVolumeDetector().signals(md)
    assert sig["direction"].iloc[150] == 1
    assert (sig["direction"].drop(sig.index[150]) == 0).all()
    assert "5,0×" in sig["reason"].iloc[150].replace(".", ",")
    assert sig["invalidation_price"].iloc[150] == df["low"].iloc[150]
    # detect() sur l'historique tronqué renvoie la même opportunité
    md_cut = MarketData("SOL/USDT", {"15m": df.iloc[:151]})
    opp = AbnormalVolumeDetector().detect(md_cut)
    assert opp is not None and opp.direction == Direction.LONG and 50 < opp.strength <= 100
    assert AbnormalVolumeDetector().detect(MarketData("SOL/USDT", {"15m": df.iloc[:149]})) is None


def test_breakout_up_with_volume():
    # Oscillation sous 105 (résistance par pivots), puis cassure franche avec volume
    n = 150
    closes = 100 + 4 * np.sin(np.arange(n) / 3)
    vol = np.full(n, 10.0)
    closes[140:] = np.linspace(108, 112, 10)
    vol[140] = 30
    df = add_indicators(frame_from_closes(closes, volume=vol), "1h")
    sig = BreakoutDetector().signals(MarketData("ETH/USDT", {"1h": df}))
    assert sig["direction"].iloc[140] == 1
    assert "Cassure de la résistance" in sig["reason"].iloc[140]
    assert sig["invalidation_price"].iloc[140] < closes[140]


def test_breakout_requires_volume():
    n = 150
    closes = 100 + 4 * np.sin(np.arange(n) / 3)
    closes[140:] = np.linspace(108, 112, 10)
    df = add_indicators(frame_from_closes(closes, volume=np.full(n, 10.0)), "1h")
    assert (BreakoutDetector().signals(MarketData("ETH/USDT", {"1h": df}))["direction"] == 0).all()


def test_momentum_fires_once_in_uptrend():
    rng = np.random.default_rng(0)
    closes = 100 * np.exp(np.cumsum(0.002 + rng.normal(0, 0.004, 400)))
    df = add_indicators(frame_from_closes(closes), "1h")
    sig = MomentumDetector().signals(MarketData("BTC/USDT", {"1h": df}))
    ups = sig.index[sig["direction"] == 1]
    assert len(ups) >= 1
    first = ups[0]
    row = df.loc[first]
    assert row.ema_20 > row.ema_50 > row.ema_200 and 55 <= row.rsi_14 <= 70
    assert (sig["direction"] >= 0).all()


def test_mean_reversion_needs_4h_uptrend():
    # Longue hausse (EMA 200 4 h sous le prix) puis chute brutale en 15 min
    up = 100 * np.exp(np.linspace(0, 0.8, 96 * 60))
    drop = up[-1] * np.exp(np.linspace(0, -0.04, 24))
    prepared = prepared_from_15m(frame_from_closes(np.concatenate([up, drop]), "15min"))
    sig = MeanReversionDetector().signals(MarketData("LINK/USDT", prepared))
    assert (sig["direction"] == 1).sum() >= 1
    assert sig.loc[sig["direction"] == 1, "reason"].iloc[0].startswith("RSI 15 min")
    # Sans tendance 4 h haussière : aucun signal
    down = 100 * np.exp(np.linspace(0, -0.8, 96 * 60))
    prepared = prepared_from_15m(frame_from_closes(np.concatenate([down, down[-1] * np.exp(np.linspace(0, -0.04, 24))]), "15min"))
    assert (MeanReversionDetector().signals(MarketData("LINK/USDT", prepared))["direction"] == 0).all()


def test_relative_strength():
    n = 200
    btc = add_indicators(frame_from_closes(np.full(n, 60_000.0) + np.arange(n)), "1h")
    alt_closes = np.concatenate([np.full(150, 100.0) + np.arange(150) * 0.01, np.linspace(101.5, 110, 50)])
    alt = add_indicators(frame_from_closes(alt_closes), "1h")
    det = RelativeStrengthDetector()
    sig = det.signals(MarketData("SOL/USDT", {"1h": alt}, btc_frames={"1h": btc}))
    assert (sig["direction"] == 1).sum() >= 1
    assert "Surperforme BTC" in sig.loc[sig["direction"] == 1, "reason"].iloc[0]
    # BTC ne se compare pas à lui-même
    assert (det.signals(MarketData("BTC/USDT", {"1h": btc}, btc_frames={"1h": btc}))["direction"] == 0).all()


@pytest.mark.parametrize("title,category,direction", [
    ("Binance will list SOL perpetual pairs", "listing", 1),
    ("Protocol X hacked, $40M drained", "hack", -1),
    ("SEC sues exchange over token sales", "regulation", -1),
    ("Chainlink partners with SWIFT", "partnership", 1),
    ("Bitcoin price moves sideways", None, None),
])
def test_classify_headline(title, category, direction):
    found = classify_headline(title)
    if category is None:
        assert found is None
    else:
        assert found[0] == category and found[1] == direction


def test_news_detector_window_and_symbol():
    now = datetime(2025, 1, 1, 12, tzinfo=UTC)
    news = [
        NewsEvent(now - timedelta(minutes=10), "Coinbase will list LINK", ("LINK",)),
        NewsEvent(now - timedelta(hours=3), "LINK hacked", ("LINK",)),  # trop ancienne
        NewsEvent(now - timedelta(minutes=5), "ETH partnership", ("ETH",)),  # autre actif
    ]
    opp = NewsDetector().detect(MarketData("LINK/USDT", {}, news=news, now=now))
    assert opp.direction == Direction.LONG and "listing" in opp.reason
    assert NewsDetector().detect(MarketData("SOL/USDT", {}, news=news, now=now)) is None
    assert not NewsDetector.backtestable


def test_order_book():
    book = {"bids": [[99.9, 30], [99.5, 30], [97.0, 1000]], "asks": [[100.1, 10], [100.5, 10], [103, 1000]]}
    ratio, mid = depth_ratio(book)
    assert mid == pytest.approx(100.0)
    assert ratio == pytest.approx((99.9 * 30 + 99.5 * 30) / (100.1 * 10 + 100.5 * 10))  # hors ±1 % exclu
    opp = OrderBookDetector().detect(MarketData("BTC/USDT", {}, order_book=book))
    assert opp.direction == Direction.LONG
    balanced = {"bids": [[99.9, 10]], "asks": [[100.1, 10]]}
    assert OrderBookDetector().detect(MarketData("BTC/USDT", {}, order_book=balanced)) is None
    assert OrderBookDetector().detect(MarketData("BTC/USDT", {}, order_book={"bids": [], "asks": []})) is None


def test_signals_are_causal_for_all_backtestable_detectors():
    rng = np.random.default_rng(5)
    closes = 100 * np.exp(np.cumsum(rng.normal(0.0001, 0.004, 96 * 70)))
    vol = rng.lognormal(2, 0.6, len(closes))
    df15 = frame_from_closes(closes, "15min", volume=vol)
    full = prepared_from_15m(df15)
    cut_time = df15.index[96 * 60]
    partial = prepared_from_15m(df15.loc[:cut_time - pd.Timedelta(minutes=1)])
    btc_full, btc_part = full, partial
    for det in [d for d in all_detectors() if d.backtestable]:
        s_full = det.signals(MarketData("SOL/USDT", full, btc_frames=btc_full))
        s_part = det.signals(MarketData("SOL/USDT", partial, btc_frames=btc_part))
        common = s_part.index[:-1]  # la dernière bougie 1h/4h partielle peut différer (rééchantillonnage)
        pd.testing.assert_series_equal(s_full["direction"].loc[common], s_part["direction"].loc[common],
                                       check_names=False, obj=det.name)
