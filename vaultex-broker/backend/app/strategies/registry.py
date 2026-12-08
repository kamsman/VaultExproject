"""Liste des détecteurs et statut activé/désactivé issu du dernier backtest.

Sans rapport de backtest, tous les détecteurs sont DÉSACTIVÉS (règle : backtest seul obligatoire avant le score).
"""
import json
from pathlib import Path

from app.strategies.abnormal_volume import AbnormalVolumeDetector
from app.strategies.base import Detector
from app.strategies.breakout import BreakoutDetector
from app.strategies.mean_reversion import MeanReversionDetector
from app.strategies.momentum import MomentumDetector
from app.strategies.news import NewsDetector
from app.strategies.order_book import OrderBookDetector
from app.strategies.relative_strength import RelativeStrengthDetector


def all_detectors() -> list[Detector]:
    return [
        AbnormalVolumeDetector(),
        BreakoutDetector(),
        MomentumDetector(),
        MeanReversionDetector(),
        RelativeStrengthDetector(),
        NewsDetector(),
        OrderBookDetector(),
    ]


def load_status(path: str | Path) -> dict[str, bool]:
    """Lit `strategy_status.json` produit par le backtest. Détecteur absent ou rapport synthétique → désactivé."""
    names = [d.name for d in all_detectors()]
    file = Path(path)
    if not file.exists():
        return dict.fromkeys(names, False)
    data = json.loads(file.read_text(encoding="utf-8"))
    if data.get("data_source") != "db":  # un backtest sur données synthétiques n'active rien
        return dict.fromkeys(names, False)
    statuses = data.get("strategies", {})
    return {name: bool(statuses.get(name, {}).get("enabled", False)) for name in names}


def enabled_detectors(path: str | Path) -> list[Detector]:
    status = load_status(path)
    return [d for d in all_detectors() if status.get(d.name)]
