# Maquette de l'app Android — référence pour la Phase 5

Source : `vaultex-broker-ecrans.pdf` (10 écrans, fourni par l'utilisateur le 2026-12-08).
Les captures sont partiellement tronquées en haut (écrans 02, 03, 04, 05, 06, 08, 10) : le haut de ces écrans
reste à confirmer ; à défaut, on suit le prompt initial.

## Style constaté
- Thème sombre, cartes arrondies (~16 dp) à bordure fine, conforme à la palette du prompt
  (fond `#0B0F14`, cartes `#131A22`, bordures `#1F2A36`, achat `#2FD482`, vente `#FF8A8A`, accent `#4C8DFF`).
- Ambre (`#F5B544`) utilisé aussi pour les avertissements (avocat du diable, types d'erreur du journal).
- Titres Space Grotesk, texte Inter. Montants au format français (`146,20`, `3 482`, `+ 48,60 $`).
- Navigation basse : Accueil, Signaux, Historique, Réglages ; onglet actif = icône + libellé accent sur fond carte.
- Badges en pilule : `ACHAT · 82` (vert), `VENTE · 71` (rouge), `ACTIVE`, `COUPÉE` (gris), `VERROUILLÉ`, `SÉCURISÉ`, `FORT`.

## Écrans
| # | Écran | Contenu visible |
| --- | --- | --- |
| 01 | Connexion | Logo, « Le marché analysé 24/7. Tu gardes la décision finale. », e-mail, code PIN, Se connecter, Empreinte digitale, rappel du risque « … Aucun gain n'est garanti. » |
| 02 | Tableau de bord | Bandeau paper « Capital simulé · aucun fonds réel engagé », gains Aujourd'hui / Ce mois ($ et %), bannière régime (« Marché : tendance haussière · Stratégies momentum actives »), Meilleures opportunités + Tout voir |
| 03 | Signaux | Cartes : paire, badge direction·score, raison, Entrée / Stop-loss / Objectif, Valider / Ignorer |
| 04 | Détail d'une paire | Prix, variation 24 h, EN DIRECT, 15 min / 1 h / 4 h, bougies + ligne de résistance, « Pourquoi ce signal » (badge FORT, barres Technique / Modèle IA / Sentiment news sur 100, puces RSI, MACD, EMA 200), barre fixe Entrée/Stop/Objectif + « Valider l'achat · 10 $ » |
| 05 | Plan de trade | Avocat du diable (objections), Invalidation, Stop (−%), Objectif 1 · 50 % (+%), Objectif 2 = stop suiveur (écart %), Taille de position + risque en $ |
| 06 | Historique | Courbe du capital (30 j), Performance par stratégie (ACTIVE / COUPÉE + taux), Derniers trades + Voir le journal |
| 07 | Journal IA | « Ce que le système apprend », histogramme des erreurs fréquentes (30 j), auto-évaluations par trade (P&L, citation, type d'erreur) |
| 08 | Réglages | Mode de pilotage, Exchanges (Binance SÉCURISÉ « retrait désactivé », Bybit « Ajouter une clé API »), Limites de risque (1 %/trade, 3 %/jour) |
| 09 | Mon style | Tolérance au risque, Horizon, Paires préférées, Paires exclues, Heures de notification (De / À) |
| 10 | Pilote automatique | Signaux / Semi-auto / Autonome (VERROUILLÉ + progression), Budget maximum (curseur % du solde), Stop de drawdown 10 %, Arrêt d'urgence, Rapport quotidien |

## Écarts avec le prompt et choix retenus
1. **Critères du pilote automatique (écran 10)** — la maquette affiche « 62 / 100 trades positifs » et, pour l'autonome,
   « 100 trades paper positifs · 30 jours sans limite dépassée · Validation manuelle de sécurité ».
   Le prompt exige : ≥ 100 trades sur 4 semaines de paper **avec espérance positive** (pas 100 trades gagnants),
   puis 4 semaines positives en semi-auto et activation biométrique.
   → *En attente de décision utilisateur.* Par défaut on garde les règles du prompt (plus strictes) ;
   libellé proposé : « Progression paper : 62 / 100 trades · espérance + 0,4 R · 18 / 28 jours ».
2. **Signaux VENTE en spot (écran 03, DOGE)** — le MVP est spot sans levier : on ne peut pas vendre à découvert.
   → Un signal VENTE ne concerne qu'un actif détenu (sortie/allègement) ; sinon il est affiché comme « à éviter ».
3. **DOGE** apparaît dans les signaux alors qu'il est dans les paires exclues (écran 09) : incohérence des données
   fictives ; une paire exclue n'est jamais proposée.
4. **Types d'erreur du journal (écran 07)** — la maquette ajoute « Sortie trop tôt ». Liste retenue :
   `BAD_ENTRY` (Mauvaise entrée), `STOP_TOO_TIGHT` (Stop trop serré), `CONTEXT_IGNORED` (Contexte ignoré),
   `EXIT_TOO_EARLY` (Sortie trop tôt), `NORMAL_VARIANCE` (Malchance normale), `NONE` (Aucune erreur).
5. **Performance par stratégie (écran 06)** — la maquette montre le taux de réussite ; on ajoute l'**espérance**
   (critère de coupure automatique).
6. **Cartes de signaux (écran 03)** — le prompt demande aussi le **montant** ; à ajouter sous Entrée / Stop / Objectif.
7. **Objectif 2 (écran 05)** — écart du stop suiveur affiché en % ; côté serveur il reste calculé à 1 × ATR, converti en %.
8. **Éléments du prompt non visibles** (probablement dans les zones tronquées) : solde et badge MODE PAPER,
   filtres Tous / Achat / Vente, news liées, confluences et durée max du plan, bascule Paper / Réel, paires suivies,
   stratégies activées, bouton d'arrêt d'urgence sur le tableau de bord. → On les implémente selon le prompt.
