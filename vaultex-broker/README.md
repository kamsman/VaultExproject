# Vaultex Broker

Plateforme d'analyse et de trading crypto : serveur Python (FastAPI) + app Android (Kotlin, Compose).

> ⚠️ Le trading crypto comporte un risque de perte en capital. Ce logiciel ne garantit aucun profit.

Par défaut, tout tourne en **mode paper** et sur le **testnet Binance**.

## Démarrage (Docker)

```bash
cp .env.example .env        # changer POSTGRES_PASSWORD (et l'URL DATABASE_URL en conséquence)
docker compose up -d --build
curl http://localhost:8000/health
```

Au premier démarrage, le worker télécharge `BACKFILL_DAYS` jours (730 par défaut) de bougies 15 min, 1 h et 4 h
pour les paires de `PAIRS`, puis ajoute chaque minute les nouvelles bougies clôturées.

```bash
docker compose exec api python -m app.collectors.cli backfill --days 730 --timeframes 1h   # manuel
docker compose exec api python -m app.collectors.cli status                                # contrôle (bougies, trous)
```

## Backtest des détecteurs (phase 2)

Prérequis : bougies 15 min, 1 h et 4 h en base. Pour 3 ans de backtest, télécharger ~1 155 jours (3 ans + 60 jours
d'amorçage des indicateurs) :

```bash
docker compose exec api python -m app.collectors.cli backfill --days 1155
docker compose exec api python -m backtest.run --source db --years 3 --out /tmp/reports
docker compose cp api:/tmp/reports ./reports
```

Le dossier `reports/` contient `backtest.html` (rapport), `strategy_status.json` (détecteurs activés ou non)
et `trades.csv` (tous les trades). `--source synthetic` lance une démonstration sur un marché fictif.

## Développement local

```bash
cd backend
python -m venv .venv && . .venv/bin/activate
pip install -e ".[dev]"
pytest                                     # tests unitaires (SQLite + exchange simulé)
TEST_DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/vaultex_test pytest -m postgres
```

## État

| Phase | Contenu | État |
| --- | --- | --- |
| 1 | Fondations, collecteur de bougies, indicateurs | ✅ |
| 2 | Détecteurs, régime, backtest | ✅ code (backtest réel à lancer) |
| 2 bis | Détecteurs avancés, cerveau du trader | à faire |

Décisions techniques : [`docs/decisions.md`](docs/decisions.md).
