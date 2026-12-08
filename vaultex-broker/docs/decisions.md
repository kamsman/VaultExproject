# Décisions techniques

Chaque décision ambiguë est tranchée en faveur de l'option la plus simple et la plus sûre.

## Phase 1

### D1 — Projet dans un sous-dossier `vaultex-broker/`
Le dépôt contient déjà une autre application Android (VaultEx Wallet) à la racine.
Pour ne rien casser, Vaultex Broker vit dans `vaultex-broker/`, avec la structure prévue.

### D2 — Données de marché publiques sur le mainnet, ordres sur le testnet
Le testnet Binance n'a qu'un historique très court et des prix peu représentatifs : inutilisable pour un backtest
sur 2 ans. Les bougies sont donc lues sur les endpoints **publics** du mainnet (aucune clé, lecture seule).
Tout ce qui passe des ordres (phase 4) utilise le testnet tant que `EXCHANGE_TESTNET=true`.

### D3 — Indicateurs codés en pandas/numpy plutôt qu'avec pandas-ta
`pandas-ta` n'est plus maintenu de façon fiable (versions bêta, dépendance à numba, compatibilité Python 3.12+
et pandas 2+/3 incertaine). Les 8 indicateurs nécessaires sont courts à écrire et testés contre des valeurs de
référence publiées (RSI de Wilder). Formules : lissage de Wilder (amorçage par moyenne simple) pour RSI, ATR et ADX ;
EMA standard (`adjust=False`) ; écart-type de population pour Bollinger.

### D4 — Temps réel par sync REST chaque minute (WebSocket en phase 4)
Pour l'analyse, seules les bougies **clôturées** comptent. Un job APScheduler interroge l'exchange chaque minute et
n'enregistre que les bougies fermées : simple, robuste aux coupures, sans état. Le flux WebSocket des prix
(ticks pour l'app) sera ajouté avec `WS /stream` en phase 4.

### D5 — Prix stockés en `double precision`
Suffisant pour l'analyse et le backtest (15 chiffres significatifs). Les montants d'ordres et de solde (phase 4)
utiliseront `Numeric`.

### D6 — Pivots supports/résistances sans regard vers le futur
Un pivot sur la bougie *i* n'est connu qu'après `right` bougies : il n'est utilisable qu'à partir de *i + right*.
Les colonnes `nearest_support` / `nearest_resistance` respectent ce délai pour éviter tout biais de backtest.

### D7 — Réel = double confirmation
`TRADING_MODE=live` n'a d'effet que si `LIVE_TRADING_CONFIRMED=true` ; sinon le serveur refuse de démarrer
en réel. Le testnet reste activé par défaut même en mode live.

## Maquette (avant Phase 2)

### D8 — Signaux VENTE en spot
Pas de vente à découvert (spot, sans levier). Un signal VENTE ne porte que sur un actif détenu (sortie ou allègement) ;
sinon il est présenté comme « paire à éviter ». Détail : `docs/maquette/README.md`.

### D9 — Types d'erreur du journal
`BAD_ENTRY`, `STOP_TOO_TIGHT`, `CONTEXT_IGNORED`, `EXIT_TOO_EARLY` (ajouté d'après la maquette), `NORMAL_VARIANCE`, `NONE`.

### D10 — Critères du pilote automatique
Validé par l'utilisateur : on garde les règles du prompt (≥ 100 trades paper sur ≥ 4 semaines avec
espérance positive ; autonome : + 4 semaines positives en semi-auto + biométrie), plus strictes que la maquette.

## Phase 2

### D11 — Hypothèses du backtest (prudentes)
- Signal à la clôture, entrée au marché à l'ouverture suivante avec slippage 0,05 % et frais 0,1 % par exécution.
- Si stop et objectif sont touchés dans la même bougie, le stop est pris en premier ; gap sous le stop : sortie à l'ouverture.
- Objectif 1 = ordre limite (frais, pas de slippage) ; 50 % vendus, stop suiveur à 1 × ATR (ATR du signal) sur le reste.
- **Long uniquement** (spot, D8) : les signaux de vente sont calculés et affichés mais pas tradés.
- Portefeuille partagé entre paires : risque 1 %, 3 positions max, notionnel plafonné par les liquidités (aucun levier).
- La limite de perte journalière (3 %) sera appliquée par le module de risque en phase 4, pas dans ce backtest.
- Drawdown mesuré sur le capital réalisé (à la clôture des trades) : il sous-estime légèrement le drawdown latent.

### D12 — Règle d'activation d'un détecteur
Actif seulement si : ≥ 30 trades, espérance (après frais) > 0 sur toute la période **et** > 0 sur les 30 % les plus
récents (contrôle hors échantillon, ≥ 10 trades). Sinon désactivé avec la raison affichée dans le rapport.
Le statut est écrit dans `strategy_status.json` ; sans ce fichier, ou si le backtest a tourné sur des données
synthétiques, **tous les détecteurs restent désactivés**.

### D13 — News et carnet d'ordres non backtestables
Pas d'historique de news ni de carnets d'ordres. Ces deux détecteurs restent désactivés et devront faire leurs preuves
en mode paper (même règle d'espérance) avant d'entrer dans le score.

### D14 — Pivots : premier sommet d'un plateau
Un pivot haut est strictement supérieur aux bougies de gauche et au moins égal à celles de droite : sur un plateau, la
première bougie est retenue (l'ancienne règle « strictement unique » ratait ces sommets).

### D15 — Générateur de marché synthétique
Le conteneur de développement n'a pas accès aux exchanges. Un marché synthétique à régimes sert aux tests et à la
démonstration du rapport. Ses résultats (y compris des espérances positives) n'ont **aucune** valeur de rentabilité.
