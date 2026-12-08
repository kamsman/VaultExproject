# CLAUDE.md — Vaultex Broker

Contexte permanent pour Claude Code. À relire au début de chaque session.

## Mission
Plateforme de trading crypto : **serveur d'analyse Python** (FastAPI) + **app Android** (Kotlin, Compose).
Le serveur raisonne comme un trader discipliné : contexte top-down → sélection → confluence (≥ 3 signaux)
→ plan de trade écrit → avocat du diable → gestion active → journal et autocritique.

Modes de pilotage : **Signaux** (défaut, validation manuelle, expiration 15 min) / **Semi-auto** (score ≥ seuil, min 80)
/ **Autonome** (verrouillé tant que les critères ne sont pas remplis, activation biométrique).

## Règles de travail (strictes)
1. Une phase à la fois. Fin de phase : tests, résumé, reste à faire, **arrêt et attente de validation**.
2. Un commit Git clair par étape terminée.
3. **Jamais de vraie clé API dans le code ou dans Git** : `.env` (ignoré) + `.env.example`.
4. Par défaut : **testnet Binance + mode paper**. Le réel s'active explicitement (`TRADING_MODE=live` + `LIVE_TRADING_CONFIRMED=true`).
5. Tests pour chaque module (pytest serveur ; JUnit + tests Compose Android).
6. Décision ambiguë → option la plus simple et la plus sûre, notée dans `docs/decisions.md`.
7. Jamais de promesse de profit. Afficher : « Le trading crypto comporte un risque de perte en capital ».
8. Langue : code/variables en anglais, UI en français, commentaires en français.

## Risque (bloquant, non contournable)
1 % max par trade (plafond dur 5 %), 3 %/jour (plafond dur 10 %), 3 positions max, stop posé chez l'exchange,
pas de levier ni futures (MVP), paires liquides uniquement, refus explicite de tout ordre non conforme.
Clés d'exchange : lecture + trading, **retrait interdit** (clé refusée sinon), AES-256-GCM.

## Architecture
```
vaultex-broker/
├── docker-compose.yml   # postgres, redis, api, worker
├── .env.example
├── docs/decisions.md
├── backend/             # Python 3.12, FastAPI, SQLAlchemy 2, Alembic, CCXT, pandas
│   ├── app/{main,config,worker}.py
│   ├── app/db/          # modèles, session, dépôts (upsert)
│   ├── app/collectors/  # bougies CCXT (historique + sync continue)
│   ├── app/indicators/  # RSI, MACD, EMA, Bollinger, ATR, ADX, volume relatif, pivots S/R
│   ├── app/{strategies,regime,ml,sentiment,scoring,risk,execution,brain,discipline,
│   │        position_manager,autopilot,onchain,learning,notifications,api}/  # phases suivantes
│   ├── backtest/        # data, engine, metrics, runner, report, run (CLI)
│   └── tests/
└── android/             # phase 5
```
Note : le dépôt Git contient aussi, à la racine, une app Android distincte (VaultEx Wallet) — **ne pas y toucher**.

## Commandes
```bash
cd vaultex-broker && cp .env.example .env      # puis remplir .env
docker compose up -d --build                   # postgres, redis, api (:8000), worker
docker compose exec api python -m app.collectors.cli backfill --days 730 --timeframes 1h
docker compose exec api python -m app.collectors.cli status
docker compose exec api python -m backtest.run --source db --years 3 --out /tmp/reports

# Dev local (sans Docker)
cd backend && pip install -e ".[dev]"
pytest                                          # tests unitaires (SQLite + exchange simulé)
TEST_DATABASE_URL=postgresql+psycopg://... pytest -m postgres   # tests d'intégration Postgres
alembic upgrade head
uvicorn app.main:app --reload
```

## Maquette
Référence visuelle de l'app : `docs/maquette/` (PDF des 10 écrans + `README.md` avec écarts et choix).

## Phases
1. Fondations et données (serveur) — 2. Stratégies + backtest — 2 bis. Détecteurs avancés + cerveau
— 3. IA, sentiment, score — 4. Risque, exécution, API — 5. App Android — 6. Apprentissage + prod — 7. Pilote automatique.
Réel uniquement après ≥ 4 semaines de paper avec espérance positive sur ≥ 100 trades.

## État d'avancement
- Phase 1 : terminée côté code (collecteur, indicateurs, API /health, worker). À valider : `docker compose up` + backfill réel sur la machine de l'utilisateur (Binance inaccessible depuis le conteneur cloud).
- Phase 2 : code terminé (7 détecteurs, régime, niveaux, backtest + rapport HTML). À valider : backtest sur bougies
  réelles (`python -m backtest.run --source db --years 3`) chez l'utilisateur.
- Pilote automatique : règles du prompt retenues (validé par l'utilisateur), pas celles de la maquette.
