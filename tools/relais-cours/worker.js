/*
═══════════════════════════════════════════════════════════════════════════
RELAIS DE COURS VAULTEX — Cloudflare Worker
═══════════════════════════════════════════════════════════════════════════

POURQUOI CE FICHIER EXISTE

Le quota gratuit de CoinGecko est de 10 000 appels par mois — pas par
utilisateur, mais pour la CLÉ, donc pour toute l'application réunie. Chaque
téléphone en consomme environ un millier par mois : une dizaine d'appareils
suffisent à l'épuiser. Deux téléphones de test l'ont fait, et l'API a
répondu 429 à tout le monde en même temps. Plus un seul prix affiché.

La cause n'est pas le nombre d'appels d'un téléphone, c'est qu'ils sont
POSÉS SÉPARÉMENT. Mille utilisateurs qui regardent le Bitcoin à la même
minute, c'est mille fois la même question.

Ce relais la pose UNE fois et sert la réponse à tout le monde. Le coût cesse
de dépendre du nombre d'utilisateurs : que l'application ait dix ou cent
mille installations, le marché est interrogé au même rythme.

═══════════════════════════════════════════════════════════════════════════
IL PARLE LE LANGAGE DE COINGECKO, VOLONTAIREMENT
═══════════════════════════════════════════════════════════════════════════

Les chemins et les formats de réponse sont ceux de CoinGecko, à
l'identique. Ce n'est pas de la paresse : cela réduit la modification côté
application à UNE ligne — l'adresse de base. Aucun modèle de données à
réécrire, aucun analyseur à adapter, donc aucune occasion de se tromper sur
un champ au passage.

Corollaire à ne pas oublier : si un jour CoinGecko change un format, c'est
ici qu'il faudra suivre.

═══════════════════════════════════════════════════════════════════════════
DEUX SOURCES, ET LAQUELLE POUR QUOI
═══════════════════════════════════════════════════════════════════════════

BINANCE sert les cours simples (/simple/price). Son point d'entrée public
n'a ni clé, ni compte, ni quota mensuel. C'est le chemin CHAUD, celui que
chaque téléphone emprunte à chaque ouverture — il ne doit rien coûter.

COINGECKO sert le reste : capitalisations, courbes, jetons par adresse de
contrat. Binance ne sait pas les fournir. Ces appels sont rares et mis en
cache agressivement.

L'euro et le FCFA se déduisent d'un seul appel supplémentaire : la paire
EURUSDT donne le taux euro/dollar, et le franc CFA est arrimé à l'euro à
parité FIXE et légale (1 € = 655,957 FCFA). Aucun service de change à
ajouter, donc aucun quota de plus à surveiller.

═══════════════════════════════════════════════════════════════════════════
DÉPLOIEMENT
═══════════════════════════════════════════════════════════════════════════

  1. dash.cloudflare.com → Workers & Pages → Create → Worker
  2. Nommer par exemple « vaultex-prix », puis Deploy
  3. Edit code → tout remplacer par ce fichier → Deploy
  4. L'adresse obtenue (https://vaultex-prix.<compte>.workers.dev/api/v3/)
     remplace https://api.coingecko.com/api/v3/ dans NetworkModule.kt

  Clé Demo CoinGecko (facultatif, relève les limites de débit) :
  Settings → Variables and Secrets → ajouter le secret COINGECKO_KEY.

═══════════════════════════════════════════════════════════════════════════
LES RÉGLAGES DU CHANGE, ET LEQUEL PORTE LA PREUVE
═══════════════════════════════════════════════════════════════════════════

Settings → Variables and Secrets. Aucun n'est obligatoire : sans eux,
l'écran de change ne propose rien, ce qui est le comportement voulu.

  CHANGE_ACTIF      0 ferme le service en une seconde, sans republier.
  CHANGE_MARGE      Marge en FRANCS PAR DOLLAR (défaut 25). Un forfait :
                    la part qu'elle représente flotte avec le cours.
  CHANGE_MARGE_POURCENT
                    Marge en POURCENTAGE du cours, qui remplace le
                    forfait quand elle est réglée. 10.5 ≈ la marge
                    actuelle. C'est la bonne unité : un dollar de service
                    doit coûter un pourcentage d'un dollar, sinon la même
                    prestation se facture 10,5 % cette année et 12 % l'an
                    prochain sans que personne l'ait décidé.
  CHANGE_COUT_FOURNISSEUR
                    Ce que le fournisseur prend, en francs par dollar
                    (640). Pose un PLANCHER : le relais ne publie jamais
                    une marge qui ferait vendre sous ce prix.

                    ─── POURQUOI CE PLANCHER EXISTE ────────────────────

                    Le franc est arrimé à l'euro par une parité LÉGALE,
                    donc le cours du dollar vaut 655,957/(EUR/USD). Le
                    prix client suit le marché ; un coût fournisseur fixe
                    ne le suit pas. Le bénéfice valait donc
                    « cours − 577 » — un pari sur le dollar, qui
                    s'inverse à EUR/USD 1,1368 et perd d'autant plus que
                    la commande est grosse.

                    MESURÉ au 25/11/2026 : EUR/USD à 1,098, soit 3,5 %
                    du point mort.
  CHANGE_MARGE_MIN  Net minimum gardé par dollar quand le plancher mord
                    (défaut 0 : on vend alors au prix coûtant).

                    ⚠️ AU-DELÀ DE 20 % DE MARGE, L'APPLICATION REFUSE.
                    `TauxFcfa.MARGE_MAX_PROPORTION = 0.20` lui fait
                    rendre `null`, donc un écran VIDE sans message. Avec
                    un coût de 640, ce seuil tombe sous un cours de
                    533 — EUR/USD au-dessus de 1,2299. Là, le relais
                    FERME l'achat avec un motif plutôt que d'afficher du
                    vide ou de vendre à perte. /diag le dit dans
                    `gardeFous.marge`.
  CHANGE_MIN        UN NOMBRE, en francs (défaut 5000). Sert de repli aux
                    monnaies absentes de CHANGE_MINIMUMS.

                    ⚠️ Ne pas confondre avec CHANGE_MINIMUMS ci-dessous :
                    les deux noms ne diffèrent que par trois lettres, et
                    le tableau de bord les affiche l'un sous l'autre. Y
                    coller le JSON par monnaie fait retomber le seuil
                    général à 5000, sans aucun message. /diag le signale
                    désormais dans `minimumsParMonnaie.alerte`.
  CHANGE_MINIMUMS   Minimum PAR MONNAIE :
                    {"USDT":20000,"USDT-BNB":2000,"USDT-ETH":50000}

                    Les frais de réseau n'ont rien à voir d'une chaîne à
                    l'autre — 13 à 27 TRX sur TRON, environ 0,20 $ sur BNB
                    Chain, jusqu'à 10 $ sur Ethereum. Sur une vente de
                    8 USDT, Ethereum prend entre douze et cent vingt-cinq
                    pour cent de l'opération, et l'utilisateur ne le
                    découvre qu'au moment de signer dans son portefeuille.

                    Une monnaie absente retombe sur CHANGE_MIN : ajouter
                    une chaîne sans penser à son seuil n'ouvre aucun trou.
                    Le plafond, lui, reste global — il borne un risque de
                    fraude, pas un coût de réseau.
  CHANGE_MAX        Plafond par opération, en francs (défaut 50000).
  CHANGE_NUMERO     Numéro Mobile Money du changeur, pour les ACHATS.
  CHANGE_NOM        Son nom, tel qu'il s'affiche.
  CHANGE_OPERATEUR  « Orange Money », « Moov »…
  CHANGE_DELAI      Délai de LIVRAISON annoncé, en minutes (défaut 30).
                    C'est la promesse commerciale : l'assistance répond
                    « ton échange prend N minutes » avec ce chiffre.
  CHANGE_PRIX_MINUTES
                    Combien de temps le PRIX reste garanti sur l'écran de
                    paiement. Non réglé, il vaut CHANGE_DELAI.

                    ─── POURQUOI DEUX RÉGLAGES ─────────────────────────

                    Il n'y en avait qu'un, et l'application s'en servait
                    pour son compte à rebours pendant que l'assistance
                    s'en servait pour annoncer le délai. Deux sens
                    opposés dans un seul nombre : allonger la garantie de
                    prix allongeait la promesse de livraison.

                    Or ils ne répondent pas à la même question. La
                    garantie borne le RISQUE DE MARCHÉ du changeur — plus
                    elle est longue, plus le cours peut bouger contre
                    lui. Le délai annoncé borne l'ATTENTE DU CLIENT, et
                    plus il est court, mieux c'est.

                    Les séparer permet de laisser au client le temps
                    d'aller payer sans promettre une livraison plus
                    lente.
  CHANGE_FENETRE_MINUTES
                    Ancienneté maximale d'un versement pour qu'il puisse
                    justifier une demande. Défaut 180 (trois heures), borné
                    entre 15 minutes et 7 jours.

                    Trois heures suffisent quand le client envoie depuis
                    son propre portefeuille. Pas quand il retire depuis une
                    plateforme d'échange dont la file traîne, part
                    travailler et revient le soir : ses fonds sont arrivés
                    à midi, et le relais lui répond « aucun versement ».

                    Élargir ne rouvre PAS la réutilisation d'un versement —
                    le marquage du txid s'en charge, pendant 24 h. Ce que
                    cette fenêtre borne, c'est qu'un versement d'il y a un
                    mois, légitime et jamais utilisé, serve aujourd'hui.
  CHANGE_MONNAIES   « USDT,BTC,ETH » — ce qu'il accepte à l'achat.
  TG_CHANGE_TOKEN   Jeton du bot Telegram. SECRET, jamais dans l'APK.
  TG_CHANGE_CHAT    Identifiant du groupe du changeur.
  TRONGRID_KEY      Facultatif : relève le quota de l'API TronGrid.

  ─── LES GARDE-FOUS ANTI-FRAUDE (v15) ───────────────────────────────

  CHANGE_MIN et CHANGE_MAX sont désormais APPLIQUÉS ICI, et pas seulement
  affichés. Avant la v15 ils n'étaient vérifiés que par l'application :
  une requête postée à la main sur cette adresse publique passait cinq
  millions de francs sans rien rencontrer. Un réglage qui n'est appliqué
  que par le client n'est pas un réglage.

  CHANGE_BLOQUES       « 70123456,64000000 ». Numéros refusés à l'entrée.
                       Les formes sont normalisées des deux côtés : avec
                       ou sans indicatif, avec ou sans espaces.
  CHANGE_MAX_PAR_JOUR  Demandes abouties par numéro et par jour (10).
                       N'empêche pas une fraude ; empêche d'en tenter
                       quarante dans la soirée, ce qui noierait le canal.
  CHANGE_MAX_PREMIER   Plafond de la PREMIÈRE opération d'un numéro
                       inconnu — par exemple 10000. ÉTEINT par défaut.
                       C'est le meilleur levier anti-fraude du
                       pair-à-pair, et il s'appuie sur une mémoire
                       évictable : un client régulier peut se retrouver
                       replafonné sans raison visible. Lire le commentaire
                       dans ordreChange avant de l'activer.

  /diag dit lesquels sont réellement actifs. Trois d'entre eux ne font
  rien tant qu'on ne les règle pas, et rien ne le signale autrement.

  ─── LA LECTURE DES SMS D'ENCAISSEMENT (v16) ────────────────────────

  Une vente se vérifie sur une chaîne publique. Un achat, non : le client
  paie par Orange Money. Mais l'OPÉRATEUR envoie un SMS au changeur à
  chaque encaissement — une affirmation d'Orange, pas du client.

  L'application compagnon (tools/changeur-sms) transmet ces SMS ici, et le
  relais les rapproche des demandes d'achat.

  CHANGE_SMS_TOKEN       ⚠️ SECRET, ET PAS CELUI DE TELEGRAM.

                         Le point d'entrée /change/sms est le seul du
                         Worker qui ÉCRIVE une affirmation sur laquelle de
                         la crypto partira. Ouvert, il serait pire que
                         l'absence de vérification : n'importe qui
                         déclarerait ses propres encaissements et les
                         achats passeraient en « vérifié ». On aurait
                         transformé une incertitude en fausse certitude.

                         CE JETON NE DOIT JAMAIS ENTRER DANS L'APK PUBLIC
                         DE VAULTEX. Il vit dans l'application compagnon,
                         installée à la main sur un seul téléphone et
                         jamais distribuée — c'est ce qui rend acceptable
                         qu'un appareil le porte.

                         Non réglé, tout le mécanisme est éteint et les
                         achats repartent comme avant la v16.

  CHANGE_MARQUAGE        ⚠️ SECRET, au moins 16 caractères. Active le
                         MARQUAGE DES MONTANTS sur les ventes.

                         Sans lui, le relais accepte « environ 2 USDT » à
                         1 % près. C'est agréable, et c'est précisément ce
                         qui permet de voler le versement d'un autre :
                         l'adresse du changeur est publique, n'importe qui
                         la surveille, voit arriver 2 USDT, et dépose une
                         demande pour les réclamer.

                         Avec lui, le relais impose un montant exact
                         dérivé de la référence — 2,004731 pour l'une,
                         2,009182 pour une autre. Deux demandes ne peuvent
                         plus se confondre, et nul ne peut prédire son
                         chiffre sans le secret.

                         `openssl rand -hex 24` en produit un bon. Un
                         secret trop court est REFUSÉ plutôt qu'accepté
                         en donnant l'illusion d'une protection : il se
                         retrouve par force brute dès qu'on observe un
                         couple (référence, montant), et les deux sont
                         publics.

                         Éteint par défaut : un relais sans ce réglage se
                         comporte exactement comme avant.

  CHANGE_USSD            Modèle de code USSD pré-rempli sur l'écran de
                         paiement d'un ACHAT, par exemple
                         « *144*2*1*{numero}*{montant}# ». Vide par
                         défaut : la syntaxe réelle d'Orange Money Burkina
                         n'a pas été mesurée, et un modèle deviné
                         enverrait quelqu'un valider un transfert vers un
                         numéro tronqué.
                         ⚠️ JAMAIS LE CODE SECRET dedans : une chaîne USSD
                         s'affiche en clair et reste dans le journal
                         d'appels. Deux emplacements admis, {numero} et
                         {montant} ; tout autre fait refuser le modèle.
                         Ce n'est PAS une intégration Orange : on ouvre le
                         composeur, l'utilisateur appuie, Orange exécute.

  CHANGE_SMS_EXPEDITEURS « OrangeMoney,MoovMoney ». Les SMS venant d'un
                         autre expéditeur sont écartés sans bruit : le
                         robot transmet ce qu'il voit, et ce qu'il voit
                         comprend les publicités et les messages privés.
                         Par défaut, la liste EXPEDITEURS_SMS.

  CE QUE ÇA NE PROUVE PAS : un identifiant d'expéditeur de SMS se
  falsifie. La règle du changeur ne bouge donc pas, et reste écrite dans
  chaque message — il n'envoie qu'après avoir vu l'argent sur son propre
  compte. Ce qui change, c'est qu'un faux reçu du client ne suffit plus.

  CHANGE_ADRESSES   ⚠️ CELUI-LÀ PORTE LA PREUVE DES VENTES.

                    Un objet JSON : {"USDT":"T...","BTC":"bc1..."}.

                    Ce sont les adresses où le changeur reçoit. Deux rôles,
                    et le second est le plus important : l'application les
                    affiche pour que le vendeur sache où envoyer, ET le
                    Worker s'en sert pour CHERCHER le versement sur la
                    chaîne.

                    C'est pourquoi l'adresse ne peut pas venir du
                    téléphone. Si l'application pouvait dire quelle adresse
                    surveiller, n'importe qui donnerait la sienne,
                    s'enverrait huit USDT à lui-même, et tout serait
                    « vérifié ». Elle vient d'ici, et d'ici seulement.

                    Une adresse mal collée se voit sur /diag : le bloc
                    `adressesChangeur` rend celles qui ont été REFUSÉES
                    avec la forme attendue, et TronGrid y est sondé sur
                    l'adresse réellement réglée.

                    La forme est vérifiée par monnaie : une adresse 0x
                    sous la clé « USDT » est écartée. Sans ce contrôle,
                    l'application l'afficherait à chaque vendeur, et des
                    USDT TRC-20 envoyés à une adresse Ethereum sont perdus
                    définitivement.

Aucune donnée personnelle ne transite ici : ni mnémonique, ni identifiant
d'utilisateur. Les adresses du changeur sont publiques — l'application les
montre à chaque vendeur — et les cours le sont aussi.

═══════════════════════════════════════════════════════════════════════════
LES RÉGLAGES QUI MANQUAIENT À CETTE LISTE
═══════════════════════════════════════════════════════════════════════════

Quinze réglages étaient lus par le code sans figurer nulle part ci-dessus.
Ce n'était pas une négligence d'écriture : chacun a été ajouté avec la
fonction qui l'emploie, et la liste n'a pas suivi.

C'EST CE QUI A PERMIS AU DÉFAUT DU 13 NOVEMBRE DE SURVIVRE. Deux endroits
lisaient `CHANGE_MARGE_FCFA_PAR_DOLLAR`, qui n'existe pas, et annonçaient
donc 25 FCFA de marge au lieu de 50. Un nom de réglage est une chaîne de
caractères : un nom faux ne lève pas, et un réglage absent ne se distingue
pas d'un réglage laissé par défaut. La seule chose qui aurait montré
l'erreur, c'est la comparaison entre ce que le code lit et ce qui est
écrit ici — et cette comparaison était impossible tant que la liste était
incomplète.

`verifier-reglages.mjs` la fait désormais, et refuse de se taire. À lancer
avec `verifier-version.mjs`, avant de déployer.

─── LES PRIX ───────────────────────────────────────────────────────────

  CHANGE_FRAIS_USD     Frais fixes d'un ACHAT, en dollars (défaut 0).
                       Couvrent le coût d'envoi de la crypto, quel que
                       soit le montant. Convertis au cours du MARCHÉ, sans
                       marge : c'est un coût répercuté, pas un bénéfice.
  CHANGE_FRAIS_USD_PAR_MONNAIE
                       Le même frais, mais PAR MONNAIE, en dollars.
                       Format {"USDT-SOL": 0.01, "USDT": 1}. Une monnaie
                       absente retombe sur CHANGE_FRAIS_USD.
                       UNE VALEUR DE ZÉRO EST UN RÉGLAGE, PAS UN VIDE :
                       elle rend l'envoi gratuit pour cette monnaie, au
                       lieu de la renvoyer au forfait.
  CHANGE_FACTEUR_MARGE Combien de fois la marge doit COUVRIR LES FRAIS
                       d'envoi, sur un ACHAT (défaut 1).

                       CE N'EST PAS UN MULTIPLICATEUR DE PRIX, et cette
                       ligne a dit le contraire. Elle ne touche NI le prix
                       d'achat NI le prix de vente : elle sert uniquement
                       au plancher de montant — `plancherMargeFcfa` dans
                       l'application — qui refuse un achat trop petit pour
                       que la marge couvre le gaz.

                       Lire « multiplie la marge » conduit a poser 2 en
                       croyant monter le prix, et a ne rien voir changer
                       d'autre que le minimum accepte. Le seul levier de
                       prix est CHANGE_MARGE, et il agit des DEUX cotes :
                       achat = cours + marge, vente = cours - marge.
  CHANGE_MINIMUMS_USD  Minimum par monnaie en DOLLARS, quand le seuil
                       dépend du coût réseau plutôt que d'un montant en
                       francs. {"USDT-ETH":15}
  CHANGE_PLAFONDS_USD  Plafond par monnaie en dollars, même principe.

─── LES CANAUX ET L'ÉQUIPE ─────────────────────────────────────────────

  CHANGE_WHATSAPP      Numéro affiché par l'assistance. Les trois ont une
  CHANGE_TELEGRAM      valeur par défaut dans le code : un relais déployé
  CHANGE_EMAIL         sans eux répond quand même.
  CHANGE_EQUIPE        « Nom|Poste;Nom|Poste », avec une photo facultative
                       en troisième champ : « Nom|Poste|photo.webp ». Sert
                       à l'écran À propos ET à l'assistance — une seule
                       liste, pour qu'elles ne se contredisent pas.

─── L'ASSISTANCE ───────────────────────────────────────────────────────

  CHANGE_IA_CLE        ⚠️ SECRET. Sans elle, l'assistance répond quand
                       même aux questions fréquentes, par les réponses
                       toutes faites, et avoue son ignorance pour le
                       reste.
  CHANGE_IA_MODELE     Modèle employé. Défaut : le moins cher qui réponde
                       bien à ces questions-là.
  CHANGE_IA_FOURNISSEUR Quelle maison interroger : « anthropic » (défaut),
                       « openai » ou « gemini ». Tout le reste — la
                       consigne, les réponses toutes faites, le filtre de
                       sortie, le plafond quotidien — ne change pas. Un
                       seul fournisseur est un seul point de panne, et ça
                       s'est vu : une clé refusée a mis l'assistance hors
                       service sans qu'on puisse la remettre en marche. Le
                       modèle par défaut suit le fournisseur ;
                       CHANGE_IA_MODELE le remplace dans les trois cas.

                       « gemini » EST LE SEUL GRATUIT. Mesuré le 19
                       novembre sur gemini-3.5-flash-lite : 15 requêtes
                       par minute, 250 000 jetons par minute, et 500 par
                       JOUR en palier gratuit. Le relais s'arrête à 300
                       (IA_MAX_JOUR) : le gratuit couvre donc tout ce que
                       ce relais peut émettre. La clé se crée sur
                       aistudio.google.com sans carte bancaire — ce qui
                       règle aussi le cas Anthropic, dont la vérification
                       d'identité avait échoué.
  CHANGE_DIAG_CLE      ⚠️ SECRET. Ouvre le texte des trente dernières
                       questions sur /diag?cle=… . SANS ELLE, /diag n'en
                       donne que le NOMBRE : /diag n'est protégé par rien,
                       et le texte d'une question de client n'a pas à être
                       lisible par Internet. Choisis n'importe quoi de
                       long ; la perdre ne casse rien.

─── LES CHAÎNES ────────────────────────────────────────────────────────

  CHANGE_NOEUD_SOLANA  Nœud RPC Solana personnel. Les nœuds publics
                       refusent les appels venant d'un centre de données ;
                       trois des quatre essayés étaient morts.
  CHANGE_CLE_ETHERSCAN Relève le quota de lecture sur Ethereum et BNB.
  CHANGE_TRANCHE_EVM   Nombre de blocs lus par appel. Une tranche à zéro
                       n'étant pas un réglage mais une faute de saisie,
                       elle retombe sur la valeur par défaut.

─── LE SECOND CANAL TELEGRAM ───────────────────────────────────────────

  TG_ADMIN_TOKEN       Bot et groupe de l'ADMINISTRATEUR — le tableau de
  TG_ADMIN_CHAT        bord, l'alerte de silence du robot. Séparés de
                       TG_CHANGE_* pour que le changeur ne reçoive pas les
                       chiffres d'exploitation.

                       Chacun retombe sur son équivalent CHANGE : un
                       relais à un seul canal fonctionne, tout arrive au
                       même endroit.

─── OÙ VONT LES AVIS ───────────────────────────────────────────────────

  Dans TG_CHANGE_CHAT, le groupe du changeur, sans rien à régler :
  c'est lui qui répond à l'assistance, donc c'est lui qui doit lire les
  plaintes. Voir `canalAvis` pour l'ordre complet et pour ce que ce
  choix impose — la route est publique.

  TG_AVIS_CHAT         Facultatives toutes les deux, et absentes
  TG_AVIS_TOKEN        aujourd'hui. Elles existent pour le jour où l'on
                       voudra un groupe séparé pour les formulaires ;
                       tant qu'elles ne sont pas posées, elles ne
                       changent rien.
═══════════════════════════════════════════════════════════════════════════
*/

/*
═══════════════════════════════════════════════════════════════════════════
LE NUMERO QUI DIT SI LE DEPLOIEMENT A PRIS
═══════════════════════════════════════════════════════════════════════════

Lisible sur /sante et /diag, et c'est le SEUL moyen de savoir quel code
tourne : wrangler ne rend aucune empreinte, et Cloudflare affiche un
identifiant de version qui ne dit rien du contenu.

IL DOIT MONTER A CHAQUE COMMIT QUI TOUCHE CE FICHIER. Il est reste a 73
pendant douze commits — l'analyseur de SMS, les cles de reference,
l'alerte de silence, les boutons de copie. Pendant tout ce temps /sante
repondait « 73 », et un deploiement reussi ressemblait exactement a un
deploiement oublie.

Un marqueur qui ne bouge pas est pire que pas de marqueur : il affirme
quelque chose de faux au moment ou l'on vient verifier.

`verifier-version.mjs` compare desormais ce numero a l'historique de git
et refuse de se taire quand il est en retard. Lancez-le avant de
deployer.
═══════════════════════════════════════════════════════════════════════════
*/
const VERSION = 123

const COINGECKO = 'https://api.coingecko.com'

/*
HÔTES BINANCE, PAR ORDRE DE PRÉFÉRENCE — CHOISIS SUR MESURE

`api.binance.com` répond 403 depuis un Worker, avec une page d'erreur
CloudFront : Binance filtre les adresses de centres de données, et
Cloudflare en est un. Même refus pour `api1` et `data-api.binance.vision`.

Seul `api-gcp.binance.com` a répondu 200. Ce n'est pas une déduction, c'est
une sonde exécutée depuis le Worker déployé — voir /diag, qui reste en
place pour refaire la mesure le jour où celui-ci se fermerait à son tour.

L'ordre compte : le premier hôte qui répond gagne. Les suivants ne coûtent
rien à conserver puisqu'ils parlent la même langue, et ils reprendront le
service si la situation s'inverse — ce genre de filtrage change sans
préavis.

Si TOUS venaient à tomber, le relais bascule sur CoinGecko (voir
coursSimples), et l'application garde de son côté son propre appel direct à
Binance depuis les connexions mobiles, qui ne sont pas filtrées.
*/
const HOTES_BINANCE = [
  'https://api-gcp.binance.com',
  'https://api.binance.com',
  'https://api1.binance.com',
]

/*
CoinGecko REFUSE les requêtes sans User-Agent descriptif — code 403, avec
un message qui explique la règle. Un navigateur en envoie un tout seul ;
`fetch` depuis un Worker, non. Sans cet en-tête, tout le chemin de repli
vers CoinGecko était mort, et l'erreur ressemblait à un problème de clé ou
de quota alors qu'il n'en était rien.
*/
const AGENT = 'VaultEx-Wallet/1.0 (+https://github.com/kamsman/vaultexproject)'

/** Parité fixe et légale du franc CFA avec l'euro. Ce n'est pas un cours. */
const XOF_PAR_EURO = 655.957

/*
Durées de cache.

Les cours changent en permanence, mais pas de façon perceptible en deux
minutes sur un écran de portefeuille. Ce délai est le rapport de
mutualisation : à 2 minutes, le marché est interrogé 720 fois par jour quel
que soit le nombre d'utilisateurs.

Les capitalisations et les courbes 7 jours bougent encore moins : 10 minutes.

Ce dernier chiffre n'est pas un détail de confort, c'est le poste de dépense
principal du quota. À 300 s, la seule liste marché consommait 8 640 appels
par mois et par centre de données — pour un plafond mensuel de 10 000. Elle
épuisait donc le quota à elle seule, ce qui laissait les jetons importés à
« Prix : $0 ». À 600 s, elle en consomme 4 320. Dix minutes de décalage sur
un classement par capitalisation ne se voient pas ; un quota épuisé, si.

CATALOGUE : le résultat d'une recherche (quelles monnaies existent, leur nom,
leur symbole, leur logo) ne contient AUCUN prix et ne change pas d'une
semaine à l'autre. Le garder 24 h est ce qui permet d'ouvrir les ~19 000
monnaies de CoinGecko sans peser sur le quota.
*/
const TTL_COURS = 120
const TTL_MARCHE = 600
/*
COURBES : /coins/markets filtré par `ids`, demandé par l'accueil pour la
forme de ses quatre mini-courbes. Une heure, parce que rien de ce qui se lit
sur ces cartes n'en dépend — le prix et la variation viennent de
/simple/price. Voir le commentaire du routage.
*/
const TTL_COURBES = 3600
/*
REGLAGES DU CHANGE : UNE MINUTE.

Assez court pour qu'une fermeture du service, ou une marge corrigee, soit
prise en compte presque tout de suite — c'est l'interet d'un reglage
distant. Assez long pour qu'un ecran rafraichi n'interroge pas le Worker a
chaque frappe.
*/
const TTL_PARAMETRES_CHANGE = 60
const TTL_CATALOGUE = 86400

/*
Identifiant CoinGecko → symbole Binance.

DOIT rester aligné sur CoinIds.kt côté application. Un identifiant absent
d'ici n'est pas une erreur : il bascule simplement sur CoinGecko. Mieux vaut
ça qu'une correspondance devinée, qui renverrait le cours d'une AUTRE
monnaie — l'erreur exacte qui a déjà touché ce projet, où SHIB et DAI
affichaient tous deux le prix de l'Ethereum.
*/
const SYMBOLE_BINANCE = {
  /*
  ═══════════════════════════════════════════════════════════════════════
  LE TETHER MANQUAIT, ET C'EST LA MONNAIE DE TOUT LE COMMERCE
  ═══════════════════════════════════════════════════════════════════════

  Les DEUX MOITIES du traitement de l'USDT etaient ecrites :

    · `b !== 'USDT'` plus bas l'exclut de l'appel a Binance, parce que
      la paire USDTUSDT n'existe pas ;
    · `if (base === 'USDT')` le valorise a 1 dollar, ce qui est la
      definition meme de ce jeton, et en deduit l'euro puis le franc.

  Il ne manquait que cette ligne-ci. Sans elle, `tether` n'etait jamais
  reconnu, tombait dans le repli CoinGecko, et la branche a 1 dollar
  n'etait JAMAIS atteinte — du code mort qui attendait son entree de
  table.

  CE QUE CA COUTAIT, mesure le 24 novembre :

      HTTP 429 — « You've reached 10,000 calls limit »

  Le plan Demo de CoinGecko plafonne a 10 000 appels par mois. Epuise,
  il emportait le prix de l'USDT — donc le TAUX FCFA, qui s'en deduit
  (voir `TauxFcfa.fcfaParDollar`), donc TOUT l'ecran de change. Le
  commerce entier de cette application dependait d'un quota gratuit,
  pour une valeur qui vaut un dollar par definition et n'a jamais eu
  besoin d'etre demandee a quiconque.

  Huitieme fois dans ce depot qu'une liste tenue a la main rate une
  entree sans lever la moindre erreur.
  ═══════════════════════════════════════════════════════════════════════
  */
  tether: 'USDT',
  bitcoin: 'BTC',
  /*
  LE DOGECOIN MANQUAIT AUSSI, et le test qui vient d'etre ecrit pour le
  tether l'a trouve du meme coup, des son premier passage.

  Neuvieme fois dans ce depot qu'une liste tenue a la main oublie cette
  chaine. Elle est branchee dans le portefeuille, l'historique, la
  cloche, l'echange, l'explorateur — et son COURS basculait encore sur
  CoinGecko a chaque rafraichissement.

  Il reste dans `incertains` plutot que dans `PAIRES_SURES` : un symbole
  inconnu fait rejeter l'appel ENTIER par Binance, et ce groupe-la porte
  le prix du Bitcoin. DOGEUSDT ne disparaitra sans doute jamais, mais
  « sans doute » ne vaut pas la peine de risquer les cinq autres.
  */
  dogecoin: 'DOGE',
  ethereum: 'ETH',
  binancecoin: 'BNB',
  solana: 'SOL',
  tron: 'TRX',
  'usd-coin': 'USDC',
  dai: 'DAI',
  'shiba-inu': 'SHIB',
  chainlink: 'LINK',
  'pancakeswap-token': 'CAKE',
  pepe: 'PEPE',
  uniswap: 'UNI',
  aave: 'AAVE',
  'wrapped-bitcoin': 'WBTC',
}

/*
Paires dont l'existence chez Binance ne fait aucun doute.

Binance rejette l'appel ENTIER avec un code 400 dès qu'un seul symbole est
inconnu. Une paire de jeton peut être retirée de la cote du jour au
lendemain ; la mettre dans le même appel que Bitcoin, c'est accepter que son
retrait fasse disparaître le prix du Bitcoin. Ce groupe reste donc minimal —
les cinq monnaies natives et l'euro, qui sert de pivot de conversion.
*/
const PAIRES_SURES = new Set(['BTC', 'ETH', 'BNB', 'SOL', 'TRX'])

/*
═══════════════════════════════════════════════════════════════════════════
UN COMPTEUR ÉPINGLÉ, PAS UN MESSAGE PAR JOUR
═══════════════════════════════════════════════════════════════════════════

J'avais d'abord écrit un résumé quotidien : un message posté chaque soir
avec les chiffres et l'écart depuis la veille. Ce n'est pas ce qu'il
fallait.

UN MESSAGE PAR JOUR DEVIENT UNE LISTE À FAIRE DÉFILER. Au bout d'un mois,
trente messages presque identiques enterrent ceux qui disaient quelque
chose — et pour connaître le total d'aujourd'hui, il faut chercher le plus
récent dans le fil.

Le canal portait déjà la bonne forme sous les yeux : « VaultEx —
installations : 223 », épinglé, modifié sur place. UN SEUL MESSAGE, TOUJOURS
À JOUR, lisible en haut du canal sans rien faire défiler.

─── IL SE MET À JOUR QUAND IL Y A QUELQUE CHOSE À DIRE ───────────────────

À chaque demande aboutie, et une fois par jour. Le premier garde le
chiffre vrai à la minute ; le second rafraîchit la ligne du robot, qui
vieillit toute seule même sans opération.

─── ET IL PORTE L'ÉTAT DU ROBOT ──────────────────────────────────────────

Parce que c'est la ligne qu'on veut voir sans la chercher, et qu'un
tableau épinglé est exactement l'endroit où l'on ne cherche pas.

─── L'IDENTIFIANT DU MESSAGE VIT DANS KV ─────────────────────────────────

Pas dans le message épinglé lui-même, comme le fait le compteur
d'installations de l'application. Lui relit le texte épinglé et en extrait
le nombre — ce qui marche tant qu'il n'y a qu'un épinglé, et casse dès
qu'il y en a deux.

On garde donc notre propre identifiant. Les deux compteurs coexistent sans
se marcher dessus, et celui-ci survit à un épinglage fait à la main.

ÉCHOUER ICI NE DOIT RIEN CASSER. Ce tableau est un confort ; une demande
qui aboutit compte plus que son affichage. Tous les appels sont donc
avalés en silence, et le pire qui puisse arriver est un chiffre en retard.
═══════════════════════════════════════════════════════════════════════════
*/
/*
═══════════════════════════════════════════════════════════════════════════
L'ALERTE DE SILENCE — PRÉVENIR VITE, MAIS UNE SEULE FOIS
═══════════════════════════════════════════════════════════════════════════

POURQUOI ELLE EXISTE. Le téléphone du changeur se décharge, s'éteint, ou
l'application est forcée à l'arrêt. L'encaissement d'un client arrive alors
dans le vide.

Le rattrapage du robot (version 1.1) repêche le SMS au rallumage — mais la
fenêtre de rapprochement du relais est de TROIS HEURES. Au-delà, le SMS
arrive et le paiement est refusé quand même : « encaissement trop ancien ».
Le rattrapage sauve une coupure courte, pas une nuit entière.

Donc ce qui compte vraiment, c'est d'être prévenu AVANT que des clients
paient dans le vide. Le tableau de bord ne le dit que tous les trois
jours : largement trop tard.

─── POURQUOI ON NE PRÉVIENT QU'AU CHANGEMENT ───────────────────────────

Une alerte horaire répétée pendant deux jours est une alerte qu'on cesse
de lire, et c'est pire que pas d'alerte du tout : le jour où elle compte,
elle ressemble aux cinquante précédentes.

On ne parle donc QUE quand l'état bascule. Silencieux → une alerte.
Revenu → un message de reprise, qui vaut autant : il dit que c'est réglé,
et évite d'aller vérifier un téléphone qui marche.

Entre les deux, rien. Le cron tourne toutes les heures et se tait.

─── CE QU'ON NE SIGNALE PAS, ET POURQUOI ────────────────────────────────

« jamais vu » n'est pas une panne : c'est une installation neuve, ou un
changeur qui n'a pas encore reçu son premier encaissement. Alerter
là-dessus ferait sonner le canal avant le premier client.

« non attendu » non plus — `CHANGE_SMS_TOKEN` n'est pas posée, donc aucun
robot n'est censé parler.
═══════════════════════════════════════════════════════════════════════════
*/
async function surveillerRobot(env) {
  const token = env?.TG_ADMIN_TOKEN || env?.TG_CHANGE_TOKEN
  const chat = env?.TG_ADMIN_CHAT
  if (!token || !chat) return

  const vie = await silenceRobotVivant(env)
  // Ni robot attendu, ni premier SMS : rien à surveiller.
  if (vie === null || !Number.isFinite(vie)) return

  const etat = vie > SILENCE_SMS_MS ? 'silencieux' : 'vivant'
  const connu = await lireBrut('robotetat', 'dernier')
  if (connu === etat) return

  /*
  LE PREMIER PASSAGE NE PARLE PAS.

  Sans mémoire, le déploiement de cette fonction enverrait une alerte sur
  un robot parfaitement sain, simplement parce qu'on ne savait rien de
  lui. On enregistre l'état et on attend le prochain basculement.
  */
  await ecrireBrut('robotetat', 'dernier', etat, 30 * 86400)
  if (connu === null) return

  const texte = etat === 'silencieux'
    ? [
        '\u{1F7E0} Robot SMS silencieux ' + depuisQuand(vie),
        '',
        "Le telephone du changeur est peut-etre eteint, decharge, ou",
        "l'application forcee a l'arret.",
        '',
        "CE QUI SE PASSE PENDANT CE TEMPS : un client qui paie n'est pas",
        'verifie. Le robot repechera son SMS au rallumage, mais au-dela de',
        '3 h le relais le refusera — « encaissement trop ancien ».',
        '',
        "A FAIRE : rallumer le telephone et rouvrir l'application du robot.",
      ].join('\n')
    : [
        '\u{1F7E2} Robot SMS de nouveau vivant',
        '',
        'Dernier encaissement entendu ' + depuisQuand(vie) + '.',
        'Les SMS recus pendant la coupure ont pu etre repeches, dans la',
        'limite des 3 h de la fenetre de rapprochement.',
      ].join('\n')

  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ chat_id: String(chat), text: texte }).toString(),
  })
}

async function majTableau(env) {
  /*
  ═══════════════════════════════════════════════════════════════════════
  CE TABLEAU N'A RIEN À FAIRE DANS LE CANAL DU CHANGEUR
  ═══════════════════════════════════════════════════════════════════════

  J'avais écrit `TG_ADMIN_CHAT || TG_CHANGE_CHAT`, par symétrie avec le
  reste du fichier. Le repli a joué : `TG_ADMIN_CHAT` n'était pas réglée,
  et le tableau est allé s'épingler chez le changeur.

  CE N'ÉTAIT PAS UN ACCIDENT DE CONFIGURATION, MAIS UNE ERREUR DE
  CONCEPTION. Les deux canaux ne servent pas les mêmes gens :

    Vaultex-Change          le poste de travail du changeur. Une demande,
                            un message. Il y travaille, il ne veut pas
                            qu'on y affiche des totaux qui ne le
                            concernent pas.

    Vaultex Administration  le tableau de bord du propriétaire. Les
                            installations y sont déjà comptées.

  Un repli est bon quand les deux destinations sont acceptables. Ici la
  seconde ne l'est pas — alors on n'y retombe pas, et le tableau ne paraît
  nulle part tant que `TG_ADMIN_CHAT` n'est pas posée.

  SE TAIRE VAUT MIEUX QUE SE TROMPER DE CANAL : un tableau absent se
  remarque et se corrige en une variable ; un tableau au mauvais endroit
  encombre le travail de quelqu'un d'autre, et personne ne sait d'où il
  sort.
  ═══════════════════════════════════════════════════════════════════════
  */
  const token = env?.TG_ADMIN_TOKEN || env?.TG_CHANGE_TOKEN
  const chat = env?.TG_ADMIN_CHAT
  if (!token || !chat) return

  const c = await lireCompteurs(env)
  const vie = await silenceRobotVivant(env)

  const robot = vie === null ? '\u26AA Robot : non attendu'
    : !Number.isFinite(vie) ? '\u{1F534} Robot : jamais vu'
    : vie > SILENCE_SMS_MS ? `\u{1F7E0} Robot : silencieux ${depuisQuand(vie)}`
    : `\u{1F7E2} Robot : vivant ${depuisQuand(vie)}`

  const parMonnaie = Object.entries(c.parMonnaie)
    .filter(([, v]) => v.achats > 0 || v.ventes > 0)
    .map(([m, v]) => `${m} ${v.achats}/${v.ventes}`)
    .join('  \u00b7  ')

  const texte = [
    '\u{1F4CA} VaultEx \u2014 change',
    `Achats : ${c.achats}   Ventes : ${c.ventes}`,
    `Volume : ${c.volumeTotalFcfa.toLocaleString('fr-FR')} FCFA`,
    parMonnaie ? `(achats/ventes) ${parMonnaie}` : null,
    robot,
  ].filter((l) => l !== null).join('\n')

  const appel = async (methode, params) => {
    const corps = new URLSearchParams(params)
    const r = await fetch(`https://api.telegram.org/bot${token}/${methode}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: corps.toString(),
    })
    return r.ok ? await r.json() : null
  }

  const idGarde = await lireBrut('stat', 'tableau')
  const id = Number(idGarde)
  if (idGarde && Number.isFinite(id) && id > 0) {
    /*
    MODIFIER UN MESSAGE DONT LE TEXTE N'A PAS CHANGÉ rend une erreur
    Telegram — « message is not modified ». Elle est sans conséquence, et
    c'est pour ça qu'on ne la distingue pas d'un vrai échec : dans les
    deux cas il n'y a rien à faire.
    */
    const ok = await appel('editMessageText', {
      chat_id: String(chat), message_id: String(id), text: texte,
    })
    if (ok) return
    // L'identifiant ne vaut plus rien — message supprimé, canal changé.
    // On en recrée un plutôt que de rester muet pour toujours.
  }

  const cree = await appel('sendMessage', {
    chat_id: String(chat), text: texte, disable_notification: 'true',
  })
  const neuf = cree?.result?.message_id
  if (!neuf) return
  await ecrireBrut('stat', 'tableau', String(neuf), GARDE_COMPTEURS)
  // Épinglé SANS notifier : un tableau de bord ne réveille personne.
  await appel('pinChatMessage', {
    chat_id: String(chat), message_id: String(neuf), disable_notification: 'true',
  })
}

export default {
  /*
  LE DÉCLENCHEUR PLANIFIÉ RAFRAÎCHIT LA LIGNE QUI VIEILLIT TOUTE SEULE.

  Les chiffres, eux, se mettent à jour au passage de chaque demande : ils
  n'ont pas besoin de rendez-vous. Mais « Robot : vivant depuis 2 h »
  devient faux sans que rien ne se passe — c'est le propre d'une durée.

  LE RYTHME EST DE TROIS JOURS, ET IL FAUT EN CONNAÎTRE LE PRIX. La ligne
  du robot bascule à l'orange après six heures de silence — mais ce
  basculement n'est AFFICHÉ qu'au passage suivant. Un robot tombé le
  lendemain d'un envoi se voit donc jusqu'à trois jours plus tard.

  C'est un compromis assumé, pas un oubli : le canal reste lisible, et
  c'est ce qui avait été demandé. Pour être prévenu plus tôt il faudrait
  un second déclencheur, plus fréquent, qui n'écrirait QUE si la ligne
  vient de changer — sinon on retombe sur le bruit qu'on fuyait.

  Et si la ligne affiche « Robot : non attendu », ce n'est pas le robot :
  c'est `CHANGE_SMS_TOKEN` qui n'est pas posée.

  Son heure est dans wrangler.toml, pas ici : on la change sans toucher à
  un fichier de huit mille lignes.

  IL N'A PAS LE DROIT DE LEVER. Une exception dans un `scheduled` est
  invisible — pas de requête, pas de réponse, personne pour la voir.
  */
  async scheduled(evenement, env, ctx) {
    poserMemoire(env)
    /*
    DEUX HORAIRES, DEUX TRAVAUX, ET ILS NE SE CONFONDENT PAS.

    Le tableau de bord est une LECTURE : des totaux qu'on consulte quand on
    veut. Tous les trois jours suffit, et c'est ce qui a été demandé — un
    canal lisible.

    L'alerte de silence est un ÉVÉNEMENT : quelque chose vient de casser,
    et chaque heure qui passe est un client qui peut payer dans le vide.
    Elle a donc son propre horaire, bien plus serré.

    Les mettre au même rythme obligerait à choisir entre un canal bruyant
    et une alerte qui arrive trois jours trop tard. On ne choisit pas : la
    surveillance se tait tant que rien ne change, donc sa fréquence ne
    coûte rien en bruit.

    L'horaire exact vient de wrangler.toml. On reconnaît lequel a
    déclenché par `evenement.cron` — et si Cloudflare n'en donne pas, on
    fait les deux : se taire par prudence serait rater l'alerte.
    */
    const quotidien = String(evenement?.cron ?? '')
    const estTableau = quotidien.includes('*/3')
    const estSurveillance = quotidien.startsWith('17 ')

    if (estTableau || (!estTableau && !estSurveillance)) {
      ctx.waitUntil(majTableau(env).catch(() => {}))
    }
    if (estSurveillance || (!estTableau && !estSurveillance)) {
      ctx.waitUntil(surveillerRobot(env).catch(() => {}))
    }
  },

  async fetch(requete, env) {
    /*
    LA MÉMOIRE EST POSÉE AVANT TOUT LE RESTE.

    Oubliée, rien ne casse visiblement : le relais retombe sur le cache et
    recommence à perdre ses demandes en silence. C'est précisément le mode
    de panne qu'on vient de corriger, donc cette ligne vient en premier,
    avant même le routage.
    */
    poserMemoire(env)

    const url = new URL(requete.url)

    /*
    ═══════════════════════════════════════════════════════════════════
    LES IMAGES DES ANNONCES
    ═══════════════════════════════════════════════════════════════════

    Une annonce part par Firebase, et Android télécharge son bandeau
    depuis une ADRESSE HTTPS PUBLIQUE — pas depuis un fichier local. Il
    fallait donc héberger l'image quelque part.

    LA CONVENTION PRÉCÉDENTE NE MARCHAIT PAS. Elle pointait sur
    `raw.githubusercontent.com/<dépôt>/master/<chemin>`, ce qui suppose
    que le fichier soit sur la branche par défaut. Le travail se fait sur
    une branche ; l'adresse rendait donc 404, et l'annonce partait sans
    bandeau — sans que rien ne le signale, puisqu'une image injoignable
    n'empêche pas la notification.

    LE RELAIS EST DÉJÀ UNE ADRESSE PUBLIQUE, déjà déployée, et elle nous
    appartient. Pas de service de plus, pas de compte de plus, et aucune
    dépendance à l'état d'une branche git.

    ─── CE QU'ON SERT, ET CE QU'ON REFUSE ─────────────────────────────

    Des images, et rien d'autre. Le type est déduit de l'extension et
    la liste est fermée : servir un HTML depuis ce domaine en ferait une
    page de notre origine, donc un endroit où un script hostile
    s'exécuterait avec notre nom. Une extension inconnue est refusée.

    ─── POURQUOI KV PLUTÔT QUE DES FICHIERS STATIQUES ─────────────────

    Les fichiers statiques de Workers changent la façon dont les requêtes
    sont distribuées À L'ENTRÉE, avant notre code. Sur un relais qui
    décide si un paiement est confirmé, vingt lignes qu'on écrit valent
    mieux qu'un comportement de plateforme qu'on ne maîtrise pas.

    ─── DÉPOSER UNE IMAGE ─────────────────────────────────────────────

        cd tools/relais-cours
        npx wrangler kv key put --config wrangler.toml --remote \
          --binding MEMOIRE "img:directeur.png" --path ../../photo.png

    Puis vérifier, AVANT d'envoyer à tout le monde :

        node tools/annonces/verifier-banniere.mjs \
          https://<relais>/img/directeur.png
    ═══════════════════════════════════════════════════════════════════
    */
    if (url.pathname.startsWith('/img/')) {
      return await servirImage(url, env)
    }

    // Sonde de vie : permet de vérifier le déploiement sans lancer l'app.
    /*
    ELLE EST PUBLIQUE ET SANS JETON, et c'est le but : Google Play doit
    pouvoir l'ouvrir, et n'importe qui aussi, AVANT d'installer quoi que
    ce soit. Une politique de confidentialite derriere une condition
    n'est pas une politique de confidentialite.
    */
    if (url.pathname === '/confidentialite') {
      return pageConfidentialite()
    }

    if (url.pathname === '/' || url.pathname === '/sante') {
      // VERSION : à incrémenter à chaque modification de ce fichier.
      // Sans elle, impossible de savoir si le code déployé est bien le
      // dernier — on a perdu du temps à corriger un défaut déjà corrigé,
      // simplement parce que l'ancienne version tournait encore.
      return json({
        ok: true,
        service: 'relais-cours-vaultex',
        version: VERSION,
        /*
        « DEGRADE » NE DOIT JAMAIS ETRE UNE SURPRISE.

        Sans liaison KV le relais fonctionne — et oublie. Le dire sur la
        sonde de vie, qu'on ouvre a chaque deploiement, est le seul moyen
        de s'en apercevoir autrement que par une vente perdue.
        */
        memoire: MEMOIRE ? 'KV (durable)' : 'cache (FRAGILE — lie un espace KV nomme MEMOIRE)',
        /*
        ═══════════════════════════════════════════════════════════════
        LE MARQUAGE SE TAIT QUAND IL S'ETEINT, ET C'EST LE PROBLEME
        ═══════════════════════════════════════════════════════════════

        Il ne s'active que si CHANGE_MARQUAGE existe et fait seize
        caracteres. Absente ou trop courte, le relais retombe sur le
        montant rond — les ventes continuent de fonctionner, rien ne
        s'affiche nulle part, et l'adresse du changeur redevient
        surveillable : on voit arriver le versement de quelqu'un, on
        depose une demande du meme montant, on se fait payer a sa place.

        C'est exactement le raisonnement qui a mis `memoire` sur cette
        sonde. Une protection qui disparait sans bruit doit etre lisible
        la ou l'on regarde apres chaque deploiement — et on ne regarde
        qu'ici. `/diag/pourquoi` le disait deja, mais il demande une
        monnaie et une reference, donc on ne l'ouvre jamais.

        ON NE REND QUE L'ETAT. Ni la valeur, ni sa longueur : la sonde
        est publique, et la longueur d'un secret est deja un
        renseignement sur lui.
        ═══════════════════════════════════════════════════════════════
        */
        marquage: marquageActif(env)
          ? 'actif'
          : 'INACTIF — regle CHANGE_MARQUAGE (16 caracteres au moins)',
      })
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    TOUT CE QUI COMMENCE PAR /diag DEMANDE LA CLE
    ═══════════════════════════════════════════════════════════════════════

    `/diag` ETAIT OUVERT A TOUS, et une seule requete y declenche VINGT-HUIT
    appels sortants : huit sources de cours, douze noeuds RPC, TronGrid,
    Blockstream, trois noeuds Solana, deux appels Telegram, un au
    fournisseur d'assistance.

    L'adresse de ce relais figure dans un depot public. N'importe qui
    pouvait donc l'appeler en boucle et :

      — epuiser le quota CoinGecko, que ce fichier designe lui-meme comme
        « le poste de depense principal » — et un quota epuise, c'est
        « Prix : $0 » sur tous les telephones ;
      — faire limiter le worker par les noeuds RPC, qui comptent par IP et
        voient une adresse Cloudflare partagee ;
      — marteler l'API Telegram avec getMe et getChat.

    Aucune de ces trois consequences n'est une fuite de donnees. Toutes
    les trois cassent le service pour les utilisateurs, sans rien laisser
    voir dans les journaux d'erreur — les appels reussissent, c'est le
    quota qui tombe.

    CE QU'IL REVELAIT AUSSI : le nom du bot Telegram, le titre du groupe,
    l'etat du lecteur de SMS, le fournisseur et le modele d'assistance.
    Rien de fatal, mais rien qui regarde un inconnu.

    ─── SANS CLE, FERME ──────────────────────────────────────────────────

    C'est la regle que ce fichier applique deja au journal des questions :
    « Un reglage absent ferme. » Elle vaut d'autant plus ici que l'ouvert
    ne coute pas qu'un secret — il coute un quota.

    `/sante` reste public : il ne fait AUCUN appel sortant et ne rend que
    la version et l'etat de la memoire. C'est la sonde de disponibilite,
    et la fermer n'aurait protege de rien.
    ═══════════════════════════════════════════════════════════════════════
    */
    if (url.pathname.startsWith('/diag')) {
      const refus = refusDiag(env, url.searchParams)
      if (refus) return refus
    }

    if (url.pathname === '/diag') {
      return await diagnostic(env, url.searchParams)
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    /diag/plages — COMBIEN DE BLOCS CHAQUE NŒUD ACCEPTE-T-IL VRAIMENT ?
    ═══════════════════════════════════════════════════════════════════════

    J'ai écrit deux fois une limite dans ce fichier en la supposant : deux
    mille blocs, puis cinq cents, « qui passe partout ». Les deux fois le
    relais a répondu « limit exceeded » en production, et les deux fois
    l'essai de vente s'est arrêté là.

    Cette sonde-ci ne suppose rien. Elle demande le MÊME appel que la
    vérification — même contrat, mêmes sujets — à des largeurs croissantes,
    et s'arrête au premier refus de chaque nœud. Ce qu'elle rend est la
    limite réelle, et non une hypothèse sur la limite.

    ─── POURQUOI ELLE VIT DANS LE RELAIS ────────────────────────────────

    Parce qu'une mesure faite depuis un PC de maison ne vaut pas ici. Les
    points d'entrée publics limitent PAR IP, et un Worker sort par des
    adresses Cloudflare partagées avec tous les robots du monde. Ce même
    fichier porte déjà la trace du phénomène : `api.binance.com` répond
    403 depuis un Worker et parfaitement depuis un navigateur.

    La seule mesure qui décrit ce que vit le relais est celle que le relais
    fait lui-même.
    ═══════════════════════════════════════════════════════════════════════
    */
    if (url.pathname === '/diag/plages') {
      return await diagnostiquerPlages(env, url.searchParams)
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    /diag/etherscan — LA SOURCE RÉPOND-ELLE, ET DANS QUELLE FORME ?
    ═══════════════════════════════════════════════════════════════════════

    Deux questions distinctes, et c'est pour ça que cette sonde existe
    plutôt qu'un simple essai de vente.

    1. ETHERSCAN RÉPOND-IL À UN WORKER ? On ne peut pas le déduire. Ce
       fichier porte deux contre-exemples : `api.binance.com` répond 403
       depuis Cloudflare, et les sept nœuds BSC viennent de refuser
       `eth_getLogs` depuis la même IP alors qu'ils l'acceptent ailleurs.

    2. LES CHAMPS PORTENT-ILS LES NOMS QUE J'ATTENDS ? `hash`, `to`,
       `contractAddress`, `tokenDecimal`, `value`, `timeStamp`. Si l'un
       d'eux est nommé autrement, le tri ne lèvera AUCUNE erreur : il
       rendra simplement « rien trouvé » sur tous les versements, et on
       chercherait le défaut du côté de la chaîne pendant des heures.

    La sonde rend donc les NOMS DE CHAMPS du premier enregistrement, et
    dit lesquels manquent parmi ceux dont le tri a besoin. Elle ne rend
    jamais la clé, ni l'URL qui la contient.
    ═══════════════════════════════════════════════════════════════════════
    */
    if (url.pathname === '/diag/etherscan') {
      return await diagnostiquerEtherscan(env, url.searchParams)
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    /diag/transferts — LA MÉTHODE ENRICHIE RÉPOND-ELLE, ET DANS QUELLE FORME ?
    ═══════════════════════════════════════════════════════════════════════

    Même raison d'être que /diag/etherscan, et même piège : si
    `rawContract.decimal` s'appelait autrement, le tri ne lèverait AUCUNE
    erreur — il rendrait « rien trouvé » sur tout versement, et on
    chercherait du côté de la chaîne pendant des heures.

    Deux choses s'y vérifient qu'on ne peut pas déduire : que le nœud sert
    `alchemy_getAssetTransfers` sur BNB — ce n'est pas vrai de toutes les
    chaînes — et que les champs portent les noms attendus.
    ═══════════════════════════════════════════════════════════════════════
    */
    if (url.pathname === '/diag/transferts') {
      return await diagnostiquerTransferts(env, url.searchParams)
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    /diag/pourquoi — « ABSENT » NE DIT PAS POURQUOI, ET C'EST LE PROBLÈME
    ═══════════════════════════════════════════════════════════════════════

    `absent` affirme une seule chose : aucun transfert n'a passé TOUS les
    contrôles. Il ne dit ni combien de transferts ont été regardés, ni
    lequel a échoué sur quoi.

    Or les causes possibles ne se corrigent pas de la même façon :

      — le montant diffère de quelques centièmes ⇒ la commission de
        l'exchange a été retranchée, et il faut viser « vous recevrez » ;
      — le versement précède la demande ⇒ l'antériorité, donc l'ordre des
        gestes ;
      — les décimales lues ne sont pas 18 ⇒ la forme de la réponse ;
      — rien du tout n'a été lu ⇒ le versement n'est pas arrivé.

    Sans ce point d'entrée, chacune demandait un aller-retour : une
    hypothèse, un déploiement, un essai. On en a fait quatre.

    ─── IL REJOUE LE TRI, IL NE LE RÉIMPLÉMENTE PAS ─────────────────────

    Un diagnostic qui recopierait les contrôles finirait par décrire un
    code qui n'est plus celui qui tourne — et mentirait au pire moment.
    Celui-ci décrit chaque contrôle PUIS appelle le vrai sélecteur, et
    signale lui-même tout désaccord entre les deux.
    ═══════════════════════════════════════════════════════════════════════
    */
    if (url.pathname === '/diag/pourquoi') {
      return await diagnostiquerPourquoi(env, url.searchParams)
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    CHANGE FCFA — LES DEUX POINTS D'ENTRÉE, ET POURQUOI ILS SONT ICI
    ═══════════════════════════════════════════════════════════════════════

    Un utilisateur achète ou vend de la crypto contre des francs, auprès
    d'un changeur joignable par Telegram. VaultEx affiche, calcule et trace ;
    l'argent va d'Orange Money à Orange Money, la crypto d'un portefeuille à
    l'autre. Rien ne transite par nous.

    POURQUOI LE RELAIS ET NON L'APPLICATION. Le jeton du bot Telegram est
    aujourd'hui compilé dans l'APK. Quiconque décompile l'application le
    récupère — dix minutes avec des outils gratuits. Tant qu'il ne sert
    qu'à des alertes d'administration, c'est une nuisance. Pour des ORDRES
    sur lesquels un changeur agit, ce serait un vol : on forge un résumé
    crédible, le changeur envoie la crypto, personne n'a jamais payé.

    Le jeton vit donc ici, dans les secrets du Worker, et le téléphone ne
    l'a jamais. Forger un ordre redevient « casser ce serveur » au lieu de
    « décompiler une application ».

    CE QUE CELA NE PROTÈGE PAS, ET IL FAUT LE DIRE. Cette adresse est
    publique : n'importe qui peut y poster un faux ordre. C'est inévitable
    — l'application est distribuée, aucun secret qu'elle porterait ne
    resterait secret. La vraie protection n'est pas technique, elle est
    dans la règle du changeur : IL N'ENVOIE QU'APRÈS AVOIR VU LES FONDS SUR
    SON PROPRE COMPTE. Un faux ordre ne coûte alors que du bruit, et c'est
    pour borner ce bruit qu'il y a une limite de débit.
    ═══════════════════════════════════════════════════════════════════════
    */
    if (url.pathname === '/change/parametres') {
      return await parametresChange(env)
    }

    if (url.pathname === '/change/ordre' && requete.method === 'POST') {
      return await ordreChange(requete, env)
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    /change/compteurs — LES CHIFFRES DU SERVICE
    ═══════════════════════════════════════════════════════════════════════

    Combien d'achats, combien de ventes, quel volume, sur quelle chaîne.
    Comptés par `compterOrdre` au passage de chaque demande aboutie.

    EN LECTURE SEULE ET SANS JETON, comme `/diag` et `/sante`. Ce sont des
    totaux agrégés : ils ne nomment ni client, ni numéro, ni référence, et
    ne disent rien que le canal du changeur ne dise déjà demande par
    demande. Les protéger demanderait un secret de plus à distribuer, pour
    cacher ce qui se compte de toute façon dans Telegram.

    SANS CACHE. Un chiffre de tableau de bord qu'on relit trente secondes
    après une opération doit l'inclure. Une minute de cache ferait douter
    du comptage lui-même, et c'est exactement ce qu'on ne veut pas d'un
    compteur.
    ═══════════════════════════════════════════════════════════════════════
    */
    if (url.pathname === '/change/compteurs') {
      return json(await lireCompteurs(env), 0)
    }

    /*
    LES ACTUALITES. Cachees quinze minutes cote relais ; le `ttl` dit au
    telephone de ne pas redemander avant cinq minutes, ce qui lisse les
    ouvertures d'ecran sans retarder une actualite de plus d'un quart
    d'heure.
    */
    if (url.pathname === '/actus') {
      return json(await actualites(env, url.origin), 300)
    }

    /*
    ═══════════════════════════════════════════════════════════════════
    L'ÉQUIPE — POUR L'ÉCRAN « À PROPOS »
    ═══════════════════════════════════════════════════════════════════

    LA MÊME LISTE QUE CELLE DE L'ASSISTANCE, et c'est tout l'intérêt.
    Recopier les noms dans l'application aurait créé deux vérités : le
    jour où quelqu'un change de poste, on corrige un endroit, on oublie
    l'autre, et l'assistance annonce un titre que l'écran dément.

    Un seul réglage — CHANGE_EQUIPE — nourrit les deux.

    L'ADRESSE DE LA PHOTO EST CONSTRUITE ICI. Le réglage ne porte qu'un
    nom de fichier ; le relais sait, lui, sur quel domaine il tourne.
    C'est aussi ce qui évite d'écrire l'adresse du relais en dur dans
    l'application, où elle serait fausse pour tout déploiement futur.

    Une heure de cache : une équipe ne change pas dans la journée, et
    l'écran s'ouvre rarement.
    ═══════════════════════════════════════════════════════════════════
    */
    if (url.pathname === '/equipe') {
      const equipe = equipeVaultex(env).map((e) => ({
        nom: e.nom,
        poste: e.poste,
        photo: e.photo ? `${url.origin}/img/${e.photo}` : '',
      }))
      return json({ equipe, quand: Date.now() }, 3600)
    }

    /*
    LA MÊME VÉRIFICATION, EN LECTURE SEULE.

    L'application interroge ce point d'entrée pendant que l'utilisateur
    attend, et lui dit « transfert trouvé » avant qu'il appuie sur le
    bouton. C'est le même code que celui qui décidera du marquage de son
    ordre : s'il répond vert ici, il répondra vert là.

    IL NE MARQUE RIEN COMME SERVI. Un sondage qui consommerait le txid
    rendrait l'ordre suivant « deja_servi » — l'application se serait
    volé sa propre preuve. Le marquage n'a lieu qu'au dépôt de l'ordre.

    PAS DE CACHE : on y revient toutes les quinze secondes en attendant
    qu'un transfert apparaisse, et une réponse de dix secondes d'âge
    répondrait « pas encore » alors que c'est arrivé.
    */
    /*
    LE ROBOT SMS DU CHANGEUR POSTE ICI.

    Le point d'entrée le plus sensible du Worker : tout le reste ne fait
    que lire, celui-ci écrit une affirmation sur laquelle de la crypto
    partira. Il exige un jeton — voir recevoirSms, qui explique pourquoi
    ce jeton ne doit jamais entrer dans l'APK public.
    */
    /*
    ═══════════════════════════════════════════════════════════════════════
    /change/otp — LE CLIENT PROUVE QU'IL CONTRÔLE SON NUMÉRO
    ═══════════════════════════════════════════════════════════════════════

    LE TROU QU'IL BOUCHE. Sur une vente, le client tape le numéro où il
    veut recevoir ses francs. Un chiffre de travers, et le changeur envoie
    l'argent à un inconnu — irréversiblement, sans recours. Rien
    n'empêchait ça : ni l'écran, ni le relais, ni le changeur.

    ─── POURQUOI « INVERSÉ » ───────────────────────────────────────────

    L'OTP ordinaire fait envoyer un code PAR le service AU client. Il
    faudrait que le changeur paie un SMS par vente, et une SIM personnelle
    qui en envoie des dizaines finit signalée par l'opérateur.

    Ici c'est le CLIENT qui envoie sa référence par SMS au numéro du
    changeur. Le robot voit arriver le message, et avec lui le numéro
    d'expéditeur TEL QUE L'OPÉRATEUR LE DONNE — pas tel qu'il a été tapé
    dans un formulaire. C'est précisément ce qu'on cherche à établir.

    Le client paie son propre SMS, le changeur ne paie rien, et le numéro
    devient invérifiable à falsifier depuis l'application.

    ─── CE QUE ÇA NE PROUVE PAS ────────────────────────────────────────

    Qu'il s'agit de la bonne personne. Ça prouve que celui qui ouvre la
    demande contrôle CE numéro-là. Un téléphone volé avec sa SIM passerait.
    C'est une barrière contre l'erreur de frappe et contre l'usurpation à
    distance, pas contre le vol physique — et le message le dit ainsi.
    ═══════════════════════════════════════════════════════════════════════
    */
    /*
    ═══════════════════════════════════════════════════════════════════════
    /assistance — RÉPONDRE AUX CLIENTS, SANS JAMAIS LEUR DIRE OÙ PAYER
    ═══════════════════════════════════════════════════════════════════════

    Le changeur dort, et les questions arrivent la nuit : « c'est quoi le
    minimum », « combien de temps », « j'ai envoyé et je n'ai rien reçu ».
    Elles se répètent, et sans réponse elles font fermer l'application.

    ─── LA CLÉ EST ICI, ET NULLE PART AILLEURS ─────────────────────────

    Une clé d'API dans un APK est une clé publique : un APK se décompile
    en dix minutes, et la facture est à celui qui l'a signé. Le relais
    appelle le modèle, l'application ne connaît que le relais.

    ─── CE QUE L'ASSISTANCE NE DOIT JAMAIS ÉCRIRE ──────────────────────

    Une adresse de versement, ou un numéro de téléphone.

    Ce n'est pas une précaution de principe. Un modèle qui invente une
    adresse plausible ferait envoyer de l'argent dans le vide, de façon
    irréversible, avec l'autorité d'une réponse officielle. Et quelqu'un
    qui saurait l'amener à écrire SA propre adresse aurait transformé
    notre assistance en outil de détournement.

    La consigne ne suffit pas : on FILTRE la sortie. Voir `nettoyerIa`,
    qui remplace toute suite de caractères ressemblant à une adresse ou à
    un numéro par un renvoi à l'écran de change — le seul endroit où
    l'adresse vient du Worker et non d'un texte.
    ═══════════════════════════════════════════════════════════════════════
    */
    if (url.pathname === '/assistance' && requete.method === 'POST') {
      return await assistance(requete, env)
    }

    /*
    L'AVIS D'UN UTILISATEUR. Voir `recevoirAvis` : le texte est anonymisé
    ici et non dans l'application, et il part d'ici et non de l'APK,
    parce que le jeton Telegram de l'APK est lisible par qui l'ouvre.
    */
    if (url.pathname === '/avis' && requete.method === 'POST') {
      return await recevoirAvis(requete, env)
    }

    if (url.pathname === '/change/otp' && requete.method === 'POST') {
      return await recevoirOtp(requete, env)
    }

    if (url.pathname === '/change/sms' && requete.method === 'POST') {
      return await recevoirSms(requete, env)
    }

    /*
    LA CONSIGNE : QUEL MONTANT EXACT ENVOYER.

    L'application l'appelle au moment où l'utilisateur confirme, avant
    qu'il n'envoie quoi que ce soit. Deux choses s'y passent :

      — le relais calcule le montant marqué pour cette référence ;
      — il NOTE L'INSTANT, qui servira ensuite à exiger que le versement
        lui soit postérieur.

    Le second point est la raison pour laquelle cet appel existe en tant
    que tel au lieu d'être fondu dans /change/verifier : il faut un moment
    où l'on puisse dire « la demande commence ici », et c'est celui-là.
    */
    if (url.pathname === '/change/consigne') {
      return await consigneChange(url, env)
    }

    if (url.pathname === '/change/verifier') {
      const resultat = await verifierVente({
        monnaie: url.searchParams.get('monnaie'),
        montant: url.searchParams.get('montant'),
        txid: url.searchParams.get('txid'),
        /*
        LA RÉFÉRENCE PLUTÔT QUE LE MONTANT, quand le marquage est en
        service. Le relais recalcule alors le montant exact lui-même, et
        le `montant` reçu ne sert plus que de socle. Faire autrement
        reviendrait à laisser l'appelant choisir ce qu'on va chercher —
        c'est-à-dire à annuler le marquage.
        */
        reference: url.searchParams.get('reference'),
        env,
      })
      return json(resultat, 0)
    }

    /*
    ═══════════════════════════════════════════════════════════════════
    L'ACHAT SE VÉRIFIE AVANT D'ÊTRE TRANSMIS, LUI AUSSI
    ═══════════════════════════════════════════════════════════════════

    La vérification de l'achat existait déjà, mais UNIQUEMENT au dépôt de
    l'ordre : le relais cherchait le SMS, écrivait ✅ ou ❌ dans le
    message du changeur, et le client n'en savait rien.

    Conséquence concrète : quelqu'un qui recopie mal sa référence Orange
    Money — un O pris pour un zéro, un chiffre sauté — voyait l'écran
    « demande transmise » et attendait. C'est le CHANGEUR qui découvrait
    le ❌, dans son canal, parmi d'autres messages. Il faut alors le
    rappeler, le faire corriger, redéposer. Pendant ce temps le client
    croit sa demande en cours.

    Cette adresse rend le même verdict à l'application, AVANT l'envoi,
    pour que l'erreur se corrige là où elle a été commise — dans le champ
    qu'on vient de remplir, par celui qui l'a rempli.

    ─── EXACTEMENT LE MÊME CODE QUE LE DÉPÔT ─────────────────────────

    `verifierAchat`, telle quelle, celle que /change/ordre appelle. Pas
    une version allégée pour l'écran : une seconde implémentation finirait
    par dire vert là où l'autre dit rouge, et c'est la pire des deux
    réponses qui serait la vraie.

    ─── ELLE NE CONSOMME RIEN ────────────────────────────────────────

    Point crucial, parce que l'application l'appelle toutes les quinze
    secondes. `verifierAchat` ne fait que LIRE : `dejaVu` interroge la
    mémoire sans y écrire, et le marquage de l'encaissement a lieu dans
    /change/ordre, après l'envoi Telegram. Si cette fonction marquait, le
    premier sondage brûlerait le paiement du client et son propre ordre
    repartirait « déjà servi ». Toute modification de `verifierAchat` doit
    préserver ça.

    ─── CE QU'ELLE RÉVÈLE, ET POURQUOI C'EST ACCEPTABLE ──────────────

    Elle répond « ce paiement a-t-il été vu ». Il faut donc connaître
    d'avance la référence, ou le couple montant + numéro, pour en tirer
    quoi que ce soit — c'est-à-dire être déjà celui qui a payé, ou
    connaître son numéro. /change/verifier a la même forme pour les
    ventes depuis le début.
    ═══════════════════════════════════════════════════════════════════
    */
    if (url.pathname === '/change/verifier-achat') {
      const resultat = await verifierAchat(
        {
          montantFcfa: url.searchParams.get('montant'),
          telephone: url.searchParams.get('numero'),
          referencePaiement: url.searchParams.get('reference'),
        },
        env
      )
      return json(resultat, 0)
    }

    if (url.pathname === '/api/v3/simple/price') {
      return await coursSimples(url, env)
    }

    if (url.pathname.startsWith('/api/v3/simple/token_price/')) {
      return await prixParContrat(url, env)
    }

    if (url.pathname === '/api/v3/search') {
      return await recherche(url, env)
    }

    /*
    LES COURBES DE L'ACCUEIL N'ONT PAS BESOIN D'ÊTRE FRAÎCHES
    ────────────────────────────────────────────────────────
    L'accueil demande /coins/markets avec `ids` : quatre monnaies nommées,
    uniquement pour la forme des mini-courbes. À dix minutes de cache, cette
    seule URL peut coûter 4 300 appels par mois — 43 % d'un quota Demo, pour
    un dessin.

    Le prix et la variation affichés sur ces cartes NE VIENNENT PAS D'ICI :
    ils arrivent par /simple/price, que Binance sert en premier, donc hors
    quota CoinGecko. Ce qu'on retarde en allongeant ce cache, c'est la forme
    d'une courbe sur vingt-quatre heures — invisible à l'heure près.

    On distingue par la présence d'`ids` : une liste de marché ORDINAIRE
    n'en a pas, et celle-là garde ses dix minutes parce qu'on la fait défiler
    en lisant des prix.
    */
    if (url.pathname === '/api/v3/coins/markets' && url.searchParams.has('ids')) {
      return await relaisCoinGecko(url, env, TTL_COURBES)
    }

    // Tout le reste part chez CoinGecko, mais UNE SEULE FOIS par période de
    // cache et non une fois par utilisateur.
    return await relaisCoinGecko(url, env, TTL_MARCHE)
  },
}

/**
 * /simple/price — servi par Binance, avec repli sur CoinGecko.
 *
 * C'est le chemin le plus emprunté de toute l'application : chaque ouverture
 * de l'accueil et chaque réveil du worker d'alertes passent par lui. C'est
 * donc celui qui doit être gratuit, pas seulement rapide.
 */
async function coursSimples(url, env) {
  const ids = (url.searchParams.get('ids') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (ids.length === 0) return json({})

  const cle = new Request(`https://relais.vaultex/cours?ids=${ids.sort().join(',')}`)
  const cache = caches.default
  const enCache = await cache.match(cle)
  if (enCache) return enCache

  let corps = null
  try {
    corps = await depuisBinance(ids)
  } catch (_) {
    corps = null
  }
  corps = corps || {}

  /*
  ═══════════════════════════════════════════════════════════════════════
  UNE RÉPONSE PARTIELLE N'EST PAS UNE RÉPONSE
  ═══════════════════════════════════════════════════════════════════════

  Le repli sur CoinGecko ne se déclenchait que si Binance ne rendait RIEN.
  Une réponse partielle — six monnaies sur sept — passait donc pour
  complète, et la septième ressortait sans cours.

  C'est exactement ce qui est arrivé au Pi. Il n'est listé sur aucune
  place que Binance sert, donc il manquait de `sortie`. Les six autres
  étant là, `corps` n'était pas vide, le repli ne partait pas, et
  l'accueil affichait « Prix : $0 » pendant que l'écran Marché — qui passe
  par /coins/markets, une autre route — affichait 0,0827 $. Deux écrans de
  la même application en désaccord, à la même seconde.

  Le défaut n'a rien de propre au Pi : TOUTE monnaie absente de Binance
  perdait son cours, en silence, dès qu'une seule autre était présente. Le
  Pi est simplement la première de l'application dans ce cas.

  ON COMPLÈTE, ON NE REMPLACE PAS. Binance reste la source principale —
  c'est elle qui rend ce chemin gratuit, et c'est le chemin le plus
  emprunté de l'application. CoinGecko n'est interrogé que pour les
  identifiants qui manquent, et la réponse fusionnée est mise en cache
  comme avant : le surcoût de quota est donc au plus un appel par tranche
  de TTL_COURS, partagé par tous les téléphones.

  Le format est le même des deux côtés — usd, eur, xof, usd_24h_change —
  puisque `ligne()` a été écrite pour imiter celui de CoinGecko.
  ═══════════════════════════════════════════════════════════════════════
  */
  const manquants = ids.filter((id) => !corps[id])
  if (manquants.length > 0) {
    Object.assign(corps, await complementCoinGecko(manquants, url, env))
  }

  // Les deux sources muettes : on relaie la demande d'origine telle quelle,
  // plutôt que de rendre un « 0,00 » sur un portefeuille — qui ne se lit pas
  // « prix indisponible » mais « mon argent a disparu ».
  if (Object.keys(corps).length === 0) {
    return await relaisCoinGecko(url, env, TTL_COURS)
  }

  const reponse = json(corps, TTL_COURS)
  // waitUntil n'est pas indispensable ici : la mise en cache est rapide et
  // la réponse est déjà construite.
  await cache.put(cle, reponse.clone())
  return reponse
}

/**
 * Cours des identifiants que Binance ne cote pas, demandés à CoinGecko.
 *
 * Rend un objet, pas une Response : l'appelant le FUSIONNE avec ce que
 * Binance a déjà rendu. C'est toute la différence avec [relaisCoinGecko],
 * qui relaie la demande entière et remplace donc tout.
 *
 * On réutilise [relaisCoinGecko] plutôt que d'appeler CoinGecko à la main :
 * il porte la bascule clé / sans clé quand le quota mensuel est épuisé, et
 * sa règle de ne mettre en cache QUE ce qui a abouti. La réécrire ici, ce
 * serait la voir diverger.
 *
 * Ne lève jamais : un complément absent laisse la ligne sans cours, ce qui
 * est l'état d'avant. Il ne doit en aucun cas faire échouer les cours que
 * Binance a correctement rendus.
 */
async function complementCoinGecko(ids, urlOrigine, env) {
  try {
    const cible = new URL(urlOrigine.toString())
    cible.searchParams.set('ids', ids.join(','))
    const reponse = await relaisCoinGecko(cible, env, TTL_COURS)
    if (!reponse.ok) return {}
    const objet = await reponse.json()
    // CoinGecko signale ses refus par un objet { status: { error_code… } } :
    // le fusionner poserait une clé « status » au milieu des monnaies.
    if (!objet || typeof objet !== 'object' || objet.status) return {}
    return objet
  } catch (_) {
    return {}
  }
}

/** Interroge Binance et rend le format attendu par l'application. */
async function depuisBinance(ids) {
  const voulus = ids
    .map((id) => [id, SYMBOLE_BINANCE[id]])
    .filter(([, sym]) => Boolean(sym))
  if (voulus.length === 0) return null

  const bases = new Set(voulus.map(([, sym]) => sym))
  // L'euro sert de pivot vers l'EUR et le FCFA : toujours demandé.
  const surs = [...bases].filter((b) => PAIRES_SURES.has(b)).concat('EUR')
  const incertains = [...bases].filter((b) => !PAIRES_SURES.has(b) && b !== 'USDT')

  const tickers = {}
  await ajouteTickers(tickers, surs)
  if (incertains.length > 0) {
    const avant = Object.keys(tickers).length
    await ajouteTickers(tickers, incertains)
    // Le groupe est tombé (une paire inconnue suffit) : on redemande chaque
    // symbole seul. Seul l'intrus reste sans cours, au lieu de tous.
    if (Object.keys(tickers).length === avant) {
      for (const base of incertains) await ajouteTickers(tickers, [base])
    }
  }
  if (Object.keys(tickers).length === 0) return null

  const eurUsd = nombre(tickers['EURUSDT']?.lastPrice)
  const sortie = {}
  for (const [id, base] of voulus) {
    // USDTUSDT n'existe pas : demandé tel quel, il déclencherait le rejet du
    // groupe entier. Sa valeur est posée à 1 $ — c'est la définition même de
    // ce jeton.
    if (base === 'USDT') {
      sortie[id] = ligne(1, eurUsd, 0)
      continue
    }
    const t = tickers[`${base}USDT`]
    const usd = nombre(t?.lastPrice)
    if (!(usd > 0)) continue
    sortie[id] = ligne(usd, eurUsd, nombre(t?.priceChangePercent))
  }
  return sortie
}

/** Une entrée au format CoinGecko : usd, eur, xof, variation 24 h. */
function ligne(usd, eurUsd, variation) {
  const eur = eurUsd > 0 ? usd / eurUsd : 0
  return {
    usd,
    eur,
    xof: eur * XOF_PAR_EURO,
    usd_24h_change: variation,
  }
}

async function ajouteTickers(cible, bases) {
  if (bases.length === 0) return
  const symboles = JSON.stringify(bases.map((b) => `${b}USDT`))
  // Premier hôte qui répond, dans l'ordre de HOTES_BINANCE.
  for (const hote of HOTES_BINANCE) {
    try {
      const r = await fetch(
        `${hote}/api/v3/ticker/24hr?symbols=${encodeURIComponent(symboles)}`,
        {
          headers: { 'user-agent': AGENT, accept: 'application/json' },
          cf: { cacheTtl: TTL_COURS, cacheEverything: true },
        }
      )
      if (!r.ok) continue
      const liste = await r.json()
      if (!Array.isArray(liste) || liste.length === 0) continue
      for (const t of liste) cible[t.symbol] = t
      return
    } catch (_) {
      // hôte injoignable : on essaie le suivant
    }
  }
}

/**
 * Sonde de diagnostic : que répondent RÉELLEMENT les deux sources ?
 *
 * Sans elle, un relais qui renvoie une erreur ne dit pas laquelle des deux
 * sources a échoué ni pourquoi : Binance muet est indiscernable d'un repli
 * CoinGecko refusé, et les deux produisent le même symptôme à l'écran.
 *
 * C'est exactement le piège rencontré ici : la réponse affichait une erreur
 * CoinGecko, ce qui donnait à croire à un problème de quota ou de clé, alors
 * que la vraie question était « pourquoi Binance n'a-t-il pas répondu ? ».
 *
 * Ce point d'entrée n'expose aucun secret — deux appels publics et leur code
 * de retour.
 */
/*
LES SEULS TYPES QU'ON ACCEPTE DE SERVIR.

Fermée à dessein. Android n'affiche de toute façon qu'un PNG ou un JPEG
dans une notification — le WebP est là pour d'autres usages. Tout le
reste est refusé plutôt que deviné : un type deviné finit par servir un
document exécutable depuis notre domaine.
*/
const TYPES_IMAGE = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
}

/**
 * Sert une image déposée dans KV sous la clé `img:<nom>`.
 *
 * Les bandeaux d'annonce ne changent jamais une fois publiés — un même
 * fichier porte un même nom. On les laisse donc en cache un an, côté
 * Cloudflare comme côté téléphone : l'image est téléchargée sur le
 * réseau mobile de chaque utilisateur, et c'est ce qui coûte.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * LA RÈGLE QUI VA AVEC : UN CONTENU DIFFÉRENT, UN NOM DIFFÉRENT
 * ═══════════════════════════════════════════════════════════════════════
 *
 * `immutable` est une PROMESSE : elle dit au cache et au téléphone que
 * cette adresse ne changera jamais de contenu. Tant qu'elle est tenue,
 * l'image n'est téléchargée qu'une fois par appareil, ce qui est tout
 * l'intérêt sur un réseau mobile.
 *
 * Mais écraser une clé KV sous le même nom la rompt. Cloudflare et les
 * téléphones continueront de servir l'ANCIENNE image, parfois des mois —
 * et rien ne le signalera. On republierait une annonce en se demandant
 * pourquoi l'ancienne photo revient.
 *
 * Donc : jamais `img:banniere.jpg` deux fois pour deux images. Le nom
 * porte la version — `img:argent-pertinent-v2.jpg` — ou la date. C'est
 * une discipline de nommage, pas un réglage, et c'est la contrepartie
 * du cache d'un an.
 *
 * Le jour où une image doit vraiment changer sous son nom, il faut
 * purger le cache de Cloudflare depuis le tableau de bord : l'effacer
 * de KV ne suffit pas.
 * ═══════════════════════════════════════════════════════════════════════
 */
async function servirImage(url, env) {
  const nom = decodeURIComponent(url.pathname.slice('/img/'.length))

  /*
  LE NOM EST BORNÉ, ET PAS SEULEMENT PAR POLITESSE. Il part dans une clé
  KV : un nom libre laisserait lire n'importe quelle clé de cet espace,
  dont celles qui portent la mémoire des demandes.
  */
  if (!/^[a-zA-Z0-9._-]{1,64}$/.test(nom) || nom.includes('..')) {
    return new Response('nom invalide', { status: 400 })
  }

  const extension = nom.split('.').pop().toLowerCase()
  const type = TYPES_IMAGE[extension]
  if (!type) {
    return new Response('type non servi', { status: 415 })
  }

  if (!env?.MEMOIRE) {
    return new Response('stockage indisponible', { status: 503 })
  }

  let octets
  try {
    octets = await env.MEMOIRE.get(`img:${nom}`, 'arrayBuffer')
  } catch (_) {
    return new Response('lecture impossible', { status: 503 })
  }
  if (!octets) return new Response('introuvable', { status: 404 })

  return new Response(octets, {
    headers: {
      'content-type': type,
      'cache-control': 'public, max-age=31536000, immutable',
      // Rien d'exécutable ne doit être deviné à partir de ce contenu.
      'x-content-type-options': 'nosniff',
    },
  })
}

/**
 * Refuse un appel de diagnostic, ou rend `null` s'il est autorise.
 *
 * LA CLE EST LA MEME QUE CELLE DU JOURNAL DES QUESTIONS. Un seul secret
 * a poser, un seul a retenir — et celui qui diagnostique a de toute
 * facon besoin des deux.
 *
 * LE REFUS DIT CE QU'IL FAUT FAIRE, parce que le premier a le rencontrer
 * sera le proprietaire du relais, pas un inconnu. Et il ne revele rien :
 * sans cle reglee, l'endpoint est ferme de toute maniere.
 */
function refusDiag(env, params) {
  const cle = String(env?.CHANGE_DIAG_CLE ?? '')
  if (!cle) {
    return json({
      ok: false,
      raison: 'diagnostic ferme : CHANGE_DIAG_CLE n\'est pas reglee sur ce relais',
    }, 0, 403)
  }
  if (String(params?.get('cle') ?? '') !== cle) {
    return json({ ok: false, raison: 'diagnostic : cle absente ou incorrecte' }, 0, 403)
  }
  return null
}

async function diagnostic(env, params) {
  const sondes = { version: VERSION }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LES REGLAGES JSON, ET POURQUOI « {} » NE SUFFIT PAS A DIAGNOSTIQUER
  ═══════════════════════════════════════════════════════════════════════

  Les quatre lecteurs de tables — minimums, minimums en dollars, plafonds
  en dollars, frais par monnaie — rendent TOUS `{}` dans trois situations
  qui n'ont rien a voir :

      la variable n'est pas posee
      elle est posee mais son JSON ne s'analyse pas
      elle s'analyse mais aucune valeur ne passe le filtre

  Vu de /change/parametres, les trois donnent la meme chose. On a passe
  une demi-heure sur CHANGE_FRAIS_USD_PAR_MONNAIE sans pouvoir dire
  laquelle des trois on regardait.

  C'est la forme generale d'un defaut que ce fichier connait deja :
  `{"BNB": 10}` est reste des semaines en place sans rien borner, parce
  qu'un reglage inerte ressemble exactement a un reglage absent.

  ─── CE QUE CETTE SONDE REND, ET CE QU'ELLE NE REND PAS ──────────────

  Pour chaque reglage : s'il est pose, s'il s'analyse, combien de cles
  ont ete RETENUES, et lesquelles. Pas les valeurs — elles n'aident pas
  a trouver la panne, et ce point d'entree se partage pour depanner.

  `clesIgnorees` est le cas le plus utile : une cle ecrite mais rejetee
  par le filtre. C'est ce qui arrive a un frais negatif, ou a un minimum
  pose a zero.
  ═══════════════════════════════════════════════════════════════════════
  */
  const lecteurs = {
    CHANGE_MINIMUMS: minimumsChange,
    CHANGE_MINIMUMS_USD: minimumsUsdChange,
    CHANGE_PLAFONDS_USD: plafondsUsdChange,
    CHANGE_FRAIS_USD_PAR_MONNAIE: fraisUsdChange,
  }
  sondes.reglagesJson = {}
  for (const [nom, lire] of Object.entries(lecteurs)) {
    const brut = env?.[nom]
    if (!brut) {
      sondes.reglagesJson[nom] = { pose: false }
      continue
    }
    let analyse = null
    try {
      analyse = JSON.parse(String(brut))
    } catch (e) {
      sondes.reglagesJson[nom] = {
        pose: true,
        analyse: false,
        // La raison exacte : « Unexpected token » ne dit pas la meme chose
        // qu'une apostrophe droite prise pour une apostrophe typographique.
        erreur: String(e?.message || e).slice(0, 120),
        octets: String(brut).length,
      }
      continue
    }
    const estObjet = analyse && typeof analyse === 'object' && !Array.isArray(analyse)
    const retenues = Object.keys(lire(env))
    const ecrites = estObjet ? Object.keys(analyse) : []
    sondes.reglagesJson[nom] = {
      pose: true,
      analyse: true,
      estObjet,
      clesRetenues: retenues,
      // Une cle ecrite que le filtre a rejetee : le reglage inerte qu'on
      // croit avoir pose. C'est la ligne qu'il faut regarder en premier.
      clesIgnorees: ecrites
        .map((c) => String(c).trim().toUpperCase())
        .filter((c) => !retenues.includes(c)),
    }
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LE CANAL DU CHANGEUR, VERIFIE POUR DE VRAI
  ═══════════════════════════════════════════════════════════════════════

  `canalConfigure`, dans /change/parametres, ne dit qu'une chose : les deux
  reglages EXISTENT. C'est utile et c'est insuffisant — un jeton tronque au
  collage existe, et echoue quand meme.

  Ca s'est paye une heure : les reglages repondaient, l'ecran s'affichait,
  et l'echec n'arrivait qu'au bout de la chaine, resume en trois mots.

  Ici on DEMANDE a Telegram. getMe valide le jeton, getChat valide le
  groupe, et chacun rend sa propre raison. Deux appels sur un point
  d'entree qu'on consulte quand quelque chose ne va pas — jamais sur le
  chemin normal.

  Le nom du bot et le titre du groupe sont rendus : ils confirment d'un
  coup d'oeil qu'on parle du bon bot et du bon groupe, ce qu'un simple
  « true » ne dit pas.
  ═══════════════════════════════════════════════════════════════════════
  */
  const jeton = env?.TG_CHANGE_TOKEN || env?.TG_ADMIN_TOKEN
  const groupe = env?.TG_CHANGE_CHAT || env?.TG_ADMIN_CHAT
  const canal = { jetonPose: Boolean(jeton), groupePose: Boolean(groupe) }

  if (jeton) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${jeton}/getMe`)
      const o = await r.json()
      canal.jetonValide = Boolean(o?.ok)
      if (o?.ok) canal.bot = String(o.result?.username ?? '')
      else canal.jetonRaison = String(o?.description ?? `HTTP ${r.status}`)
    } catch (e) {
      canal.jetonValide = false
      canal.jetonRaison = 'injoignable'
    }
  }

  if (jeton && groupe) {
    try {
      const r = await fetch(
        `https://api.telegram.org/bot${jeton}/getChat?chat_id=${encodeURIComponent(groupe)}`
      )
      const o = await r.json()
      canal.groupeJoignable = Boolean(o?.ok)
      if (o?.ok) {
        canal.groupe = String(o.result?.title ?? '')
        canal.groupeType = String(o.result?.type ?? '')
      } else {
        canal.groupeRaison = String(o?.description ?? `HTTP ${r.status}`)
      }
    } catch (e) {
      canal.groupeJoignable = false
      canal.groupeRaison = 'injoignable'
    }
  }
  sondes.canalChange = canal
  sondes.separationCanaux = await separationCanaux(env)

  /*
  Mesuré, pas supposé : api.binance.com répond 403 depuis un Worker, avec
  une page d'erreur CloudFront. Binance filtre les adresses de centres de
  données, et Cloudflare en est un. Insister sur cet hôte ne sert à rien.

  On teste donc plusieurs candidats d'un coup, plutôt que de les essayer un
  par jour. Les trois premiers parlent la MÊME langue que Binance : si l'un
  d'eux répond, le relais fonctionne sans qu'une ligne de conversion soit
  écrite. Les suivants auraient chacun leur format, donc du code en plus —
  on ne s'y résoudra que si les premiers échouent tous.
  */
  const candidats = {
    binance_vision: 'https://data-api.binance.vision/api/v3/ticker/24hr?symbols=%5B%22BTCUSDT%22%5D',
    binance_gcp: 'https://api-gcp.binance.com/api/v3/ticker/24hr?symbols=%5B%22BTCUSDT%22%5D',
    binance_api1: 'https://api1.binance.com/api/v3/ticker/24hr?symbols=%5B%22BTCUSDT%22%5D',
    okx: 'https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT',
    coinbase: 'https://api.exchange.coinbase.com/products/BTC-USD/ticker',
    geckoterminal:
      'https://api.geckoterminal.com/api/v2/simple/networks/eth/token_price/' +
      '0xd533a949740bb3306d119cc777fa900ba034cd52',
    kraken: 'https://api.kraken.com/0/public/Ticker?pair=XBTUSDT',
  }

  for (const [nom, adresse] of Object.entries(candidats)) {
    try {
      const r = await fetch(adresse, {
        headers: { 'user-agent': AGENT, accept: 'application/json' },
      })
      sondes[nom] = { code: r.status, extrait: (await r.text()).slice(0, 160) }
    } catch (e) {
      sondes[nom] = { erreur: String(e).slice(0, 160) }
    }
  }

  try {
    const entetes = { 'user-agent': AGENT, accept: 'application/json' }
    if (env && env.COINGECKO_KEY) entetes['x-cg-demo-api-key'] = env.COINGECKO_KEY
    const r = await fetch(
      `${COINGECKO}/api/v3/simple/price?ids=bitcoin&vs_currencies=usd`,
      { headers: entetes }
    )
    /*
    On rapporte la LONGUEUR de la clé, jamais sa valeur.

    « Présente ou absente » ne suffit pas à diagnostiquer : une liaison
    manquante et une valeur vide donnent le même faux, et Cloudflare affiche
    « Value encrypted » dans les deux cas. La longueur les sépare —
    `undefined` pour une liaison absente, `0` pour un collage qui n'a pas
    pris, une trentaine de caractères pour une clé correcte — sans rien
    révéler d'exploitable.
    */
    sondes.coingecko = {
      code: r.status,
      cle_presente: Boolean(env && env.COINGECKO_KEY),
      cle_longueur: env && typeof env.COINGECKO_KEY === 'string'
        ? env.COINGECKO_KEY.length
        : null,
      extrait: (await r.text()).slice(0, 300),
    }
  } catch (e) {
    sondes.coingecko = { erreur: String(e).slice(0, 300) }
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LES NOEUDS DE CHAINE, SONDES DEPUIS L'ENDROIT QUI COMPTE
  ═══════════════════════════════════════════════════════════════════════

  La vérification des ventes repose entièrement sur ces hôtes. S'ils ne
  répondent pas depuis un Worker, la vérification rend `indisponible` à
  chaque fois — et le changeur revient au contrôle manuel sans que
  personne ne sache pourquoi.

  Or cette liste de nœuds n'a PAS été mesurée : elle a été choisie sur ce
  qu'on sait du filtrage des centres de données, qui est précisément le
  piège où `api.binance.com` est tombé dans ce même fichier. Des hôtes
  choisis par raisonnement, dans un fichier qui porte déjà la trace d'un
  raisonnement démenti par la mesure.

  Ces sondes-là tranchent. Elles sont ici et pas dans un test : seul le
  Worker déployé est au bon endroit du réseau.

  CE QU'IL FAUT LIRE. Un `code: 200` avec un extrait qui contient
  « result » : le nœud marche. Un 403 : filtrage, l'hôte est inutile et il
  faut réordonner NOEUDS_EVM. Pour TronGrid, un extrait contenant
  « data » : l'API publique répond sans clé.
  ═══════════════════════════════════════════════════════════════════════
  */
  const chaines = {}
  for (const [reseau, hotes] of Object.entries(NOEUDS_EVM)) {
    for (const hote of hotes) {
      const nom = `${reseau}:${hote.replace('https://', '')}`
      try {
        const r = await fetchBorne(
          hote,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'user-agent': AGENT },
            body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
          },
          6000
        )
        chaines[nom] = { code: r.status, extrait: (await r.text()).slice(0, 120) }
      } catch (e) {
        chaines[nom] = { erreur: String(e).slice(0, 120) }
      }
    }
  }

  /*
  TRONGRID EST SONDE SUR L'ADRESSE DU CHANGEUR quand elle est réglée, et
  non sur une adresse d'exemple. Ça teste la chaîne complète d'un coup :
  l'hôte répond, la clé passe, ET l'adresse réglée est lisible. Une
  adresse mal collée — un caractère de trop au copier-coller — se voit
  ici, et nulle part ailleurs avant une vraie vente.
  */
  const triAdresses = trierAdresses(env?.CHANGE_ADRESSES)
  const adressesPosees = triAdresses.bonnes
  const pourSonde = adressesPosees.USDT || 'TMuA6YqfCeX8EhbfYEg5y7S4DqzSJireY9'
  try {
    const entetes = { accept: 'application/json', 'user-agent': AGENT }
    if (env?.TRONGRID_KEY) entetes['TRON-PRO-API-KEY'] = String(env.TRONGRID_KEY)
    const r = await fetchBorne(
      `${TRONGRID}/v1/accounts/${encodeURIComponent(pourSonde)}` +
        '/transactions/trc20?limit=1&only_to=true&only_confirmed=true',
      { headers: entetes },
      7000
    )
    chaines.trongrid = {
      code: r.status,
      // L'adresse sondée est rendue : elle est publique (l'application la
      // montre à chaque vendeur) et c'est elle qu'on veut confirmer.
      adresse_sondee: pourSonde,
      sur_adresse_reglee: Boolean(adressesPosees.USDT),
      cle_presente: Boolean(env?.TRONGRID_KEY),
      extrait: (await r.text()).slice(0, 200),
    }
  } catch (e) {
    chaines.trongrid = { erreur: String(e).slice(0, 200) }
  }

  try {
    const r = await fetchBorne(
      `${BLOCKSTREAM}/blocks/tip/height`,
      { headers: { 'user-agent': AGENT } },
      7000
    )
    chaines.blockstream = { code: r.status, extrait: (await r.text()).slice(0, 60) }
  } catch (e) {
    chaines.blockstream = { erreur: String(e).slice(0, 120) }
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LES NŒUDS SOLANA, SONDÉS SUR CE QU'ON LEUR DEMANDERA VRAIMENT
  ═══════════════════════════════════════════════════════════════════════

  Pas `getHealth`, qui dit seulement que l'hôte est debout. On appelle
  `getTokenAccountsByOwner` — la PREMIÈRE requête que fait la vérification
  d'une vente — avec le mint de l'USDT et l'adresse réglée du changeur.

  Ça teste la chaîne entière d'un coup : l'hôte accepte le trafic d'un
  centre de données, la méthode n'est pas restreinte sur ce nœud public,
  et l'adresse réglée est lisible. Un nœud qui répond à `getHealth` mais
  refuse `getTokenAccountsByOwner` — c'est courant sur les hôtes gratuits,
  la méthode est coûteuse — passerait pour bon et échouerait à la première
  vraie vente.

  CE QU'IL FAUT LIRE. `comptes: 0` avec un code 200 : le nœud marche et le
  changeur n'a simplement pas encore de compte USDT. `comptes: 1` : tout
  est en place. Un 403 ou un 429 : l'hôte filtre ou limite, il faut
  réordonner NOEUDS_SOLANA.
  ═══════════════════════════════════════════════════════════════════════
  */
  const mintUsdtSol = CHAINES_VENTE['USDT-SOL']?.mint
  const proprioSol = adressesPosees['USDT-SOL'] || ''
  for (const hote of noeudsSolana(env)) {
    const nom = `solana:${hoteMasque(hote)}`
    if (!proprioSol) {
      chaines[nom] = { ignore: 'aucune adresse USDT-SOL reglee dans CHANGE_ADRESSES' }
      continue
    }
    try {
      const r = await fetchBorne(
        hote,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': AGENT },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getTokenAccountsByOwner',
            params: [proprioSol, { mint: mintUsdtSol }, { encoding: 'jsonParsed' }],
          }),
        },
        /*
        DOUZE SECONDES, ET NON SEPT. Le premier essai a rendu
        « AbortError » sur publicnode : on ne sait pas si l'hote refuse ou
        s'il est seulement lent, et les deux appellent des gestes opposes.
        Une sonde doit distinguer « bloque » de « pas assez attendu ».
        */
        12000
      )
      const texte = await r.text()
      let comptes = null
      try {
        comptes = JSON.parse(texte)?.result?.value?.length ?? null
      } catch (_) { /* on rend l'extrait brut */ }
      chaines[nom] = {
        code: r.status,
        adresse_sondee: proprioSol,
        comptes,
        extrait: texte.slice(0, 160),
      }
    } catch (e) {
      chaines[nom] = { erreur: String(e).slice(0, 120) }
    }
  }

  sondes.chainesVente = chaines
  /*
  QUELLES MONNAIES SONT VRAIMENT VERIFIABLES, croisement de deux réglages.

  Une monnaie est vérifiable si elle figure dans CHAINES_VENTE (on sait
  lire sa chaîne) ET si CHANGE_ADRESSES porte son adresse (on sait quoi
  regarder). Les deux se règlent séparément et on les oublie séparément :
  afficher le croisement évite de chercher pourquoi « USDT-BNB » reste
  éternellement non vérifié alors que le nœud BSC répond.
  */
  /*
  ═══════════════════════════════════════════════════════════════════════
  QUELS GARDE-FOUS SONT RÉELLEMENT ACTIFS
  ═══════════════════════════════════════════════════════════════════════

  Trois d'entre eux ne font rien tant qu'on ne les règle pas : la liste
  noire, la limite par jour et le plafond de première opération. Un
  réglage mal collé — une virgule oubliée, une valeur vide — les laisse
  éteints SANS AUCUN SIGNE : les demandes passent, exactement comme avant.

  C'est le même piège que `canalConfigure` : croire une protection en
  place parce qu'on se souvient de l'avoir posée. Ici on la mesure.

  AUCUNE VALEUR SENSIBLE : des bornes en francs, un décompte, et le NOMBRE
  de numéros bloqués — pas les numéros eux-mêmes, qui n'ont pas à sortir
  d'ici.
  ═══════════════════════════════════════════════════════════════════════
  */
  const nb = (v, d) => {
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 ? n : d
  }
  const plafondDiag = nb(env?.CHANGE_MAX, 50000)
  const premierDiag = nb(env?.CHANGE_MAX_PREMIER, plafondDiag)
  sondes.fenetreVenteHeures = Math.round(fenetreVente(env) / 3600000)

  /*
  ═══════════════════════════════════════════════════════════════════════
  CHANGE_MIN ET CHANGE_MINIMUMS SE RESSEMBLENT TROP
  ═══════════════════════════════════════════════════════════════════════

  C'est arrivé au premier réglage : le JSON destiné à CHANGE_MINIMUMS a
  été collé dans CHANGE_MIN. Les deux noms ne diffèrent que par trois
  lettres, et le tableau de bord les affiche l'un sous l'autre.

  Le résultat ne ressemblait pas à une erreur. CHANGE_MIN cessait d'être
  un nombre, donc le relais retombait sur 5 000 — silencieusement, comme
  il doit le faire face à une valeur illisible. Et CHANGE_MINIMUMS
  n'existait pas, donc aucun seuil par monnaie. Deux réglages perdus, zéro
  message, et l'écran qui refuse une vente sans dire pourquoi.

  Un repli silencieux est juste quand la valeur est ABSENTE. Il est
  trompeur quand elle est PRÉSENTE et mal formée : là, quelqu'un croit
  avoir réglé quelque chose.

  On ne corrige pas à sa place — deviner qu'un JSON dans CHANGE_MIN était
  destiné à CHANGE_MINIMUMS marcherait aujourd'hui et masquerait une vraie
  faute demain. On le DIT, et c'est à /diag de le dire, puisque c'est la
  page qu'on ouvre quand quelque chose ne va pas.
  ═══════════════════════════════════════════════════════════════════════
  */
  const minBrut = env?.CHANGE_MIN
  const minLisible = minBrut === undefined || Number.isFinite(Number(minBrut))
  sondes.minimumsParMonnaie = {
    general: nb(env?.CHANGE_MIN, 5000),
    generalLisible: minLisible,
    parMonnaie: minimumsChange(env),
    ...(minLisible
      ? {}
      : {
          alerte:
            'CHANGE_MIN n\'est pas un nombre — le seuil general retombe a 5000. ' +
            'Un JSON par monnaie se met dans CHANGE_MINIMUMS, pas ici.',
        }),
  }

  sondes.gardeFous = {
    // Appliquées par le relais depuis la v15. Avant, elles ne vivaient que
    // dans l'application — donc nulle part, pour qui ne l'utilise pas.
    bornesAppliquees: { minimum: nb(env?.CHANGE_MIN, 5000), plafond: plafondDiag },
    numerosBloques: String(env?.CHANGE_BLOQUES ?? '')
      .split(',').map((x) => numeroComparable(x)).filter((x) => x.length === 8).length,
    maxParJour: nb(env?.CHANGE_MAX_PAR_JOUR, 10),
    plafondPremiereOperation: premierDiag < plafondDiag ? premierDiag : 'eteint',
    /*
    LA MARGE TELLE QU'ELLE SERA PUBLIÉE, AU COURS DE CET INSTANT.

    Sans ces lignes, le plancher serait invisible : il protège en silence,
    et c'est exactement ce qu'on ne veut pas. Quand il mord, le prix
    devient plus cher que le marché — il faut le SAVOIR pour renégocier
    avec le fournisseur, pas le découvrir sur les volumes.

    On rejoue `margeAjustee`, on ne la réimplémente pas : un diagnostic
    qui recopie un calcul finit par décrire un code qui n'est plus celui
    qui tourne.
    */
    marge: await (async () => {
      const { cours, frais } = await coursDollar()
      const m = margeAjustee(env, cours)
      return {
        cours: cours ? Math.round(cours * 10) / 10 : 'indisponible',
        cours_frais: frais,
        source: m.source,
        marge_publiee: Math.round(m.marge * 100) / 100,
        prix_client: cours ? Math.round(cours + m.marge) : 'indisponible',
        pourcent_regle: nb(env?.CHANGE_MARGE_POURCENT, 0) || 'eteint',
        cout_fournisseur: nb(env?.CHANGE_COUT_FOURNISSEUR, 0) || 'eteint',
        plancher: m.plancher ?? 'eteint',
        plancher_mord: m.mord,
        achat_ferme_par_la_limite: m.trop,
      }
    })(),
    /*
    CE QUI PORTE CES TROIS COMPTEURS, DIT ICI MÊME.

    Cette ligne était écrite EN DUR : « cache par centre de données ».
    C'était vrai quand je l'ai écrite, et elle est restée vraie dans le
    diagnostic après être devenue fausse dans le code — le relais tournait
    sur KV et affichait encore qu'il tournait sur le cache.

    Un diagnostic qui décrit une version antérieure du code est pire qu'un
    diagnostic absent : il rassure, et on cherche ailleurs. Elle est donc
    MESURÉE désormais, comme tout le reste de ce fichier.

    Ce que ça change pour qui lit : sur le cache, ces protections ne
    tiennent que quelques minutes et un attaquant qui change de pays
    trouve des compteurs neufs. Sur KV, elles tiennent — sans être
    atomiques pour autant.
    */
    memoire: MEMOIRE
      ? 'Workers KV — durable et global, mais non atomique (coherence eventuelle)'
      : 'cache par centre de donnees, EVICTABLE — lie un espace KV nomme MEMOIRE',
  }

  /*
  LA LECTURE DES SMS EST-ELLE INSTALLÉE ?

  Sans jeton, les achats repartent « non vérifiables » et le changeur n'a
  aucun moyen de savoir si c'est parce qu'il n'a rien réglé ou parce que
  son robot ne poste pas. Deux causes, une seule apparence.

  On ne rend ni le jeton ni sa longueur — à la différence de la clé
  CoinGecko, dont la longueur servait à distinguer un collage raté d'une
  liaison absente. Ici le robot reçoit un 401 explicite dès son premier
  envoi : il n'y a rien à deviner, donc rien à exposer.
  */
  /*
  ═══════════════════════════════════════════════════════════════════════
  LE ROBOT EST-IL VIVANT ? ON NE POUVAIT LE SAVOIR QU'EN VENDANT
  ═══════════════════════════════════════════════════════════════════════

  `silenceRobotSms` existait déjà, et elle répond exactement à la question
  qui compte : depuis combien de temps le robot du changeur n'a plus rien
  transmis. Mais elle n'était lue qu'au moment de bâtir le message Telegram
  d'un achat — donc on ne l'apprenait qu'en provoquant une opération.

  SIGNALÉ À L'USAGE : l'APK est parti chez le changeur, et rien ne disait
  s'il l'avait installé, réglé, et activé. Entre « il n'a pas encore
  touché » et « il a tout fait et ça marche », l'écart est de plusieurs
  jours d'achats non vérifiés — et la seule façon de trancher était
  d'acheter soi-même.

  Le chiffre est là, il ne coûte qu'une lecture. Il n'y a aucune raison de
  le garder pour une seule phrase d'un seul message.

  ─── TROIS RÉPONSES, ET ELLES NE SE CONFONDENT PAS ────────────────────

      null         le jeton n'est pas posé : le robot n'est pas attendu
      jamais       le jeton est posé, mais RIEN n'est jamais arrivé
      depuis X     la date du dernier SMS accepté

  « Jamais » est l'état d'une installation qui n'a pas abouti. C'est celui
  qu'on cherche aujourd'hui, et c'est précisément celui qu'un simple
  booléen `configuree` ne distingue pas de « tout va bien ».

  ─── CE QUE ÇA NE DIT PAS ─────────────────────────────────────────────

  « Le robot est sourd » et « personne n'a payé depuis ce matin » donnent
  la même date. Le relais ne peut pas trancher — pas plus que l'écran du
  robot, qui porte le même avertissement. Mais un silence de plusieurs
  JOURS après une installation annoncée ne laisse qu'une lecture.
  ═══════════════════════════════════════════════════════════════════════
  */
  const silence = await silenceRobotSms(env)
  /*
  DEUX LIGNES, DEUX QUESTIONS, ET ELLES NE SE CONFONDENT PLUS.

      vivant : il y a 2 h        le robot tourne
      robot  : il y a 3 jours    personne n'a paye depuis trois jours

  Lues ensemble, elles sont limpides. Avec la seule seconde — ce qu'on
  avait — un silence de trois jours pouvait aussi bien vouloir dire que
  l'application avait ete tuee par un nettoyeur de batterie.
  */
  const vie = await silenceRobotVivant(env)
  sondes.lectureSms = {
    configuree: Boolean(env?.CHANGE_SMS_TOKEN),
    vivant: vie === null ? 'non attendu'
      : !Number.isFinite(vie) ? 'jamais vu'
      : depuisQuand(vie),
    vivantSilenceMs: vie === null || !Number.isFinite(vie) ? null : vie,
    robot: silence === null ? 'non attendu'
      : !Number.isFinite(silence) ? 'jamais rien recu'
      : depuisQuand(silence),
    // En millisecondes aussi : un humain lit la phrase, un script compare
    // le nombre. `null` quand il n'y a rien à comparer.
    robotSilenceMs: silence === null || !Number.isFinite(silence) ? null : silence,
    expediteursAcceptes: String(env?.CHANGE_SMS_EXPEDITEURS ?? '')
      .split(',').map((x) => x.trim()).filter(Boolean),
    expediteursParDefaut: EXPEDITEURS_SMS,
    fenetreMinutes: Math.round(FENETRE_PAIEMENT_MS / 60000),
  }

  /*
  LES ADRESSES REFUSÉES, ET POURQUOI.

  Trois pannes se ressemblaient : la variable absente, le JSON invalide, et
  une adresse de la mauvaise chaîne. Les trois donnaient « adresses: {} »
  et « aucune adresse reglee » — et on cherchait une variable manquante
  alors qu'elle était là, fausse.

  `jsonLisible: false` dit que le JSON ne s'analyse pas. Une entrée dans
  `refusees` dit qu'une adresse ne ressemble pas à sa chaîne. Les deux
  champs vides avec `adressesReglees: 0` : la variable n'existe pas.
  */
  /*
  ═══════════════════════════════════════════════════════════════════════
  LA CLÉ DU MODÈLE RÉPOND-ELLE VRAIMENT ?
  ═══════════════════════════════════════════════════════════════════════

  MESURÉ, ET DÉCOUVERT PAR UNE CAPTURE D'ÉCRAN : la clé avait été
  supprimée du compte, le relais en présentait une qui n'existait plus, et
  l'API répondait « invalid x-api-key ». L'assistance était hors service
  pour toutes les questions qui descendent au modèle — c'est-à-dire
  toutes celles qui ne sont pas en français, les réponses toutes faites
  étant françaises par conception.

  PERSONNE NE LE SAVAIT. Il a fallu qu'un utilisateur envoie une capture.
  Ce diagnostic existe pour que ça ne se reproduise pas.

  ─── POURQUOI `/v1/models` ET PAS UNE VRAIE QUESTION ──────────────────

  Parce qu'il valide la clé sans consommer un seul jeton. Poser une vraie
  question coûterait de l'argent à chaque consultation de /diag, sur un
  point d'entrée que rien ne protège — et quelqu'un qui le rafraîchirait
  en boucle viderait le crédit.

  Ce qu'il ne dit pas : qu'il reste du crédit. Une clé valide sur un
  compte à zéro répond ici et échoue sur une vraie question. C'est écrit
  dans la réponse plutôt que laissé à deviner.
  ═══════════════════════════════════════════════════════════════════════
  */
  const cleIa = String(env?.CHANGE_IA_CLE ?? '')
  if (!cleIa) {
    sondes.assistance = {
      cleReglee: false,
      verdict: 'AUCUNE CLE — l\'assistance ne repond qu\'aux questions francaises courantes',
    }
  } else {
    /*
    LA SONDE SUIT LE FOURNISSEUR, SINON ELLE MENT.

    Elle interrogeait Anthropic en dur. Avec `CHANGE_IA_FOURNISSEUR` a
    « openai », elle aurait presente une cle OpenAI a Anthropic, recu un
    401, et annonce « CLE REFUSEE » sur une cle parfaitement valide.

    Une sonde qui se trompe de maison est pire qu'aucune sonde : celle-ci
    existe justement parce qu'une panne etait restee invisible, et un
    faux positif ferait chercher un defaut qui n'existe pas.
    */
    const fournisseurIa = String(env?.CHANGE_IA_FOURNISSEUR ?? 'anthropic')
      .trim().toLowerCase()
    try {
      const r = fournisseurIa === 'openai'
        ? await fetchBorne('https://api.openai.com/v1/models', {
            headers: { authorization: `Bearer ${cleIa}` },
          }, 8000)
        : fournisseurIa === 'gemini'
          ? await fetchBorne('https://generativelanguage.googleapis.com/v1beta/models', {
              headers: { 'x-goog-api-key': cleIa },
            }, 8000)
          : await fetchBorne('https://api.anthropic.com/v1/models?limit=1', {
              headers: { 'x-api-key': cleIa, 'anthropic-version': '2023-06-01' },
            }, 8000)
      sondes.assistance = {
        cleReglee: true,
        http: r.status,
        verdict: r.ok
          ? 'la cle repond — reste a verifier qu\'il y a du credit'
          : r.status === 401
            ? 'CLE REFUSEE — l\'assistance est hors service pour tout ce qui descend au modele'
            : `reponse inattendue ${r.status}`,
        fournisseur: fournisseurIa,
        /*
        LE MODELE PAR DEFAUT SUIT LE FOURNISSEUR, ET CETTE LIGNE
        L'OUBLIAIT.

        MESURE : avec « openai » regle et aucun CHANGE_IA_MODELE, le
        diagnostic annoncait « claude-haiku-5-5 ». L'appel reel employait
        pourtant le bon defaut — c'est l'affichage qui mentait.

        Une sonde qui se trompe est pire qu'aucune sonde : elle fait
        chercher un reglage qu'on croirait mal pose, alors que tout
        marche. Celle-ci existe justement parce qu'une panne etait restee
        invisible ; lui laisser dire des choses fausses la viderait de son
        sens.
        */
        modele: String(
          env?.CHANGE_IA_MODELE || (
            fournisseurIa === 'openai' ? IA_MODELE_OPENAI
              : fournisseurIa === 'gemini' ? IA_MODELE_GEMINI
                : IA_MODELE
          )
        ),
        plafondJour: IA_MAX_JOUR,
        appelsAujourdhui: await compteur('ia', new Date().toISOString().slice(0, 10)),
      }
    } catch (e) {
      sondes.assistance = {
        cleReglee: true,
        verdict: 'injoignable : ' + String(e?.message ?? '').slice(0, 80),
      }
    }
  }

  sondes.adressesChangeur = {
    jsonLisible: triAdresses.lisible,
    adressesReglees: Object.keys(adressesPosees).length,
    refusees: triAdresses.refusees,
  }

  sondes.venteVerifiable = Object.keys(CHAINES_VENTE).reduce((acc, m) => {
    acc[m] = {
      chaine_connue: true,
      adresse_reglee: Boolean(adressesPosees[m]),
      verifiable: Boolean(adressesPosees[m]),
    }
    return acc
  }, {})

  /*
  ═══════════════════════════════════════════════════════════════════════
  LES QUESTIONS SANS RÉPONSE TOUTE FAITE — FERMÉES PAR DÉFAUT
  ═══════════════════════════════════════════════════════════════════════

  Le nombre est toujours donné : il ne dit rien de personne, et c'est lui
  qu'on regarde d'abord — zéro après un déploiement signifie que
  l'écriture ne marche pas.

  LE TEXTE, LUI, DEMANDE LA CLÉ. `/diag` répond à qui l'appelle, et
  l'adresse du relais est dans un dépôt public. Sans `CHANGE_DIAG_CLE`,
  les questions des clients seraient donc lisibles par n'importe qui —
  anonymisées, mais lisibles. Un réglage absent ferme.

  La comparaison se fait sur la chaîne entière et la clé vide ne passe
  jamais : `cleDiag.length > 0` avant tout le reste, sinon `/diag?cle=`
  ouvrirait le journal sur un relais qui n'a rien réglé.
  ═══════════════════════════════════════════════════════════════════════
  */
  const journal = await questionsSansReponse()
  const cleDiag = String(env?.CHANGE_DIAG_CLE ?? '')
  const ouvert = cleDiag.length > 0 && String(params?.get('cle') ?? '') === cleDiag
  sondes.questionsSansReponse = {
    combien: journal.length,
    plafond: JOURNAL_MAX,
    liste: ouvert
      ? journal
      : cleDiag
        ? 'texte masque — rappelle /diag?cle=… pour le lire'
        : 'texte masque — regle CHANGE_DIAG_CLE pour pouvoir le lire',
  }

  return json(sondes)
}

/**
 * /search — le catalogue complet de CoinGecko, à coût presque nul.
 *
 * L'onglet Marché ne montrait que les 100 premières capitalisations, et sa
 * barre de recherche filtrait ces 100 lignes en local : chercher une monnaie
 * au-delà du rang 100 ne renvoyait rien, ce qui ressemble à une panne bien
 * plus qu'à une limite.
 *
 * Cet appel-ci balaie les ~19 000 monnaies cotées et ne renvoie QUE du
 * catalogue — identifiant, nom, symbole, logo, rang. Aucun prix, donc rien
 * qui périme : 24 h de cache. Les prix des résultats sont demandés
 * séparément, par `/coins/markets?ids=`, sur le chemin déjà en place.
 *
 * DEUX PRÉCAUTIONS, sans lesquelles le cache travaillerait contre nous :
 *
 * · Normalisation. « PEPE », « pepe » et «  Pepe  » sont la même recherche.
 *   Sans mise en forme commune, chacune créerait sa propre entrée et son
 *   propre appel amont, pour un résultat identique.
 * · Deux caractères minimum. La saisie est envoyée au fil de la frappe :
 *   sans ce plancher, taper « pepe » produirait quatre recherches dont les
 *   trois premières sont sans valeur.
 */
async function recherche(url, env) {
  const q = (url.searchParams.get('query') || '').trim().toLowerCase()
  if (q.length < 2) return json({ coins: [] }, TTL_CATALOGUE)

  // Clé de cache indépendante de la casse et des espaces d'origine.
  const cle = new Request(`https://relais.vaultex/recherche?q=${encodeURIComponent(q)}`)
  const cache = caches.default
  const enCache = await cache.match(cle)
  if (enCache && enCache.ok) return enCache

  const cible = `${COINGECKO}/api/v3/search?query=${encodeURIComponent(q)}`
  const entetes = { 'user-agent': AGENT, accept: 'application/json' }

  let amont = null
  let texte = ''
  if (env && env.COINGECKO_KEY) {
    amont = await fetch(cible, { headers: { ...entetes, 'x-cg-demo-api-key': env.COINGECKO_KEY } })
    texte = await amont.text()
  }
  if (!amont || quotaEpuise(amont.status, texte)) {
    const sansCle = await fetch(cible, { headers: entetes })
    const texteSansCle = await sansCle.text()
    if (!amont || sansCle.ok) {
      amont = sansCle
      texte = texteSansCle
    }
  }

  const reponse = new Response(texte, {
    status: amont.status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${TTL_CATALOGUE}`,
    },
  })
  if (amont.ok) await cache.put(cle, reponse.clone())
  return reponse
}

/**
 * Relais vers CoinGecko, mutualisé par le cache de Cloudflare.
 *
 * Même sans Binance, ce chemin change tout : `cacheEverything` fait qu'un
 * millier de téléphones demandant la même chose pendant la période de cache
 * ne produisent qu'UN appel vers CoinGecko.
 */
async function relaisCoinGecko(url, env, ttl) {
  const cache = caches.default
  const cle = new Request(url.toString())
  const enCache = await cache.match(cle)
  // Une version antérieure enregistrait TOUTES les réponses, refus de quota
  // compris. Une erreur ainsi mise en cache continuait d'être servie bien
  // après que la source fut redevenue disponible : on ne rend donc du cache
  // que ce qui a réellement abouti.
  if (enCache && enCache.ok) return enCache

  const cible = COINGECKO + url.pathname + url.search
  const entetes = { 'user-agent': AGENT, accept: 'application/json' }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LA CLÉ D'ABORD, PUIS SANS ELLE
  ═══════════════════════════════════════════════════════════════════════

  Les deux voies n'ont pas les mêmes limites, et c'est ce qui rend ce
  repli indispensable :

  · AVEC la clé Demo — débit confortable, mais un plafond MENSUEL DUR de
    10 000 appels. Atteint, tout est refusé jusqu'au mois suivant.
  · SANS clé — aucun plafond mensuel, mais un débit par minute serré.

  Une fois le quota mensuel épuisé, la clé rend donc les choses PIRES que
  pas de clé du tout. Mesuré : le relais renvoyait « error_code 10006,
  You've reached 10,000 calls limit » pendant que le même appel sans clé
  répondait normalement. Les jetons importés restaient à « Prix : $0 »
  alors que la donnée était à portée de main.

  On tente donc la clé — elle donne le meilleur débit tant qu'il reste du
  quota — et l'on repart sans elle dès que la réponse annonce un
  épuisement. Aucun réglage à faire : quand le quota se réinitialise, la
  clé reprend d'elle-même.

  Le cache n'enregistre QUE les réponses réussies. Sans cette précaution,
  un refus de quota serait servi pendant toute la durée de cache — y
  compris à la tentative sans clé, qui aurait pourtant abouti.
  ═══════════════════════════════════════════════════════════════════════
   */
  let reponseAmont = null
  let texte = ''

  if (env && env.COINGECKO_KEY) {
    reponseAmont = await fetch(cible, {
      headers: { ...entetes, 'x-cg-demo-api-key': env.COINGECKO_KEY },
    })
    texte = await reponseAmont.text()
  }

  if (!reponseAmont || quotaEpuise(reponseAmont.status, texte)) {
    const sansCle = await fetch(cible, { headers: entetes })
    const texteSansCle = await sansCle.text()
    // On ne retient la tentative sans clé que si elle fait mieux : sinon on
    // garde la réponse d'origine, dont le message est plus parlant.
    if (!reponseAmont || sansCle.ok) {
      reponseAmont = sansCle
      texte = texteSansCle
    }
  }

  const reponse = new Response(texte, {
    status: reponseAmont.status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, max-age=${ttl}`,
    },
  })
  if (reponseAmont.ok) await cache.put(cle, reponse.clone())
  return reponse
}

/**
 * La réponse annonce-t-elle un quota épuisé ?
 *
 * CoinGecko ne se contente pas d'un code HTTP : le plafond mensuel arrive
 * avec `error_code: 10006` dans le corps, parfois sur un statut 200. Se fier
 * au seul statut laisserait donc passer le cas le plus important.
 */
/**
 * /simple/token_price/{plateforme} — prix des JETONS par adresse de contrat.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * POURQUOI CE CHEMIN A SA PROPRE SOURCE
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * C'est l'appel dont dependent tous les jetons importes par l'utilisateur, et
 * c'est celui qui tombait le plus souvent. Mesure sur le relais deploye :
 *
 *   avec la cle Demo : error_code 10006, plafond mensuel atteint
 *   sans cle         : refuse par intermittence, le debit public etant
 *                      partage entre toutes les adresses Cloudflare
 *
 * Resultat sur appareil : CRV, GRT, 1INCH et XVS affiches a « Prix : $0 »,
 * alors que ces jetons sont cotes partout. Un portefeuille qui ne sait pas
 * dire ce que vaut ce qu'il contient ne remplit pas son office.
 *
 * GECKOTERMINAL — l'interface DEX de CoinGecko — repond a la meme question
 * SANS CLE ET SANS PLAFOND MENSUEL. Sa couverture est meme plus large : elle
 * porte sur les jetons ayant une liquidite reelle sur les places
 * decentralisees, donc au-dela des seules monnaies referencees.
 *
 * Elle ne rend qu'un prix en dollars : ni variation, ni capitalisation. C'est
 * suffisant ici — la ligne d'accueil a besoin d'une valeur, pas d'une fiche.
 * L'euro et le FCFA s'en deduisent par le meme pivot que partout ailleurs.
 *
 * ORDRE : CoinGecko d'abord, qui rend tout ; GeckoTerminal ensuite, qui rend
 * l'essentiel mais ne tombe jamais.
 * ═══════════════════════════════════════════════════════════════════════════
 */
async function prixParContrat(url, env) {
  const viaCoinGecko = await relaisCoinGecko(url, env, TTL_COURS)
  if (viaCoinGecko.ok) {
    const texte = await viaCoinGecko.clone().text()
    // Une reponse vide « {} » n'est pas une reussite : le jeton n'a
    // simplement pas ete trouve, et l'autre source peut le connaitre.
    if (texte.length > 4 && !texte.includes('"error_code"')) return viaCoinGecko
  }

  // Plateforme CoinGecko -> reseau GeckoTerminal.
  const plateforme = url.pathname.split('/').pop()
  const reseau =
    plateforme === 'binance-smart-chain' ? 'bsc' :
    plateforme === 'ethereum' ? 'eth' : null
  const contrats = url.searchParams.get('contract_addresses')
  if (!reseau || !contrats) return viaCoinGecko

  try {
    const r = await fetch(
      `https://api.geckoterminal.com/api/v2/simple/networks/${reseau}/token_price/${contrats}`,
      { headers: { 'user-agent': AGENT, accept: 'application/json' } }
    )
    if (!r.ok) return viaCoinGecko
    const donnees = await r.json()
    const prix = donnees && donnees.data && donnees.data.attributes
      ? donnees.data.attributes.token_prices
      : null
    if (!prix || Object.keys(prix).length === 0) return viaCoinGecko

    const eurUsd = await tauxEuroDollar()
    const sortie = {}
    for (const [adresse, valeur] of Object.entries(prix)) {
      const usd = parseFloat(valeur)
      if (!Number.isFinite(usd) || usd <= 0) continue
      const eur = eurUsd ? usd / eurUsd : 0
      // La variation reste absente : GeckoTerminal ne la donne pas, et on
      // n'invente pas un mouvement de marche.
      sortie[adresse.toLowerCase()] = {
        usd,
        eur,
        xof: eur * XOF_PAR_EURO,
        usd_24h_change: 0,
      }
    }
    if (Object.keys(sortie).length === 0) return viaCoinGecko
    return json(sortie, TTL_COURS)
  } catch (_) {
    return viaCoinGecko
  }
}

/**
 * Combien d'USDT vaut un euro, d'apres la paire EURUSDT.
 *
 * Le meme pivot que pour les cours simples : aucun service de change a
 * ajouter, et le FCFA se deduit ensuite d'une parite fixe et legale.
 */
async function tauxEuroDollar() {
  for (const hote of HOTES_BINANCE) {
    try {
      const r = await fetch(`${hote}/api/v3/ticker/price?symbol=EURUSDT`, {
        headers: { 'user-agent': AGENT, accept: 'application/json' },
        cf: { cacheTtl: TTL_COURS, cacheEverything: true },
      })
      if (!r.ok) continue
      const donnees = await r.json()
      const valeur = parseFloat(donnees && donnees.price)
      if (Number.isFinite(valeur) && valeur > 0) return valeur
    } catch (_) {
      // hote injoignable : on essaie le suivant
    }
  }
  return null
}

function quotaEpuise(statut, texte) {
  if (statut === 429) return true
  return texte.includes('"error_code":10006') || texte.includes('calls limit')
}

/*
═══════════════════════════════════════════════════════════════════════════
LE DÉFAUT ÉTAIT PASSÉ, ET IL ÉTAIT IGNORÉ
═══════════════════════════════════════════════════════════════════════════

Cette fonction ne prenait qu'un argument. Quatre appels lui en passaient
deux, et le second ne servait à rien :

    nombre(env?.CHANGE_MARGE, 25)      rendait 0, pas 25
    nombre(env?.CHANGE_MIN, 5000)      rendait 0
    nombre(env?.CHANGE_MAX, 50000)     rendait 0
    nombre(env?.CHANGE_DELAI, 30)      rendait 0

Le code se LIT comme s'il avait des défauts de sécurité, et il n'en avait
aucun. Aucun de ces appels ne mord aujourd'hui, parce que les quatre
variables sont réglées dans le tableau de bord — c'est précisément ce qui
rend le piège durable : il ne se manifestera que le jour où l'une d'elles
disparaîtra.

CE QUE ÇA COÛTERAIT. Une marge de 0 rend `achatFcfa` et `venteFcfa` égaux
au cours : le changeur achèterait et vendrait à prix coûtant, sans qu'un
seul écran ne change d'aspect. On a failli y passer il y a deux
déploiements, quand Wrangler a proposé d'effacer ces variables-là.

Un paramètre par défaut suffit. Les appels à un seul argument gardent
exactement le comportement d'avant — `defaut` vaut alors 0, ce qu'ils
rendaient déjà.
═══════════════════════════════════════════════════════════════════════════
*/
function nombre(v, defaut = 0) {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : defaut
}

/*
═══════════════════════════════════════════════════════════════════════════
LA MARGE SE LIT ICI, ET NULLE PART AILLEURS
═══════════════════════════════════════════════════════════════════════════

DEFAUT TROUVE LE 13 NOVEMBRE 2026, et il disait un faux prix aux clients.

Le reglage s'appelle CHANGE_MARGE. Deux endroits lisaient
`CHANGE_MARGE_FCFA_PAR_DOLLAR`, qui n'existe pas — et tombaient donc sur
leur valeur par defaut, 25, pendant que la vraie marge en vigueur etait
de 50.

CES DEUX ENDROITS SONT CEUX QUI PARLENT AU CLIENT. La reponse toute faite
sur les frais annoncait « la marge appliquee est de 25 FCFA par dollar »,
et la consigne du modele lui donnait le meme chiffre. L'ecran d'achat,
lui, calculait avec 50 : l'assistance annoncait la moitie de ce que
l'application facturait.

Aucune alerte possible — les deux noms sont des chaines, et un reglage
absent ne se distingue pas d'un reglage a sa valeur par defaut.

POURQUOI UNE FONCTION PLUTOT QU'UNE CORRECTION SUR PLACE : parce que la
correction sur place aurait laisse quatre lectures independantes du meme
reglage, et que c'est exactement ce qui a produit le defaut. Il n'y a
plus qu'un seul endroit ou se tromper de nom.

`nombre` et non `|| 25` : une marge de zero est un reglage legitime — une
promotion, un lancement — et `Number('0') || 25` rend 25.
═══════════════════════════════════════════════════════════════════════════
*/
function margeParDollar(env) {
  return nombre(env?.CHANGE_MARGE, 25)
}

/*
═══════════════════════════════════════════════════════════════════════════
LA MARGE SUIT LE MARCHÉ TOUTE SEULE — POURCENTAGE ET PLANCHER
═══════════════════════════════════════════════════════════════════════════

MESURÉ, ET C'EST LA RAISON D'ÊTRE DE CETTE FONCTION.

Le franc est arrimé à l'euro par une parité LÉGALE : 1 € = 655,957 FCFA.
Le cours du dollar en francs n'est donc pas un prix de marché, c'est une
division : `655,957 / (EUR/USD)`. Quand l'euro monte face au dollar, un
dollar vaut MOINS de francs, mécaniquement.

Or les deux côtés de l'opération n'étaient pas libellés pareil :

    prix client      = cours + CHANGE_MARGE      (63 francs FIXES)
    coût fournisseur = 640                        (un prix FIXE)

Soustrais : le bénéfice vaut `cours − 577`. Ce n'est pas une marge
commerciale, c'est un PARI SUR LE DOLLAR. Mesuré au 25 novembre 2026,
EUR/USD à 1,098 :

    EUR/USD   cours   net/USD   sur une commande au plafond
      1,098     597      +20                      +15 152
      1,1368    577        0                            0
      1,18      556      −21                      −16 963
      1,25      525      −52                      −32 446

Trois virgule cinq pour cent de variation de change, et l'application
continuerait de vendre, d'afficher un prix, d'encaisser — à perte, en
silence, et d'autant plus que la commande est grosse.

─── DEUX RÉGLAGES, ET AUCUN N'EST ALLUMÉ PAR DÉFAUT ──────────────────────

`CHANGE_MARGE_POURCENT` remplace les francs fixes par un pourcentage du
cours. C'est la bonne unité : un dollar de service doit coûter un
pourcentage d'un dollar. En francs fixes, la même prestation se facture
10,5 % cette année et 12 % l'an prochain sans que personne l'ait décidé.

`CHANGE_COUT_FOURNISSEUR` pose le plancher : on ne publie jamais une
marge qui ferait vendre sous ce prix, plus `CHANGE_MARGE_MIN` si on veut
garder un net minimum.

AUCUN RÉGLAGE ABSENT NE CHANGE QUOI QUE CE SOIT. Sans eux, cette fonction
rend exactement `margeParDollar(env)`, et le comportement est celui
d'avant, au franc près.

─── POURQUOI LA CORRECTION SE FAIT SUR LA MARGE, ET NON SUR LE PRIX ──────

Parce que c'est l'APPLICATION qui calcule le prix — `TauxFcfa.prix` fait
`cours × (1 + marge/cours)`. Le relais ne publie qu'un nombre.

Publier un nouveau champ « plancher » aurait demandé une application à
jour. Il y a 223 installations en service, et elles ne se mettront pas à
jour. Une marge déjà corrigée, elle, tombe juste sur tous les téléphones
existants : ils font leur addition habituelle.

─── LA LIMITE DURE DE L'APPLICATION, QUI IMPOSE LA TROISIÈME ZONE ────────

MESURÉ dans `TauxFcfa.kt:112` : `if (proportion > MARGE_MAX_PROPORTION)
return null`, avec `MARGE_MAX_PROPORTION = 0.20`. Une marge au-delà de
20 % du cours fait rendre `null` — donc AUCUN PRIX AFFICHÉ, un écran vide
sans explication.

Avec un plancher à 640, la marge exigée franchit ces 20 % sous un cours de
533, soit EUR/USD au-dessus de 1,2299. Il y a donc trois zones :

    EUR/USD < 1,1368   le plancher ne sert à rien, marge normale
    1,1368 à 1,2299    le plancher protège, et l'application l'accepte
    EUR/USD > 1,2299   l'application REFUSERAIT la marge

Dans la troisième, publier la marge exigée donnerait un écran vide, et
publier moins ferait vendre à perte. On rend donc `trop: true`, et
l'appelant ferme l'achat avec un motif. Un « indisponible » explicite vaut
mieux qu'un écran muet, et infiniment mieux qu'une vente à perte.
═══════════════════════════════════════════════════════════════════════════
*/

/** La limite de `TauxFcfa.MARGE_MAX_PROPORTION`, côté application. */
const MARGE_MAX_PROPORTION = 0.20

function margeAjustee(env, cours) {
  const forfait = margeParDollar(env)
  const pourcent = nombre(env?.CHANGE_MARGE_POURCENT, 0)
  const cout = nombre(env?.CHANGE_COUT_FOURNISSEUR, 0)
  const netMin = nombre(env?.CHANGE_MARGE_MIN, 0)

  /*
  SANS COURS, ON NE CORRIGE RIEN. Ni le pourcentage ni le plancher ne se
  calculent sans lui. On rend le forfait — le comportement d'avant — et on
  le DIT, pour que l'appelant puisse alerter plutôt que de croire que la
  protection a joué.
  */
  if (!(cours > 0)) {
    return { marge: forfait, source: 'forfait', cours: null, plancher: null, mord: false, trop: false }
  }

  let marge = pourcent > 0 ? (cours * pourcent) / 100 : forfait
  const source = pourcent > 0 ? 'pourcentage' : 'forfait'

  let plancher = null
  let mord = false
  if (cout > 0) {
    plancher = cout + netMin
    if (cours + marge < plancher) {
      marge = plancher - cours
      mord = true
    }
  }

  return {
    marge,
    source,
    cours,
    plancher,
    mord,
    trop: marge / cours > MARGE_MAX_PROPORTION,
  }
}

/*
LE COURS, AVEC UNE MÉMOIRE — parce qu'une sonde muette ne doit pas
désarmer le plancher.

`tauxEuroDollar()` sort chez Binance. Si l'appel échoue, la marge
retomberait au forfait au moment précis où le plancher sert le plus. On
garde donc le dernier cours connu en KV et on s'en sert : une valeur
vieille de quelques minutes décrit le marché infiniment mieux que rien.

LE TTL EST COURT ET L'ÉCRITURE EST SILENCIEUSE : ce cours est une
commodité, pas une vérité. S'il manque, `margeAjustee` rend le forfait et
le dit.
*/
async function coursDollar() {
  const eurUsd = await tauxEuroDollar()
  if (eurUsd > 0) {
    const cours = XOF_PAR_EURO / eurUsd
    try { await marquerValeur('cours', 'xof-usd', cours) } catch (_) { /* commodité */ }
    return { cours, frais: true }
  }
  try {
    const garde = await lireValeur('cours', 'xof-usd')
    const n = nombre(garde, 0)
    if (n > 0) return { cours: n, frais: false }
  } catch (_) { /* mémoire muette : on rend null */ }
  return { cours: null, frais: false }
}

/*
═══════════════════════════════════════════════════════════════════════════
RELIRE UN NOMBRE MIS EN FORME EN FRANÇAIS
═══════════════════════════════════════════════════════════════════════════

L'application envoie du texte déjà présentable — « 5 000 » et « 8,33 » —
parce que le message Telegram est lu par un humain. Pour vérifier, il faut
le relire en nombre, et c'est là que ça se gâte.

`parseFloat('5 000')` rend 5. Pas une erreur, pas un NaN : CINQ. Une vente
de 5 000 francs se chercherait donc comme une vente de 5, aucun versement
ne correspondrait, et la vérification dirait « introuvable » sur une
opération parfaitement honnête. Le défaut serait passé pour une panne de
TronGrid.

TROIS ESPACES, ET PAS UNE.

`NumberFormat` français sépare les milliers par U+202F (espace fine
insécable) sur les ICU récents, par U+00A0 sur les plus anciens, et par une
espace ordinaire ailleurs. Laquelle arrive dépend de la version d'Android
du téléphone. On les écarte donc toutes les trois — tester avec la seule
espace ordinaire aurait marché sur l'émulateur et échoué sur l'appareil.

La virgule devient un point, et c'est tout : ce qui reste doit être un
nombre, sinon on rend zéro, et zéro ne vérifie rien.
═══════════════════════════════════════════════════════════════════════════
*/
function nombreFrancais(v) {
  const nu = String(v ?? '')
    .replace(/[\s\u00a0\u202f\u2009]/g, '')
    .replace(',', '.')
  if (!/^[0-9]*\.?[0-9]+$/.test(nu)) return 0
  const n = parseFloat(nu)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/*
═══════════════════════════════════════════════════════════════════════════
UN MONTANT EN FRANCS, LU DANS UN SMS D'OPÉRATEUR
═══════════════════════════════════════════════════════════════════════════

MESURÉ sur un vrai SMS d'Orange Money Burkina :

    Vous avez recu 100000.0 FCFA, Frais:  FCFA, Taxe:  FCFA du …

Le point est une DÉCIMALE. Mon code supprimait tous les séparateurs et
lisait 1 000 000 — dix fois trop. Sur un achat, ça confirmerait une
demande de 1 000 000 FCFA pour un paiement de 100 000, et le changeur
enverrait dix fois trop de crypto.

Le commentaire que cette fonction remplace affirmait : « le franc CFA n'a
pas de centimes, il n'y a donc aucune ambiguïté à lever ». C'était une
déduction raisonnable, et elle était fausse — l'opérateur affiche bien
une décimale, qui vaut toujours zéro ou presque.

─── LA RÈGLE, ET POURQUOI ELLE TRANCHE DANS LES DEUX SENS ───────────────

On regarde ce qui suit le DERNIER séparateur :

    1 ou 2 chiffres  → c'est une décimale            100000.0  → 100000
    exactement 3     → c'est un séparateur de milliers    5.000 → 5000
    autre chose      → on ne garde que les chiffres

Trois chiffres restent lus comme des milliers, et c'est volontaire : le
franc CFA n'a pas de subdivision en usage, donc « 5.000 » ne peut pas
désigner cinq francs et des millièmes. C'est la seule lecture possible.

─── ON TRONQUE, ON N'ARRONDIT PAS ───────────────────────────────────────

Les centimes sont jetés. Arrondir vers le haut ferait créditer un franc
de plus que ce qui a été payé ; tronquer ne peut que sous-estimer, et une
sous-estimation se voit — le client réclame. Une surestimation, non.
═══════════════════════════════════════════════════════════════════════════
*/
function montantFcfaDepuisTexte(brut) {
  const nu = String(brut ?? '').replace(/[\s   ]/g, '')
  if (!/\d/.test(nu)) return 0

  const dernier = Math.max(nu.lastIndexOf('.'), nu.lastIndexOf(','))
  let entier = nu
  if (dernier >= 0 && /^\d{1,2}$/.test(nu.slice(dernier + 1))) {
    entier = nu.slice(0, dernier)
  }

  const chiffres = entier.replace(/[^\d]/g, '')
  if (!chiffres) return 0
  const n = Number(chiffres)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/*
═══════════════════════════════════════════════════════════════════════════
LES ACTUALITES — DES FLUX RSS, AGREGES ICI PLUTOT QUE DANS CHAQUE TELEPHONE
═══════════════════════════════════════════════════════════════════════════

POURQUOI LE RELAIS ET PAS L'APPLICATION. Deux cent vingt-trois telephones
qui interrogent quatre sites quatre fois par jour, c'est trois mille appels
quotidiens chez des editeurs qui n'ont rien demande — et le jour ou l'un
d'eux bloque, il bloque tout le monde a la fois.

Ici, c'est UNE lecture toutes les quinze minutes, partagee par tous. Et
changer de source ne demande plus de reconstruire l'application.

─── DES SOURCES FRANCOPHONES, ET C'EST UN CHOIX ────────────────────────

Les utilisateurs de VaultEx lisent le francais. Un fil anglophone serait
plus fourni et plus rapide, et illisible pour la plupart d'entre eux. On
prefere trois articles compris a dix qu'on survole.

─── LE DECOUPAGE EST FRAGILE, ET IL LE RESTERA ─────────────────────────

RSS est du XML, et on l'analyse a coups d'expressions regulieres parce
qu'un Worker n'a pas d'analyseur XML et que cette application n'ajoute pas
de bibliotheque. Un editeur qui change sa mise en forme cassera sa source
— pas les autres.

C'est pourquoi CHAQUE SOURCE EST ISOLEE : une qui tombe laisse les autres
passer, et `sondes` dit laquelle. Une liste vide n'arrive que si toutes
tombent ensemble.

─── CE QUI EST MESURE, ET CE QUI NE L'EST PAS ──────────────────────────

/actus REND UN OBJET `sondes` : une ligne par source, avec le code HTTP
obtenu ou le nom de l'echec. C'est lui qui tranche, parce que ce conteneur
de developpement n'atteint aucun de ces sites — meme methode que pour les
noeuds Solana, ou trois des quatre etaient morts.

Un `200` TOUT COURT VEUT DIRE MIEUX QUE « CA REPOND » : on n'ecrit le code
nu que si des articles ont ete LUS. Une source qui repond sans qu'on sache
la decouper se lit « 200 mais 0 article lisible », et c'est une panne
differente — l'adresse est bonne, le format a change.

MESURE LE 5 NOVEMBRE 2026, relais version 78 :

  Cryptoast          200   ✅
  Journal du Coin    200   ✅
  Cointribune        200   ✅
  Les Echos Finance  403   ❌  retiree

MESURE LE 5 NOVEMBRE 2026, relais version 79, les remplacantes :

  RFI Economie         200        ✅  gardee
  France 24 Economie   TypeError  ❌  `fetch` n'est jamais parti
  Agence Ecofin        404        ❌  hote bon, chemin faux

Les deux echecs ne disaient pas la meme chose, et ca a change la suite :

  · 404 — le domaine existe, il repond, c'est le CHEMIN qui est faux. Ca
    valait un second essai sur une autre adresse du meme site.
  · TypeError — la requete n'est jamais partie. Dans un Worker, c'est ce
    que rend `fetch` quand l'adresse ne peut pas etre resolue ou suivie,
    pas un refus du serveur. Le chemin accentue en pourcent-encodage etait
    le suspect, donc le second essai est passe par un chemin SANS accent.

MESURE LE 5 NOVEMBRE 2026, relais version 81, les seconds essais :

  France 24 (/fr/rss)        200                        ✅
  Agence Ecofin (/rss)       200 mais 0 article lisible  ❌

VERDICT SUR FRANCE 24 : c'etait bien le pourcent-encodage, pas le site.
L'essai sans accent passe. D'ou l'adresse actuelle, ou « economie » est
ecrit sans accent — ce qui n'est pas une approximation, c'est la seule
forme qu'on a vue fonctionner.

VERDICT SUR ECOFIN : elle sort, par la regle ci-dessous, et sans
exception parce qu'elle m'arrangeait. « 200 mais 0 article lisible » dit
que /rss repond mais ne sert pas de flux — ni `<item>`, ni `<entry>`. Ce
n'est pas une adresse a corriger, c'est une page qui n'est pas un flux.
C'est precisement ce que le 404 ne disait pas, et c'est pour ca que les
deux lignes sont distinctes dans `sondes`.

REGLE POUR NE PAS ACCUMULER DES MORTES : une candidate qui echoue DEUX
mesures de suite sort de la liste. Trois sources crypto et une finance
suffisent a faire l'ecran ; les essais suivants ne sont que du confort.

─── POURQUOI LES ECHOS EST PARTI, ET CE QU'ON N'A PAS FAIT ─────────────

Un 403 sur un flux RSS n'est pas une panne : c'est l'editeur qui refuse
les clients automatises. Le faire passer etait a une ligne — annoncer un
`user-agent` de navigateur au lieu du notre.

ON NE L'A PAS FAIT. Mentir sur l'identite du lecteur pour contourner un
refus explicite, c'est exactement le genre de raccourci qu'on reproche aux
sites qui vident les portefeuilles. Notre en-tete dit ce que nous sommes —
`VaultEx/1.0 (lecteur de flux)` — et quand on nous ferme la porte, on va
ailleurs.

─── POURQUOI DES SOURCES AFRICAINES, ET PAS LA BOURSE DE PARIS ─────────

Les utilisateurs de VaultEx sont au Burkina Faso. Une actualite financiere
qui parle du franc CFA et de la zone UEMOA leur sert plus que le CAC 40.
Les Echos etait un reflexe d'Europeen ; RFI couvre l'Afrique de l'Ouest en
francais, et c'est elle qui a repondu.

Agence Ecofin aurait ete la meilleure des trois pour ca — finance
africaine, rien d'autre. Elle n'a pas de flux lisible, et on ne l'a pas
gardee pour autant : une source qu'on garde parce qu'elle nous plairait
est une ligne de code qui ment sur ce qui est verifie.
═══════════════════════════════════════════════════════════════════════════
*/
/*
LE LOGO EST CELUI DE LA SOURCE, PAS CELUI DE L'ARTICLE.

CINQ IMAGES EN TOUT, et c'est ce qui rend l'idee acceptable la ou les
illustrations d'articles ne l'etaient pas. Une illustration par article,
c'est un a deux megaoctets a chaque ouverture d'ecran, sur le forfait
mobile de quelqu'un a Ouagadougou. Cinq logos de deux kilo-octets, c'est
une dizaine de kilo-octets telecharges UNE fois et gardes en cache.

Ils vivent dans KV comme les portraits de l'equipe, derriere `/img/`, et
portent un prefixe `logo-` pour qu'on ne les confonde jamais avec eux.

UN NOM NE SE REUTILISE PAS. La regle est la meme qu'ailleurs : les
telephones gardent ces images par adresse, pour des mois. Un logo qui
change prend un nom neuf.
*/
const SOURCES_ACTUS = [
  // ─── MESUREES 200 AVEC ARTICLES LUS, le 5 novembre 2026 ───
  { nom: 'Cryptoast', theme: 'crypto', url: 'https://cryptoast.fr/feed/',
    logo: 'logo-cryptoast.webp' },
  /*
  JOURNAL DU COIN — SA MARQUE, PAS SON BANDEAU.

  Son logo est un bandeau horizontal, « JOURNAL » au-dessus de « DU
  COIN » : deux lignes de texte, et rien d'autre. Reduit a un rond de
  38 points, il devenait une pastille bleu fonce indistincte — vu sur
  l'ecran, et il ne faisait donc pas le travail qui justifie les logos :
  reconnaitre la source avant d'avoir lu son nom.

  On garde sa signature visuelle — le bloc cyan portant « COIN » — pose
  sur son bleu nuit. C'est sa composition et ses couleurs, et le mot
  tient entier dans le disque.

  Le suffixe `-2` n'est pas decoratif : l'ancien logo est deja en cache
  sur les telephones qui ont ouvert l'ecran. Le remplacer sous le meme
  nom le laisserait s'afficher pendant des mois.
  */
  { nom: 'Journal du Coin', theme: 'crypto', url: 'https://journalducoin.com/feed/',
    logo: 'logo-journalducoin-2.webp' },
  { nom: 'Cointribune', theme: 'crypto', url: 'https://www.cointribune.com/feed/',
    logo: 'logo-cointribune.webp' },
  { nom: 'RFI Economie', theme: 'finance', url: 'https://www.rfi.fr/fr/%C3%A9conomie/rss',
    logo: 'logo-rfi.webp' },
  /*
  ═══════════════════════════════════════════════════════════════════════
  COINGECKO LEARN — ET CE QUE LA MESURE A ECARTE
  ═══════════════════════════════════════════════════════════════════════

  MESURE du 30 novembre 2026, depuis Ouagadougou :

      coingecko.com/en/news.atom    403   ← bloque
      coingecko.com/research.atom   200   Atom valide
      coingecko.com/learn.atom      200   Atom valide

  LES « NEWS » DE COINGECKO NE SONT PAS ACCESSIBLES. Ce qui reste n'est
  pas de la depeche quotidienne : Learn publie des articles pedagogiques.
  C'est un autre genre, et c'est assume — huit utilisateurs ont demande
  « How do I buy crypto? » cette semaine, et aucune source du fil n'y
  repond.

  ─── LE LECTEUR SAIT DEJA LIRE DE L'ATOM ──────────────────────────────

  Rien a ecrire : `<item>` puis `<entry>`, `pubDate` puis `updated`, et
  le lien pris dans l'attribut `href` quand la balise n'a pas de
  contenu. Les trois cas d'Atom etaient deja couverts.

  ─── PAS DE LOGO, ET C'EST VOLONTAIRE POUR L'INSTANT ──────────────────

  Les logos vivent dans KV derriere `/img/`. Le champ est facultatif —
  `logoUrl` rend une chaine vide sans lui. Poser une image avant de
  savoir si la source tient serait du travail jete.

  ─── CE QUI RESTE A VERIFIER, ET QUI NE SE VERIFIE QUE D'ICI ──────────

  Les 200 ci-dessus viennent d'un PC a Ouagadougou. Ce fichier porte
  deja la trace de ce que ca ne prouve pas : `api.binance.com` repond
  403 depuis un Worker et parfaitement depuis un navigateur. CoinGecko
  peut faire pareil — son `news.atom` rend deja 403, donc une protection
  anti-robot est active sur ce domaine.

  `/actus` rend `sondes` : une ligne par source avec son code HTTP. La
  reponse sera la, au premier appel apres deploiement. Et une source qui
  echoue est toleree — chaque lecture attrape sa propre erreur.

  ─── `langue` N'EST PAS ENCORE LU, ET IL NE PRESSE PAS ────────────────

  J'ai d'abord ecrit ici que les autres sources etaient toutes
  francophones et qu'il fallait donc filtrer. C'ETAIT FAUX : il y en a
  sept, et CoinDesk comme Cointelegraph publient en anglais depuis le
  debut. Le fil est deja bilingue, et personne ne s'en est plaint.

  Le champ reste parce qu'il dit une verite — cette source est anglaise —
  mais la correction qu'il appelait n'a plus lieu d'etre en urgence. Si
  un jour on filtre par langue, ce sera pour les trois, pas pour
  celle-ci seule.

  LA LECON EST AILLEURS : j'avais lu les quatre premieres entrees de la
  liste et conclu sur les sept. Une liste se compte, elle ne s'echantillonne
  pas.
  */
  { nom: 'CoinGecko Learn', theme: 'crypto', langue: 'en',
    url: 'https://www.coingecko.com/learn.atom',
    logo: 'logo-coingecko.webp' },

  /*
  ─── FRANCE 24 : LE CHEMIN ECONOMIE, SANS ACCENT ───

  `/fr/rss` a rendu 200 a la mesure de la version 81, ce qui a prouve que
  le TypeError du premier essai venait de mon pourcent-encodage et non du
  site. Mais `/fr/rss` est le flux GENERAL — politique, monde, societe.

  L'ETIQUETER `finance` AURAIT ETE UN MENSONGE D'INTERFACE : l'ecran
  dessine une pastille bleue et un graphique boursier sur tout ce qui
  porte ce theme. Un article de politique avec une icone de bourse apprend
  au lecteur que l'icone ne veut rien dire — et le jour ou elle comptera,
  il ne la regardera plus.

  Donc on pointe la rubrique economie, « economie » ecrit SANS accent :
  c'est la seule forme qu'on ait vue fonctionner sur ce site. Si elle
  echoue a la prochaine mesure, le repli connu est `/fr/rss` — mais alors
  avec un theme honnete, pas `finance`.
  */
  { nom: 'France 24 Eco', theme: 'finance',
    url: 'https://www.france24.com/fr/economie/rss',
    logo: 'logo-france24.webp' },

  /*
  ─── DEUX SOURCES ANGLOPHONES — PAS ENCORE MESUREES ───

  Ajoutees a la demande explicite du proprietaire du produit, et la
  reserve a ete posee avant : les utilisateurs sont au Burkina Faso et
  lisent le francais. Avec sept sources entrelacees, DEUX DES SEPT
  PREMIERES LIGNES seront en anglais — en bonne place, pas au fond de la
  liste.

  Ce que ca apporte en echange est reel : CoinDesk et Cointelegraph sont
  les deux plus gros titres du secteur et sortent l'information avant que
  la presse francophone ne la traduise.

  L'ALTERNATIVE ECARTEE, pour memoire : servir des sources differentes
  selon la langue de l'application, comme le fait deja l'assistance. Elle
  aurait demande que l'application envoie sa langue, que la liste soit
  dedoublee et que la langue entre dans la cle de cache. Le jour ou des
  utilisateurs anglophones existent vraiment, c'est cette forme-la qu'il
  faut reprendre, pas celle-ci.

  Sans logo pour l'instant : le rond reste teinte et vide, la ligne garde
  sa forme.
  */
  { nom: 'CoinDesk', theme: 'crypto',
    url: 'https://www.coindesk.com/arc/outboundfeeds/rss/',
    logo: 'logo-coindesk.webp' },
  { nom: 'Cointelegraph', theme: 'crypto',
    url: 'https://cointelegraph.com/rss',
    logo: 'logo-cointelegraph.webp' },
]

/** Quatre par source : de quoi remplir un ecran sans le noyer. */
const ACTUS_PAR_SOURCE = 4

/** Quinze minutes. Une actualite n'a pas besoin d'etre a la seconde. */
const ACTUS_CACHE_S = 15 * 60

/*
LE TEXTE D'UN TITRE RSS N'EST PAS DU TEXTE.

Il arrive enrobe de CDATA, avec des entites HTML et parfois des balises.
Affiche tel quel, un titre donne « Bitcoin d&eacute;passe les 80&nbsp;000 $ ».
*/
/*
LES ENTITÉS NOMMÉES QU'ON TRADUIT, ET SEULEMENT CELLES-LÀ.

La liste complète du HTML en compte plus de deux mille. Celles-ci
couvrent le français et la ponctuation des titres de presse ; une entité
inconnue reste affichée telle quelle, ce qui est laid mais lisible — et
surtout visible, donc corrigeable.
*/
const ENTITES_RSS = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—',
  eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë',
  agrave: 'à', acirc: 'â', ccedil: 'ç',
  ocirc: 'ô', ouml: 'ö', ugrave: 'ù', ucirc: 'û',
  icirc: 'î', iuml: 'ï', deg: '°', euro: '€', times: '×',
}

/**
 * Un caractère depuis son numéro d'entité, ou une espace.
 *
 * Un flux peut porter n'importe quel nombre, y compris un caractère de
 * contrôle ou un numéro hors de l'Unicode. Les laisser passer mettrait
 * dans un titre des caractères invisibles qu'aucun écran ne sait
 * afficher — et `String.fromCodePoint` lève sur les seconds.
 */
function caractereEntite(code) {
  if (!Number.isFinite(code) || code < 32 || code > 0x10ffff) return ' '
  try {
    return String.fromCodePoint(code)
  } catch (_) {
    return ' '
  }
}

/*
LE TEXTE D'UN TITRE RSS N'EST PAS DU TEXTE — ET LE DÉCODER À LA MAIN NE
MARCHE PAS.

VU SUR L'ÉCRAN : « les députés suppriment l&#039;article ». La première
version listait les entités une par une — `&#39;` y était, `&#039;` non.
Le zéro initial suffisait à la faire passer, et `&#x27;` et `&#8239;`
passaient aussi.

Une liste d'exceptions ne peut pas gagner contre un format qui autorise
toutes les écritures d'un même caractère. Les formes NUMÉRIQUES sont donc
traitées génériquement, décimales et hexadécimales ; il ne reste à
énumérer que les entités nommées, qui sont, elles, un ensemble fini.

L'ORDRE COMPTE : les numériques d'abord. L'inverse décoderait `&amp;` en
`&`, et `&amp;#39;` deviendrait `&#39;` — une entité fabriquée par notre
propre décodage, qu'un second passage seul rattraperait.
*/
function texteRss(brut) {
  return String(brut ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, h) => caractereEntite(parseInt(h, 16)))
    .replace(/&#(\d{1,7});/g, (_, d) => caractereEntite(parseInt(d, 10)))
    .replace(/&([a-z]{2,8});/gi, (entier, nom) => ENTITES_RSS[nom.toLowerCase()] ?? entier)
    // Les espaces insecables decodees ci-dessus sont des espaces pour `\s`.
    .replace(/\s+/g, ' ')
    .trim()
}

/** Le premier contenu d'une balise, ou ''. */
function champRss(bloc, balise) {
  const m = bloc.match(new RegExp(`<${balise}[^>]*>([\\s\\S]*?)</${balise}>`, 'i'))
  return m ? texteRss(m[1]) : ''
}

/*
ATOM OU RSS, ON NE CHOISIT PAS : les deux circulent, et un editeur peut
passer de l'un a l'autre sans prevenir. On cherche `item` (RSS) puis
`entry` (Atom), et le lien d'Atom vit dans un attribut et non dans le
contenu de la balise.
*/
function lireFluxRss(xml, source) {
  const texte = String(xml ?? '')
  const blocs = texte.match(/<item[\s>][\s\S]*?<\/item>/gi)
    || texte.match(/<entry[\s>][\s\S]*?<\/entry>/gi)
    || []
  const articles = []
  for (const bloc of blocs.slice(0, ACTUS_PAR_SOURCE)) {
    const titre = champRss(bloc, 'title')
    let lien = champRss(bloc, 'link')
    if (!lien) {
      const href = bloc.match(/<link[^>]*href=["']([^"']+)["']/i)
      lien = href ? href[1] : ''
    }
    /*
    HTTPS SEULEMENT, ET LE MEME FILTRE QUE L'APPLICATION.

    `ActusViewModel` ecarte deja tout lien qui ne commence pas par
    `https://`. Accepter `http://` ici aurait donc produit un cas muet :
    le relais annonce quatre articles, le telephone n'en affiche aucun, et
    `sondes` dirait que la source va bien.

    Les deux cotes refusent la meme chose, donc `sondes` dit la verite :
    « 0 article lisible », et on sait quelle source remplacer.
    */
    if (!titre || !lien.startsWith('https://')) continue
    articles.push({
      titre: titre.slice(0, 200),
      lien,
      source: source.nom,
      theme: source.theme,
      // Adresse complete, construite par `actualites` : le relais seul
      // sait sur quel domaine il tourne.
      logo: source.logoUrl ?? '',
      quand: Date.parse(champRss(bloc, 'pubDate') || champRss(bloc, 'updated')) || 0,
    })
  }
  return articles
}

/*
LA CLE DU CACHE PORTE L'EMPREINTE DE LA LISTE DES SOURCES.

MESURE, ET C'EST CE QUI A MOTIVE CETTE FONCTION. On deploie une source
corrigee, on appelle /actus pour voir `sondes`, et on lit encore les sondes
D'AVANT — pendant un quart d'heure. On en conclut que la correction n'a pas
pris, exactement comme un numero de version qui ne bouge pas.

Avec l'empreinte dans la cle, changer une adresse change la cle : le vieux
cache n'est plus trouve, et il expire tout seul. Aucune purge a faire.

Elle ne bouge PAS quand on modifie autre chose dans le relais : seules les
adresses et les noms la composent, donc un deploiement ordinaire ne jette
pas un cache encore bon.
*/
function empreinteSources() {
  /*
  LE LOGO ENTRE DANS L'EMPREINTE, au meme titre que le nom et l'adresse.
  Sans lui, ajouter ou changer un logo laisserait servir pendant un quart
  d'heure une liste d'articles sans logos — et on conclurait que le
  deploiement n'a pas pris. C'est exactement la panne que cette empreinte
  existe pour empecher.
  */
  const texte = SOURCES_ACTUS.map((s) => `${s.nom}|${s.url}|${s.logo ?? ''}`).join('\n')
  // djb2 — pas de la cryptographie, juste de quoi distinguer deux listes.
  let h = 5381
  for (let i = 0; i < texte.length; i++) {
    h = ((h * 33) ^ texte.charCodeAt(i)) >>> 0
  }
  return h.toString(36)
}

/**
 * La liste des actualites, cachee quinze minutes.
 *
 * Rend toujours un objet, jamais une exception : un ecran d'actualites
 * qui plante vaut moins qu'un ecran vide qui dit pourquoi.
 */
async function actualites(env, origine) {
  const cle = `liste-${empreinteSources()}`
  const enCache = await lireBrut('actus', cle)
  if (enCache) {
    try {
      return JSON.parse(enCache)
    } catch (_) {
      // Cache illisible : on refait, plutot que de rendre du vide.
    }
  }

  /*
  LES SOURCES SONT LUES EN PARALLELE, ET CE N'EST PAS UNE COQUETTERIE.

  La boucle sequentielle additionnait les attentes. Avec six sources et un
  delai de garde de sept secondes chacune, un cache expire pouvait faire
  attendre QUARANTE SECONDES l'utilisateur qui ouvre l'ecran — et il
  n'aurait vu qu'un rond qui tourne, sans rien pour comprendre pourquoi.

  En parallele, le pire cas devient celui de la source la plus lente : sept
  secondes, quel que soit le nombre de sources. C'est aussi ce qui permet
  d'en ajouter sans que chaque ajout se paie en attente.

  `Promise.all` et non `allSettled` parce que CHAQUE lecture attrape deja
  sa propre erreur : aucune ne peut rejeter, donc aucune ne peut emporter
  les autres. La garantie est dans le `try` ci-dessous, pas dans le choix
  de la combinaison.
  */
  const resultats = await Promise.all(
    SOURCES_ACTUS.map(async (brute) => {
      /*
      L'ADRESSE DU LOGO EST CONSTRUITE ICI, et pas ecrite dans la liste :
      le reglage ne porte qu'un nom de fichier, et c'est le relais qui
      sait sur quel domaine il repond. Ecrire l'adresse en dur la rendrait
      fausse pour tout deploiement ailleurs.
      */
      const source = {
        ...brute,
        logoUrl: brute.logo && origine ? `${origine}/img/${brute.logo}` : '',
      }
      try {
        const r = await fetch(source.url, {
          // On dit ce qu'on est. Voir l'en-tete du fichier : on ne se
          // deguise pas en navigateur pour forcer un 403.
          headers: { 'user-agent': 'VaultEx/1.0 (lecteur de flux)' },
          signal: AbortSignal.timeout(7000),
        })
        if (!r.ok) return { source, sonde: r.status, lus: [] }
        const lus = lireFluxRss(await r.text(), source)
        return {
          source,
          sonde: lus.length ? r.status : `${r.status} mais 0 article lisible`,
          lus,
        }
      } catch (e) {
        // Une source morte n'emporte pas les autres.
        return { source, sonde: e?.name || 'echec', lus: [] }
      }
    })
  )

  const sondes = {}
  for (const { source, sonde } of resultats) sondes[source.nom] = sonde

  /*
  ═══════════════════════════════════════════════════════════════════════
  UNE SOURCE A LA FOIS, A TOUR DE ROLE — ET NON LES PLUS RECENTES
  ═══════════════════════════════════════════════════════════════════════

  VU SUR LE TELEPHONE, le 5 novembre 2026 : les huit premiers articles de
  l'ecran etaient TOUS de la crypto, et quatre d'entre eux venaient de la
  meme source. La finance existait — RFI repondait 200 — mais il fallait
  faire defiler longtemps pour l'atteindre.

  La cause etait un tri par date seul. Il a l'air neutre et il ne l'est
  pas : un blog crypto publie plusieurs fois par jour, une redaction
  economique quelques fois. Classer par fraicheur donne donc tout le haut
  de l'ecran au plus bavard, et l'ecran promettait « crypto ET finance ».

  Le tour de role rend le premier ecran representatif : le plus recent de
  chaque source, puis le deuxieme de chaque, et ainsi de suite. Avec
  quatre sources vivantes, la finance est en quatrieme position au pire —
  visible sans defiler.

  CE QUE CA COUTE, ET IL FAUT LE DIRE : une source qui n'a rien publie
  depuis trois jours place quand meme son article en haut. On echange une
  fraicheur stricte contre une representation honnete des sources. C'est
  le bon echange ici, parce que personne n'ouvre cet ecran pour avoir la
  derniere minute — il y a les prix pour ca — mais pour voir ce qui se
  dit, et « ce qui se dit » inclut la finance.

  A L'INTERIEUR d'une source, l'ordre du flux est conserve : les editeurs
  servent leurs articles du plus recent au plus ancien.

  ─── ET LE TOUR DE ROLE SEUL NE SUFFISAIT PLUS ────────────────────────

  Il etait juste avec trois sources crypto et deux finance. Avec CINQ
  crypto et deux finance — depuis l'ajout de CoinDesk et Cointelegraph —
  il donnait cinq lignes sur sept a la crypto, et les deux articles
  finance se suivaient en quatrieme et cinquieme position : un bloc au
  milieu d'une liste.

  L'ecran promet « crypto ET finance ». Avec un tour de role simple, cette
  promesse se degrade a chaque source crypto ajoutee, sans que personne
  n'ait decide de la degrader.

  ON ALTERNE DONC LES THEMES, et le tour de role devient interne a chaque
  theme : crypto, finance, crypto, finance… Chaque file pioche a son tour
  parmi SES sources, et les deux files se relaient.

  Resultat sur le premier ecran : une ligne sur deux est de la finance au
  lieu de deux sur sept, et elles ne forment plus un bloc.

  QUAND UNE FILE S'EPUISE, l'autre continue seule. Les sources finance ont
  huit articles, les crypto en ont vingt : l'alternance tient sur seize
  lignes, puis la crypto prend la suite. C'est exactement l'inverse de ce
  qui se passait — la ou il fallait defiler pour trouver de la finance, il
  faut maintenant defiler pour n'avoir plus que de la crypto.

  AJOUTER UNE SOURCE NE CHANGE PLUS L'EQUILIBRE, seulement la variete a
  l'interieur d'un theme. C'est ce qui manquait.
  ═══════════════════════════════════════════════════════════════════════
  */
  const tourDeRole = (groupe) => {
    const file = []
    for (let rang = 0; rang < ACTUS_PAR_SOURCE; rang++) {
      for (const { lus } of groupe) {
        if (lus[rang]) file.push(lus[rang])
      }
    }
    return file
  }

  const fileCrypto = tourDeRole(resultats.filter((r) => r.source.theme !== 'finance'))
  const fileFinance = tourDeRole(resultats.filter((r) => r.source.theme === 'finance'))

  /*
  LA CRYPTO OUVRE, et ce n'est pas un hasard : le premier article passe a
  la une, et VaultEx est un portefeuille crypto. Mettre la finance en tete
  d'affiche serait aussi desequilibre que l'inverse, juste dans l'autre
  sens.
  */
  const articles = []
  let iCrypto = 0
  let iFinance = 0
  while (iCrypto < fileCrypto.length || iFinance < fileFinance.length) {
    if (iCrypto < fileCrypto.length) articles.push(fileCrypto[iCrypto++])
    if (iFinance < fileFinance.length) articles.push(fileFinance[iFinance++])
  }

  /*
  LE PLAFOND SUIT LE NOMBRE DE SOURCES, il n'est plus fige a 24.

  Avec sept sources et quatre articles chacune, un plafond de 24
  coupait au milieu du dernier tour : les trois premieres sources
  gardaient leur quatrieme article, les quatre autres le perdaient.
  Une inegalite invisible, produite par un chiffre ecrit a une epoque ou
  il y avait six sources.

  Le calculer rend le tour de role complet par construction, et le
  plafond continue de borner la reponse — il suit la liste au lieu de la
  contredire.
  */
  const plafond = ACTUS_PAR_SOURCE * SOURCES_ACTUS.length
  const resultat = { articles: articles.slice(0, plafond), sondes, quand: Date.now() }
  if (articles.length) {
    await ecrireBrut('actus', cle, JSON.stringify(resultat), ACTUS_CACHE_S)
  }
  return resultat
}

function json(objet, ttl, statut) {
  return new Response(JSON.stringify(objet), {
    // Un refus doit se lire comme un refus. Rendu en 200, il arriverait
    // dans l'application comme une reponse valide, et un corps { ok: false }
    // finirait par etre ignore quelque part.
    status: statut || 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': ttl ? `public, max-age=${ttl}` : 'no-store',
    },
  })
}


// ═════════════════════════════════════════════════════════════════════════
// CHANGE FCFA
// ═════════════════════════════════════════════════════════════════════════

/**
 * Réglages du change, lus par l'application avant chaque affichage.
 *
 * TOUT EST MODIFIABLE SANS REPUBLIER L'APPLICATION, et c'est l'intérêt
 * entier de les servir d'ici : la marge suit le marché, le plafond suit la
 * confiance, et `actif` ferme le service en une seconde le jour où le
 * changeur n'est pas joignable. Une application distribuée ne se corrige
 * pas en une seconde ; un réglage, si.
 *
 * Les valeurs vivent dans les variables du Worker (tableau de bord
 * Cloudflare → Settings → Variables). Celles par défaut ci-dessous valent
 * pour un Worker fraîchement déployé, et tournent autour de 25 FCFA par
 * dollar — la moitié de ce que prend FasoChange.
 */
async function parametresChange(env) {
  const nombre = (v, defaut) => {
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 ? n : defaut
  }

  /*
  LE COURS EST LU ICI, ET C'EST NOUVEAU. Cette fonction était synchrone et
  ignorait le marché : elle republiait `CHANGE_MARGE` tel quel. Voir
  `margeAjustee` pour ce que ça coûtait.

  L'APPEL EST QUASI GRATUIT : `tauxEuroDollar` passe par le cache de
  Cloudflare (`cacheTtl`, `cacheEverything`), et cette réponse-ci est
  elle-même mise en cache soixante secondes — `TTL_PARAMETRES_CHANGE`.
  Donc un appel sortant par minute au plus, pour tous les téléphones.
  */
  const { cours } = await coursDollar()
  const m = margeAjustee(env, cours)

  /*
  LA TROISIÈME ZONE : la marge exigée dépasse ce que l'application
  accepte. Publier la marge donnerait un écran vide, publier moins ferait
  vendre à perte. On ferme, avec un motif que l'écran peut lire.
  */
  const ferme = m.trop
  return json(
    {
      // Interrupteur d'arrêt. Mettre CHANGE_ACTIF=0 suffit à retirer le
      // bouton de l'application, sans rien republier.
      actif: String(env?.CHANGE_ACTIF ?? '1') !== '0' && !ferme,
      ...(ferme
        ? {
            motifFermeture:
              'Le cours du dollar est trop bas pour notre prix d achat. ' +
              'Le change rouvre des que le marche remonte.',
          }
        : {}),
      /*
      Marge en FRANCS PAR DOLLAR : la langue du marché local. Désormais
      calculée — pourcentage et plancher — par `margeAjustee`. Sans les
      nouveaux réglages, elle vaut exactement `CHANGE_MARGE`.
      */
      margeFcfaParDollar: m.marge,
      /*
      ═══════════════════════════════════════════════════════════════════
      LES FRAIS D'ENVOI, EN DOLLARS ET A PART DE LA MARGE
      ═══════════════════════════════════════════════════════════════════

      La marge est PROPORTIONNELLE : elle suit le montant, parce qu'elle
      remunere le service. Les frais de reseau, eux, ne suivent rien —
      envoyer 10 $ ou 500 $ d'USDT coute la meme chose au changeur.

      Les melanger obligerait a choisir entre deux torts : une marge
      assez grosse pour couvrir les frais sur un petit montant, donc
      abusive sur un gros ; ou l'inverse, et le changeur perd sur les
      petits achats.

      Ce montant est donc FIXE et s'ajoute au total, une seule fois.

      ─── IL EST CONVERTI AU COURS DU MARCHE, SANS MARGE DESSUS ────────

      C'est un cout qu'on REPERCUTE, pas un service qu'on vend. Ajouter
      la marge par-dessus reviendrait a prendre un benefice sur un frais
      de reseau, et ce serait difficile a defendre le jour ou quelqu'un
      refait le calcul.

      ─── ZERO PAR DEFAUT ──────────────────────────────────────────────

      Une variable absente ne doit jamais renchrerir une operation : tant
      que CHANGE_FRAIS_USD n'est pas posee, rien ne change pour personne.
      ═══════════════════════════════════════════════════════════════════
      */
      fraisUsdAchat: nombre(env?.CHANGE_FRAIS_USD, 0),
      /*
      ═══════════════════════════════════════════════════════════════════
      LE MEME FRAIS, MAIS PAR MONNAIE
      ═══════════════════════════════════════════════════════════════════

      UN DOLLAR FORFAITAIRE NE CORRESPOND AU COUT REEL SUR AUCUNE CHAINE
      EN PARTICULIER. Mesure faite sur l'app le 18 novembre : le frais
      servi valait 1,00 $ pour un achat d'USDT sur SOLANA, ou l'envoi
      coute quelques milliemes de dollar. Sur Ethereum le meme dollar est
      a peu pres juste. Un seul nombre ne peut pas etre les deux.

      CE QUE CA COUTAIT AUX PLUS PETITS CLIENTS. Le frais ne suit pas le
      montant : au plancher de 5 000 FCFA il pesait 12 % de l'operation,
      contre 1,2 % au plafond de 50 000. Le tarif frappait donc le plus
      fort ceux qui changent le moins — et ce sont eux qui comparent.

      ─── LES ANCIENNES INSTALLATIONS NE VOIENT PAS CE CHAMP ───────────

      Elles lisent `fraisUsdAchat` et continuent de payer le forfait.
      C'est voulu : un champ ajoute ne doit jamais changer le prix d'un
      telephone qui ne sait pas le lire. Le tarif par monnaie arrive avec
      l'APK qui le comprend, pas avant.
      ═══════════════════════════════════════════════════════════════════
      */
      fraisUsdAchatParMonnaie: fraisUsdChange(env),
      // Bornes par opération. Le plafond est bas tant que la confiance se
      // construit : c'est l'utilisateur qui envoie en premier.
      minimumFcfa: nombre(env?.CHANGE_MIN, 5000),
      plafondFcfa: nombre(env?.CHANGE_MAX, 50000),
      // Le changeur, tel qu'il s'affiche à l'écran. Pas un secret : c'est
      // un numéro qu'on donne pour recevoir de l'argent.
      numeroMobileMoney: String(env?.CHANGE_NUMERO ?? ''),
      nomChangeur: String(env?.CHANGE_NOM ?? ''),
      operateur: String(env?.CHANGE_OPERATEUR ?? 'Orange Money'),
      // Délai annoncé à l'utilisateur, en minutes. Une promesse tenue vaut
      // mieux qu'une promesse courte.
      delaiMinutes: nombre(env?.CHANGE_DELAI, 30),
      /*
      LE PRIX GARANTI RETOMBE SUR LE DELAI, et c'est ce qui rend ce
      nouveau reglage sans effet tant qu'on ne le pose pas : toute
      installation existante garde exactement le comportement d'avant.
      */
      prixMinutes: nombre(env?.CHANGE_PRIX_MINUTES, nombre(env?.CHANGE_DELAI, 30)),
      /*
      LES MONNAIES ACCEPTEES, et les adresses ou le changeur les recoit.

      Deux reglages plutot qu'un seul, parce qu'ils ne tombent pas en panne
      ensemble : on peut ACHETER une monnaie sans que le changeur ait
      publie d'adresse pour la racheter. L'application n'ouvre la vente que
      pour celles dont elle a l'adresse — sinon elle enverrait quelqu'un
      vendre a personne.

      CHANGE_MONNAIES : « USDT,BTC,ETH ». CHANGE_ADRESSES : un objet JSON
      « {"USDT":"T...","BTC":"bc1..."} ».
      */
      /*
      LE CANAL EST-IL CONFIGURE ? Un booleen, et rien d'autre.

      Sans cette ligne, un jeton Telegram absent ne se voit NULLE PART :
      /change/parametres repond normalement, l'ecran s'affiche
      normalement, et l'echec n'arrive qu'au moment ou quelqu'un a deja
      paye. On ne revele ni le jeton ni le groupe — seulement s'ils
      existent, ce qui suffit a diagnostiquer en dix secondes.
      */
      canalConfigure: Boolean(
        (env?.TG_CHANGE_TOKEN || env?.TG_ADMIN_TOKEN) &&
          (env?.TG_CHANGE_CHAT || env?.TG_ADMIN_CHAT)
      ),
      monnaies: String(env?.CHANGE_MONNAIES ?? 'USDT')
        .split(',').map((m) => m.trim().toUpperCase()).filter(Boolean),
      adresses: adressesChangeur(env),
      /*
      ═══════════════════════════════════════════════════════════════════
      LE MODÈLE DE CODE USSD — RÉGLÉ ICI, ET VIDE PAR DÉFAUT
      ═══════════════════════════════════════════════════════════════════

      CHANGE_USSD = « *144*2*1*{numero}*{montant}# ».

      Deux emplacements, et deux seulement : {numero} et {montant}.
      L'application refuse tout modèle qui en porte un autre, et n'affiche
      alors aucun bouton — voir CodeUssd.modeleValide.

      ⚠️ LE CODE SECRET N'ENTRE JAMAIS DANS CE MODÈLE. Certaines syntaxes
      l'acceptent en dernier paramètre ; il ne faut pas s'en servir. Une
      chaîne USSD s'affiche en clair pendant la frappe et reste dans le
      journal d'appels du téléphone. L'utilisateur termine sur son
      clavier, là où son code ne quitte rien.

      VIDE PAR DÉFAUT, et c'est important : je n'ai pas mesuré la syntaxe
      de transfert Orange Money Burkina, et un modèle deviné enverrait des
      gens valider un transfert vers un numéro tronqué. Sans réglage,
      l'écran garde le numéro à copier — ce qui marche depuis le premier
      jour. À mesurer sur un vrai téléphone avant de poser cette variable.

      C'est un réglage du relais et non une constante de l'application
      pour la même raison que le format des SMS : une syntaxe USSD change
      sans préavis, et corriger une variable Cloudflare prend dix secondes
      là où republier un APK prend une semaine.
      ═══════════════════════════════════════════════════════════════════
      */
      ussdModele: String(env?.CHANGE_USSD ?? ''),
      /*
      LES SEUILS PAR MONNAIE, POUR QUE L'ÉCRAN DISE LE BON CHIFFRE.

      Le relais les applique de toute façon. S'il était seul à les
      connaître, l'utilisateur taperait un montant, verrait le bouton
      s'allumer, et se ferait refuser au dépôt — après avoir envoyé sa
      crypto. Le freiner avant vaut mieux que l'arrêter après.
      */
      minimumsParMonnaie: minimumsChange(env),
      /*
      LES PLAFONDS PAR MONNAIE, EN DOLLARS. L'application les convertit au
      cours qu'elle affiche deja — convertir ici figerait le chiffre pour
      toute la duree du cache des parametres.
      */
      plafondsUsdParMonnaie: plafondsUsdChange(env),
      // Et son symetrique : le minimum par monnaie, en dollars lui aussi.
      minimumsUsdParMonnaie: minimumsUsdChange(env),
      /*
      ═══════════════════════════════════════════════════════════════════
      CE QUE LA MARGE DOIT COUVRIR SUR UN ACHAT
      ═══════════════════════════════════════════════════════════════════

      Sur un achat, c'est LE CHANGEUR qui envoie et qui paie le gaz. Sa
      marge est bornée par le plafond — 2 049 FCFA au maximum avec les
      réglages actuels, soit 3,50 $. Tout transfert plus cher que ça est
      une perte sèche, quel que soit le montant.

      Ce nombre dit combien de fois la marge doit couvrir les frais pour
      que l'achat soit accepté :

          0    le garde-fou est éteint — comportement d'avant
          1    on ne perd jamais d'argent, on peut ne rien gagner
          2    l'opération rapporte au moins ce qu'elle coûte

      ─── POURQUOI ICI ET PAS DANS L'APK ───────────────────────────────

      Parce que c'est une DÉCISION COMMERCIALE, et que l'application
      avait raison de refuser de l'inventer : son code portait même le
      commentaire qui l'interdisait. Ce qu'elle sait faire, c'est MESURER
      les frais et appliquer une règle ; ce qu'elle ne peut pas savoir,
      c'est à partir de quelle marge vous jugez une vente intéressante.

      Posé ici, le curseur se bouge en dix secondes — y compris pour
      éteindre le garde-fou un jour de forte demande, sans republier un
      APK.

      ─── CE QUE ÇA NE COUVRE PAS, ET C'EST VOULU ──────────────────────

      Tron. Les frais TRC-20 dépendent de l'ÉNERGIE gelée par celui qui
      envoie — le changeur — et l'application ne peut pas la lire : elle
      ne connaît que le portefeuille de son utilisateur. Deviner
      donnerait 27 TRX et fermerait Tron à l'achat alors qu'une énergie
      gelée le rend presque gratuit.

      Tron reste donc une affaire de tarif, dans CHANGE_MINIMUMS_USD. Le
      garde-fou ne s'applique qu'aux chaînes dont le coût se mesure sans
      rien supposer du portefeuille du changeur.
      ═══════════════════════════════════════════════════════════════════
      */
      facteurMargeAchat: nombre(env?.CHANGE_FACTEUR_MARGE, 1),
    },
    TTL_PARAMETRES_CHANGE
  )
}

/**
 * Adresses du changeur, par monnaie, pour les ventes.
 *
 * Un JSON illisible rend un objet VIDE, et non une lecture partielle : une
 * adresse à moitié lue est une adresse vers laquelle des fonds partiraient
 * sans retour. Aucune vente vaut mieux qu'une vente vers nulle part.
 */
function adressesChangeur(env) {
  return trierAdresses(env?.CHANGE_ADRESSES).bonnes
}

/*
═══════════════════════════════════════════════════════════════════════════
L'ADRESSE EST VÉRIFIÉE CONTRE LA FORME DE SA CHAÎNE
═══════════════════════════════════════════════════════════════════════════

La première version n'exigeait qu'une longueur de vingt caractères. Elle
acceptait donc « 0xd8dA6BF2…aA96045 » sous la clé « USDT ».

Ce que ça donne : l'application affiche cette adresse à chaque vendeur,
quelqu'un y envoie de l'USDT TRC-20, et les fonds sont perdus
définitivement — on ne récupère pas des jetons TRON envoyés à une adresse
Ethereum. Pour une seule touche de travers dans un tableau de bord, un
soir, sur une variable qu'on règle une fois et qu'on ne relit plus jamais.

C'est exactement le genre de faute qu'un réglage distant rend facile et
invisible : personne ne revoit CHANGE_ADRESSES après l'avoir posé.

─── CE QU'ON VÉRIFIE, ET CE QU'ON NE VÉRIFIE PAS ────────────────────────

La FORME, pas l'appartenance. Qu'une adresse soit syntaxiquement du TRON
ne dit pas qu'elle appartient au changeur — ça, rien ici ne peut le dire,
et c'est à lui de la coller juste.

Ce qui est écarté : une chaîne de la mauvaise famille, une adresse
tronquée, un reste de copier-coller. Trois fautes de doigt, et les trois
coûtent les fonds de quelqu'un.

─── UNE MONNAIE INCONNUE N'EST PAS BLOQUÉE ──────────────────────────────

Si le changeur ajoute demain une monnaie dont on ne connaît pas la forme,
on retombe sur la longueur minimale. Refuser tout ce qu'on ne sait pas
vérifier fermerait le service à chaque nouveauté ; c'est une validation,
pas une liste d'autorisation.
═══════════════════════════════════════════════════════════════════════════
*/
const FORMES_ADRESSE = {
  // TRON, base58check : « T » puis 33 caractères. L'alphabet base58 exclut
  // 0, O, I et l — précisément les caractères qui se confondent à l'oeil,
  // et dont la présence signale un copier-coller abîmé.
  tron: /^T[1-9A-HJ-NP-Za-km-z]{33}$/,
  // EVM : 0x et quarante chiffres hexadécimaux. La casse mélangée est une
  // somme de contrôle, qu'on ne vérifie pas ici — elle n'attrape que les
  // fautes de frappe, et la longueur les attrape déjà.
  evm: /^0x[0-9a-fA-F]{40}$/,
  // Bitcoin : bech32 « bc1… », ou base58 « 1… » / « 3… ».
  btc: /^(bc1[0-9a-z]{20,80}|[13][1-9A-HJ-NP-Za-km-z]{25,39})$/,
  // Solana : 32 octets en base58, soit 32 a 44 caracteres. Pas de somme de
  // controle — c'est la chaine qui n'en a pas, et aucune regle de forme ne
  // peut donc attraper une faute de frappe ici. Seule la longueur et
  // l'alphabet se verifient.
  solana: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  // Stellar et Pi, StrKey : « G » puis 55 caractères en base32.
  stellar: /^G[A-Z2-7]{55}$/,
}

/*
═══════════════════════════════════════════════════════════════════════════
UN MINIMUM PAR MONNAIE, PARCE QUE LES FRAIS DE RÉSEAU N'ONT RIEN À VOIR
═══════════════════════════════════════════════════════════════════════════

CHANGE_MIN posait un seuil unique pour tout le monde. Ça tenait tant qu'il
n'y avait qu'une chaîne. Avec plusieurs, c'est un piège :

  TRON        13 à 27 TRX par transfert
  BNB Chain   environ 0,20 $
  Ethereum    1 à 10 $

Sur une vente de 8 USDT — cinq mille francs, le minimum d'aujourd'hui —
Ethereum prend entre douze et cent vingt-cinq pour cent de l'opération.
Quelqu'un choisirait « USDT-ETH » dans la liste PARCE QU'IL Y EST, et ne
découvrirait le coût qu'au moment de signer dans son portefeuille, bien
après avoir lu « Tu reçois 4 800 FCFA » sur l'écran.

L'application aurait dit la vérité sur le prix et menti par omission sur
le coût. C'est le genre de silence qu'on ne pardonne pas à un
portefeuille.

CHANGE_MINIMUMS = {"USDT":20000,"USDT-BNB":2000,"USDT-ETH":50000}

Une monnaie absente retombe sur CHANGE_MIN. Ajouter une chaîne sans penser
à son seuil ne casse donc rien : ça applique le seuil général, c'est-à-dire
le comportement d'avant.

─── LE PLAFOND RESTE GLOBAL, ET CE N'EST PAS UN OUBLI ───────────────────

Le minimum borne un COÛT DE RÉSEAU, qui dépend de la chaîne. Le plafond
borne un RISQUE DE FRAUDE, qui dépend de la confiance accordée au client —
la même quelle que soit la chaîne qu'il emploie.

Deux grandeurs différentes, deux réglages différents.
═══════════════════════════════════════════════════════════════════════════
*/
/*
═══════════════════════════════════════════════════════════════════════════
LE MINIMUM PAR MONNAIE, EN DOLLARS
═══════════════════════════════════════════════════════════════════════════

Symetrique de `plafondsUsdChange`, et pour la meme raison : certaines
bornes decrivent une CAISSE et se pensent en francs, d'autres decrivent
la VALEUR D'UN BIEN et se pensent en dollars.

`CHANGE_MINIMUMS` est en francs — c'est le seuil en dessous duquel une
operation ne vaut pas la peine d'etre traitee, et il suit le cout local.
Celui-ci est en dollars : c'est le seuil en dessous duquel une quantite
de crypto n'a pas de sens, frais de reseau compris.

LE PLUS HAUT DES DEUX GAGNE, la ou le plafond prend le plus bas. Les
deux bornes se resserrent, jamais elles ne s'ouvrent.

Format : {"USDT": 10, "USDT-BNB": 10, "USDT-ETH": 10}. Illisible ou nul,
c'est `CHANGE_MINIMUMS` qui s'applique seul.

LA CLE EST LA MONNAIE ENTIERE, PAS SA CHAINE. « BNB » ne borne pas
« USDT-BNB » : la recherche est une egalite exacte, des deux cotes. Un
reglage de {"BNB": 10} sur un service qui ne propose que des USDT ne borne
donc RIEN — il a ete en place des semaines sans effet, et c'est le genre de
reglage inerte qu'on croit avoir pose.

APPLIQUE ICI ET DANS L'APPLICATION. Voir le bloc des bornes dans
`ordreChange` : le telephone l'affiche, le relais le refuse.
═══════════════════════════════════════════════════════════════════════════
*/
/*
═══════════════════════════════════════════════════════════════════════════
LE FRAIS D'ENVOI PAR MONNAIE, EN DOLLARS
═══════════════════════════════════════════════════════════════════════════

Format : {"USDT-SOL": 0.01, "USDT-BNB": 0.05, "USDT": 1}. Illisible ou
vide, c'est `CHANGE_FRAIS_USD` qui s'applique seul.

LA CLE EST LA MONNAIE ENTIERE, PAS SA CHAINE — meme regle que
`minimumsUsdChange`, et meme piege : {"SOL": 0} ne tarife pas
« USDT-SOL ». La recherche est une egalite exacte.

─── ZERO EST UNE VALEUR, PAS UNE ABSENCE ─────────────────────────────────

C'est la SEULE difference avec les minimums, et elle est deliberee.
`minimumsUsdChange` jette les valeurs nulles, parce qu'un minimum de zero
ne borne rien et ne veut donc rien dire. Un FRAIS de zero, lui, veut dire
quelque chose de tres precis : « l'envoi sur cette chaine ne coute rien,
ne facture rien ». Le filtrer renverrait la monnaie au forfait d'un
dollar, c'est-a-dire exactement l'inverse de ce qui a ete demande.

Le worker a deja paye cette lecon ailleurs — voir `margeParDollar`, qui
emploie `nombre(...)` et non `|| 25` pour la meme raison : une marge de
zero est un reglage legitime. On accepte donc `>= 0`, et c'est la PRESENCE
DE LA CLE qui decide, pas sa valeur.

Les valeurs negatives restent refusees : un frais negatif paierait le
client pour acheter.
═══════════════════════════════════════════════════════════════════════════
*/
function fraisUsdChange(env) {
  const brut = env?.CHANGE_FRAIS_USD_PAR_MONNAIE
  if (!brut) return {}
  try {
    const o = JSON.parse(String(brut))
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {}
    const sortie = {}
    for (const [cle, valeur] of Object.entries(o)) {
      const n = Number(valeur)
      if (Number.isFinite(n) && n >= 0) sortie[String(cle).trim().toUpperCase()] = n
    }
    return sortie
  } catch (_) {
    return {}
  }
}

function minimumsUsdChange(env) {
  const brut = env?.CHANGE_MINIMUMS_USD
  if (!brut) return {}
  try {
    const o = JSON.parse(String(brut))
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {}
    const sortie = {}
    for (const [cle, valeur] of Object.entries(o)) {
      const n = Number(valeur)
      if (Number.isFinite(n) && n > 0) sortie[String(cle).trim().toUpperCase()] = n
    }
    return sortie
  } catch (_) {
    return {}
  }
}

/*
═══════════════════════════════════════════════════════════════════════════
LE PLAFOND PAR MONNAIE, EN DOLLARS
═══════════════════════════════════════════════════════════════════════════

Le plafond general, `CHANGE_MAX`, est en francs. Celui-ci est en DOLLARS,
et ce n'est pas une incoherence : il repond a une autre question.

`CHANGE_MAX` borne ce que le changeur accepte d'encaisser — c'est une
limite de tresorerie, et elle se pense en francs.

Celui-ci borne ce qu'il est RAISONNABLE d'acheter d'une monnaie donnee.
Le BNB ne sert qu'a payer le gaz d'une chaine : dix dollars en couvrent
des centaines de transferts, et personne n'en a besoin de plus. Cette
limite-la suit la valeur du bien, pas la caisse — donc le dollar.

L'APPLICATION CONVERTIT, au cours du jour qu'elle affiche deja. Convertir
ici figerait le chiffre au moment ou les parametres sont mis en cache,
et il vieillirait pendant toute la duree du cache.

Format : {"BNB": 10}. Une valeur nulle ou illisible n'impose rien, et
c'est `CHANGE_MAX` qui s'applique seul — on echoue du cote qui laisse le
service ouvert, puisque le plafond general protege deja la caisse.
═══════════════════════════════════════════════════════════════════════════
*/
function plafondsUsdChange(env) {
  const brut = env?.CHANGE_PLAFONDS_USD
  if (!brut) return {}
  try {
    const o = JSON.parse(String(brut))
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {}
    const sortie = {}
    for (const [cle, valeur] of Object.entries(o)) {
      const n = Number(valeur)
      if (Number.isFinite(n) && n > 0) sortie[String(cle).trim().toUpperCase()] = n
    }
    return sortie
  } catch (_) {
    return {}
  }
}

function minimumsChange(env) {
  const brut = env?.CHANGE_MINIMUMS
  if (!brut) return {}
  try {
    const o = JSON.parse(String(brut))
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {}
    const sortie = {}
    for (const [cle, valeur] of Object.entries(o)) {
      const n = Number(valeur)
      // Un seuil nul ou négatif n'est pas un seuil : on l'écarte plutôt
      // que d'ouvrir la monnaie sans minimum du tout.
      if (Number.isFinite(n) && n > 0) sortie[String(cle).trim().toUpperCase()] = n
    }
    return sortie
  } catch (_) {
    /*
    JSON ILLISIBLE : ON RETOMBE SUR LE SEUIL GÉNÉRAL.

    Pas sur « aucun minimum ». C'est l'inverse du choix fait pour les
    adresses, où un JSON cassé rend un objet vide — là, ne rien rendre
    FERME le service ; ici, ça l'ouvrirait sans garde-fou. On échoue du
    côté qui protège, dans les deux cas.
    */
    return {}
  }
}

/** Le minimum applicable à cette monnaie, en francs. */
function minimumPourMonnaie(monnaie, env) {
  const general = Number(env?.CHANGE_MIN)
  const parDefaut = Number.isFinite(general) && general >= 0 ? general : 5000
  const propre = minimumsChange(env)[String(monnaie ?? '').trim().toUpperCase()]
  return Number.isFinite(propre) && propre > 0 ? propre : parDefaut
}

/**
 * Cet identifiant a-t-il la forme d'un hash de transaction sur cette chaîne ?
 *
 * ON VÉRIFIE LA FORME, PAS L'EXISTENCE. Un hash inexistant est une
 * réponse légitime du nœud (« je ne connais pas cette transaction ») ;
 * un hash MAL FORMÉ est une erreur d'appel qui fait tout échouer, y
 * compris les chemins qui n'en avaient pas besoin.
 *
 * Les longueurs ne sont pas interchangeables : trente-deux octets partout,
 * mais préfixés « 0x » sur les chaînes EVM et nus sur TRON et Bitcoin.
 * Accepter la forme d'une chaîne pour une autre déplacerait simplement
 * l'erreur d'une ligne.
 */
function txidValide(txid, chaine) {
  const t = String(txid ?? '').trim()
  if (!t) return false
  switch (chaine) {
    case 'evm':
      return /^0x[0-9a-fA-F]{64}$/.test(t)
    case 'tron':
    case 'btc':
      // Sans préfixe sur ces deux chaînes. On tolère un « 0x » collé par
      // habitude plutôt que de refuser un hash par ailleurs correct.
      return /^(0x)?[0-9a-fA-F]{64}$/.test(t)
    /*
    UNE SIGNATURE SOLANA N'EST PAS UN HASH HEXADÉCIMAL.

    C'est 64 octets en base58 — donc 86 à 88 caractères pris dans un
    alphabet qui exclut 0, O, I et l, précisément ceux qui se confondent à
    l'oeil. Appliquer ici la règle des autres chaînes refuserait toutes
    les signatures Solana sans exception.
    */
    case 'solana':
      return /^[1-9A-HJ-NP-Za-km-z]{86,90}$/.test(t)
    default:
      return false
  }
}

/** Quelle forme attendre pour cette monnaie, ou null si on ne sait pas. */
function formeAttendue(monnaie) {
  switch (monnaie) {
    case 'USDT':
    case 'USDT-TRX':
    case 'TRX':
      return 'tron'
    case 'USDT-BNB':
    case 'BNB':
    case 'USDT-ETH':
    case 'ETH':
      return 'evm'
    case 'BTC':
      return 'btc'
    case 'USDT-SOL':
      return 'solana'
    case 'PI':
      return 'stellar'
    default:
      return null
  }
}

/**
 * Trie les adresses réglées : celles qu'on garde, celles qu'on refuse.
 *
 * LES REFUSÉES SONT RENDUES AVEC LEUR RAISON, et c'est tout l'intérêt.
 * Écartée en silence, une adresse mal collée se manifeste par une vente
 * impossible et un « aucune adresse reglee » qui donne l'impression que
 * la variable n'existe pas — alors qu'elle existe et qu'elle est fausse.
 * Deux pannes très différentes, une seule apparence. /diag les sépare.
 */
function trierAdresses(brut) {
  const bonnes = {}
  const refusees = []
  if (!brut) return { bonnes, refusees, lisible: true }

  let o = null
  try {
    o = JSON.parse(String(brut))
  } catch (_) {
    // JSON illisible : AUCUNE lecture partielle. Une adresse à moitié lue
    // est une adresse vers laquelle des fonds partiraient sans retour.
    return { bonnes, refusees, lisible: false }
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) {
    return { bonnes, refusees, lisible: false }
  }

  for (const [cleBrute, valeur] of Object.entries(o)) {
    const cle = String(cleBrute).trim().toUpperCase()
    const adresse = String(valeur ?? '').trim()
    const forme = formeAttendue(cle)

    if (forme) {
      if (FORMES_ADRESSE[forme].test(adresse)) {
        bonnes[cle] = adresse
      } else {
        refusees.push({ monnaie: cle, attendu: forme, adresse })
      }
      continue
    }
    // Monnaie inconnue : on retombe sur la longueur minimale. Moins de
    // vingt caractères n'est une adresse sur aucune chaîne connue.
    if (adresse.length >= 20) bonnes[cle] = adresse
    else refusees.push({ monnaie: cle, attendu: 'longueur >= 20', adresse })
  }
  return { bonnes, refusees, lisible: true }
}

/**
 * Reçoit un ordre et le résume sur Telegram.
 *
 * NE DÉCIDE RIEN, N'AUTORISE RIEN. Il met en forme et transmet. C'est le
 * changeur qui décide, après avoir vu l'argent sur son compte.
 *
 * Le message porte une MISE EN GARDE EXPLICITE, à chaque fois. Elle
 * paraîtra répétitive au bout de cent ordres, et c'est exactement pour le
 * centième qu'elle est là : celui où l'on est pressé, où la capture d'écran
 * a l'air vraie, et où l'on envoie sans vérifier.
 */
async function ordreChange(requete, env) {
  /*
  ═══════════════════════════════════════════════════════════════════════
  `CHANGE_ACTIF=0` NE FERMAIT RIEN — ET C'EST LE PIRE DES DEFAUTS
  ═══════════════════════════════════════════════════════════════════════

  MESURE du 30 novembre 2026. `CHANGE_ACTIF` n'apparaissait qu'a UN seul
  endroit du fichier : la publication du champ `actif` dans
  `/change/parametres`. Et cote application, `grep .actif` ne rend qu'une
  ligne — celle qui le range dans un objet. AUCUN ecran ne le consulte.

  Donc le reglage documente « 0 ferme le service en une seconde » ne
  fermait ni le bouton, ni la prise d'ordre. Il publiait un drapeau que
  personne ne lisait.

  ─── POURQUOI C'EST PLUS GRAVE QU'UN DEFAUT ORDINAIRE ──────────────────

  Parce que c'est l'interrupteur d'ARRET. On s'en sert au pire moment —
  et ce soir-la, il a servi : entre deux corrections, le relais annoncait
  le numero Mobile Money du NOUVEAU changeur avec les adresses crypto de
  l'ANCIEN. Un client qui vendait envoyait sa crypto a quelqu'un qui
  n'etait plus le changeur.

  L'interrupteur a ete pose, on a cru le service ferme, il ne l'etait
  pas. Un garde-fou qui ne garde rien est pire que pas de garde-fou :
  celui qui n'en a pas reste prudent.

  ─── LE VERROU VA ICI, ET NON DANS L'APPLICATION ───────────────────────

  Corriger l'ecran ne protegerait que les installations mises a jour. Il
  y en a plus de deux cents en service, dont certaines datent de la
  version 397. Le relais, lui, couvre TOUT LE MONDE a la seconde ou il
  est deploye, anciennes versions comprises.

  L'ecran merite la correction aussi — pour ne pas laisser remplir un
  formulaire qui finira refuse — mais c'est un confort. Ceci est la
  protection.
  ═══════════════════════════════════════════════════════════════════════
  */
  if (String(env?.CHANGE_ACTIF ?? '1') === '0') {
    return json({
      ok: false,
      raison: 'Le change est momentanement ferme. Reessaie dans un moment.',
    }, 0, 503)
  }

  const token = env?.TG_CHANGE_TOKEN || env?.TG_ADMIN_TOKEN
  const chat = env?.TG_CHANGE_CHAT || env?.TG_ADMIN_CHAT
  if (!token || !chat) {
    return json({ ok: false, raison: 'canal non configure' }, 0, 503)
  }

  let corps = null
  try {
    corps = await requete.json()
  } catch (_) {
    return json({ ok: false, raison: 'corps illisible' }, 0, 400)
  }

  const champ = (v, max) => String(v ?? '').trim().slice(0, max)
  const ordre = {
    reference: champ(corps.reference, 24),
    sens: champ(corps.sens, 8),
    monnaie: champ(corps.monnaie, 12),
    montantFcfa: champ(corps.montantFcfa, 20),
    montantCrypto: champ(corps.montantCrypto, 32),
    taux: champ(corps.taux, 32),
    marge: champ(corps.marge, 32),
    adresse: champ(corps.adresse, 128),
    telephone: champ(corps.telephone, 24),
    referencePaiement: champ(corps.referencePaiement, 48),
    /*
    LE TXID N'EST QU'UN POINTEUR, et c'est pour ça qu'on peut l'accepter
    d'un téléphone. Il dit QUELLE transaction regarder ; il ne dit pas ce
    qu'elle contient. Le montant, le destinataire et le contrat du jeton
    sont lus sur la chaîne, par le Worker. Désigner la transaction de
    quelqu'un d'autre ne sert donc à rien d'autre qu'à la faire marquer
    comme servie.
    */
    txid: champ(corps.txid, 96),
  }
  if (!ordre.reference || !ordre.sens || !ordre.monnaie || !ordre.montantFcfa) {
    return json({ ok: false, raison: 'ordre incomplet' }, 0, 400)
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LE CONTRÔLE QUE JE CROYAIS FAIT, ET QUI NE L'ÉTAIT PAS
  ═══════════════════════════════════════════════════════════════════════

  Le minimum et le plafond étaient servis par /change/parametres, et
  vérifiés PAR L'APPLICATION — dans ChangeState.blocage(), qui éteint le
  bouton. C'est ce qu'il faut pour l'écran : la raison s'affiche là où on
  la corrige.

  Mais ce n'était vérifié QUE là. Un APK modifié, ou une requête postée à
  la main sur cette adresse publique, passait une demande de cinq millions
  de francs sans que rien ne s'y oppose. Or j'ai écrit hier au propriétaire
  que « le plafond borne les dégâts d'une fraude » — ce qui était faux
  tant que le plafond ne vivait que dans le téléphone.

  UN RÉGLAGE QUI N'EST APPLIQUÉ QUE PAR LE CLIENT N'EST PAS UN RÉGLAGE,
  c'est une suggestion. Il est donc appliqué ici aussi, et c'est ici qu'il
  compte : le client, on ne le contrôle pas.
  ═══════════════════════════════════════════════════════════════════════
  */
  const nombreRegle = (v, defaut) => {
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 ? n : defaut
  }
  // Par monnaie : les frais de reseau n'ont rien a voir d'une chaine a
  // l'autre. Voir minimumsChange.
  const minimum = minimumPourMonnaie(ordre.monnaie, env)
  const plafond = nombreRegle(env?.CHANGE_MAX, 50000)
  const fcfa = nombreFrancais(ordre.montantFcfa)
  if (!(fcfa > 0)) {
    return json({ ok: false, raison: 'montant illisible' }, 0, 400)
  }
  if (fcfa < minimum) {
    return json(
      { ok: false, raison: `minimum ${minimum} FCFA pour ${ordre.monnaie}` },
      0,
      400
    )
  }
  if (fcfa > plafond) {
    return json({ ok: false, raison: `plafond ${plafond} FCFA` }, 0, 400)
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LES BORNES EN DOLLARS VIVAIENT UNIQUEMENT DANS LE TÉLÉPHONE
  ═══════════════════════════════════════════════════════════════════════

  `CHANGE_MINIMUMS_USD` et `CHANGE_PLAFONDS_USD` étaient servis par
  /change/parametres et appliqués par `ChangeState.blocage()`, qui éteint
  le bouton. Rien ne les appliquait ICI.

  C'est exactement le défaut que les trente lignes ci-dessus décrivent pour
  le minimum en francs, et qu'elles ont fermé : « un réglage qui n'est
  appliqué que par le client n'est pas un réglage, c'est une suggestion ».
  Les bornes en dollars sont arrivées APRÈS cette correction, et personne
  ne leur a appliqué sa conclusion. Un APK modifié, ou une requête postée
  à la main sur cette adresse publique, passait sous le minimum.

  ─── ON NE REJETTE PAS CE QU'ON N'A PAS PU MESURER ───────────────────

  Le prix vient de Binance. S'il ne répond pas, `prixUsdDeMonnaie` rend
  zéro — et zéro veut dire « je n'ai pas pu regarder », pas « ça ne vaut
  rien ». Refuser alors ferait échouer toutes les demandes chaque fois
  qu'un hôte tousse, sur une borne qui n'est pas là pour ça.

  Pour les USDT, la question ne se pose pas : `prixUsdDeMonnaie` rend un
  sans appeler personne, l'USDT valant un dollar par définition. Les trois
  variantes — TRC20, BEP20, ERC20 — sont donc bornées sans aucun réseau.

  ─── UN POUR MILLE DE JEU, ET IL EST NÉCESSAIRE ──────────────────────

  L'application calcule la crypto depuis les francs et arrondit le prix
  unitaire au franc. Une demande qu'elle a montrée comme valide peut donc
  arriver ici à 9,998 pour un minimum de 10. Refuser au franc près ferait
  échouer, après l'envoi de la crypto, une demande que l'écran venait
  d'accepter — et c'est le pire moment pour un refus.
  ═══════════════════════════════════════════════════════════════════════
  */
  const crypto = nombreFrancais(ordre.montantCrypto)
  const minUsd = minimumsUsdChange(env)[String(ordre.monnaie).trim().toUpperCase()]
  const maxUsd = plafondsUsdChange(env)[String(ordre.monnaie).trim().toUpperCase()]
  if (crypto > 0 && (minUsd > 0 || maxUsd > 0)) {
    const prixUsd = await prixUsdDeMonnaie(ordre.monnaie)
    if (prixUsd > 0) {
      const valeurUsd = crypto * prixUsd
      if (minUsd > 0 && valeurUsd < minUsd * 0.999) {
        return json(
          { ok: false, raison: `minimum ${minUsd} $ pour ${ordre.monnaie}` },
          0,
          400
        )
      }
      if (maxUsd > 0 && valeurUsd > maxUsd * 1.001) {
        return json(
          { ok: false, raison: `plafond ${maxUsd} $ pour ${ordre.monnaie}` },
          0,
          400
        )
      }
    }
  }

  const numero = numeroComparable(ordre.telephone)

  /*
  ═══════════════════════════════════════════════════════════════════════
  LE PLAFOND DE PREMIÈRE OPÉRATION — ET POURQUOI IL EST ÉTEINT PAR DÉFAUT
  ═══════════════════════════════════════════════════════════════════════

  C'est le meilleur levier anti-fraude du pair-à-pair : la PREMIÈRE
  opération d'un numéro inconnu est plafonnée bas. Un fraudeur ne connaît
  jamais le changeur ; sa première tentative est donc aussi sa plus
  grosse, et c'est celle-là qu'on veut petite.

  CHANGE_MAX_PREMIER = 10000, par exemple. Non réglé, il vaut le plafond
  ordinaire, donc il ne fait rien.

  ─── IL ÉTAIT DÉCONSEILLÉ, ET CE N'EST PLUS VRAI ──────────────────────

  CE PARAGRAPHE DISAIT DE NE PAS L'ACTIVER. La raison : « ce numéro est
  connu » doit tenir des SEMAINES, et `caches.default` ne tient pas des
  semaines — il est par centre de données et évictable. Un client
  régulier dont la marque avait été évincée se retrouvait plafonné comme
  un inconnu.

  Ce texte annonçait lui-même son remède : « une mémoire durable (Workers
  KV) supprimerait le compromis, et c'est ce qu'il faudra faire quand le
  volume le justifiera. »

  C'EST FAIT. `lireBrut` passe par `MEMOIRE` — Workers KV, durable et
  global — et ne retombe sur le cache que si KV est indisponible. La
  marque « connu » est posée pour TRENTE JOURS (voir `marquer('connu',
  numero, 30 * 86400)`).

  Le désagrément a donc disparu avec sa cause, et ce réglage est
  redevenu ce que la première ligne de ce commentaire dit qu'il est : le
  meilleur levier anti-fraude du pair-à-pair.

  Il reste éteint PAR DÉFAUT, et c'est un choix différent : un plafond
  qu'on n'a pas voulu ne doit pas s'imposer. Mais plus rien ne
  déconseille de le poser.
  ═══════════════════════════════════════════════════════════════════════
  */
  const plafondPremier = nombreRegle(env?.CHANGE_MAX_PREMIER, plafond)
  if (numero.length === 8 && plafondPremier < plafond && fcfa > plafondPremier) {
    if (!(await dejaVu('connu', numero))) {
      return json(
        {
          ok: false,
          raison:
            `premiere operation limitee a ${plafondPremier} FCFA. ` +
            `Fais un premier echange plus petit, puis reviens.`,
        },
        0,
        400
      )
    }
  }

  /*
  SUR UNE VENTE, PAS DE NUMÉRO, PAS D'ORDRE.

  Le changeur doit envoyer des francs quelque part. Sans numéro, le message
  disait « ENVOYER 5 000 FCFA au numero du client » — sans numéro. Il
  n'avait aucun moyen de payer, et la crypto du client était déjà partie.

  L'écran l'exige déjà depuis hier. On l'exige ici aussi, parce que l'écran
  est la partie qu'on ne contrôle pas.
  */
  if (ordre.sens !== 'achat' && numero.length < 8) {
    return json({ ok: false, raison: 'numero de telephone manquant' }, 0, 400)
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  UN ACHAT SANS ADRESSE N'A NULLE PART OU ALLER
  ═══════════════════════════════════════════════════════════════════════

  Le symetrique exact du controle ci-dessus. Sur une vente, il faut un
  numero pour payer ; sur un achat, il faut une adresse pour envoyer.

  Sans elle, le message disait « ENVOYER 2,15 USDT-BNB a l'adresse
  ci-dessous » — et il n'y avait pas d'adresse ci-dessous : la ligne est
  omise quand le champ est vide. Le client avait paye, le changeur n'avait
  nulle part ou envoyer, et c'est lui qui le decouvrait.

  L'ECRAN L'EXIGE DEJA. On l'exige ici aussi, pour la raison ecrite trente
  lignes plus haut : l'ecran est la partie qu'on ne controle pas. Une
  adresse peut manquer parce que la phrase secrete est devenue illisible
  ou parce qu'une monnaie n'est pas dans la table de derivation — deux
  causes qui vivent dans le telephone, pas ici.
  ═══════════════════════════════════════════════════════════════════════
  */
  if (ordre.sens === 'achat' && !String(ordre.adresse ?? '').trim()) {
    return json({ ok: false, raison: 'adresse de reception manquante' }, 0, 400)
  }

  /*
  LA LISTE NOIRE, et pourquoi elle est un réglage et non une base.

  CHANGE_BLOQUES = « 70123456,64000000 ». Le changeur y met un numéro
  après une tentative de fraude, redéploie, et c'est fini. Pas de table à
  administrer, pas d'écran à construire : au nombre de numéros concernés —
  quelques-uns par an — une variable d'environnement est la bonne taille
  d'outil.
  */
  const bloques = String(env?.CHANGE_BLOQUES ?? '')
    .split(',').map((x) => numeroComparable(x)).filter((x) => x.length === 8)
  if (numero.length === 8 && bloques.includes(numero)) {
    // On ne dit pas « tu es bloqué » : ça apprend au fraudeur qu'il doit
    // changer de numéro. Une indisponibilité ordinaire ne lui apprend rien.
    return json({ ok: false, raison: 'service indisponible pour cette demande' }, 0, 403)
  }

  /*
  LIMITE DE DÉBIT, PAR RÉFÉRENCE.

  Cette adresse est publique, donc n'importe qui peut y poster. On ne peut
  pas l'empêcher — l'application est distribuée, et aucun secret qu'elle
  porterait ne resterait secret. Ce qu'on peut faire, c'est empêcher
  d'inonder le canal au point que le changeur n'y travaille plus.

  La même référence ne passe qu'une fois par heure : un renvoi après une
  coupure réseau ne crée pas un doublon, et une boucle ne crée pas mille
  messages.
  */
  const cache = caches.default
  const cle = new Request(`https://relais.vaultex/ordre/${encodeURIComponent(ordre.reference)}`)
  if (await cache.match(cle)) {
    return json({ ok: true, deja: true, reference: ordre.reference })
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  UNE RÉFÉRENCE DE PAIEMENT NE SERT QU'UNE FOIS
  ═══════════════════════════════════════════════════════════════════════

  C'est le pendant, pour les achats, du marquage des txid. Sur un ACHAT, le
  client recopie la référence que son opérateur lui a envoyée par SMS —
  « MP251008123456 ». Elle ne prouve rien (une référence se recopie depuis
  le SMS de quelqu'un d'autre, et le changeur ne doit jamais payer sur
  elle seule) mais elle sert à RETROUVER la ligne dans le relevé.

  Et si elle peut servir dix fois, elle sert à se faire payer dix fois sur
  un seul vrai paiement : le changeur retrouve bien la ligne, chaque fois,
  et chaque fois elle est authentique. C'est exactement l'attaque que le
  marquage des txid ferme sur les ventes.

  VINGT-QUATRE HEURES, comme pour les txid, et pour la même raison : une
  réclamation porte sur aujourd'hui ou sur hier.
  ═══════════════════════════════════════════════════════════════════════
  */
  if (ordre.sens === 'achat' && ordre.referencePaiement) {
    if (await dejaVu('refpay', ordre.referencePaiement)) {
      return json(
        {
          ok: false,
          raison: 'cette reference de paiement a deja servi une autre demande',
        },
        0,
        409
      )
    }
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LA LIMITE PAR NUMÉRO — CE QU'ELLE PROTÈGE, ET CE QU'ELLE NE PROTÈGE PAS
  ═══════════════════════════════════════════════════════════════════════

  Elle n'empêche pas une fraude. Elle empêche d'en TENTER quarante dans la
  soirée, ce qui est autre chose : un canal Telegram noyé sous les fausses
  demandes est un canal où le changeur cesse de lire, et c'est là que la
  vraie fraude passe.

  CHANGE_MAX_PAR_JOUR, dix par défaut. Dix opérations par jour et par
  numéro est très au-dessus de l'usage réel — personne ne change dix fois
  dans la journée — et très en dessous d'une rafale.

  ELLE NE COMPTE QUE LES DEMANDES ABOUTIES. Compter les échecs permettrait
  à un échec de Telegram de consommer le quota de quelqu'un d'honnête.
  L'inverse — un fraudeur dont les demandes aboutissent toutes — est
  justement le cas qu'on veut compter.

  Et elle est PAR CENTRE DE DONNÉES : quelqu'un qui change de pays trouve
  un compteur neuf. Pour une rafale depuis un téléphone, c'est sans effet ;
  pour un attaquant organisé, ça ne tient pas. C'est le même plafond de
  verre que le marquage des txid, et la même réponse : un stockage durable
  le fermerait.
  ═══════════════════════════════════════════════════════════════════════
  */
  const parJour = nombreRegle(env?.CHANGE_MAX_PAR_JOUR, 10)
  const jour = new Date().toISOString().slice(0, 10)
  if (numero.length === 8 && parJour > 0) {
    if ((await compteur('debit', `${numero}-${jour}`)) >= parJour) {
      return json(
        { ok: false, raison: `limite de ${parJour} demandes par jour atteinte` },
        0,
        429
      )
    }
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  CE QUE LE CHANGEUR DOIT LIRE POUR AGIR, DANS L'ORDRE OU IL LE LIT
  ═══════════════════════════════════════════════════════════════════════

  UNE CONSIGNE, PAS SEULEMENT DES DONNEES. Le message donnait les chiffres
  et laissait deduire quoi en faire. A la cinquantieme demande, un soir, on
  ne deduit plus : on confond un achat et une vente, et on envoie des
  francs a quelqu'un qui attendait de l'USDT. La ligne « A FAIRE » dit
  l'action, en toutes lettres, et elle est la premiere apres la reference.

  LES LIGNES VIDES SURVIVENT. Elles separaient les trois blocs — identite,
  chiffres, consigne — et `filter(Boolean)` les supprimait toutes : une
  chaine vide est falsy. Le message arrivait en pave compact. On ne filtre
  donc que le nul, pas le vide.
  ═══════════════════════════════════════════════════════════════════════
  */
  const achat = ordre.sens === 'achat'

  /*
  ═══════════════════════════════════════════════════════════════════════
  UNE VENTE SE VÉRIFIE, UN ACHAT NON
  ═══════════════════════════════════════════════════════════════════════

  Dans une vente, l'utilisateur envoie de la crypto : ça se lit sur une
  chaîne publique, et le Worker le lit lui-même.

  Dans un achat, il envoie des francs par Orange Money. Aucune chaîne
  publique ne porte ça, et VaultEx n'a pas accès aux relevés de l'opérateur
  — c'est le changeur qui regarde son propre téléphone. Vérifier l'un et
  pas l'autre n'est donc pas une asymétrie de soin, c'est la nature des
  deux réseaux.
  ═══════════════════════════════════════════════════════════════════════
  */
  let verif = null
  let coherence = null
  if (achat) {
    /*
    L'ACHAT SE VÉRIFIE MAINTENANT AUSSI, mais pas sur une chaîne.

    Le client a payé par Orange Money ; l'opérateur l'a dit par SMS au
    changeur ; le robot a transmis ce SMS. On cherche donc le SMS, pas un
    bloc.

    Sans robot installé, ça rend « indisponible » et l'achat repart non
    vérifié — exactement comme avant la v16.
    */
    verif = await verifierAchat(ordre, env)
  } else {
    verif = await verifierVente({
      monnaie: ordre.monnaie,
      // Le montant vient du téléphone, et il SERT DE CRITÈRE DE RECHERCHE,
      // pas de preuve : on cherche un versement qui lui ressemble, et c'est
      // le montant LU SUR LA CHAÎNE qui est ensuite affiché au changeur.
      montant: nombreFrancais(ordre.montantCrypto),
      txid: ordre.txid,
      // Le relais recalcule le montant marqué depuis CETTE référence : un
      // ordre forgé avec le montant de quelqu'un d'autre ne trouve rien.
      reference: ordre.reference,
      env,
    })
    /*
    LA COHÉRENCE DU PRIX NE CONCERNE QUE LES VENTES, et c'est asymétrique
    pour une raison concrète.

    Sur une vente, le relais lit le montant de crypto SUR LA CHAÎNE : il
    peut donc recalculer les francs dus et comparer. Sur un achat, le
    montant qu'il lit est en FRANCS, dans le SMS — et c'est justement le
    chiffre annoncé. Comparer un chiffre à lui-même ne vérifie rien.

    Ce qui protège l'achat est ailleurs : le changeur envoie la crypto que
    la demande indique, et le SMS confirme que les francs sont arrivés. Un
    client qui gonflerait la crypto demandée pour un paiement réel de
    10 000 francs se ferait reprendre par les bornes et par le taux
    affiché — mais pas par ce calcul-ci, qui ne s'applique pas.
    */
    coherence = await coherenceFcfa(
      ordre.monnaie,
      nombreFrancais(ordre.montantCrypto),
      nombreFrancais(ordre.montantFcfa),
      env
    )
  }

  /*
  LE NUMÉRO EST-IL CONFIRMÉ ? On le demande ICI, une fois, et on le passe
  au message. Le demander dans `messageOrdre` rendrait cette fonction
  asynchrone — or elle est pure, et c'est ce qui permet de l'éprouver en
  imprimant ses six états sans rien appeler.
  */
  const otp = await numeroConfirme(ordre, env)
  /*
  LE SILENCE SE MESURE ICI, ET SE PASSE EN PARAMETRE.

  `messageOrdre` met en forme et ne consulte rien : elle n'a ni `env` ni
  le droit d'attendre. C'est deja le cas de `verif`, `coherence` et `otp`,
  qui arrivent tout calcules — on ne lui donne pas une exception.
  */
  /*
  LES DEUX SILENCES PARTENT ENSEMBLE, parce que c'est leur ECART qui
  nomme la panne. Voir le bloc qui les lit, dans `messageOrdre`.
  */
  const silenceSms = await silenceRobotSms(env)
  const silenceVie = await silenceRobotVivant(env)
  const lignes = messageOrdre(ordre, verif, coherence, otp, silenceSms, silenceVie)

  try {
    /*
    ═══════════════════════════════════════════════════════════════════
    LE MESSAGE PART EN HTML, AVEC UN BOUTON
    ═══════════════════════════════════════════════════════════════════

    `parse_mode: HTML` donne les trois choses qui manquaient : le gras sur
    le chiffre a payer, et surtout le `code` sur le numero, l'adresse, la
    reference et le txid — qui se COPIENT d'un appui dans Telegram.

    C'est ce qui remplace le bouton « Copier » d'une maquette : pas un
    bouton de plus, un geste que le client connait deja. Et ca supprime la
    seule retranscription a la main du parcours du changeur.

    ─── LE BOUTON D'EXPLORATEUR ──────────────────────────────────────

    Un clavier en ligne, avec une seule touche : l'adresse BscScan de la
    transaction. Elle est deja dans le texte — c'est elle qui fait
    l'apercu — mais une adresse de soixante-dix caracteres ne se vise pas
    du pouce. Le bouton, si.

    Il n'apparait QUE s'il y a une adresse d'explorateur : un versement
    introuvable n'en a pas, et Telegram refuse un bouton dont l'URL est
    vide — ce qui ferait echouer tout le message, donc perdre la demande.

    ─── ET SI LE BALISAGE ECHOUE ? ───────────────────────────────────

    Telegram rend 400 sur du HTML mal forme, et `ordreChange` traite deja
    ce cas : il rend la raison exacte de Telegram au telephone. Toutes les
    valeurs interpolees passent par `echapper`, et les seules balises sont
    ecrites ici.
    ═══════════════════════════════════════════════════════════════════
    */
    const corpsTg = new URLSearchParams({
      chat_id: chat,
      text: lignes.join('\n'),
      parse_mode: 'HTML',
    })
    /*
    ═══════════════════════════════════════════════════════════════════
    DES BOUTONS QUI COPIENT, PARCE QU'UN APPUI LONG SE RATE
    ═══════════════════════════════════════════════════════════════════

    Le `<code>` du corps se copie deja — en appuyant longtemps, puis en
    choisissant « Copier » dans un menu. Ca marche, et c'est exactement
    le genre de geste qu'on rate a la trentieme demande d'un soir, le
    telephone dans une main.

    `copy_text` met la valeur dans un bouton : un appui, c'est copie.

    ─── DEUX BOUTONS, ET PAS UN DE PLUS ────────────────────────────────

    Ceux que le changeur REPORTE, et ils changent avec le sens :

      ACHAT  la quantite de crypto et l'adresse — ce qu'il tape dans son
             portefeuille.
      VENTE  les francs et le numero — ce qu'il tape dans Orange Money.

    Mettre tout le message en boutons rendrait la barre illisible et
    ferait chercher le bon parmi six. Deux se visent sans regarder.

    ─── LES FRANCS PARTENT SANS LEURS ESPACES ──────────────────────────

    « 6 108 » s'affiche bien et se colle mal : Orange Money veut des
    chiffres. Le bouton porte donc « 6108 », pendant que la ligne du
    message garde sa forme lisible. C'est tout l'interet d'avoir separe
    les deux.
    ═══════════════════════════════════════════════════════════════════
    */
    const lien = verif && verif.explorateur ? String(verif.explorateur) : ''
    const rangees = []
    const copies = []
    if (achat) {
      if (ordre.montantCrypto) {
        copies.push({
          text: '\u{1F4CB} Montant',
          copy_text: { text: String(ordre.montantCrypto).slice(0, 256) },
        })
      }
      if (ordre.adresse) {
        copies.push({
          text: '\u{1F4CB} Adresse',
          copy_text: { text: String(ordre.adresse).slice(0, 256) },
        })
      }
    } else {
      // La MEME fonction que le bloc « TU ENVOIES » : ce qui est affiche
      // doit etre ce qui est copie, et une seule ligne en decide.
      const francs = francsNus(ordre.montantFcfa)
      if (francs) {
        copies.push({ text: '\u{1F4CB} Montant', copy_text: { text: francs } })
      }
      if (ordre.telephone) {
        copies.push({
          text: '\u{1F4CB} Numero',
          copy_text: { text: String(ordre.telephone).slice(0, 256) },
        })
      }
    }
    if (copies.length) rangees.push(copies)
    if (lien.startsWith('https://')) {
      rangees.push([{ text: '\u{1F50E} Voir la transaction', url: lien }])
    }
    if (rangees.length) {
      corpsTg.set('reply_markup', JSON.stringify({ inline_keyboard: rangees }))
    }

    const envoyerTg = () =>
      fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: corpsTg.toString(),
      })

    let envoi = await envoyerTg()
    /*
    ═══════════════════════════════════════════════════════════════════
    L'ORNEMENT EST UN CONFORT, LE MESSAGE EST VITAL
    ═══════════════════════════════════════════════════════════════════

    Deux choses de ce message sont RECENTES dans l'API de Telegram : les
    boutons `copy_text` et la balise `<blockquote>`. Une version qui n'en
    connait pas une rend 400 — et sans repli, TOUTE LA DEMANDE
    echouerait : le changeur ne verrait rien, le client aurait paye pour
    une commande jamais arrivee.

    Une barre verticale absente se remarque a peine ; une demande perdue
    coute de l'argent et la confiance.

    ─── UN SEUL REPLI, QUI RETIRE TOUT ─────────────────────────────────

    On ne cherche pas LAQUELLE des deux a fache Telegram : ce serait deux
    requetes de plus pour une information dont on ne ferait rien. Le repli
    enleve l'ornement en bloc, et il couvre d'avance ce qu'on ajoutera un
    jour.

    Ce qui reste est exact : le gras, le `code` et le texte. Un message
    depouille doit rester juste — c'est lui qui part chez le changeur.
    ═══════════════════════════════════════════════════════════════════
    */
    if (!envoi.ok) {
      corpsTg.delete('reply_markup')
      corpsTg.set('text', sansOrnement(lignes.join('\n')))
      envoi = await envoyerTg()
    }
    if (!envoi.ok) {
      /*
      ON REND LA RAISON DE TELEGRAM, PAS LA NOTRE.

      « telegram a refuse » ne dit rien, alors que Telegram dit toujours
      pourquoi : « chat not found », « bot was kicked from the group »,
      « Unauthorized », « group chat was upgraded to a supergroup chat ».
      Chacune appelle une correction differente, et aucune ne se devine.

      Le champ `description` est une phrase courte et ne contient jamais le
      jeton — il est dans l'URL, pas dans la reponse. On peut donc le
      transmettre sans rien exposer.
      */
      let description = ''
      try {
        const o = JSON.parse(await envoi.text())
        description = String(o?.description ?? '')
      } catch (_) {
        description = ''
      }
      return json(
        {
          ok: false,
          raison: description
            ? `telegram a refuse : ${description}`
            : `telegram a refuse (HTTP ${envoi.status})`,
        },
        0,
        502
      )
    }
  } catch (_) {
    return json({ ok: false, raison: 'telegram injoignable' }, 0, 502)
  }

  // Mémorisé APRÈS l'envoi : un échec doit pouvoir être réessayé.
  await cache.put(cle, new Response('1', { headers: { 'cache-control': 'max-age=3600' } }))

  /*
  LE TXID EST MARQUÉ ICI, ET PAS PLUS TÔT.

  Plus tôt — au moment de la vérification — un échec Telegram aurait brûlé
  la preuve de l'utilisateur : son ordre n'est pas parti, et son transfert
  est désormais « déjà servi ». Il n'aurait plus aucun moyen de redéposer
  sa demande.

  Ici, le changeur a le message. Le transfert a effectivement payé quelque
  chose, et peut cesser de pouvoir payer autre chose.
  */
  if (verif && verif.etat === 'confirme' && verif.txid) {
    await marquerTxidServi(verif.txid)
  }
  /*
  L'ENCAISSEMENT AUSSI NE SERT QU'UNE FOIS.

  Sinon un seul vrai paiement de 10 000 francs justifie dix demandes de
  10 000 francs : le SMS existe, il est authentique, et il répond ✅ à
  chacune. C'est la même attaque que la réutilisation d'un txid, et elle
  se ferme de la même façon.

  L'empreinte est la référence de l'opérateur, ou à défaut le couple
  montant-numéro — ce qui a servi à le retrouver.
  */
  if (achat && verif && verif.etat === 'confirme') {
    const empreinte = verif.txid || `${verif.montant}-${numero}`
    await marquer('paiementservi', empreinte, 86400)
  }

  /*
  LES AUTRES MARQUAGES SUIVENT LA MÊME RÈGLE : APRÈS L'ENVOI.

  Avant, un échec de Telegram aurait brûlé la référence de paiement du
  client et consommé son quota du jour, pour une demande qui n'est jamais
  arrivée. Il n'aurait pas pu la redéposer.
  */
  if (ordre.sens === 'achat' && ordre.referencePaiement) {
    await marquer('refpay', ordre.referencePaiement, 86400)
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LES CHIFFRES DU SERVICE, COMPTÉS LÀ OÙ ILS PASSENT
  ═══════════════════════════════════════════════════════════════════════

  Le canal du changeur reçoit un message par demande. Pour savoir combien
  d'achats ont eu lieu ce mois-ci, il fallait les compter à la main dans
  Telegram — c'est-à-dire ne jamais le savoir.

  Or TOUT ordre passe ici. Le relais est le seul endroit qui les voit
  tous, et il peut les compter sans que l'application change d'une ligne.

  ─── APRÈS L'ENVOI, COMME TOUT LE RESTE DE CE BLOC ────────────────────

  Un échec de Telegram ne doit pas gonfler un compteur pour une demande
  qui n'est jamais arrivée chez le changeur. Et le garde-fou de doublon
  plus haut nous protège du renvoi après coupure réseau : une même
  référence ne passe qu'une fois par heure, donc ne compte qu'une fois.

  ─── CE QUE CES COMPTEURS NE SONT PAS ─────────────────────────────────

  Exacts à l'unité. `incrementer` lit puis écrit, et KV n'est pas
  atomique : deux demandes vraiment simultanées peuvent perdre une unité.
  C'est écrit noir sur blanc au-dessus de cette fonction, et c'est sans
  conséquence pour un tableau de bord — personne ne pilote un service sur
  la différence entre 180 et 181.

  Un décompte exact demanderait un Durable Object. Le jour où ces chiffres
  serviront à autre chose qu'à se faire une idée, il faudra y passer.

  ─── DIX ANS DE GARDE ─────────────────────────────────────────────────

  Les autres marques de ce fichier expirent — un paiement, un txid, un
  quota de la journée. Celles-ci sont l'HISTOIRE du service : elles ne
  doivent jamais tomber. KV exige un délai, on lui en donne un qui
  dépasse la durée de vie probable du projet.
  ═══════════════════════════════════════════════════════════════════════
  */
  await compterOrdre(ordre)
  if (numero.length === 8) {
    await incrementer('debit', `${numero}-${jour}`, 86400)
    /*
    TRENTE JOURS. Assez long pour qu'un client régulier reste connu d'un
    mois sur l'autre, assez court pour qu'un numéro abandonné depuis un an
    repasse par le petit plafond.

    Posé à CHAQUE demande aboutie, et non seulement à la première : ça
    repousse l'échéance tant que la personne revient, ce qui est
    exactement le comportement voulu.
    */
    await marquer('connu', numero, 30 * 86400)
  }

  return json({
    ok: true,
    reference: ordre.reference,
    // Rendu à l'application pour qu'elle dise à l'utilisateur ce que le
    // changeur voit : « ta demande est partie, et elle est partie vérifiée ».
    verification: verif ? verif.etat : null,
    txid: verif && verif.etat === 'confirme' ? verif.txid : '',
  })
}

/**
 * Le message complet, tel qu'il arrive dans le canal du changeur.
 *
 * SORTIE DE ordreChange POUR ÊTRE AFFICHABLE. Le rendu de ce message s'est
 * déjà payé deux fois : une ligne « Frais : 25 FCFA/$ » lue comme un
 * montant, et un `filter(Boolean)` qui avalait les lignes vides et rendait
 * un pavé compact. Les deux se voyaient en une seconde en REGARDANT le
 * message, et pas du tout en relisant le code.
 *
 * tools/relais-cours/rendu-message.mjs l'imprime pour les quatre états.
 */
/*
═══════════════════════════════════════════════════════════════════════════
LA MARQUE QUI SUIT LE NUMÉRO, ET POURQUOI ELLE EST SI COURTE
═══════════════════════════════════════════════════════════════════════════

Elle tient sur la même ligne que le numéro, parce que c'est là qu'on la
lit : au moment de recopier huit chiffres dans Orange Money. Une ligne
séparée plus bas serait lue après avoir déjà tapé le numéro.

QUATRE ÉTATS, ET ILS NE DISENT PAS LA MÊME CHOSE :

  oui      le client a envoyé la référence depuis CE numéro
  non      il ne l'a pas fait — ce n'est pas une accusation, beaucoup
           ne le feront pas, et le changeur décide
  autre    quelqu'un a confirmé cette référence depuis un AUTRE numéro.
           C'est le seul état vraiment alarmant : soit le client s'est
           trompé en tapant, soit quelqu'un essaie de détourner le
           paiement.
  inactif  le robot n'est pas installé. Rien à dire, donc rien d'écrit —
           un avertissement permanent finit par ne plus être lu.
═══════════════════════════════════════════════════════════════════════════
*/
function marqueOtp(otp) {
  switch (otp) {
    case 'oui':
      return '  ✔ confirme par SMS'
    case 'autre':
      return '  ⚠ UN AUTRE NUMERO a confirme cette reference'
    /*
    ═══════════════════════════════════════════════════════════════════
    « NON CONFIRME » NE SE DIT PLUS, PARCE QUE RIEN NE PEUT PLUS LE
    CONFIRMER
    ═══════════════════════════════════════════════════════════════════

    Vu sur un vrai message : « Telephone : 64646464 (non confirme par
    SMS) » sous une ligne « ✅ VERSEMENT VERIFIE SUR LA CHAINE ».

    La confirmation par SMS a ete RETIREE DE L'APPLICATION — le client
    envoyait sa reference par SMS au numero du changeur, ce qui prouvait
    qu'il detenait la ligne. Plus rien ne l'envoie. Cette mention
    s'imprimait donc sur CHAQUE message, pour toujours, et elle disait au
    changeur qu'il manque une verification que personne ne peut plus
    fournir.

    C'est le pire genre de bruit : pas une information fausse, une
    information qui demande une action impossible. Sur une vente verifiee
    on-chain, elle vient en plus contredire la ligne du dessus.

    ─── CE QUI PROTEGE LE NUMERO MAINTENANT ──────────────────────────

    Il se tape DEUX FOIS dans l'application, dans deux champs distincts,
    et le bouton reste eteint tant qu'ils different. C'est plus faible
    qu'un SMS — ca prouve l'attention, pas la possession — mais c'est ce
    qu'il y a, et le dire a moitie ne l'ameliore pas.

    LE CAS 'oui' RESTE. Si le robot SMS revient un jour, une confirmation
    reelle a de la valeur et s'affiche. On dit ce qui est prouve, on ne
    commente pas ce qui ne l'est pas.
    ═══════════════════════════════════════════════════════════════════
    */
    case 'non':
    default:
      return ''
  }
}

function messageOrdre(ordre, verif, coherence, otp, silenceSms = null, silenceVie = null) {
  const achat = ordre.sens === 'achat'
  /*
  ═══════════════════════════════════════════════════════════════════════
  LA CONSIGNE CHANGE AVEC LA VÉRIFICATION, ET C'EST LE COEUR DE L'APPORT
  ═══════════════════════════════════════════════════════════════════════

  « ENVOYER 5 000 FCFA » sur une vente dont le transfert est introuvable
  serait une consigne dangereuse, lue vite un soir de forte activité. Elle
  ne doit apparaître que quand la chaîne a confirmé — sinon la ligne la
  plus visible du message dit d'envoyer de l'argent que rien ne justifie.

  ─── IL FAUT LES DEUX FEUX VERTS, ET JE L'AI VU EN REGARDANT ──────────

  Ma première version ne regardait que la vérification on-chain. Sur un
  ordre « 8 USDT reçus, paie 500 000 FCFA » — transfert parfaitement réel,
  montant cent fois trop élevé — elle écrivait donc en haut du message, à
  l'endroit le plus visible : « A FAIRE : ENVOYER 500 000 FCFA ». L'alarme
  d'écart de prix était bien là, trois lignes plus bas.

  Ça ne se voyait pas en relisant le code. Ça sautait aux yeux en
  imprimant le message, ce qui est exactement la raison d'être de
  rendu-message.mjs.

  La consigne d'envoyer exige maintenant que la chaîne confirme ET que le
  prix tienne debout. Un seul des deux qui manque, et le message dit
  d'attendre.
  ═══════════════════════════════════════════════════════════════════════
  */
  const prixDouteux = Boolean(coherence && coherence.etat === 'ecart')
  /*
  ═══════════════════════════════════════════════════════════════════════
  L'ACHAT ENTRE DANS LA MÊME RÈGLE, SAUF QUAND LE ROBOT N'EST PAS LA
  ═══════════════════════════════════════════════════════════════════════

  Depuis la v16, un achat peut être confirmé par le SMS de l'opérateur.
  Quand il l'est, la consigne dit d'envoyer. Quand le relais a cherché et
  n'a rien trouvé — « absent », « deja_servi » — elle dit d'attendre,
  comme pour une vente.

  MAIS SI LE ROBOT N'EST PAS INSTALLÉ, l'état est « indisponible » et la
  consigne doit rester celle d'avant : envoyer. Sinon tous les achats d'un
  changeur qui n'a pas installé le robot afficheraient « NE RIEN ENVOYER »,
  c'est-à-dire que la v16 casserait son service en prétendant le protéger.

  C'est la même règle que partout dans ce fichier : « on n'a pas regardé »
  n'est pas « il n'y a rien ».
  ═══════════════════════════════════════════════════════════════════════
  */
  const etat = verif ? verif.etat : 'indisponible'
  const rienVu = etat === 'absent' || etat === 'deja_servi'
  const verseVraiment = (etat === 'confirme' || (achat && !rienVu)) && !prixDouteux

  /*
  \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  CE QU'IL FAUT PAYER SE CALCULE SUR CE QUI EST ARRIV\u00C9
  \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550

  La consigne reprenait `ordre.montantFcfa` \u2014 le chiffre ANNONC\u00C9 par le
  t\u00E9l\u00E9phone. Tant que la cha\u00EEne montre exactement le montant annonc\u00E9, les
  deux co\u00EFncident et personne ne voit la diff\u00E9rence.

  Quand ils diff\u00E8rent, non. La recherche tol\u00E8re un pour cent, donc un
  versement de 2,85 passe pour une demande de 2,87 : le changeur lisait
  \u00AB ENVOYER 1 740 FCFA \u00BB pour une crypto qu'il n'a pas enti\u00E8rement re\u00E7ue.
  Il restait une ligne \u26A0\uFE0F plus bas disant \u00AB paie au prorata \u00BB \u2014 sans
  donner le prorata. Calculer de t\u00EAte une r\u00E8gle de trois \u00E0 six d\u00E9cimales,
  le soir, sur un t\u00E9l\u00E9phone, est exactement ce qu'on ne doit demander \u00E0
  personne.

  Le prix \u00E0 l'unit\u00E9 vient de la demande elle-m\u00EAme \u2014 montant en francs
  divis\u00E9 par montant en crypto \u2014 et non du march\u00E9. C'est le taux SUR
  LEQUEL LE CLIENT S'EST ENGAG\u00C9, affich\u00E9 et garanti dix minutes ; le cours
  a pu bouger depuis, et recalculer au march\u00E9 reviendrait \u00E0 changer le
  prix apr\u00E8s coup.

  Si la cha\u00EEne n'a rien montr\u00E9, il n'y a rien \u00E0 recalculer : on garde le
  montant annonc\u00E9, et de toute fa\u00E7on la consigne dit alors d'attendre.
  \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
  */
  const cryptoAnnonce = nombreFrancais(ordre.montantCrypto)
  const fcfaAnnonce = nombreFrancais(ordre.montantFcfa)
  const lu = !achat && verif && verif.etat === 'confirme' ? Number(verif.montant) : 0
  const fcfaAPayer =
    lu > 0 && cryptoAnnonce > 0 && fcfaAnnonce > 0
      ? Math.round((fcfaAnnonce / cryptoAnnonce) * lu)
      : 0
  const fcfaConsigne = fcfaAPayer > 0 ? groupeMilliers(fcfaAPayer) : ordre.montantFcfa

  /*
  ═══════════════════════════════════════════════════════════════════════
  LE CHIFFRE EN GRAS, LE NUMERO COPIABLE
  ═══════════════════════════════════════════════════════════════════════

  C'est la ligne que le changeur lit en premier et la seule qui lui dise
  quoi faire. En texte nu, elle avait exactement le poids des six lignes
  de detail en dessous.

  Le numero passe en `code` : dans Telegram, un appui dessus le COPIE. Ca
  remplace le bouton « Copier » d'une maquette par un geste qui existe
  deja dans le client, et ca supprime la seule retranscription a la main
  du parcours du changeur — huit chiffres recopies vers Orange Money,
  c'est-a-dire l'endroit exact ou un paiement part au mauvais numero.
  ═══════════════════════════════════════════════════════════════════════
  */
  const aFaire = verseVraiment
    ? achat
      ? `ENVOYER <b>${echapper(ordre.montantCrypto)} ${echapper(ordre.monnaie)}</b> ` +
        `a l'adresse ci-dessous`
      : `ENVOYER <b>${echapper(fcfaConsigne)} FCFA</b> par Orange Money au\n` +
        `${ordre.telephone ? aCopier(ordre.telephone) : 'numero du client'}`
    : `NE RIEN ENVOYER POUR L'INSTANT - lis les lignes du bas`

  const lignes = [
    /*
    LE SENS EST DANS LE TITRE, et il y manquait.

    \u00AB DEMANDE DE CHANGE \u00BB est vrai des deux sens et ne distingue rien. Le
    sens n'\u00E9tait dit qu'\u00E0 la ligne suivante, en minuscules, dans une
    phrase \u2014 l\u00E0 o\u00F9 l'\u0153il ne va pas quand il balaie une liste de messages.
    Or c'est l'information qui d\u00E9cide de tout le reste : ce qu'on envoie,
    par quel r\u00E9seau, et dans quel sens lire les deux montants.
    */
    `\u{1F4B1} <b>${achat ? 'ACHAT' : 'VENTE'}</b> \u00b7 ${aCopier(ordre.reference)}`,
    achat ? 'Le client paie en FCFA, tu envoies la crypto'
          : 'Le client envoie la crypto, tu paies en FCFA',
    '',
    /*
    ═══════════════════════════════════════════════════════════════════
    LA SEULE COULEUR QUE TELEGRAM AUTORISE
    ═══════════════════════════════════════════════════════════════════

    Un message Telegram n'a pas de texte colore : gras, italique, `code`,
    rien d'autre. Demande du changeur : de la couleur sur le montant,
    « pour ne pas se fatiguer ». C'est la bonne demande — il lit des
    dizaines de messages dans une soiree, et il cherche chaque fois la
    meme chose : dois-je payer, et combien.

    Un emoji EST colore, et c'est tout ce qui reste. La fleche bleue ➡️
    etait decorative : elle disait « voici une ligne », ce que la mise en
    page disait deja. Remplacee par un rond VERT quand il faut payer et
    ROUGE quand il ne faut pas, elle porte enfin la seule decision de ce
    message — et elle la porte en couleur, a cote du chiffre.

    Elle apparait aussi dans l'apercu de la liste des conversations, ou
    Telegram montre le debut du message : le changeur voit la couleur
    avant meme d'ouvrir.

    ─── LE MEME SIGNAL, DEUX FOIS, ET C'EST VOULU ────────────────────

    Le bloc de verification plus bas porte deja ✅ ou ❌. Mais il est a
    quinze lignes, sous les montants et les adresses : on l'atteint apres
    avoir lu. Ce rond-ci est sur la premiere ligne qui compte. L'un
    annonce, l'autre justifie.
    ═══════════════════════════════════════════════════════════════════
    */
    `${verseVraiment ? '\u{1F7E2}' : '\u{1F534}'} A FAIRE : ${aFaire}`,
    '',
    /*
    CE QUI SE COPIE PORTE DU `code`, LE RESTE NON.

    L'adresse, le numero, la reference de paiement : trois valeurs qu'on
    reporte ailleurs — dans un portefeuille, dans Orange Money, dans un
    releve. Ce sont celles qui doivent se copier d'un appui.

    Le taux et la marge se LISENT. Les rendre copiables ne servirait a
    rien et banaliserait la marque : si tout est en `code`, plus rien ne
    signale ce qui se copie.

    ─── LE MONTANT, LUI, DEPEND DU SENS ────────────────────────────────

    Ce commentaire mettait « le montant » avec le taux et la marge. C'est
    vrai d'UN des deux montants seulement, et l'erreur vient de les avoir
    nommes pareil.

      ACHAT  le changeur ENVOIE de la crypto. « 10,013114 » se tape dans
             un portefeuille. Les FCFA, eux, se lisent : ils disent ce que
             le client a deja paye.

      VENTE  l'inverse. Les FCFA se tapent dans Orange Money, et la
             quantite de crypto se lit.

    Le critere du commentaire — « ce qui se reporte ailleurs » — etait
    bon ; il n'avait pas ete applique a la ligne qui en avait le plus
    besoin. Recopier « 10,013114 » a la main, c'est la faute de frappe
    qui coute de l'argent.

    ─── TROIS MARQUES, TROIS SENS, ET PAS DAVANTAGE ────────────────────

      <b>      ce qu'il faut FAIRE
      <code>   ce qu'il faut COPIER
      rien     le contexte, qu'on lit

    Cette ligne portait du gras, sans qu'aucun commentaire ne dise
    pourquoi. Elle devenait alors le SEUL gras du bloc de contexte — et
    sur un achat, « 6 108 FCFA » est precisement le nombre qu'il ne faut
    PAS envoyer. L'oeil allait au mauvais endroit.

    Le gras reste sur la consigne « A FAIRE » et sur l'en-tete du bloc
    « TU ENVOIES ». Une marque qui veut dire deux choses ne veut plus
    rien dire.
    */
    achat
      ? `Montant   : ${echapper(ordre.montantFcfa)} FCFA`
      : null,
    achat
      ? null
      : `Crypto    : ${echapper(ordre.montantCrypto)} ${echapper(ordre.monnaie)}`,
    /*
    ═══════════════════════════════════════════════════════════════════
    UN TAUX SANS UNITE NE DIT RIEN
    ═══════════════════════════════════════════════════════════════════

    « Taux : 561 FCFA ». Cinq cent soixante et un francs DE QUOI ? Le
    changeur le sait, et c'est precisement pourquoi la ligne peut passer
    des mois sans qu'on la corrige : celui qui l'a ecrite et celui qui la
    lit ont la reponse en tete.

    Mais c'est la ligne qu'on relit a la cinquantieme demande d'un soir
    pour verifier qu'on n'a pas inverse un sens — et c'est exactement le
    moment ou le sous-entendu lache. « 561 FCFA / USDT-BNB » le dit en
    trois caracteres.

    La monnaie vient de l'ordre, pas d'une constante : la ligne reste
    juste le jour ou le change ouvre une monnaie dont le prix unitaire se
    compte en centaines de milliers de francs.

    SI L'UN DES DEUX MANQUE, on n'ecrit rien de plus : « Taux :  /
    USDT-BNB » serait moins lisible que le defaut qu'on corrige.
    */
    ordre.taux && ordre.monnaie
      ? `Taux      : ${echapper(ordre.taux)} / ${echapper(ordre.monnaie)}`
      : `Taux      : ${echapper(ordre.taux)}`,
    `Marge     : ${echapper(ordre.marge)}`,
    /*
    ═══════════════════════════════════════════════════════════════════
    CE QUI PART CHEZ LE CLIENT SE LIT D'UN BLOC, PAS EN CHERCHANT
    ═══════════════════════════════════════════════════════════════════

    REMARQUE D'USAGE. Les deux valeurs que le changeur doit REPORTER
    etaient dispersees : « Crypto » en deuxieme ligne, « Adresse » en
    cinquieme, separees par le taux et la marge qu'il ne recopie jamais.

    Il les cherchait a chaque demande, dans une liste ou rien ne
    distinguait ce qu'on lit de ce qu'on tape.

    ─── LA REGLE DE CE BLOC ────────────────────────────────────────────

    CE QUI Y EST AFFICHE EST EXACTEMENT CE QUE LE BOUTON COPIE. Pas de
    mise en forme qui embellit : « 6 108 » se lit mieux et se colle mal,
    Orange Money veut des chiffres. Le bloc montre donc `6108`, et la
    ligne « Montant » plus haut garde la forme lisible pour celui qui
    verifie son solde.

    Deux affichages du meme nombre, et c'est voulu : l'un se lit, l'autre
    se tape. Les confondre, c'est exactement ce qui faisait recopier a la
    main.

    ─── CE QUI ENTRE DANS LE BLOC DEPEND DU SENS ───────────────────────

      ACHAT  la quantite de crypto et l'adresse. Le telephone du client
             reste en contexte : on l'appelle, on ne lui envoie rien.
      VENTE  les francs et le numero. La quantite de crypto reste en
             contexte : elle est deja arrivee.
    ═══════════════════════════════════════════════════════════════════
    */
    '',
    blocEnvoi(achat, ordre, otp),
    '',
    achat && ordre.telephone
      ? `Telephone : ${aCopier(ordre.telephone)}${echapper(marqueOtp(otp))}`
      : null,
    ordre.referencePaiement
      ? `Ref. paiement : ${aCopier(ordre.referencePaiement)}`
      : null,
    ...lignesVerification(verif, coherence, ordre, fcfaAPayer),
    /*
    ═══════════════════════════════════════════════════════════════════
    « INTROUVABLE » NE DIT PAS LEQUEL DES DEUX A ÉCHOUÉ
    ═══════════════════════════════════════════════════════════════════

    Sur un achat non confirmé, le message dit que le paiement n'a pas été
    vu. C'est exact, et c'est ambigu : soit le client n'a pas payé, soit
    le robot SMS est arrêté et personne ne l'a vu PASSER.

    Les deux mènent à des gestes opposés. Le premier demande de ne rien
    envoyer. Le second demande d'aller regarder soi-même son relevé — où
    l'argent est peut-être déjà arrivé — et de rouvrir l'application du
    robot, ce qui la réveille.

    Sans cette ligne, le changeur conclut au premier : c'est la lecture
    naturelle, et elle fait accuser des clients honnêtes pendant qu'une
    panne silencieuse dure des jours.

    ─── SEULEMENT QUAND ELLE SERT, ET NULLE PART AILLEURS ─────────────

    Un achat CONFIRMÉ n'a rien à y gagner : le robot vient justement de
    prouver qu'il entend. Une vente non plus — elle se vérifie sur la
    chaîne, le robot n'y joue aucun rôle. Et si CHANGE_SMS_TOKEN n'est
    pas réglé, il n'y a pas de robot à soupçonner.

    SIX HEURES, ET PAS DOUZE comme sur l'écran du robot. Les deux ne
    répondent pas à la même question. L'écran demande « est-ce que
    quelque chose a l'air arrêté », et doit enjamber une nuit sans crier.
    Ici, quelqu'un VIENT de payer : l'ambiguïté est déjà là, le doute est
    déjà dans la tête du changeur, et une demi-journée de silence suffit
    largement à mériter d'être dite.
    ═══════════════════════════════════════════════════════════════════
    */
    /*
    \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
    DEUX PANNES, DEUX GESTES OPPOS\u00C9S \u2014 ET UN SEUL MESSAGE JUSQU'ICI
    \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550

    Cette ligne disait toujours la m\u00EAme chose : \u00AB le robot est peut-\u00EAtre
    arr\u00EAt\u00E9, rouvre l'application \u00BB. Or un achat non v\u00E9rifi\u00E9 a DEUX causes
    possibles c\u00F4t\u00E9 robot, et elles demandent des gestes contraires :

      A. LE ROBOT EST MORT. Android l'a arr\u00EAt\u00E9 \u2014 un nettoyeur de
         batterie, une fermeture depuis les applications r\u00E9centes. Plus
         aucune diffusion ne lui parvient. Rouvrir l'application est le
         bon geste : c'est pr\u00E9cis\u00E9ment ce qui la r\u00E9veille.

      B. LE ROBOT TOURNE, MAIS IL \u00C9CARTE ORANGE MONEY. Le SMS arrive, le
         receveur s'ex\u00E9cute, et le filtre d'exp\u00E9diteur le refuse parce
         que l'identifiant de l'op\u00E9rateur n'est pas dans sa liste.
         Rouvrir l'application NE SERT \u00C0 RIEN : elle marchait d\u00E9j\u00E0. Il
         faut lire le journal et corriger la liste.

    Envoyer quelqu'un rouvrir une application qui fonctionne pendant que
    la vraie panne reste enti\u00E8re, c'est pire que ne rien dire : \u00E7a donne
    l'impression d'avoir agi.

    \u2500\u2500\u2500 CE QUI PERMET DE TRANCHER \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

    `silenceVie` \u2014 la derni\u00E8re fois que le robot a PARL\u00C9, quoi qu'il ait
    dit. Un SMS \u00E9cart\u00E9 le met \u00E0 jour ; un encaissement lisible aussi.

    Si le robot a parl\u00E9 r\u00E9cemment alors qu'aucun encaissement n'a \u00E9t\u00E9
    lu, c'est le cas B : il entend, et il jette. Sinon, c'est le cas A.

    \u2500\u2500\u2500 LE CAS B EST LE PLUS PROBABLE, ET C'EST POUR LUI QUE J'\u00C9CRIS \u2500\u2500

    L'identifiant exact sous lequel Orange Money Burkina signe ses SMS
    n'a jamais \u00E9t\u00E9 mesur\u00E9. La liste par d\u00E9faut est une supposition, et
    le journal du robot affiche l'exp\u00E9diteur \u00E9cart\u00E9 pr\u00E9cis\u00E9ment pour
    qu'on la corrige en le lisant.

    \u2500\u2500\u2500 ET SI ON NE SAIT PAS, ON GARDE L'ANCIENNE PHRASE \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500

    `silenceVie` vaut null quand le relais est plus ancien que cette
    mesure, ou Infinity quand rien n'a jamais parl\u00E9. Dans les deux cas
    on ne peut pas trancher, et une phrase qui pr\u00E9tendrait le faire
    enverrait au hasard.
    \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
    */
    achat && !verseVraiment && silenceSms !== null && silenceSms > SILENCE_SMS_MS
      ? (Number.isFinite(silenceVie) && silenceVie <= SILENCE_SMS_MS
        ? `\u26A0\uFE0F Le robot a parle ${depuisQuand(silenceVie)}, mais aucun ` +
          `encaissement n'a ete lu ${depuisQuand(silenceSms)}. Il TOURNE et ` +
          `ECARTE les SMS : ouvre son journal, lis la ligne ` +
          `\u00AB ecarte : expediteur \u00BB, et ajoute cet expediteur dans la liste. ` +
          `Verifie ton releve toi-meme en attendant.`
        : `\u26A0\uFE0F Le robot SMS n'a rien recu ${depuisQuand(silenceSms)} : il est ` +
          `peut-etre arrete. Verifie ton releve toi-meme, et rouvre ` +
          `l'application du robot sur le telephone.`)
      : null,
    /*
    \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
    L'AVERTISSEMENT RESTE A L'ACHAT, ET PART A LA VENTE
    \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550

    \u00ab N'envoie rien avant d'avoir vu l'argent sur ton propre compte \u00bb a
    \u00e9t\u00e9 \u00e9crit quand rien n'\u00e9tait v\u00e9rifi\u00e9 : le client affirmait avoir pay\u00e9,
    et seule la parole du changeur comptait.

    SUR UNE VENTE, CE N'EST PLUS LE CAS. Le message porte un txid et un
    lien d'explorateur \u2014 la preuve est publique, v\u00e9rifiable par n'importe
    qui, et elle ne vient pas du client. Garder l'avertissement sous une
    ligne \u00ab VERSEMENT VERIFIE SUR LA CHAINE \u00bb revient \u00e0 d\u00e9mentir ce qu'on
    vient d'affirmer, et un message qui se contredit finit par ne plus
    \u00eatre lu du tout \u2014 y compris ses lignes \ud83d\udea8.

    SUR UN ACHAT, IL RESTE, ET IL EST ESSENTIEL. Les francs arrivent par
    Orange Money : aucun registre public ne les porte. Quand le robot SMS
    est install\u00e9, le message dit \u00ab encaissement confirm\u00e9 par le SMS de
    l'op\u00e9rateur \u00bb \u2014 c'est fort, mais un identifiant d'exp\u00e9diteur se
    falsifie l\u00e0 o\u00f9 un bloc ne se falsifie pas. Et sans robot, il ne reste
    rien du tout. Le relev\u00e9 du changeur est alors la seule chose qui
    fasse foi, et il faut le lui dire.
    \u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550
    */
    achat ? '' : null,
    achat ? '\u26A0\uFE0F N\u2019ENVOIE RIEN AVANT D\u2019AVOIR VU L\u2019ARGENT SUR TON' : null,
    achat ? 'PROPRE COMPTE. Une capture d\u2019\u00e9cran se fabrique en cinq minutes ;' : null,
    achat ? 'une r\u00e9f\u00e9rence se recopie. Seul ton relev\u00e9 fait foi.' : null,
  ].filter((l) => l !== null)

  return lignes

}

/**
 * Le bloc de vérification, tel que le changeur le lit.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * UN SYMBOLE, PUIS CE QU'IL FAUT FAIRE
 * ═══════════════════════════════════════════════════════════════════════
 *
 * À la cinquantième demande, un soir, on ne lit pas un paragraphe : on
 * lit la couleur. Chaque état commence donc par un symbole différent —
 * ✅ ❌ 🚨 ⚠️ — et la ligne suivante dit l'action, pas le diagnostic.
 *
 * LE MONTANT RENDU EST CELUI DE LA CHAÎNE, et le message le précise. Si le
 * téléphone avait annoncé 8 USDT et que la chaîne en montre 0,8, c'est
 * 0,8 qui s'affiche — avec la mention « lu sur la chaine ». Sans cette
 * précision, le changeur croirait relire le chiffre du client.
 * ═══════════════════════════════════════════════════════════════════════
 */
function lignesVerification(verif, coherence, ordre, fcfaAPayer = 0) {
  const lignes = []

  /*
  L'ÉCART DE PRIX PASSE AVANT TOUT LE RESTE.

  Un transfert peut être parfaitement réel et l'ordre absurde : « 8 USDT
  reçus, paie 500 000 FCFA ». La vérification on-chain dirait ✅, et le
  changeur paierait cent fois trop. Cette ligne vient donc en premier,
  avant même le résultat de la chaîne.
  */
  if (coherence && coherence.etat === 'ecart') {
    lignes.push('')
    lignes.push('\u{1F6A8} ECART DE PRIX - NE PAIE PAS SANS RECALCULER')
    lignes.push(`Annonce : ${echapper(ordre.montantFcfa)} FCFA`)
    lignes.push(
      `Marche  : ~${echapper(groupeMilliers(coherence.attendu))} FCFA  ` +
        `(ecart ${echapper(coherence.ecartPourcent)} %)`
    )
  }

  if (!verif) return lignes

  const achat = ordre.sens === 'achat'

  if (verif.etat === 'confirme') {
    lignes.push('')
    /*
    ═══════════════════════════════════════════════════════════════════
    LA SOURCE DE LA PREUVE EST NOMMÉE, ET ELLE N'EST PAS LA MÊME
    ═══════════════════════════════════════════════════════════════════

    Sur une vente, c'est une chaîne publique : n'importe qui peut
    revérifier avec le txid.

    Sur un achat, c'est un SMS d'Orange reçu sur le téléphone du
    changeur. C'est fort — ça vient de l'opérateur, pas du client — mais
    ce n'est pas de même nature : un identifiant d'expéditeur se
    falsifie, là où un bloc ne se falsifie pas.

    Écrire « vérifié » sans dire PAR QUOI mettrait les deux au même
    niveau. Le changeur doit savoir sur quoi il s'appuie.
    ═══════════════════════════════════════════════════════════════════
    */
    lignes.push(
      achat
        ? '\u2705 ENCAISSEMENT CONFIRME PAR LE SMS DE L\u2019OPERATEUR'
        : '\u2705 VERSEMENT VERIFIE SUR LA CHAINE PAR LE RELAIS'
    )
    lignes.push(
      achat
        ? `Recu      : <b>${echapper(formatMontant(verif.montant))} FCFA</b>  (lu dans le SMS)`
        : `Recu      : <b>${echapper(formatMontant(verif.montant))} ` +
          `${echapper(ordre.monnaie)}</b>  (lu sur la chaine)`
    )
    /*
    L'EXPÉDITEUR EST LA SEULE LIGNE QUI PERMETTE DE DIRE « CE N'EST PAS LUI ».

    Deux clients qui vendent le même montant dans la même heure donnent
    deux demandes identiques sur tout le reste. Cette ligne les sépare, et
    c'est elle qu'on relit quand quelqu'un réclame un paiement qu'il dit
    ne pas avoir reçu.
    */
    /*
    SUR UN ACHAT, LE NUMÉRO N'EST RÉPÉTÉ QUE S'IL DIFFÈRE.

    Quand il coïncide avec celui que le client a déclaré, c'est déjà deux
    lignes plus haut. Quand il DIFFÈRE, c'est une information de première
    importance : quelqu'un dépose une demande en citant un paiement venu
    d'un autre numéro — ce qui arrive honnêtement (on paie depuis le
    téléphone de son frère) et malhonnêtement (on cite le paiement de
    quelqu'un d'autre). Dans les deux cas le changeur doit le voir.
    */
    const memeNumero =
      achat && verif.de && verif.de.includes(numeroComparable(ordre.telephone))
    if (verif.de && !memeNumero) {
      lignes.push(`${achat ? 'Paye depuis' : 'Envoye par'}: ${aCopier(verif.de)}`)
    }
    if (achat && verif.de && !memeNumero) {
      lignes.push('\u26A0\uFE0F Ce numero n\u2019est PAS celui declare dans la demande.')
    }
    if (achat && verif.rapproche) {
      // Dire COMMENT le rapprochement a été fait : par référence, c'est
      // net ; par montant et numéro, deux paiements identiques dans
      // l'heure pourraient se confondre, et il vaut mieux le savoir.
      lignes.push(`Rapproche : par ${echapper(verif.rapproche)}`)
    }
    if (verif.quand) lignes.push(`Horodate  : ${dateCourteUtc(verif.quand)}`)
    if (verif.confirme === false) {
      lignes.push('Bloc      : PAS ENCORE MINE - attends une confirmation')
    }
    if (verif.txid) lignes.push(`Txid      : ${aCopier(verif.txid)}`)
    /*
    L'ADRESSE DE L'EXPLORATEUR RESTE EN CLAIR DANS LE TEXTE, et ce n'est
    pas un oubli : c'est elle qui fait apparaitre l'apercu BscScan sous le
    message — « Transfer 2,37 BSC-USD to 0xbDE1… | Success ». Cet apercu
    est une confirmation INDEPENDANTE du relais, lue chez l'explorateur,
    et c'est ce qui en fait sa valeur.

    Le bouton sous le message double ce lien. Redondant a la lecture, pas
    a l'usage : le bouton se touche, la ligne se survole.
    */
    if (verif.explorateur) lignes.push(`Voir      : ${echapper(verif.explorateur)}`)
    /*
    LE MONTANT LU CONTRE LE MONTANT ANNONCÉ.

    La tolérance de recherche est d'un pour cent : un versement de 7,95
    passe pour une demande de 8. L'écart est minuscule et il est réel, et
    c'est le changeur qui paie la différence. On le lui dit.
    */
    const annonce = nombreFrancais(ordre.montantCrypto)
    if (annonce > 0 && verif.montant > 0 && verif.montant < annonce * 0.999) {
      lignes.push(
        `\u26A0\uFE0F Recu MOINS qu'annonce (${echapper(formatMontant(verif.montant))} au lieu de ` +
          `${echapper(ordre.montantCrypto)})`
      )
      /*
      ON DONNE LE PRORATA, ON NE LE DEMANDE PAS.

      La ligne disait \u00AB paie au prorata \u00BB et s'arr\u00EAtait l\u00E0. Calculer une
      r\u00E8gle de trois sur six d\u00E9cimales, de t\u00EAte, un soir de forte
      activit\u00E9, c'est la demande la plus s\u00FBre de se tromper de tout ce
      message \u2014 et l'erreur se fait en francs, sur le compte de quelqu'un.

      Le chiffre est celui de la consigne en haut, qui est d\u00E9j\u00E0 recalcul\u00E9e
      sur le montant lu. Cette ligne ne fait que dire d'o\u00F9 il vient, pour
      qu'on ne croie pas \u00E0 une coquille en le comparant au montant annonc\u00E9
      deux lignes plus haut.
      */
      if (fcfaAPayer > 0) {
        lignes.push(
          `\u2192 A payer : <b>${echapper(groupeMilliers(fcfaAPayer))} FCFA</b> ` +
            `(et non ${echapper(ordre.montantFcfa)}) - deja corrige dans A FAIRE`
        )
      }
    }
    return lignes
  }

  if (verif.etat === 'deja_servi') {
    lignes.push('')
    lignes.push(
      achat
        ? '\u{1F6A8} CET ENCAISSEMENT A DEJA SERVI UNE AUTRE DEMANDE'
        : '\u{1F6A8} CE TRANSFERT A DEJA SERVI UNE AUTRE DEMANDE'
    )
    lignes.push(`Txid : ${verif.txid ? aCopier(verif.txid) : 'inconnu'}`)
    lignes.push('N\u2019ENVOIE RIEN. Cherche ce txid dans les demandes recentes :')
    lignes.push('soit c\u2019est un doublon, soit quelqu\u2019un reutilise un vrai')
    lignes.push('versement pour se faire payer deux fois.')
    return lignes
  }

  if (verif.etat === 'absent') {
    lignes.push('')
    if (achat) {
      lignes.push('\u274C AUCUN ENCAISSEMENT CORRESPONDANT')
      lignes.push(`Le relais a cherche dans tes SMS : ${echapper(verif.raison)}.`)
      lignes.push('N\u2019ENVOIE RIEN MAINTENANT. Regarde ton solde Orange')
      lignes.push('Money toi-meme : soit le SMS tarde, soit le montant ne')
      lignes.push('correspond pas, soit le client n\u2019a rien paye.')
    } else {
      lignes.push('\u274C AUCUN VERSEMENT TROUVE SUR LA CHAINE')
      lignes.push(`Le relais a regarde ton adresse ${echapper(ordre.monnaie)} : ${echapper(verif.raison)}.`)
      lignes.push('N\u2019ENVOIE RIEN MAINTENANT. Deux causes possibles, et une')
      lignes.push('seule demande d\u2019agir : le retrait du client est encore en')
      lignes.push('file chez son exchange (ca arrive, regarde dans 15 min), ou')
      lignes.push('il n\u2019a rien envoye.')
    }
    return lignes
  }

  // indisponible / inconnue : on n'a pas regardé, et on le dit sans
  // l'habiller. Le changeur revient à la vérification manuelle, qui est
  // ce qu'il faisait avant — mais il sait qu'il doit la faire.
  lignes.push('')
  lignes.push('\u26A0\uFE0F VERIFICATION AUTOMATIQUE IMPOSSIBLE')
  lignes.push(`Raison : ${echapper(verif.raison || 'inconnue')}.`)
  lignes.push('Rien n\u2019est prouve ici. Verifie ton portefeuille comme avant.')
  return lignes
}

/**
 * « 500000 » devient « 500 000 ».
 *
 * À LA MAIN, ET NON PAR Intl. Tous les autres montants du message
 * arrivent déjà groupés — l'application les met en forme avant d'envoyer.
 * Celui-ci est le seul que le Worker calcule, et il se retrouvait nu au
 * milieu des autres : « 5000 » à côté de « 5 000 », dans la ligne même qui
 * sert à comparer les deux. Difficile de comparer deux nombres écrits
 * différemment.
 */
function groupeMilliers(v) {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n)) return '0'
  return String(Math.abs(n))
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
    .replace(/^/, n < 0 ? '-' : '')
}

/*
═══════════════════════════════════════════════════════════════════════════
TOUT CE QUI VIENT D'AILLEURS EST ÉCHAPPÉ
═══════════════════════════════════════════════════════════════════════════

Le message part maintenant en `parse_mode: HTML`, ce qui veut dire que
Telegram LIT les chevrons. Une seule valeur contenant « <b> » ou un
« & » nu, et le message entier est refusé — Telegram rend 400 sur du HTML
mal formé, et la demande n'arrive pas.

Or presque tout ce message vient d'ailleurs : le montant et le numéro
viennent du téléphone, la raison d'un échec vient d'un nœud RPC, le nom
du jeton d'un réglage. Aucune de ces sources n'est hostile aujourd'hui, et
aucune n'est contrôlée par ce fichier.

C'est la règle habituelle du balisage : on balise ce qu'on écrit, on
échappe ce qu'on reçoit. Les trois caractères suffisent — Telegram ne
traite que `<`, `>` et `&`.
═══════════════════════════════════════════════════════════════════════════
*/
function echapper(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** Une valeur qu'on copie d'un appui dans Telegram. */
function aCopier(v) {
  return `<code>${echapper(v)}</code>`
}

/*
═══════════════════════════════════════════════════════════════════════════
LES FRANCS, TELS QU'ON LES TAPE
═══════════════════════════════════════════════════════════════════════════

« 6 108 » se lit mieux et se colle mal : Orange Money veut des chiffres.

Cette fonction existe pour qu'UN SEUL endroit decide de cette forme. Le
bloc « TU ENVOIES » et le bouton qui copie doivent porter exactement la
meme chaine — c'est la regle annoncee dans ce bloc, et deux conversions
voisines finiraient par diverger sur un separateur.

Elle ne touche pas a la ligne « Montant » du contexte, qui garde sa forme
lisible : l'une se lit, l'autre se tape.
═══════════════════════════════════════════════════════════════════════════
*/
function francsNus(v) {
  return String(v ?? '').replace(/\D/g, '')
}

/*
═══════════════════════════════════════════════════════════════════════════
LE BLOC « TU ENVOIES », DETACHE PAR UNE BARRE
═══════════════════════════════════════════════════════════════════════════

Un titre ne suffisait pas : dans un message de vingt lignes, « TU
ENVOIES » reste une ligne parmi d'autres. `<blockquote>` trace une BARRE
VERTICALE a gauche du bloc — le seul relief que Telegram offre, puisqu'il
n'a pas de texte colore.

Et c'est du relief qui ne coute aucune couleur : le vert et le rouge
restent les seuls signaux colores du message, et ils gardent leur sens
unique — payer, ou ne pas payer.

─── IL RETOURNE UNE SEULE CHAINE, AVEC SES RETOURS ──────────────────────

La balise doit ouvrir avant la premiere ligne et fermer apres la
derniere. Dans un tableau de lignes dont certaines valent `null` — pas
d'adresse, pas de telephone — savoir laquelle est « la derniere » se
calcule a chaque fois et se trompe le jour ou l'on en ajoute une.

Le bloc se construit donc a part, et le tableau n'en voit qu'un element.
═══════════════════════════════════════════════════════════════════════════
*/
function blocEnvoi(achat, ordre, otp) {
  const lignes = [`\u{1F4E4} <b>TU ENVOIES</b>`]
  if (achat) {
    lignes.push(`Crypto    : ${aCopier(ordre.montantCrypto)} ${echapper(ordre.monnaie)}`)
    if (ordre.adresse) lignes.push(`Adresse   : ${aCopier(ordre.adresse)}`)
  } else {
    lignes.push(`Montant   : ${aCopier(francsNus(ordre.montantFcfa))} FCFA`)
    if (ordre.telephone) {
      lignes.push(`Telephone : ${aCopier(ordre.telephone)}${echapper(marqueOtp(otp))}`)
    }
  }
  return `<blockquote>${lignes.join('\n')}</blockquote>`
}

/*
RETIRER L'ORNEMENT, SANS TOUCHER AU FOND.

Seules les balises de DECOR partent. Le gras, le `code` et le texte
restent : ce sont eux qui portent l'information, et un message depouille
doit rester exact.
*/
function sansOrnement(texte) {
  return String(texte).replace(/<\/?blockquote[^>]*>/g, '')
}

/** Un montant lisible : assez de décimales pour être exact, pas plus. */
function formatMontant(v) {
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return '0'
  /*
  Huit décimales suffisent pour toutes les chaînes traitées, et
  `parseFloat` retire les zéros de fin — « 8.00000000 » redevient « 8 ».
  Sans ça, un versement rond s'afficherait avec une traîne de zéros qui
  fait hésiter sur l'unité.
  */
  const brut = String(parseFloat(n.toFixed(8)))

  /*
  ═══════════════════════════════════════════════════════════════════════
  UNE VIRGULE, COMME TOUS LES AUTRES CHIFFRES DU MESSAGE
  ═══════════════════════════════════════════════════════════════════════

  Vu sur un vrai message, deux lignes l'une sous l'autre :

      Crypto : 2,021 USDT-BNB      ← mis en forme par l'application
      Recu   : 2.021 USDT-BNB      ← mis en forme ici, par String()

  Le meme nombre, ecrit de deux facons, dans le seul endroit du message ou
  l'on compare ce qui a ete ANNONCE a ce qui est ARRIVE. Sur 2 USDT
  l'absurdite saute aux yeux ; sur « 1.132 » contre « 1 132 », non — et
  au Burkina le point est un separateur de milliers.

  Le changeur devait donc decider lequel des deux chiffres croire, sur la
  ligne meme qui existe pour qu'il n'ait pas a le faire.

  La partie entiere prend ses espaces, les decimales leur virgule. Le
  reste du message etant deja mis en forme par le telephone, c'est la
  seule fonction du Worker qui ait a le faire.
  ═══════════════════════════════════════════════════════════════════════
  */
  const [entiere, decimales] = brut.split('.')
  const groupee = groupeMilliers(entiere)
  return decimales ? `${groupee},${decimales}` : groupee
}

/**
 * « 09/10 18:52 ».
 *
 * EN UTC, ET C'EST L'HEURE LOCALE. Le Burkina Faso est à UTC+0 toute
 * l'année : pas de décalage à appliquer, pas d'heure d'été. Un Worker n'a
 * de toute façon pas de fuseau local — `toLocaleString` y rend de l'UTC
 * en se faisant passer pour autre chose.
 */
function dateCourteUtc(ms) {
  const d = new Date(Number(ms))
  if (Number.isNaN(d.getTime())) return ''
  const deux = (n) => String(n).padStart(2, '0')
  return (
    `${deux(d.getUTCDate())}/${deux(d.getUTCMonth() + 1)} ` +
    `${deux(d.getUTCHours())}:${deux(d.getUTCMinutes())}`
  )
}

/*
═══════════════════════════════════════════════════════════════════════════
LA VÉRIFICATION ON-CHAIN DES VENTES
═══════════════════════════════════════════════════════════════════════════

Jusqu'ici, une vente reposait sur une phrase : « j'ai envoyé ». Le changeur
devait ouvrir son propre portefeuille et chercher. Pour l'utilisateur,
c'était pire : il avait envoyé de la crypto — irréversible — et n'avait
qu'une référence recopiée à la main pour le prouver.

Or une vente, contrairement à un achat, est VÉRIFIABLE PAR N'IMPORTE QUI.
Les fonds vont sur une chaîne publique. Personne n'a besoin de croire :
il suffit de regarder.

─── POURQUOI CE CODE EST ICI ET PAS DANS L'APPLICATION ──────────────────

Parce qu'une vérification faite par le téléphone ne prouve rien. L'APK se
décompile ; on remplace « le transfert existe » par « oui » et le changeur
reçoit un ordre vérifié qui ne l'est pas. Une preuve calculée par la partie
qu'elle doit convaincre n'est pas une preuve.

Le Worker, lui, le téléphone ne le contrôle pas. Il interroge la chaîne
lui-même, et lit LE MONTANT ET LE DESTINATAIRE SUR LA CHAÎNE — jamais dans
la requête. Le téléphone ne fournit au mieux qu'un txid, c'est-à-dire un
pointeur : il peut désigner la mauvaise transaction, il ne peut pas en
inventer le contenu.

─── L'ADRESSE DU CHANGEUR NE VIENT JAMAIS DU TÉLÉPHONE ──────────────────

Elle vient de CHANGE_ADRESSES, un réglage du Worker. Si l'application
pouvait dire « vérifie les versements vers cette adresse », il suffirait de
donner la sienne et tout serait « vérifié ».

─── QUATRE RÉPONSES, ET IL FAUT LES QUATRE ──────────────────────────────

  confirme      — la chaîne montre le transfert. On dit ce qu'on a lu.
  absent        — on a regardé, il n'y est pas.
  deja_servi    — le transfert existe, mais il a déjà payé une demande.
  indisponible  — on n'a pas pu regarder : nœud muet, monnaie non traitée,
                  adresse non réglée.

La différence entre `absent` et `indisponible` est tout ce module. Les
confondre, c'est soit soupçonner des ventes honnêtes chaque fois qu'un nœud
public tousse, soit annoncer « vérifié » quand on n'a rien vérifié. La
deuxième est la pire : elle déplace le risque sur le changeur en lui
faisant croire le contraire.

─── AUCUN ÉTAT NE BLOQUE L'ORDRE, ET C'EST RÉFLÉCHI ─────────────────────

Refuser de transmettre une vente non vérifiée était tentant : le canal du
changeur resterait propre. C'est le mauvais choix, pour une raison de
chronologie.

Quand l'utilisateur arrive ici, SES FONDS SONT DÉJÀ PARTIS. C'est
irréversible. Lui refuser le dépôt de sa demande parce que sa plateforme
d'échange a mis quarante minutes à exécuter son retrait, c'est le laisser
avec de la crypto envoyée et rien de déposé chez le changeur — exactement
la situation qu'on cherche à supprimer.

L'ordre passe donc toujours, et il porte son état en toutes lettres : ✅
vérifié, ❌ introuvable, ⚠️ non vérifiable. Le changeur y gagne quand même
l'essentiel : aujourd'hui il doit tout contrôler, demain il ne contrôle
vraiment que ce qui n'est pas vert.

L'écran, lui, pousse à attendre avant de transmettre quand c'est ❌. Freiner
dans l'application se corrige en revenant dix minutes plus tard ; bloquer
dans le relais ne se corrige pas.

─── CE QUE ÇA NE FAIT PAS ───────────────────────────────────────────────

Ça ne dispense pas le changeur de regarder son portefeuille. La règle reste
écrite dans chaque message. Ce que ça change : elle passe de « seule
protection » à « deuxième protection ».
═══════════════════════════════════════════════════════════════════════════
*/

/*
LES MONNAIES VÉRIFIABLES, ET CE QU'IL FAUT POUR CHACUNE.

UNE MONNAIE ABSENTE DE CETTE TABLE N'EST PAS BLOQUÉE : elle rend
`indisponible`, et la vente passe en étant marquée non vérifiée. C'est le
choix inverse de celui qui consisterait à n'accepter que le vérifiable —
lequel ferait disparaître des monnaies que le changeur accepte.

LE CONTRAT EST VÉRIFIÉ, ET C'EST LE POINT LE PLUS IMPORTANT DE CETTE TABLE.
N'importe qui déploie en dix minutes un jeton appelé « USDT » avec six
décimales. Sans comparer l'adresse du contrat, « 5 000 USDT reçus » peut
être cinq mille jetons sans valeur, et la vérification sert alors à voler le
changeur en lui donnant confiance. Le symbole ne prouve RIEN ; le contrat,
tout.
*/
const CHAINES_VENTE = {
  USDT: {
    chaine: 'tron',
    contrat: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    decimales: 6,
    explorateur: 'https://tronscan.org/#/transaction/',
  },
  'USDT-TRX': {
    chaine: 'tron',
    contrat: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    decimales: 6,
    explorateur: 'https://tronscan.org/#/transaction/',
  },
  'USDT-BNB': {
    chaine: 'evm',
    reseau: 'bnb',
    contrat: '0x55d398326f99059fF775485246999027B3197955',
    // DIX-HUIT, pas six. L'USDT de BNB Chain n'a pas les décimales de
    // l'USDT d'Ethereum, et l'erreur se voit mal : un facteur mille
    // milliards passe pour un montant « bizarre », pas pour un défaut.
    decimales: 18,
    explorateur: 'https://bscscan.com/tx/',
  },
  BNB: {
    chaine: 'evm',
    reseau: 'bnb',
    natif: true,
    decimales: 18,
    explorateur: 'https://bscscan.com/tx/',
  },
  'USDT-ETH': {
    chaine: 'evm',
    reseau: 'eth',
    contrat: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
    decimales: 6,
    explorateur: 'https://etherscan.io/tx/',
  },
  ETH: {
    chaine: 'evm',
    reseau: 'eth',
    natif: true,
    decimales: 18,
    explorateur: 'https://etherscan.io/tx/',
  },
  /*
  ═══════════════════════════════════════════════════════════════════════
  L'USDT DE SOLANA — ET POURQUOI ON PARLE DE « MINT » ET NON DE CONTRAT
  ═══════════════════════════════════════════════════════════════════════

  Sur Tron et sur les EVM, un jeton est un CONTRAT : du code deploye, qui
  tient lui-meme la liste de qui possede quoi. Sur Solana, un jeton est un
  MINT : une simple fiche d'identite — nom, decimales, emetteur — et les
  soldes vivent ailleurs, dans un compte par detenteur.

  Le role est le meme pour nous : c'est le seul champ qui identifie
  vraiment le jeton. N'importe qui cree en dix minutes un jeton appele
  « USDT » a six decimales sur Solana, exactement comme sur BNB Chain.

  MINT VERIFIE SUR SOLSCAN : page « Token USDT », badge verifie, trois
  millions de detenteurs, 3,8 milliards de capitalisation, six decimales,
  et « Owner Program : Token Program » — le programme CLASSIQUE, pas
  Token-2022, qui a une autre adresse et donnerait d'autres comptes.
  ═══════════════════════════════════════════════════════════════════════
  */
  'USDT-SOL': {
    chaine: 'solana',
    mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
    decimales: 6,
    explorateur: 'https://solscan.io/tx/',
  },
  BTC: {
    chaine: 'btc',
    decimales: 8,
    explorateur: 'https://blockstream.info/tx/',
  },
}

/*
═══════════════════════════════════════════════════════════════════════════
LES NŒUDS SOLANA, PAR ORDRE DE PRÉFÉRENCE
═══════════════════════════════════════════════════════════════════════════

Même règle que pour les nœuds EVM : le premier qui répond gagne.

CES HÔTES N'ONT PAS ÉTÉ MESURÉS DEPUIS LE WORKER DÉPLOYÉ. `/diag` les
sonde, et c'est la seule façon de savoir lesquels acceptent une requête
venant d'un centre de données — Cloudflare en est un, et plus d'un
fournisseur « public » refuse ce trafic-là.

`api.mainnet-beta.solana.com` est le nœud de la fondation : il répond à
tout le monde, et il est fortement limité en débit. Il est donc là, mais
en dernier recours plutôt qu'en premier choix.
═══════════════════════════════════════════════════════════════════════════
*/
/*
═══════════════════════════════════════════════════════════════════════════
LES SECOURS SOLANA, REFAITS SUR MESURE — ET CE QUI RESTE A MESURER
═══════════════════════════════════════════════════════════════════════════

RELEVE SUR /diag LE 4 NOVEMBRE 2026, depuis le Worker deploye. Les quatre
secours etaient morts, chacun pour une raison differente et definitive :

    rpc.ankr.com/solana      403  « API key is not allowed to access »
    solana.drpc.org          400  « chain is not available on free plan »
    api.mainnet-beta.solana  403  « Your IP or provider is blocked »
    solana-rpc.publicnode    429  « Rate limit exceeded »

Seul le noeud personnel repondait. IL N'Y AVAIT DONC AUCUN SECOURS, et
une liste de quatre entrees donnait l'illusion du contraire — c'est le
pire etat : on croit avoir une redondance qu'on n'a pas.

─── CE QUI PART, ET POURQUOI ───────────────────────────────────────────

Ankr, dRPC et l'endpoint officiel sont retires. Leurs refus ne sont pas
des incidents : ils exigent une cle, un abonnement, ou bloquent les IP de
Cloudflare par principe. Reessayer demain ne changera rien.

publicnode RESTE : un 429 dit « trop souvent », pas « jamais ». Il repond
quand la charge baisse, et un secours qui marche une fois sur deux vaut
mieux qu'un secours qui ne marche jamais.

─── DEUX CANDIDATS ESSAYES, DEUX MORTS ─────────────────────────────────

omniatech et onfinality avaient ete ajoutes puis MESURES sur /diag le
meme jour :

    endpoints.omniatech.io   521  serveur d'origine injoignable
    solana.api.onfinality    429  « Please apply an OnFinality API key »

Retires. Il ne reste donc qu'UNE seule entree ici, et c'est la verite de
l'etat du Solana public : les endpoints gratuits ont ete fermes les uns
apres les autres, et ceux qui restent demandent une cle.

ECRIRE UNE LISTE PLUS LONGUE SERAIT MENTIR. Quatre entrees mortes
donnaient l'illusion d'une redondance et ont coute une demi-journee a
diagnostiquer. Une entree honnete vaut mieux.

─── LA VRAIE REDONDANCE EST AILLEURS, ET ELLE EXISTE DESORMAIS ─────────

`CHANGE_NOEUD_SOLANA` accepte plusieurs adresses separees par des
virgules, et elles passent toutes AVANT cette liste. Deux noeuds a cle y
sont regles — Alchemy et Helius — et tous deux repondent 200.

C'est la que vit le secours. Cette liste-ci n'est plus qu'une derniere
chance si les deux tombaient ensemble, et il faut la lire ainsi : pas
une securite, un reste d'espoir.
═══════════════════════════════════════════════════════════════════════════
*/
const NOEUDS_SOLANA = [
  // 429 le 4 novembre : sature, pas ferme. Il repond quand ca se calme.
  'https://solana-rpc.publicnode.com',
]

/*
═══════════════════════════════════════════════════════════════════════════
CE QUE LA MESURE A DIT, ET POURQUOI CETTE FONCTION EXISTE
═══════════════════════════════════════════════════════════════════════════

MESURÉ depuis le Worker déployé, v63 :

    solana-rpc.publicnode.com     AbortError — aucune réponse en 7 s
    api.mainnet-beta.solana.com   403 « Your IP or provider is blocked
                                  from this endpoint »

Le second ne laisse aucun doute : les adresses de Cloudflare sont
filtrées. C'est le même piège que `api.binance.com` ailleurs dans ce
fichier, et c'est exactement pour ça que ces sondes existent — aucun
raisonnement ne l'aurait donné.

Les deux hôtes ajoutés au milieu sont des candidats, pas des réponses :
`/diag` dira s'ils répondent. Si aucun ne passe, la vérification des
ventes Solana restera `indisponible` — ce qui est honnête, et ne vend rien.

─── LA VRAIE SORTIE EST UN NŒUD NOMINATIF ────────────────────────────────

`CHANGE_NOEUD_SOLANA` accepte une ou plusieurs URL séparées par des
virgules, essayées AVANT les publiques. Un compte gratuit chez Helius,
Alchemy ou QuickNode donne une URL qui porte une clé — et un fournisseur
qui vend son service n'a aucune raison de bloquer un centre de données,
puisque c'est de là que viennent ses clients.

C'est la même mécanique que `CHANGE_NOEUD_BNB`, pour la même raison,
apprise de la même façon : en mesurant.
═══════════════════════════════════════════════════════════════════════════
*/
function noeudsSolana(env) {
  const perso = String(env?.CHANGE_NOEUD_SOLANA ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.startsWith('https://'))
  return [...perso, ...NOEUDS_SOLANA]
}

/*
NŒUDS PUBLICS, PAR ORDRE DE PRÉFÉRENCE.

Le premier qui répond gagne, exactement comme HOTES_BINANCE — et pour la
même raison, apprise dans ce fichier : Binance refuse les requêtes venant
d'un centre de données, et Cloudflare en est un. `bsc-dataseed.binance.org`
est donc volontairement ABSENT de cette liste, bien qu'il soit le nœud BSC
le plus cité.

CES HÔTES N'ONT PAS ÉTÉ MESURÉS DEPUIS LE WORKER DÉPLOYÉ. /diag les sonde
tous et dit lesquels répondent : c'est la mesure qui tranche, pas cette
liste. Le jour où l'un se ferme, la sonde le montre et l'ordre se corrige
sans toucher au reste.
*/
const NOEUDS_EVM = {
  /*
  SEPT NOEUDS BNB, ET CE N'EST PAS DE L'EXCES.

  Une sonde a montré les TROIS premiers en panne au même instant : deux
  429 de limite de débit et un 530. Trois hôtes qui tombent ensemble, ce
  n'est pas une coïncidence — les points d'entrée publics gratuits sont
  saturés aux mêmes heures, par les mêmes robots.

  Sur une liste de trois, ça rend la vérification indisponible. Sur une
  liste de sept, il faudrait que les sept tombent ensemble, et ils
  n'appartiennent pas aux mêmes opérateurs.

  Un nœud en plus ne coûte rien : le premier qui répond gagne, et les
  suivants ne sont jamais interrogés. Ce sont les nœuds ABSENTS qui
  coûtent.

  `bsc-dataseed.bnbchain.org` est volontairement en dernier : c'est le
  nœud officiel de Binance, et ce fichier porte la trace du filtrage que
  Binance applique aux centres de données — `api.binance.com` répond 403
  depuis un Worker. Peut-être que leur nœud RPC ne filtre pas ; /diag le
  dira, et c'est la mesure qui tranchera, pas cette hypothèse.
  */
  bnb: [
    'https://bsc-rpc.publicnode.com',
    'https://bsc.meowrpc.com',
    'https://bsc-dataseed1.defibit.io',
    'https://bsc-dataseed1.ninicoin.io',
    'https://1rpc.io/bnb',
    'https://bsc.drpc.org',
    'https://bsc-dataseed.bnbchain.org',
  ],
  eth: [
    'https://ethereum-rpc.publicnode.com',
    'https://eth.drpc.org',
    'https://eth.meowrpc.com',
    'https://1rpc.io/eth',
    'https://rpc.flashbots.net',
  ],
}

/*
LE TEMPS D'UN BLOC, SOUS-ESTIMÉ VOLONTAIREMENT.

BNB Chain est passée de 3 s à 1,5 s puis à 0,75 s en deux ans. Une valeur
trop GRANDE ferait calculer trop peu de blocs et rater des versements ;
une valeur trop petite fait interroger quelques blocs de trop, ce qui ne
coûte rien. On se trompe donc du côté qui ne perd rien.
*/
const MS_PAR_BLOC = { bnb: 700, eth: 11_000 }

/*
CINQ CENTS BLOCS PAR APPEL.

Mesuré : les sept nœuds BSC refusent deux mille d'un coup — « limit
exceeded ». Cinq cents passe partout, et découper coûte un aller-retour de
plus seulement quand la demande est ancienne.
*/
const TRANCHE_EVM = 500

/*
VINGT MINUTES AU PLUS, et c'est l'antériorité qui le permet.

Un versement ne compte que s'il est postérieur à l'ouverture de la
demande. Chercher au-delà de ce que quelqu'un met à confirmer, ouvrir son
exchange et retirer ne trouverait que des versements déjà écartés — pour
une quarantaine d'appels réseau.

Au-delà, il reste le txid, qui ne demande qu'un seul appel et ne connaît
aucune limite de plage.
*/
const PLAGE_EVM_MAX_MS = 20 * 60_000

const TRONGRID = 'https://api.trongrid.io'
const BLOCKSTREAM = 'https://blockstream.info/api'

/*
TROIS HEURES.

Un transfert plus ancien ne peut pas servir de preuve pour une demande
qu'on dépose maintenant — sinon un vrai versement d'hier justifierait
dix demandes aujourd'hui.

Trois heures et non trente minutes : quelqu'un envoie depuis une plateforme
d'échange, le retrait est mis en file, et il revient dans l'application une
heure plus tard. Lui refuser sa preuve parce que son exchange a été lent
serait lui faire perdre ses fonds.
*/
const FENETRE_VENTE_MS = 3 * 60 * 60 * 1000

/**
 * La fenêtre réellement appliquée, en millisecondes.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * TROIS HEURES, SAUF QUAND TROIS HEURES NE SUFFISENT PAS
 * ═══════════════════════════════════════════════════════════════════════
 *
 * CHANGE_FENETRE_MINUTES, en minutes. Non réglée : trois heures.
 *
 * Ce réglage est né d'un essai réel. Un versement de test était bien
 * arrivé sur la chaîne, et le relais répondait « absent » — non pas parce
 * qu'il ne le voyait pas, mais parce qu'il datait de plus de trois heures.
 * Le comportement était juste ; la durée, trop courte pour le cas qui se
 * présentait.
 *
 * Et ce cas n'a rien d'exceptionnel : quelqu'un retire depuis une
 * plateforme d'échange dont la file traîne, part travailler, et revient
 * déposer sa demande le soir. Lui répondre « aucun versement » alors que
 * ses fonds sont arrivés depuis midi, c'est l'envoyer chercher une panne
 * qui n'existe pas.
 *
 * ─── CE QU'UNE FENÊTRE PLUS LARGE NE COÛTE PAS ──────────────────────
 *
 * Elle ne rouvre PAS la réutilisation d'un versement : le marquage du
 * txid s'en charge, et il tient vingt-quatre heures. Deux protections
 * distinctes, et c'est la seconde qui porte celle-là.
 *
 * Ce que la fenêtre borne, c'est autre chose : qu'un versement d'il y a
 * un mois, légitime et jamais utilisé, serve à justifier une demande
 * aujourd'hui. D'où le plafond de sept jours — au-delà, ce n'est plus un
 * retard, c'est un autre sujet.
 * ═══════════════════════════════════════════════════════════════════════
 */
function fenetreVente(env) {
  const minutes = Number(env?.CHANGE_FENETRE_MINUTES)
  if (!Number.isFinite(minutes) || minutes <= 0) return FENETRE_VENTE_MS
  // Entre un quart d'heure et sept jours. En dessous, on refuserait des
  // versements en cours de confirmation ; au-dessus, la fenêtre cesse de
  // borner quoi que ce soit.
  const borne = Math.min(Math.max(minutes, 15), 7 * 24 * 60)
  return borne * 60 * 1000
}

/*
UN POUR CENT.

Les trois chaînes traitées ne prélèvent pas les frais SUR le montant
transféré : ce qui part est ce qui arrive. Un écart devrait donc être nul.

La tolérance n'est pas là pour les frais, elle est là pour l'arrondi
d'affichage — quelqu'un à qui on montre « 8,33 USDT » envoie 8,33, pas
8,333333. Au-delà d'un pour cent, ce n'est plus un arrondi, et le montant
réellement lu sur la chaîne est de toute façon affiché au changeur.
*/
const TOLERANCE_MONTANT = 0.01

/** Vrai si deux montants se valent, à [TOLERANCE_MONTANT] près. */
function montantProche(lu, attendu) {
  if (!(lu > 0) || !(attendu > 0)) return false
  return Math.abs(lu - attendu) <= attendu * TOLERANCE_MONTANT
}

/**
 * Un entier décimal depuis une chaîne hexadécimale de la chaîne.
 *
 * ZÉRO PLUTÔT QU'UNE EXCEPTION. `BigInt('0x')` lève — et un nœud qui rend
 * `data: '0x'` sur un journal mal formé ferait alors échouer la boucle
 * ENTIÈRE, donc perdre le bon journal qui venait après. Une valeur
 * illisible doit écarter sa ligne, pas la vérification.
 */
function entierDepuisHex(h) {
  const t = String(h ?? '').trim()
  if (!/^0x[0-9a-fA-F]+$/.test(t)) return '0'
  try {
    return BigInt(t).toString()
  } catch (_) {
    return '0'
  }
}

/** Un entier en base 10 depuis une chaîne d'unités brutes, divisé par 10^d. */
function depuisUnites(brut, decimales) {
  /*
  BigInt, et non Number.

  18 décimales font des entiers de vingt chiffres. `Number` en garde
  quinze : 1 000 000 000 000 000 001 et 1 000 000 000 000 000 000 y sont
  le MÊME nombre. On divise donc en entier, et on ne passe en flottant
  qu'après — sur une valeur qui tient.
  */
  try {
    const n = BigInt(String(brut).trim())
    if (n < 0n) return 0
    const d = BigInt(10) ** BigInt(decimales)
    const entier = n / d
    const reste = n % d
    return Number(entier) + Number(reste) / Number(d)
  } catch (_) {
    return 0
  }
}

/*
───────────────────────────────────────────────────────────────────────────
LE TRI, SÉPARÉ DE L'APPEL RÉSEAU
───────────────────────────────────────────────────────────────────────────

Les trois fonctions qui suivent ne touchent pas au réseau : on leur donne
ce que la chaîne a répondu, elles disent quel transfert correspond — ou
aucun. C'est délibéré, et c'est ce qui rend la partie dangereuse testable.

Car le danger n'est pas dans le `fetch`. Il est dans une comparaison
d'adresses faite sans tenir compte de la casse sur une chaîne où elle
compte, dans des décimales devinées, dans un contrat qu'on oublie de
vérifier. Aucune de ces trois fautes ne lève d'erreur : elles rendent
simplement « vérifié » quelque chose qui ne l'est pas.

Voir tools/relais-cours/test-verification.mjs, qui les exécute sur des
réponses forgées — y compris celles d'un attaquant.
───────────────────────────────────────────────────────────────────────────
*/

/**
 * Le transfert TRC-20 qui correspond, parmi ceux qu'a rendus TronGrid.
 *
 * LA CASSE COMPTE SUR TRON. Une adresse base58 « TR7NH… » n'est pas la
 * même chaîne que « tr7nh… », et la comparer sans casse ouvre la porte à
 * une adresse voisine qui ne diffère que par là. On compare donc à
 * l'identique, après trim.
 */
function choisirTransfertTron(liste, critere) {
  const { adresse, contrat, montant, txid, maintenant } = critere
  if (!Array.isArray(liste)) return null

  for (const t of liste) {
    const ident = String(t?.transaction_id ?? '').trim()
    if (!ident) continue
    if (txid && ident.toLowerCase() !== String(txid).trim().toLowerCase()) continue

    // Le destinataire : l'adresse du changeur, telle qu'elle est réglée
    // dans le Worker. Jamais celle que la requête aurait fournie.
    if (String(t?.to ?? '').trim() !== String(adresse).trim()) continue

    /*
    LE CONTRAT. Sans cette ligne, un jeton nommé « USDT » déployé le matin
    passerait pour de l'USDT. `token_info.address` est le seul champ qui
    identifie vraiment le jeton.

    S'IL MANQUE, ON REFUSE au lieu de se rabattre sur le symbole : une
    vérification qu'on ne peut pas faire doit se dire `indisponible`, pas
    s'arranger.
    */
    const info = t?.token_info || {}
    const contratLu = String(info?.address ?? '').trim()
    if (!contratLu || contratLu !== String(contrat).trim()) continue

    /*
    LES DÉCIMALES VIENNENT DE LA CHAÎNE, et on les compare aux nôtres.
    Les prendre sans vérifier laisserait un faux jeton à 18 décimales se
    faire lire avec 6 — soit mille milliards de fois trop.
    */
    const decimales = Number(info?.decimals)
    if (!Number.isInteger(decimales) || decimales !== critere.decimales) continue

    const quand = Number(t?.block_timestamp)
    if (!Number.isFinite(quand) || quand <= 0) continue
    if (maintenant - quand > (critere.fenetre || FENETRE_VENTE_MS)) continue
    /*
    ANTÉRIORITÉ. Une marge d'une minute parce que l'horloge d'un bloc et
    celle du relais ne sont pas la même, et qu'un versement émis à la
    seconde où la demande s'ouvre ne doit pas être rejeté pour un décalage
    de quelques centaines de millisecondes.
    */
    if (critere.apres && quand < critere.apres - 60_000) continue
    // Une horodate dans le futur n'existe pas sur une chaîne : cinq
    // minutes d'avance tolérées pour la dérive d'horloge, pas plus.
    if (quand - maintenant > 5 * 60 * 1000) continue

    const lu = depuisUnites(t?.value, decimales)
    /*
    EXACT QUAND LE MONTANT EST MARQUÉ, À UN POUR CENT PRÈS SINON.

    La tolérance existait pour absorber un arrondi d'affichage. Elle est
    aussi ce qui permettait de confondre deux versements voisins — et donc
    de réclamer celui de quelqu'un d'autre. Quand le relais impose
    lui-même le montant, il n'y a plus rien à absorber.
    */
    const correspond = critere.exact
      ? memeMontant(lu, montant)
      : montantProche(lu, montant)
    if (!correspond) continue

    return { txid: ident, montant: lu, quand, de: String(t?.from ?? '').trim() }
  }
  return null
}

/*
═══════════════════════════════════════════════════════════════════════════
ETHERSCAN V2 — PARCE QUE `eth_getLogs` EST UN CUL-DE-SAC
═══════════════════════════════════════════════════════════════════════════

MESURÉ, pas supposé. `/diag/plages?reseau=bnb` depuis le Worker, sur les
sept nœuds :

    bsc-rpc.publicnode.com      1 bloc → Rate limit exceeded
    bsc.meowrpc.com             1 bloc → HTTP 429 Too Many Requests
    bsc-dataseed1.defibit.io    1 bloc → limit exceeded
    bsc-dataseed1.ninicoin.io   1 bloc → limit exceeded
    1rpc.io/bnb                 usage limit (même pas la hauteur)
    bsc.drpc.org                Public endpoint rate limit
    bsc-dataseed.bnbchain.org   1 bloc → limit exceeded

UN SEUL BLOC. Ce n'était donc jamais une question de plage, et la
pagination que j'avais écrite corrigeait un défaut qui n'existait pas.

Ce que la mesure dit vraiment : `eth_blockNumber` passe sur cinq nœuds
sur sept, mais `eth_getLogs` est refusé partout. Les nœuds `dataseed` ne
servent pas cette méthode du tout, et les autres nous limitent PAR IP —
celle d'un Worker Cloudflare, partagée avec tous les robots du monde.
Aucun réglage de notre côté ne change ça.

─── POURQUOI CETTE SOURCE-LÀ ───────────────────────────────────────────

Parce qu'elle pose la question qu'on veut poser. `eth_getLogs` demande
« que s'est-il passé entre ces deux blocs ? » — et nous forçait donc à
deviner les bons blocs, puis à trier. Etherscan répond directement à
« quels transferts de ce jeton sont arrivés à cette adresse ? », et c'est
MOT POUR MOT la question que TronGrid sert déjà pour TRON.

Cette symétrie n'est pas un agrément : elle veut dire que `choisirTransfertEtherscan`
porte les mêmes contrôles, dans le même ordre, que `choisirTransfertTron`,
qui est relu et éprouvé. Un chemin de vérification qui ressemble à l'autre
est un chemin qu'on sait lire.

Et une seule clé gratuite couvre BNB (`chainid=56`) et Ethereum
(`chainid=1`). Pas deux comptes, pas deux quotas.

─── CE QU'ON GAGNE EN PLUS ─────────────────────────────────────────────

L'ANTÉRIORITÉ DEVIENT VRAIE. Un journal rendu par `eth_getLogs` ne porte
pas d'horodate : on bornait le temps en bornant les blocs, ce qui est une
approximation. Etherscan rend `timeStamp`, donc le même contrôle qu'en
TRON s'applique — au lieu d'être déduit d'un calcul sur la durée d'un bloc.
═══════════════════════════════════════════════════════════════════════════
*/
const ETHERSCAN = 'https://api.etherscan.io/v2/api'

/** L'identifiant de chaîne Etherscan V2, par réseau. */
const CHAINE_ETHERSCAN = { bnb: 56, eth: 1 }

/**
 * Le transfert de jeton choisi dans la liste rendue par Etherscan.
 *
 * MÊMES CONTRÔLES QUE `choisirTransfertTron`, DANS LE MÊME ORDRE. Les
 * noms des champs changent, les questions posées ne changent pas :
 * est-ce bien arrivé chez nous, est-ce bien ce jeton, avec ces décimales,
 * après l'ouverture de la demande, et pour ce montant exact.
 */
function choisirTransfertEtherscan(liste, critere) {
  const { adresse, contrat, montant, txid, maintenant } = critere
  if (!Array.isArray(liste)) return null

  for (const t of liste) {
    const ident = String(t?.hash ?? '').trim()
    if (!ident) continue
    if (txid && ident.toLowerCase() !== String(txid).trim().toLowerCase()) continue

    /*
    LE DESTINATAIRE, COMPARÉ SANS LA CASSE — et c'est une différence avec
    TRON, pas un relâchement. Une adresse EVM s'écrit indifféremment en
    minuscules ou en casse de contrôle ; Etherscan rend l'une, nos
    réglages portent souvent l'autre. Comparer brut rejetterait un
    versement parfaitement valide.

    Sur TRON, au contraire, la casse PORTE le code de contrôle : la
    comparer strictement y est obligatoire. Les deux lignes se
    ressemblent et disent le contraire ; c'est voulu.
    */
    if (String(t?.to ?? '').trim().toLowerCase() !== String(adresse).trim().toLowerCase()) continue

    // Le contrat, sans quoi un jeton nommé « USDT » déployé ce matin
    // passerait pour de l'USDT. Absent ⇒ on refuse, on ne devine pas.
    const contratLu = String(t?.contractAddress ?? '').trim().toLowerCase()
    if (!contratLu || contratLu !== String(contrat).trim().toLowerCase()) continue

    // Les décimales viennent de la réponse et doivent valoir les nôtres.
    // 18 lues comme 6, c'est un facteur mille milliards.
    const decimales = Number(t?.tokenDecimal)
    if (!Number.isInteger(decimales) || decimales !== critere.decimales) continue

    /*
    L'HORODATE EST EN SECONDES ICI, en millisecondes chez TronGrid. Une
    conversion oubliée placerait tous les versements en 1970 et ferait
    échouer l'antériorité sur tout — ou, selon le sens de l'erreur, la
    ferait passer sur n'importe quoi.
    */
    const quand = Number(t?.timeStamp) * 1000
    if (!Number.isFinite(quand) || quand <= 0) continue
    if (maintenant - quand > (critere.fenetre || FENETRE_VENTE_MS)) continue
    // Antériorité, avec la minute de marge des horloges de blocs.
    if (critere.apres && quand < critere.apres - 60_000) continue
    if (quand - maintenant > 5 * 60 * 1000) continue

    const lu = depuisUnites(t?.value, decimales)
    const correspond = critere.exact
      ? memeMontant(lu, montant)
      : montantProche(lu, montant)
    if (!correspond) continue

    return { txid: ident, montant: lu, quand, de: String(t?.from ?? '').trim() }
  }
  return null
}

/**
 * Interroge Etherscan pour les transferts du jeton arrivés chez le changeur.
 *
 * Rend la liste brute. Le tri est fait par `choisirTransfertEtherscan`,
 * qui est pur et donc éprouvable sans réseau.
 */
async function listerEtherscan(cfg, adresse, cle) {
  const chaine = CHAINE_ETHERSCAN[cfg.reseau]
  if (!chaine) throw new Error(`etherscan : reseau ${cfg.reseau} inconnu`)

  const url =
    `${ETHERSCAN}?chainid=${chaine}&module=account&action=tokentx` +
    `&contractaddress=${encodeURIComponent(cfg.contrat)}` +
    `&address=${encodeURIComponent(adresse)}` +
    `&page=1&offset=50&sort=desc&apikey=${encodeURIComponent(cle)}`

  const r = await fetchBorne(url, { headers: { accept: 'application/json', 'user-agent': AGENT } }, 8000)
  if (!r.ok) throw new Error(`etherscan HTTP ${r.status}`)
  const o = await r.json()

  /*
  « NO TRANSACTIONS FOUND » N'EST PAS UNE PANNE.

  Etherscan rend `status: "0"` à la fois pour « rien trouvé » et pour
  « ta clé est mauvaise ». Les confondre coûterait cher dans les deux
  sens : traiter une clé invalide comme « rien trouvé » refuserait
  silencieusement toutes les ventes, et traiter « rien trouvé » comme une
  panne afficherait `indisponible` à quelqu'un dont le versement n'est
  simplement pas encore arrivé.

  On les sépare sur le message, qui est le seul champ qui les distingue.
  */
  if (Array.isArray(o?.result)) return o.result
  const message = String(o?.message ?? o?.result ?? '').toLowerCase()
  if (message.includes('no transactions found')) return []
  throw new Error(`etherscan : ${String(o?.result ?? o?.message ?? 'reponse illisible').slice(0, 90)}`)
}

/*
═══════════════════════════════════════════════════════════════════════════
`alchemy_getAssetTransfers` — LA BONNE QUESTION, ENFIN POSABLE
═══════════════════════════════════════════════════════════════════════════

MESURÉ sur le nœud nominatif :

    bnb-mainnet.g.alchemy.com   accepte 10 blocs
    25 blocs → « Under the Free tier plan, you can make eth_getLogs
                 requests with up to a 10 block range »

C'est un vrai progrès — les sept publics refusaient UN bloc, celui-ci en
accepte dix. Mais dix blocs font sept secondes de chaîne BNB, et couvrir
vingt minutes demanderait CENT SOIXANTE-DIX appels par vérification.
Ce n'est pas une tranche à baisser, c'est un chemin impraticable.

─── POURQUOI CETTE MÉTHODE-LÀ CHANGE TOUT ───────────────────────────────

`eth_getLogs` demande « que s'est-il passé entre ces deux blocs ? ». La
plage est dans la question, donc la limite de plage est fatale.

`alchemy_getAssetTransfers` demande « quels transferts de ce jeton sont
arrivés à cette adresse ? » — la MÊME question que TronGrid sert pour
TRON et qu'Etherscan sert pour Ethereum. Il n'y a plus de plage à
découper, donc plus rien à plafonner : un seul appel couvre toute
l'histoire de l'adresse, et `order: "desc"` met le dernier versement en
premier.

Les trois chaînes posent désormais la même question par trois portes
différentes, et les trois tris portent les mêmes contrôles dans le même
ordre. C'est ce qui rend l'ensemble relisable.

─── LE PIÈGE DE CETTE RÉPONSE ───────────────────────────────────────────

Elle contient DEUX montants. `value` est un nombre flottant déjà converti,
commode et FAUX au-delà de quinze chiffres significatifs — c'est
exactement le défaut que `depuisUnites` existe pour éviter. On lit donc
`rawContract.value`, l'entier brut en hexadécimal, et on le divise nous-
mêmes. Un marquage se joue sur la sixième décimale ; un arrondi du
fournisseur le détruirait sans rien signaler.
═══════════════════════════════════════════════════════════════════════════
*/

/** Un nœud Alchemy sert-il les méthodes enrichies ? */
function estAlchemy(url) {
  return /(^|\/\/|\.)alchemy\.com\//.test(String(url))
}

/**
 * Le transfert choisi dans la réponse d'`alchemy_getAssetTransfers`.
 *
 * MÊMES CONTRÔLES QUE LES DEUX AUTRES TRIS, DANS LE MÊME ORDRE. Seuls les
 * noms des champs changent.
 */
function choisirTransfertAlchemy(liste, critere) {
  const { adresse, contrat, montant, txid, maintenant } = critere
  if (!Array.isArray(liste)) return null

  for (const t of liste) {
    const ident = String(t?.hash ?? '').trim()
    if (!ident) continue
    if (txid && ident.toLowerCase() !== String(txid).trim().toLowerCase()) continue

    // Casse tolérée : une adresse EVM s'écrit indifféremment.
    if (String(t?.to ?? '').trim().toLowerCase() !== String(adresse).trim().toLowerCase()) continue

    // La catégorie, sinon un transfert natif de BNB pourrait se présenter
    // là où on attend un jeton.
    if (String(t?.category ?? '').toLowerCase() !== 'erc20') continue

    const brut = t?.rawContract || {}
    const contratLu = String(brut?.address ?? '').trim().toLowerCase()
    if (!contratLu || contratLu !== String(contrat).trim().toLowerCase()) continue

    /*
    LES DÉCIMALES ARRIVENT EN HEXADÉCIMAL : « 0x12 » vaut 18, pas 12.
    Les lire en base dix donnerait douze — six ordres de grandeur
    d'écart, et un versement de 2 USDT lu comme deux millions.
    */
    const decimales = Number.parseInt(String(brut?.decimal ?? ''), 16)
    if (!Number.isInteger(decimales) || decimales !== critere.decimales) continue

    /*
    L'HORODATE EST UNE DATE ISO ICI — ni des secondes comme chez
    Etherscan, ni des millisecondes comme chez TronGrid. Trois sources,
    trois formats : c'est le genre de détail qui ne lève aucune erreur et
    fausse tout.
    */
    const quand = Date.parse(String(t?.metadata?.blockTimestamp ?? ''))
    if (!Number.isFinite(quand) || quand <= 0) continue
    if (maintenant - quand > (critere.fenetre || FENETRE_VENTE_MS)) continue
    if (critere.apres && quand < critere.apres - 60_000) continue
    if (quand - maintenant > 5 * 60 * 1000) continue

    /*
    ON LIT L'ENTIER BRUT, JAMAIS `t.value`. Voir le commentaire du bloc
    ci-dessus : `t.value` est un flottant déjà arrondi par le
    fournisseur, et le marquage se joue sur la sixième décimale.
    */
    let unites = ''
    try {
      unites = BigInt(String(brut?.value ?? '0x0')).toString()
    } catch (_) {
      continue
    }
    const lu = depuisUnites(unites, decimales)
    const correspond = critere.exact ? memeMontant(lu, montant) : montantProche(lu, montant)
    if (!correspond) continue

    return { txid: ident, montant: lu, quand, de: String(t?.from ?? '').trim() }
  }
  return null
}

/** Interroge un nœud Alchemy pour les transferts du jeton arrivés chez le changeur. */
async function listerAlchemy(noeud, cfg, adresse) {
  const r = await fetchBorne(
    noeud,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': AGENT },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'alchemy_getAssetTransfers',
        params: [
          {
            fromBlock: '0x0',
            toBlock: 'latest',
            // Le destinataire est le changeur. Jamais une adresse venue
            // de la requête : c'est le Worker qui décide chez qui on
            // regarde.
            toAddress: adresse,
            contractAddresses: [cfg.contrat],
            category: ['erc20'],
            // Sans quoi il n'y a pas d'horodate, et sans horodate il n'y
            // a ni fenêtre ni antériorité.
            withMetadata: true,
            excludeZeroValue: true,
            order: 'desc',
            maxCount: '0x32',
          },
        ],
      }),
    },
    9000
  )
  if (!r.ok) throw new Error(`alchemy HTTP ${r.status}`)
  const o = await r.json()
  if (o?.error) throw new Error(`alchemy : ${String(o.error?.message ?? 'rpc').slice(0, 90)}`)
  const transferts = o?.result?.transfers
  if (!Array.isArray(transferts)) throw new Error('alchemy : reponse sans transfers')
  return transferts
}

/**
 * Ce refus d'Etherscan dit-il « pas dans ton offre » ?
 *
 * ON RECONNAÎT LA PHRASE, FAUTE DE MIEUX. Etherscan ne rend pas de code
 * distinct pour ce cas : même `status: "0"` que pour une clé invalide, et
 * seul le texte les sépare. Reconnaître un texte est fragile — il peut
 * être réécrit sans préavis — mais l'alternative est de traiter tous les
 * refus pareil, et on perdrait soit le secours, soit le motif.
 *
 * Si la phrase change, le symptôme sera `indisponible` avec le motif
 * d'Etherscan en clair dans le message du changeur. Visible, donc
 * réparable. C'est le mode d'échec qu'on choisit.
 */
function chaineHorsOffre(message) {
  const m = String(message ?? '').toLowerCase()
  return (
    m.includes('not supported for this chain') ||
    m.includes('upgrade your api plan') ||
    m.includes('upgrade your plan')
  )
}

/** Le topic du journal `Transfer(address,address,uint256)`, identique partout. */
const TOPIC_TRANSFER =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

/** Une adresse EVM telle qu'elle apparaît dans un topic : 32 octets. */
function topicDepuisAdresse(adresse) {
  const nue = String(adresse).trim().toLowerCase().replace(/^0x/, '')
  return '0x' + nue.padStart(64, '0')
}

/**
 * Le transfert ERC-20 lu dans les journaux d'un reçu de transaction.
 *
 * ON LIT LE JOURNAL, PAS LES DONNÉES D'APPEL. Un appel à `transfer` qui
 * échoue laisse quand même ses données dans la transaction ; seul le
 * journal est émis par le contrat lui-même, et seulement si le transfert a
 * réellement eu lieu. Les lire, c'est la différence entre « quelqu'un a
 * demandé un virement » et « le virement a eu lieu ».
 */
function choisirJournalErc20(recu, critere) {
  const { adresse, contrat, montant } = critere
  // Un reçu dont le statut n'est pas 1 est une transaction qui a ÉCHOUÉ.
  // Elle existe, elle a coûté des frais, et elle n'a rien transféré.
  if (String(recu?.status ?? '').toLowerCase() !== '0x1') return null
  const journaux = Array.isArray(recu?.logs) ? recu.logs : []
  const attenduTo = topicDepuisAdresse(adresse)
  const contratBas = String(contrat).trim().toLowerCase()

  for (const j of journaux) {
    if (String(j?.address ?? '').toLowerCase() !== contratBas) continue
    const topics = Array.isArray(j?.topics) ? j.topics : []
    if (topics.length < 3) continue
    if (String(topics[0]).toLowerCase() !== TOPIC_TRANSFER) continue
    if (String(topics[2]).toLowerCase() !== attenduTo) continue

    const lu = depuisUnites(entierDepuisHex(j?.data), critere.decimales)
    if (!montantProche(lu, montant)) continue
    return { montant: lu, de: '0x' + String(topics[1]).slice(-40) }
  }
  return null
}

/**
 * Le versement natif (BNB, ETH) d'une transaction, si c'est bien le bon.
 *
 * `status` vient du reçu et non de la transaction : une transaction
 * existe même quand elle a échoué, et une transaction échouée n'a rien
 * déplacé.
 */
function choisirNatifEvm(tx, recu, critere) {
  if (String(recu?.status ?? '').toLowerCase() !== '0x1') return null
  if (String(tx?.to ?? '').toLowerCase() !== String(critere.adresse).trim().toLowerCase()) {
    return null
  }
  const lu = depuisUnites(entierDepuisHex(tx?.value), critere.decimales)
  if (!montantProche(lu, critere.montant)) return null
  return { montant: lu, de: String(tx?.from ?? '').toLowerCase() }
}

/**
 * La sortie d'une transaction Bitcoin qui paie l'adresse attendue.
 *
 * ON ADDITIONNE LES SORTIES vers cette adresse au lieu d'en prendre une.
 * Un portefeuille peut découper un paiement en deux sorties vers le même
 * destinataire ; n'en lire qu'une annoncerait la moitié du montant reçu,
 * et le changeur paierait la moitié de ce qu'il devait.
 */
function choisirSortieBtc(tx, critere) {
  const sorties = Array.isArray(tx?.vout) ? tx.vout : []
  const attendue = String(critere.adresse).trim()
  let satoshis = 0n
  for (const s of sorties) {
    if (String(s?.scriptpubkey_address ?? '').trim() !== attendue) continue
    try { satoshis += BigInt(String(s?.value ?? '0')) } catch (_) { /* sortie illisible */ }
  }
  if (satoshis <= 0n) return null
  const lu = depuisUnites(satoshis.toString(), critere.decimales)
  if (!montantProche(lu, critere.montant)) return null
  return { montant: lu, confirme: Boolean(tx?.status?.confirmed) }
}

/*
───────────────────────────────────────────────────────────────────────────
LES APPELS AUX CHAÎNES
───────────────────────────────────────────────────────────────────────────

Chacun rend soit un transfert, soit null (« regardé, pas trouvé »), soit
lève (« pas pu regarder »). Cette distinction remonte jusqu'à la réponse
faite au changeur : `absent` refuse l'ordre, `indisponible` le laisse
passer en le marquant. Les confondre serait soit bloquer des ventes
honnêtes quand un nœud tombe, soit annoncer vérifié sans l'avoir fait.
───────────────────────────────────────────────────────────────────────────
*/

/** Un délai borné : un nœud lent ne doit pas faire expirer la requête. */
async function fetchBorne(url, options, millisecondes) {
  const stop = new AbortController()
  const minuteur = setTimeout(() => stop.abort(), millisecondes || 6000)
  try {
    return await fetch(url, { ...(options || {}), signal: stop.signal })
  } finally {
    clearTimeout(minuteur)
  }
}

/** Un appel JSON-RPC sur le premier nœud qui répond. */
/*
LES LARGEURS SONDÉES, ET POURQUOI ELLES MONTENT PAR PALIERS.

On cherche un seuil, pas une valeur. Doubler à chaque fois trouverait le
seuil en moins d'appels, mais nous laisserait avec « entre 128 et 256 » —
alors que ce qu'il faut écrire dans TRANCHE_EVM est un nombre rond qu'on
peut tenir. Ces paliers-là SONT les candidats.

On s'arrête au premier refus : au-delà, ce sera pire, et insister ne fait
qu'allonger une sonde qui tourne déjà contre sept hôtes.
*/
const PLAGES_SONDEES = [1, 10, 25, 50, 100, 200, 500, 1000]

/**
 * Mesure, nœud par nœud, la plage de blocs acceptée par `eth_getLogs`.
 *
 * Rend pour chaque hôte la plus grande largeur qui a répondu, et le motif
 * exact du premier refus. C'est ce motif qui dit s'il s'agit d'une limite
 * de plage (« exceed maximum block range ») ou d'une limite de débit
 * (« rate limit »), et les deux ne se corrigent pas de la même façon.
 */
async function diagnostiquerPlages(env, params) {
  const reseau = (params?.get('reseau') || 'bnb').toLowerCase()
  /*
  LA SONDE MESURE LA LISTE RÉELLE, nœud nominatif compris. Mesurer la
  liste publique pendant que la vérification en emploie une autre
  rendrait un diagnostic qui décrit un code qui ne tourne pas — on a déjà
  perdu quatre tours là-dessus avec « Save version ».
  */
  const hotes = NOEUDS_EVM[reseau] ? noeudsEvm(reseau, env) : null
  if (!hotes) {
    return json({ ok: false, erreur: `reseau inconnu : ${reseau}`, connus: Object.keys(NOEUDS_EVM) }, 0, 400)
  }

  /*
  ON SONDE AVEC LE VRAI CONTRAT ET LES VRAIS SUJETS.

  Un `eth_getLogs` sans filtre d'adresse rapporte tous les journaux de la
  plage — des milliers — et se ferait refuser pour une raison qui n'est
  pas celle qu'on mesure. La sonde doit poser la question que pose la
  vérification, mot pour mot, sinon elle mesure autre chose.
  */
  const cfg = Object.values(CHAINES_VENTE).find((c) => c.reseau === reseau && c.contrat)
  const sujets = [TOPIC_TRANSFER, null, topicDepuisAdresse('0x' + '11'.repeat(20))]

  const resultats = {}
  for (const hote of hotes) {
    // JAMAIS l'URL entière : celle du nœud nominatif porte sa clé.
    const nom = hoteMasque(hote)
    let dernier = 0
    try {
      const h = await rpcBrut(hote, 'eth_blockNumber', [])
      if (h.erreur) { resultats[nom] = { hauteur: `✗ ${h.erreur}` }; continue }
      dernier = parseInt(h.resultat, 16)
      if (!Number.isFinite(dernier) || dernier <= 0) {
        resultats[nom] = { hauteur: `✗ illisible : ${String(h.resultat).slice(0, 40)}` }
        continue
      }
    } catch (e) {
      resultats[nom] = { hauteur: `✗ ${String(e?.message ?? e).slice(0, 60)}` }
      continue
    }

    let maxOk = 0
    let refus = null
    for (const largeur of PLAGES_SONDEES) {
      // Deux blocs de marge : un `toBlock` égal à la tête est parfois
      // refusé le temps que le nœud propage le dernier bloc.
      const haut = dernier - 2
      const bas = haut - largeur + 1
      const r = await rpcBrut(hote, 'eth_getLogs', [
        {
          address: cfg?.contrat,
          topics: sujets,
          fromBlock: '0x' + bas.toString(16),
          toBlock: '0x' + haut.toString(16),
        },
      ])
      if (r.erreur) { refus = { largeur, motif: r.erreur }; break }
      if (!Array.isArray(r.resultat)) { refus = { largeur, motif: 'resultat non-tableau' }; break }
      maxOk = largeur
    }

    resultats[nom] = {
      hauteur: dernier,
      accepte: maxOk === 0 ? 'AUCUNE' : `${maxOk} blocs`,
      refus: refus ? `${refus.largeur} blocs → ${refus.motif}` : `rien jusqu'a ${maxOk}`,
    }
  }

  /*
  LA CONCLUSION EST CALCULÉE, PAS LAISSÉE À LIRE.

  Sept lignes de mesures demandent d'être comparées à la main, et c'est là
  qu'on se trompe. Ce qui décide de TRANCHE_EVM est la plus grande largeur
  qu'un nœud VIVANT accepte — parce qu'il suffit d'un nœud qui réponde.
  */
  const vivants = Object.values(resultats).filter((r) => typeof r.hauteur === 'number' && r.accepte !== 'AUCUNE')
  const meilleur = vivants.reduce((m, r) => Math.max(m, parseInt(r.accepte, 10) || 0), 0)

  /*
  LA CONCLUSION DIT AUSSI CE QU'IL FAUT FAIRE, et pas seulement ce qui
  s'est passé. « Aucun nœud ne répond » laissait chercher le remède ; la
  cause est connue et le remède tient en une variable.
  */
  const nomVariable = `CHANGE_NOEUD_${String(reseau).toUpperCase()}`
  const aUnNoeudPerso = hotes.length > (NOEUDS_EVM[reseau] || []).length

  return json({
    ok: true,
    version: VERSION,
    reseau,
    contrat: cfg?.contrat ?? '(aucun contrat regle pour ce reseau)',
    tranche_actuelle: TRANCHE_EVM,
    noeud_nominatif: aUnNoeudPerso ? `oui (${nomVariable} est reglee)` : `non (${nomVariable} n'est pas reglee)`,
    noeuds: resultats,
    conclusion:
      vivants.length === 0
        ? aUnNoeudPerso
          ? `AUCUN noeud ne repond a eth_getLogs, ${nomVariable} comprise. ` +
            'Verifie que son URL est complete et que son quota n’est pas epuise.'
          : 'AUCUN noeud ne repond a eth_getLogs. C’est attendu : les points d’entree ' +
            'publics gratuits refusent cette methode aux IP de Cloudflare. ' +
            `Regle ${nomVariable} dans Cloudflare avec l’URL d’un noeud nominatif.`
        : `${vivants.length} noeud(s) acceptent au moins une plage ; la plus large est ${meilleur} blocs. ` +
          (meilleur >= TRANCHE_EVM
            ? `TRANCHE_EVM (${TRANCHE_EVM}) passe.`
            : `TRANCHE_EVM (${TRANCHE_EVM}) est TROP GRANDE : il faut descendre a ${meilleur}.`),
  })
}

/**
 * Rejoue la sélection et dit, transfert par transfert, ce qui a échoué.
 *
 * Les paramètres sont ceux de `/change/verifier` : monnaie, montant,
 * reference. Le montant marqué est recalculé ici de la même façon, donc
 * un écart de marquage se verrait aussi.
 */
async function diagnostiquerPourquoi(env, params) {
  const monnaie = String(params?.get('monnaie') ?? '').trim().toUpperCase()
  const montantSocle = Number(params?.get('montant'))
  const reference = String(params?.get('reference') ?? '').trim()

  const cfg = CHAINES_VENTE[monnaie]
  if (!cfg) return json({ ok: false, erreur: `${monnaie} n'est pas verifiable ici` }, 0, 400)
  if (!(montantSocle > 0)) return json({ ok: false, erreur: 'montant illisible' }, 0, 400)
  if (cfg.chaine !== 'evm') {
    return json({ ok: false, erreur: `cette sonde ne couvre que les chaines EVM, pas ${cfg.chaine}` }, 0, 400)
  }

  const adresse = adressesChangeur(env)[monnaie]
  if (!adresse) return json({ ok: false, erreur: `aucune adresse reglee pour ${monnaie}` }, 0, 400)

  const marque = marquageActif(env) && reference.length > 0
  const cherche = marque ? await montantMarque(montantSocle, reference, env) : montantSocle
  const naissance = marque ? Number((await lireValeur('demande', reference))?.ne) || 0 : 0
  const maintenant = Date.now()
  const fenetre = fenetreVente(env)

  const noeud = noeudsEvm(cfg.reseau, env).find(estAlchemy)
  if (!noeud) {
    return json({ ok: false, erreur: `aucun noeud servant les transferts enrichis pour ${cfg.reseau}` }, 0, 400)
  }

  let liste
  try {
    liste = await listerAlchemy(noeud, cfg, adresse)
  } catch (e) {
    return json({ ok: false, erreur: String(e?.message ?? e).slice(0, 160) })
  }

  const critere = {
    adresse, contrat: cfg.contrat, decimales: cfg.decimales,
    montant: cherche, maintenant, fenetre, apres: naissance, exact: marque,
  }

  /*
  CHAQUE CONTRÔLE EST DÉCRIT, PAS REJOUÉ DE MÉMOIRE.

  L'ordre suit celui du sélecteur. On ne s'arrête PAS au premier échec :
  savoir qu'un transfert rate l'antériorité ET le montant vaut mieux que
  d'apprendre l'un puis l'autre en deux essais.
  */
  const examen = liste.slice(0, 10).map((t) => {
    const brut = t?.rawContract || {}
    const decimalesLues = Number.parseInt(String(brut?.decimal ?? ''), 16)
    let lu = null
    try {
      lu = depuisUnites(BigInt(String(brut?.value ?? '0x0')).toString(), decimalesLues)
    } catch (_) { /* valeur illisible : signalée ci-dessous */ }
    const quand = Date.parse(String(t?.metadata?.blockTimestamp ?? ''))

    const controles = {
      destinataire:
        String(t?.to ?? '').toLowerCase() === adresse.toLowerCase()
          ? 'ok' : `recu par ${String(t?.to ?? '(vide)').slice(0, 12)}…, pas par le changeur`,
      categorie:
        String(t?.category ?? '').toLowerCase() === 'erc20'
          ? 'ok' : `categorie « ${t?.category} », attendu « erc20 »`,
      contrat:
        String(brut?.address ?? '').toLowerCase() === String(cfg.contrat).toLowerCase()
          ? 'ok' : `contrat ${String(brut?.address ?? '(vide)').slice(0, 12)}… — PAS le vrai jeton`,
      decimales:
        decimalesLues === cfg.decimales
          ? 'ok' : `lues ${decimalesLues}, attendues ${cfg.decimales}`,
      horodate:
        Number.isFinite(quand) && quand > 0 ? 'ok' : `illisible : « ${t?.metadata?.blockTimestamp} »`,
      fenetre:
        maintenant - quand <= fenetre
          ? 'ok' : `vieux de ${Math.round((maintenant - quand) / 60000)} min, fenetre ${Math.round(fenetre / 60000)} min`,
      /*
      « OK » NE DOIT PAS ÊTRE DIT QUAND LE CONTRÔLE N'A PAS EU LIEU.

      Sans naissance connue, l'antériorité est DÉSACTIVÉE — le relais
      laisse passer plutôt que de punir quelqu'un parce qu'il a oublié
      quand la demande est née. Afficher « ok » dans ce cas laisserait
      croire qu'une barrière a tenu, alors qu'elle n'a pas été posée.

      Et une naissance inconnue n'est pas anodine : elle signifie que
      cette référence n'est jamais passée par `/change/consigne`. Donc,
      le plus souvent, qu'on diagnostique une AUTRE référence que celle
      de l'essai.
      */
      anteriorite: !naissance
        ? 'NON APPLIQUE — naissance inconnue, donc ce controle est desactive. ' +
          'Cette reference n\'est jamais passee par /change/consigne.'
        : quand >= naissance - 60_000
          ? 'ok'
          : `arrive ${Math.round((naissance - quand) / 60000)} min AVANT l'ouverture de la demande`,
      montant:
        (marque ? memeMontant(lu, cherche) : montantProche(lu, cherche))
          ? 'ok'
          : `lu ${lu}, cherche ${cherche}` +
            (lu !== null && lu < cherche ? ' — la difference ressemble a une commission d\'exchange' : ''),
    }
    const rates = Object.entries(controles).filter(([, v]) => v !== 'ok').map(([k]) => k)
    return { txid: String(t?.hash ?? '').slice(0, 14) + '…', montant_lu: lu, rates, controles }
  })

  /*
  LE VERDICT VIENT DU VRAI SÉLECTEUR, et on compare. Si l'examen
  ci-dessus dit « tout passe » alors que le sélecteur rend null — ou
  l'inverse — c'est que ce diagnostic a dérivé du code qu'il décrit, et
  il doit le crier plutôt que d'induire en erreur.
  */
  /*
  LE CAS « TOUT SAUF LE MONTANT » MERITE SA PHRASE.

  C'est de loin le plus frequent, et c'est aussi le plus rassurant : il
  dit que toute la chaine de preuve fonctionne et que l'argent est arrive.
  Le noyer dans « lis la colonne rates » ferait chercher un defaut la ou
  il n'y en a pas.
  */
  const seulementMontant =
    examen.length > 0 && examen.every((e) => e.rates.length === 1 && e.rates[0] === 'montant')

  const trouve = choisirTransfertAlchemy(liste, critere)
  const examenDitOui = examen.some((e) => e.rates.length === 0)
  const desaccord = Boolean(trouve) !== examenDitOui

  /*
  ═══════════════════════════════════════════════════════════════════════
  UNE REFERENCE INCONNUE REND TOUT LE RESTE TROMPEUR
  ═══════════════════════════════════════════════════════════════════════

  Si la reference n'est jamais passee par /change/consigne, deux choses
  sont fausses d'un coup, et aucune ne se voit :

    — le montant cherche est derive d'une chaine qui n'a jamais ete
      utilisee, donc il ne correspond a AUCUN essai ;
    — l'anteriorite est desactivee faute de naissance.

  Le diagnostic reste alors parfaitement coherent et parfaitement inutile,
  et on peut le relire trois fois sans voir qu'il parle d'autre chose.

  La cause la plus frequente, mesuree sur ce projet : un exemple de
  documentation colle tel quel. Il faut donc que ca CRIE, en premier.
  ═══════════════════════════════════════════════════════════════════════
  */
  const referenceInconnue = marque && !naissance

  return json({
    ok: true,
    version: VERSION,
    ...(referenceInconnue
      ? {
          AVERTISSEMENT:
            `La reference « ${reference} » est inconnue du relais : elle n'est jamais ` +
            'passee par /change/consigne. Le montant cherche ci-dessous est derive ' +
            'd\'elle, donc il ne correspond a AUCUN essai, et l\'anteriorite est ' +
            'desactivee. Relance l\'essai et reprends la reference VX-… qu\'il imprime.',
        }
      : {}),
    monnaie,
    adresse_du_changeur: adresse,
    marquage: marque ? 'actif' : 'INACTIF (aucune reference, ou CHANGE_MARQUAGE non reglee)',
    montant_cherche: cherche,
    demande_ouverte_a: naissance ? new Date(naissance).toISOString() : '(inconnue)',
    fenetre_minutes: Math.round(fenetre / 60000),
    transferts_lus: liste.length,
    examen,
    verdict: trouve ? 'TROUVE' : 'absent',
    desaccord_du_diagnostic: desaccord
      ? 'OUI — ce diagnostic ne decrit plus le selecteur, ne te fie pas a son detail'
      : 'non',
    conclusion: trouve
      ? 'Un transfert passe tous les controles. Si /change/verifier dit encore absent, relance-le.'
      : liste.length === 0
        ? 'AUCUN transfert de ce jeton sur cette adresse : le versement n\'est pas arrive. ' +
          'Verifie le reseau choisi sur l\'exchange (BEP20) et l\'etat du retrait.'
        : seulementMontant
          ? 'TOUT PASSE SAUF LE MONTANT. La chaine, le contrat, les decimales et la ' +
            'fenetre sont bons : le versement est bien arrive chez le changeur, il ne ' +
            'correspond simplement a aucune demande. Compare « lu » et « cherche » : un ' +
            'ecart de quelques centiemes est une commission d\'exchange, un ecart franc ' +
            'est un montant qui n\'a pas ete recopie.'
          : 'Des transferts existent mais aucun ne passe. Lis la colonne « rates » : ' +
            'elle nomme le controle qui bloque, pour chacun.',
  })
}

/** Les champs dont `choisirTransfertAlchemy` a besoin pour trier. */
const CHAMPS_ALCHEMY = ['hash', 'from', 'to', 'category', 'rawContract', 'metadata']

/** Vérifie que le nœud nominatif sert les transferts enrichis, et sous quelle forme. */
async function diagnostiquerTransferts(env, params) {
  const reseau = (params?.get('reseau') || 'bnb').toLowerCase()
  if (!NOEUDS_EVM[reseau]) return json({ ok: false, erreur: `reseau inconnu : ${reseau}` }, 0, 400)

  const noeud = noeudsEvm(reseau, env).find(estAlchemy)
  const nomVariable = `CHANGE_NOEUD_${String(reseau).toUpperCase()}`
  if (!noeud) {
    return json({
      ok: false,
      version: VERSION,
      erreur: `aucun noeud servant les transferts enrichis dans ${nomVariable}`,
      remede: `Regle ${nomVariable} avec l'URL d'un noeud Alchemy pour ce reseau.`,
    }, 0, 400)
  }

  const entree = Object.entries(CHAINES_VENTE).find(
    ([, c]) => c.reseau === reseau && c.contrat && !c.natif
  )
  if (!entree) return json({ ok: false, erreur: `aucun jeton regle pour ${reseau}` }, 0, 400)
  const [monnaie, cfg] = entree

  const adresse = trierAdresses(env?.CHANGE_ADRESSES).bonnes[monnaie] || ''
  if (!adresse) {
    return json({
      ok: false,
      version: VERSION,
      erreur: `aucune adresse reglee pour ${monnaie} dans CHANGE_ADRESSES`,
      remede: 'Sans elle, la sonde ne testerait pas la chaine complete.',
    }, 0, 400)
  }

  try {
    const liste = await listerAlchemy(noeud, cfg, adresse)
    const premier = liste[0] || null
    const manquants = premier ? CHAMPS_ALCHEMY.filter((c) => !(c in premier)) : []
    /*
    LES SOUS-CHAMPS COMPTENT AUTANT QUE LES CHAMPS. `rawContract` peut
    exister et ne pas contenir `decimal` ; c'est pourtant lui qui porte
    les décimales, et sans elles le tri refuse tout.
    */
    const sousChamps = premier
      ? {
          'rawContract.address': premier?.rawContract?.address ?? '(absent)',
          'rawContract.value': premier?.rawContract?.value ? '(present)' : '(ABSENT)',
          'rawContract.decimal': premier?.rawContract?.decimal ?? '(ABSENT)',
          'metadata.blockTimestamp': premier?.metadata?.blockTimestamp ?? '(ABSENT)',
        }
      : {}
    const decimalesLues = premier ? Number.parseInt(String(premier?.rawContract?.decimal ?? ''), 16) : null

    return json({
      ok: true,
      version: VERSION,
      reseau,
      monnaie,
      noeud: hoteMasque(noeud),
      contrat: cfg.contrat,
      adresse_du_changeur: adresse,
      transferts_lus: liste.length,
      champs_du_premier: premier ? Object.keys(premier) : [],
      champs_manquants: manquants,
      sous_champs: sousChamps,
      decimales_lues: decimalesLues,
      decimales_attendues: cfg.decimales,
      conclusion: !premier
        ? 'Le noeud sert bien la methode, mais cette adresse n a encore recu aucun ' +
          'versement de ce jeton. La forme des champs reste non verifiee — refais ' +
          'cette sonde apres le premier envoi.'
        : manquants.length === 0 && decimalesLues === cfg.decimales
          ? 'Tout y est, et les decimales lues valent celles attendues. ' +
            'La verification des ventes BNB peut marcher.'
          : `ATTENTION : ${manquants.length ? 'champs absents (' + manquants.join(', ') + '). ' : ''}` +
            `${decimalesLues !== cfg.decimales ? `decimales lues ${decimalesLues} au lieu de ${cfg.decimales}. ` : ''}` +
            'Le tri rendrait « rien trouve » sur TOUT versement.',
    })
  } catch (e) {
    return json({
      ok: false,
      version: VERSION,
      reseau,
      noeud: hoteMasque(noeud),
      erreur: String(e?.message ?? e).slice(0, 160),
      remede:
        'Si le motif parle de methode inconnue, ce noeud ne sert pas les transferts ' +
        'enrichis sur ce reseau, et la verification retombera sur eth_getLogs.',
    })
  }
}

/** Les champs dont `choisirTransfertEtherscan` a besoin pour trier. */
const CHAMPS_ETHERSCAN = ['hash', 'to', 'from', 'contractAddress', 'tokenDecimal', 'value', 'timeStamp']

/**
 * Vérifie qu'Etherscan répond au Worker, et que ses champs portent les
 * noms que le tri attend.
 */
async function diagnostiquerEtherscan(env, params) {
  const reseau = (params?.get('reseau') || 'bnb').toLowerCase()
  const cle = env?.CHANGE_CLE_ETHERSCAN ? String(env.CHANGE_CLE_ETHERSCAN) : ''
  if (!cle) {
    return json({
      ok: false,
      version: VERSION,
      erreur: 'CHANGE_CLE_ETHERSCAN n’est pas reglee',
      remede:
        'Cree une cle gratuite sur etherscan.io/apis, puis ajoute-la dans ' +
        'Cloudflare → Settings → Variables and Secrets, sous le nom CHANGE_CLE_ETHERSCAN.',
    }, 0, 400)
  }

  /*
  ON RETIENT AUSSI LE NOM DE LA MONNAIE, pas seulement sa configuration.
  C'est ce nom — « USDT-BNB » — qui sert de clé dans CHANGE_ADRESSES, et
  sans lui la sonde tomberait sur l'adresse d'exemple en croyant sonder
  celle du changeur.
  */
  const entree = Object.entries(CHAINES_VENTE).find(
    ([, c]) => c.reseau === reseau && c.contrat && !c.natif
  )
  if (!entree) return json({ ok: false, erreur: `aucun jeton regle pour ${reseau}` }, 0, 400)
  const [monnaie, cfg] = entree

  const adresse = trierAdresses(env?.CHANGE_ADRESSES).bonnes[monnaie] || ''
  /*
  ON SONDE SUR L'ADRESSE DU CHANGEUR quand elle est réglée. Ça teste la
  chaîne complète d'un coup : l'hôte répond, la clé passe, ET l'adresse
  réglée est lisible. Une adresse mal collée — un caractère de trop au
  copier-coller — ne se voit nulle part ailleurs avant une vraie vente.
  */
  const cible = adresse || '0x28c6c06298d514db089934071355e5743bf21d60'

  try {
    const liste = await listerEtherscan(cfg, cible, cle)
    const premier = liste[0] || null
    const manquants = premier ? CHAMPS_ETHERSCAN.filter((c) => !(c in premier)) : []
    return json({
      ok: true,
      version: VERSION,
      reseau,
      monnaie,
      chaine_etherscan: CHAINE_ETHERSCAN[reseau],
      contrat: cfg.contrat,
      // L'adresse sondée, et SI c'est bien celle du changeur. Sonder une
      // adresse d'exemple prouverait que l'hôte répond, et rien de plus.
      adresse_sondee: cible,
      adresse_du_changeur: Boolean(adresse),
      transferts_lus: liste.length,
      champs_du_premier: premier ? Object.keys(premier) : [],
      champs_manquants: manquants,
      conclusion: !premier
        ? 'Etherscan repond, mais cette adresse n’a aucun transfert de ce jeton. ' +
          'La cle et l’hote sont bons ; la forme des champs reste non verifiee.'
        : manquants.length === 0
          ? 'Etherscan repond et tous les champs attendus sont la. La verification des ventes BNB/ETH peut marcher.'
          : `ATTENTION : champs absents (${manquants.join(', ')}). Le tri rendrait « rien trouve » sur TOUT versement.`,
    })
  } catch (e) {
    /*
    LE MOTIF EST RENDU TEL QUEL, mais jamais l'URL — elle porte la clé.
    `listerEtherscan` ne met que le message d'Etherscan dans son erreur,
    et c'est précisément pour pouvoir l'afficher ici.
    */
    const motif = String(e?.message ?? e)
    /*
    LE REMÈDE DÉPEND DU MOTIF, et depuis qu'on a mesuré le refus sur BNB
    il n'y a plus à deviner. Un conseil générique obligeait à relire la
    phrase d'Etherscan pour savoir quoi faire ; celui-ci la lit.
    */
    const horsOffre = chaineHorsOffre(motif)
    return json({
      ok: false,
      version: VERSION,
      reseau,
      erreur: motif.slice(0, 160),
      hors_offre: horsOffre,
      remede: horsOffre
        ? `Ta cle est BONNE et l’hote repond : le palier gratuit d’Etherscan ne couvre ` +
          `simplement pas ${reseau}. La verification passera par eth_getLogs, qui a besoin ` +
          `d’un noeud nominatif : regle CHANGE_NOEUD_${String(reseau).toUpperCase()} dans ` +
          `Cloudflare, puis mesure-le avec /diag/plages?reseau=${reseau}.`
        : 'Si le motif parle de cle invalide, verifie CHANGE_CLE_ETHERSCAN dans Cloudflare. ' +
          'S’il parle de reseau ou de 403, c’est Etherscan qui refuse les IP Cloudflare ' +
          'et il faudra une autre source.',
    })
  }
}

/**
 * Un appel JSON-RPC à UN SEUL nœud, dont l'échec est une valeur.
 *
 * `appelEvm` bascule sur le nœud suivant et ne garde que la dernière
 * erreur : c'est ce qu'il faut pour vérifier un versement, et c'est
 * exactement ce qu'il ne faut pas pour mesurer. Ici on veut la réponse de
 * CE nœud-là, refus compris, en clair.
 */
async function rpcBrut(hote, methode, params) {
  try {
    const r = await fetchBorne(
      hote,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'user-agent': AGENT },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: methode, params: params || [] }),
      },
      6000
    )
    const texte = await r.text()
    let o = null
    try { o = JSON.parse(texte) } catch (_) {
      return { erreur: `HTTP ${r.status}, reponse non-JSON : ${texte.slice(0, 60)}` }
    }
    if (o?.error) return { erreur: String(o.error?.message ?? 'rpc').slice(0, 90) }
    if (!r.ok) return { erreur: `HTTP ${r.status}` }
    return { resultat: o?.result ?? null }
  } catch (e) {
    return { erreur: String(e?.message ?? e).slice(0, 90) }
  }
}

/*
═══════════════════════════════════════════════════════════════════════════
UN NŒUD À NOUS, DEVANT LES PUBLICS
═══════════════════════════════════════════════════════════════════════════

MESURÉ : les sept nœuds publics refusent `eth_getLogs` sur un seul bloc
depuis un Worker, et le palier gratuit d'Etherscan V2 ne couvre que
Ethereum — BNB répond « Free API access is not supported for this chain ».

Il reste donc une seule voie : un point d'entrée nominatif, dont le quota
est le nôtre et non celui de toutes les IP de Cloudflare réunies. Les
offres gratuites de ce genre existent et suffisent largement à notre
débit — un appel toutes les quinze secondes pendant une vente.

CE N'EST PAS UN RÉGLAGE D'EXPERT, c'est la condition pour que les ventes
BNB se vérifient. Sans lui, `/change/verifier` répond `indisponible` —
honnête, mais ne vend rien.

─── LES PUBLICS RESTENT, DERRIÈRE ────────────────────────────────────────

Le nœud nominatif passe DEVANT, il n'efface pas les autres. Un quota
épuisé, une panne, une clé révoquée : `appelEvm` descend alors la liste et
`eth_blockNumber` — qui passe sur cinq nœuds publics sur sept — continue
de répondre. Remplacer la liste au lieu de la préfixer échangerait sept
secours contre un point de rupture unique.

─── LA VALEUR CONTIENT UNE CLÉ ───────────────────────────────────────────

Ces URL portent l'identifiant dans leur chemin. Elle ne doit donc JAMAIS
être rendue en entier par un diagnostic : `hoteMasque` existe pour ça, et
tout ce qui imprime un nœud doit passer par elle.
═══════════════════════════════════════════════════════════════════════════
*/
function noeudsEvm(reseau, env) {
  const brut = String(env?.[`CHANGE_NOEUD_${String(reseau).toUpperCase()}`] ?? '')
  const perso = brut
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.startsWith('https://'))
  return [...perso, ...(NOEUDS_EVM[reseau] || [])]
}

/**
 * Le nom d'un nœud, sans ce qui l'identifie.
 *
 * `https://bnb.exemple.com/v2/abcdef123` devient `bnb.exemple.com/v2/***`.
 * Un diagnostic doit pouvoir dire QUEL nœud a répondu sans publier la clé
 * qui permet de s'en servir.
 */
function hoteMasque(url) {
  const sansSchema = String(url).replace(/^https?:\/\//, '')
  const bouts = sansSchema.split('/')
  if (bouts.length <= 1) return sansSchema
  /*
  ON MASQUE LE DERNIER SEGMENT, et c'est là que vit la clé chez tous les
  fournisseurs que j'ai vus. Masquer tout le chemin dirait seulement
  « un nœud », et on ne saurait plus lequel a échoué.
  */
  return bouts.slice(0, -1).join('/') + '/***'
}

/*
LA LISTE EST PASSÉE, PAS RELUE DANS `env`.

`appelEvm` est appelé au fond de la vérification, et lui donner `env`
ferait descendre tous les secrets du Worker — clé Telegram comprise — dans
une fonction qui n'a besoin que de sept URL. La liste est donc calculée
une fois, en haut, et passée.
*/
async function appelEvm(reseau, methode, params, noeudsDonnes) {
  const noeuds = Array.isArray(noeudsDonnes) && noeudsDonnes.length
    ? noeudsDonnes
    : NOEUDS_EVM[reseau] || []
  let derniere = null
  for (const hote of noeuds) {
    try {
      const r = await fetchBorne(
        hote,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': AGENT },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: methode, params: params || [] }),
        },
        6000
      )
      if (!r.ok) { derniere = new Error(`HTTP ${r.status}`); continue }
      const o = await r.json()
      if (o?.error) { derniere = new Error(String(o.error?.message ?? 'rpc')); continue }
      // `result: null` est une RÉPONSE VALIDE : « cette transaction est
      // inconnue de ce nœud ». On la rend telle quelle, sans basculer sur
      // le nœud suivant — une transaction inexistante l'est partout.
      return o?.result ?? null
    } catch (e) {
      derniere = e
    }
  }
  /*
  LE MOTIF NOMME LA METHODE.

  « indisponible : limit exceeded » ne disait pas quel appel avait echoue —
  et c'est precisement ce qu'il fallait savoir : la plage de eth_getLogs,
  pas la lecture de la hauteur. Trois mots de plus, et la cause saute aux
  yeux au lieu de demander une heure.
  */
  throw new Error(`${methode} : ${derniere?.message ?? 'aucun noeud'}`)
}

/** Vérifie un transfert TRC-20 vers l'adresse du changeur. */
async function verifierTron(cfg, critere) {
  /*
  ON INTERROGE L'ADRESSE DU CHANGEUR, et non celle de l'expéditeur.

  Le résultat porte alors une affirmation directement utile : « ce
  versement est arrivé chez toi ». Interroger l'expéditeur dirait « il a
  envoyé quelque part », ce qui n'est pas la même phrase.

  `only_to=true` écarte ses propres versements sortants, qui sont le gros
  de l'activité d'un changeur.
  */
  const url =
    `${TRONGRID}/v1/accounts/${encodeURIComponent(critere.adresse)}` +
    `/transactions/trc20?limit=50&only_to=true&only_confirmed=true`
  const entetes = { accept: 'application/json', 'user-agent': AGENT }
  // Une clé TronGrid relève les limites de débit. Facultative : sans elle
  // l'API publique répond, simplement avec un quota plus bas.
  if (critere.cleTron) entetes['TRON-PRO-API-KEY'] = critere.cleTron
  const r = await fetchBorne(url, { headers: entetes }, 7000)
  if (!r.ok) throw new Error(`trongrid HTTP ${r.status}`)
  const o = await r.json()
  return choisirTransfertTron(o?.data, {
    adresse: critere.adresse,
    contrat: cfg.contrat,
    decimales: cfg.decimales,
    montant: critere.montant,
    txid: critere.txid,
    exact: critere.exact,
    apres: critere.apres,
    fenetre: critere.fenetre,
    maintenant: critere.maintenant,
  })
}

/**
 * Vérifie un transfert EVM.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * LE NATIF EXIGE UN TXID, LE JETON NON — ET CE N'EST PAS UN CHOIX
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Un transfert de jeton émet un journal, et `eth_getLogs` retrouve tous
 * les journaux adressés à quelqu'un : on peut donc CHERCHER.
 *
 * Un transfert natif n'émet rien. Le retrouver sans txid demanderait de
 * relire tous les blocs de la fenêtre un par un — des milliers d'appels
 * pour une vérification. Il faut donc que le txid soit fourni.
 *
 * Ce n'est pas une faiblesse : le txid ne sert qu'à DÉSIGNER. Le montant,
 * le destinataire et le succès sont lus sur la chaîne. Un téléphone
 * malveillant peut désigner la transaction de quelqu'un d'autre — d'où le
 * marquage des txid déjà servis.
 * ═══════════════════════════════════════════════════════════════════════
 */
/*
═══════════════════════════════════════════════════════════════════════════
VÉRIFIER UNE VENTE SUR SOLANA
═══════════════════════════════════════════════════════════════════════════

Deux difficultés que les autres chaînes n'ont pas.

LA PREMIÈRE : ON NE PEUT PAS INTERROGER L'ADRESSE DU CHANGEUR. Sur Tron et
sur les EVM, un transfert de jeton touche l'adresse du destinataire, et
l'explorateur sait le retrouver par elle. Sur Solana, un transfert touche
son COMPTE DE JETON — une autre adresse — et le portefeuille du
destinataire n'apparaît nulle part dans la transaction. Demander les
signatures de l'adresse du changeur ne rendrait rien.

On demande donc d'abord son compte de jeton au réseau. On pourrait le
calculer — l'application le fait — mais le demander est plus court, plus
sûr, et c'est la chaîne elle-même qui répond.

LA SECONDE : ON LIT UNE DIFFÉRENCE DE SOLDE, PAS UNE INSTRUCTION. Un
transfert SPL peut être écrit de plusieurs façons — `transfer`,
`transferChecked`, ou déclenché par un autre programme. Chercher la bonne
instruction, c'est chercher toutes les formes qu'elle peut prendre, et en
oublier une.

`preTokenBalances` et `postTokenBalances` disent ce que le compte avait
avant et après, quelle que soit la façon dont c'est arrivé. La différence
EST le montant reçu. Un seul chemin, et il couvre tout.

─── CE QU'ON REFUSE PLUTÔT QUE DE DEVINER ────────────────────────────────

Le MINT doit figurer dans le solde lu. Sans cette comparaison, un jeton
nommé « USDT » déployé le matin passerait pour de l'USDT — c'est la même
faute que le contrat sur les autres chaînes, et elle sert à voler le
changeur en lui donnant confiance.

Les DÉCIMALES viennent de la chaîne et sont comparées aux nôtres. Les
prendre sans vérifier laisserait un faux jeton à 9 décimales se faire lire
avec 6, soit mille fois trop.

Et la transaction doit avoir RÉUSSI. `meta.err` non nul veut dire qu'elle a
été enregistrée et annulée : les soldes affichés sont ceux d'avant, et rien
n'a bougé.
═══════════════════════════════════════════════════════════════════════════
*/
async function verifierSolana(cfg, critere) {
  const noeuds = critere.noeudsSolana?.length ? critere.noeudsSolana : NOEUDS_SOLANA

  const comptes = await appelSolana(
    'getTokenAccountsByOwner',
    [critere.adresse, { mint: cfg.mint }, { encoding: 'jsonParsed' }],
    noeuds
  )
  const compte = comptes?.value?.[0]?.pubkey
  /*
  AUCUN COMPTE DE JETON = AUCUN VERSEMENT POSSIBLE, et ce n'est pas une
  panne : c'est l'état d'un changeur qui n'a encore jamais reçu d'USDT sur
  Solana. On rend « rien trouvé » plutôt que de lever une erreur, qui se
  lirait « on n'a pas pu regarder ».
  */
  if (!compte) return null

  const signatures = await appelSolana(
    'getSignaturesForAddress',
    [compte, { limit: 50 }],
    noeuds
  )
  if (!Array.isArray(signatures)) return null

  for (const s of signatures) {
    const ident = String(s?.signature ?? '').trim()
    if (!ident) continue
    // Une transaction enregistree et annulee n'a rien deplace.
    if (s?.err) continue
    if (critere.txid && ident !== String(critere.txid).trim()) continue

    const quand = Number(s?.blockTime) * 1000
    if (!Number.isFinite(quand) || quand <= 0) continue
    if (critere.maintenant - quand > (critere.fenetre || FENETRE_VENTE_MS)) continue
    // Meme marge d'une minute que sur Tron : l'horloge d'un bloc et celle
    // du relais ne sont pas la meme.
    if (critere.apres && quand < critere.apres - 60_000) continue
    if (quand - critere.maintenant > 5 * 60 * 1000) continue

    const tx = await appelSolana(
      'getTransaction',
      [ident, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
      noeuds
    )
    if (!tx || tx?.meta?.err) continue

    const lu = recuSurCompteSolana(tx, compte, cfg.mint, cfg.decimales)
    if (lu === null) continue

    const correspond = critere.exact
      ? memeMontant(lu, critere.montant)
      : montantProche(lu, critere.montant)
    if (!correspond) continue

    return { txid: ident, montant: lu, quand, de: expediteurSolana(tx) }
  }
  return null
}

/**
 * Ce que ce compte a GAGNE dans cette transaction, ou null.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * LA DIFFERENCE SE FAIT EN ENTIERS, ET LA RAISON N'EST PAS CELLE QU'ON
 * CROIT
 * ═══════════════════════════════════════════════════════════════════════
 *
 * `uiTokenAmount.amount` est la quantite brute, en chaine ; `uiAmount` est
 * un flottant, que le noeud omet parfois. Soustraire les flottants se
 * trompe souvent : MESURE sur 300 000 versements simules, 76,7 % rendent
 * autre chose que la valeur exacte — « 246,25330599999984 » au lieu de
 * « 246,253306 ».
 *
 * J'AI D'ABORD ECRIT QUE CA FERAIT ECHOUER LA CORRESPONDANCE. C'est faux,
 * et il faut le dire : `memeMontant` arrondit au millionieme avant de
 * comparer, donc elle absorbe exactement cette erreur-la. Le chemin
 * flottant marcherait, aujourd'hui.
 *
 * Il marcherait PAR ACCIDENT. L'exactitude ne viendrait pas de ce calcul
 * mais d'un arrondi fait ailleurs, par une fonction qui n'a pas ete ecrite
 * pour nous rattraper et qui peut devenir plus stricte. Le montant lu part
 * aussi dans le message du changeur et dans le calcul du prorata.
 *
 * On ne construit pas une verification d'argent sur « une autre fonction
 * annule mon erreur ». Les entiers n'ont pas d'erreur a annuler.
 *
 * ABSENT AVANT, PRESENT APRES = le compte vient d'etre cree par ce
 * versement meme. C'est le cas normal du tout premier USDT recu, et le
 * solde d'avant vaut alors zero.
 */
function recuSurCompteSolana(tx, compte, mint, decimales) {
  const cles = tx?.transaction?.message?.accountKeys
  if (!Array.isArray(cles)) return null
  const rang = cles.findIndex(
    (k) => (typeof k === 'string' ? k : String(k?.pubkey ?? '')) === compte
  )
  if (rang < 0) return null

  const entree = (liste) =>
    (Array.isArray(liste) ? liste : []).find(
      (b) => Number(b?.accountIndex) === rang && String(b?.mint ?? '') === mint
    )

  const apres = entree(tx?.meta?.postTokenBalances)
  if (!apres) return null
  // LES DECIMALES VIENNENT DE LA CHAINE, et doivent etre les notres.
  if (Number(apres?.uiTokenAmount?.decimals) !== decimales) return null
  const brutApres = String(apres?.uiTokenAmount?.amount ?? '')
  if (!/^\d+$/.test(brutApres)) return null

  const avant = entree(tx?.meta?.preTokenBalances)
  let brutAvant = '0'
  if (avant) {
    if (Number(avant?.uiTokenAmount?.decimals) !== decimales) return null
    brutAvant = String(avant?.uiTokenAmount?.amount ?? '')
    if (!/^\d+$/.test(brutAvant)) return null
  }

  const gain = BigInt(brutApres) - BigInt(brutAvant)
  if (gain <= 0n) return null
  return depuisUnites(gain.toString(), decimales)
}

/**
 * Qui a signe la transaction — pour la ligne « de » du message.
 *
 * Le premier compte d'un message Solana est toujours le signataire et le
 * payeur des frais. Sur un transfert ordinaire, c'est l'expediteur.
 */
function expediteurSolana(tx) {
  const k = tx?.transaction?.message?.accountKeys?.[0]
  return String(typeof k === 'string' ? k : k?.pubkey ?? '').trim()
}

/**
 * Un appel JSON-RPC a Solana, sur le premier noeud qui repond.
 *
 * MEME FORME QUE `appelEvm`, et pour la meme raison : un noeud public
 * tousse, un autre repond. L'erreur du dernier essaye est relancee telle
 * quelle — elle finira dans le message du changeur, qui saura que la
 * verification n'a pas eu lieu plutot que de lire « introuvable ».
 */
async function appelSolana(methode, params, noeuds) {
  let derniere = null
  for (const hote of noeuds) {
    try {
      const r = await fetchBorne(
        hote,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': AGENT },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: methode, params }),
        },
        7000
      )
      if (!r.ok) {
        derniere = new Error(`solana ${new URL(hote).hostname} HTTP ${r.status}`)
        continue
      }
      const o = await r.json()
      if (o?.error) {
        derniere = new Error(String(o.error?.message ?? 'erreur rpc').slice(0, 60))
        continue
      }
      return o?.result ?? null
    } catch (e) {
      derniere = e
    }
  }
  throw derniere ?? new Error('aucun noeud solana joignable')
}

async function verifierEvm(cfg, critere) {
  if (critere.txid) {
    const tx = await appelEvm(cfg.reseau, 'eth_getTransactionByHash', [critere.txid], critere.noeuds)
    if (!tx) return null
    const recu = await appelEvm(cfg.reseau, 'eth_getTransactionReceipt', [critere.txid], critere.noeuds)
    if (!recu) return null
    const trouve = cfg.natif
      ? choisirNatifEvm(tx, recu, {
          adresse: critere.adresse,
          montant: critere.montant,
          decimales: cfg.decimales,
        })
      : choisirJournalErc20(recu, {
          adresse: critere.adresse,
          contrat: cfg.contrat,
          montant: critere.montant,
          decimales: cfg.decimales,
        })
    if (!trouve) return null
    return { txid: String(critere.txid).toLowerCase(), montant: trouve.montant, de: trouve.de }
  }

  if (cfg.natif) {
    // Sans txid et sans journal, il n'y a rien à interroger. On le dit,
    // plutôt que de rendre « absent » — ce qui refuserait une vente
    // honnête en laissant croire qu'on a cherché.
    throw new Error('natif sans txid')
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  ETHERSCAN D'ABORD, QUAND LA CLÉ EST RÉGLÉE
  ═══════════════════════════════════════════════════════════════════════

  C'est devenu le chemin NORMAL, et `eth_getLogs` en dessous n'est plus
  qu'un reste. La mesure est sans appel : les sept nœuds publics refusent
  `eth_getLogs` sur UN SEUL bloc depuis un Worker. Le code qui suit ne
  trouvera donc rien en production tant que ces nœuds restent les mêmes.

  On le garde quand même, pour deux raisons. Il ne coûte rien quand la clé
  est réglée — il n'est jamais atteint. Et il reste le seul chemin si
  Etherscan tombe ou change ses conditions : une source unique pour toute
  la vérification des ventes serait un point de rupture unique.
  ═══════════════════════════════════════════════════════════════════════
  */
  if (critere.cleEtherscan && CHAINE_ETHERSCAN[cfg.reseau]) {
    /*
    ═════════════════════════════════════════════════════════════════════
    UN REFUS D'ABONNEMENT N'EST PAS UNE PANNE : ON PASSE AU SUIVANT
    ═════════════════════════════════════════════════════════════════════

    MESURÉ sur BNB avec une clé valide :

        Free API access is not supported for this chain.
        Please upgrade your api plan for full chain support.

    Le palier gratuit d'Etherscan V2 ne couvre qu'Ethereum. La clé est
    bonne, l'hôte répond, et cette chaîne-là nous est simplement fermée.

    Rendre ça comme une erreur ferait répondre `indisponible` alors qu'un
    autre chemin existe juste en dessous. Et ce serait un défaut
    PERMANENT : il ne s'arrangerait jamais tout seul, contrairement à un
    nœud qui tousse.

    On distingue donc deux refus :

    — « cette chaîne n'est pas dans ton offre » ⇒ on continue vers
      `eth_getLogs`, qui marchera si un nœud nominatif est réglé ;
    — tout le reste (clé invalide, hôte muet) ⇒ on lève, parce que là il
      n'y a rien à tenter de plus et que le motif doit remonter.

    La même clé reste utile : sur `eth` (chainid=1) le gratuit passe, et
    c'est le même code qui s'en sert.
    ═════════════════════════════════════════════════════════════════════
    */
    let liste = null
    try {
      liste = await listerEtherscan(cfg, critere.adresse, critere.cleEtherscan)
    } catch (e) {
      if (!chaineHorsOffre(e?.message)) throw e
      liste = null
    }
    if (liste) {
      return choisirTransfertEtherscan(liste, {
        adresse: critere.adresse,
        contrat: cfg.contrat,
        decimales: cfg.decimales,
        montant: critere.montant,
        maintenant: critere.maintenant,
        fenetre: critere.fenetre,
        apres: critere.apres,
        exact: critere.exact,
      })
    }
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  DEUXIÈME SOURCE : LES TRANSFERTS ENRICHIS D'UN NŒUD ALCHEMY
  ═══════════════════════════════════════════════════════════════════════

  C'est le chemin qui marche sur BNB aujourd'hui. Il vient APRÈS
  Etherscan parce qu'Etherscan ne coûte rien quand il répond — mais sur
  BNB il ne répond pas, et c'est donc ici qu'on arrive.

  On n'essaie que sur un nœud qui sert cette méthode : l'envoyer à un
  nœud public ferait perdre un aller-retour pour une erreur certaine.
  ═══════════════════════════════════════════════════════════════════════
  */
  const noeudEnrichi = (critere.noeuds || []).find(estAlchemy)
  if (noeudEnrichi) {
    const liste = await listerAlchemy(noeudEnrichi, cfg, critere.adresse)
    return choisirTransfertAlchemy(liste, {
      adresse: critere.adresse,
      contrat: cfg.contrat,
      decimales: cfg.decimales,
      montant: critere.montant,
      maintenant: critere.maintenant,
      fenetre: critere.fenetre,
      apres: critere.apres,
      exact: critere.exact,
    })
  }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LE CHEMIN DE SECOURS : `eth_getLogs`, DÉCOUPÉ
  ═══════════════════════════════════════════════════════════════════════

  Il est écrit pour les nœuds qui plafonnent la PLAGE — ce que je croyais
  être notre cas. La mesure a montré autre chose : ils refusent la méthode
  entière, pas une plage trop large. Le découpage ci-dessous ne sauve donc
  rien sur les nœuds publics d'aujourd'hui.

  Il garde sa valeur pour un nœud privé ou payant, où la limite de plage
  est réelle et où découper est exactement ce qu'il faut faire.

  ─── LE TEMPS DE BLOC EST SOUS-ESTIMÉ, ET C'EST VOULU ────────────────

  BNB Chain est passée de 3 s à 1,5 s puis à 0,75 s en deux ans. Prendre
  une valeur trop GRANDE ferait calculer trop peu de blocs, donc rater des
  versements. On prend donc une valeur basse : on interroge quelques blocs
  de trop, ce qui ne coûte rien, plutôt que pas assez, ce qui coûte un
  versement introuvable.
  ═══════════════════════════════════════════════════════════════════════
  */
  const hauteur = await appelEvm(cfg.reseau, 'eth_blockNumber', [], critere.noeuds)
  const dernier = Number(BigInt(entierDepuisHex(hauteur)))
  if (!Number.isFinite(dernier) || dernier <= 0) throw new Error('hauteur illisible')

  const msParBloc = MS_PAR_BLOC[cfg.reseau] || 1000
  // Depuis la naissance de la demande, plus cinq minutes de marge. Sans
  // naissance connue, le quart d'heure écoulé : au-delà, il faut un txid.
  const age = critere.apres > 0
    ? critere.maintenant - critere.apres + 5 * 60_000
    : 15 * 60_000
  const blocs = Math.min(
    Math.ceil(age / msParBloc),
    Math.ceil(PLAGE_EVM_MAX_MS / msParBloc)
  )

  const journaux = []
  let haut = dernier
  const bas = Math.max(0, dernier - blocs)
  /*
  DU PLUS RÉCENT AU PLUS ANCIEN, et on s'arrête dès qu'on a trouvé.

  Un versement qu'on attend vient d'arriver : il est dans la première
  tranche neuf fois sur dix. Commencer par les blocs anciens ferait payer
  à tout le monde le coût du cas rare.
  */
  /*
  UN PLAFOND D'APPELS, PARCE QUE LA TRANCHE PEUT ÊTRE MINUSCULE.

  Mesuré : le palier gratuit d'Alchemy limite `eth_getLogs` à DIX blocs.
  Couvrir vingt minutes à dix blocs ferait cent soixante-dix allers-
  retours pour une seule vérification — le Worker y passerait son temps,
  le quota y passerait tout court, et le client attendrait pour rien.

  On s'arrête donc à vingt appels et on rend ce qu'on a. Mieux vaut
  chercher sur une fenêtre plus courte que ne jamais répondre : le txid
  reste disponible pour les cas que ça ne couvre pas, et il ne connaît
  aucune limite de plage.
  */
  const MAX_APPELS_LOGS = 20
  let appels = 0
  while (haut > bas && journaux.length === 0 && appels < MAX_APPELS_LOGS) {
    appels += 1
    const debut = Math.max(bas, haut - (critere.tranche || TRANCHE_EVM))
    const tranche = await appelEvm(cfg.reseau, 'eth_getLogs', [
      {
        address: cfg.contrat,
        topics: [TOPIC_TRANSFER, null, topicDepuisAdresse(critere.adresse)],
        fromBlock: '0x' + debut.toString(16),
        toBlock: '0x' + haut.toString(16),
      },
    ], critere.noeuds)
    if (!Array.isArray(tranche)) throw new Error('journaux illisibles')
    journaux.push(...tranche)
    haut = debut - 1
  }

  // Du plus récent au plus ancien : entre deux versements du même montant,
  // c'est le dernier qui correspond à la demande qu'on dépose maintenant.
  for (const j of journaux.slice().reverse()) {
    const trouve = choisirJournalErc20(
      { status: '0x1', logs: [j] },
      {
        adresse: critere.adresse,
        contrat: cfg.contrat,
        montant: critere.montant,
        decimales: cfg.decimales,
      }
    )
    if (trouve) {
      return {
        txid: String(j?.transactionHash ?? '').toLowerCase(),
        montant: trouve.montant,
        de: trouve.de,
      }
    }
  }
  return null
}

/** Vérifie un versement Bitcoin vers l'adresse du changeur. */
async function verifierBtc(cfg, critere) {
  const base = critere.txid
    ? `${BLOCKSTREAM}/tx/${encodeURIComponent(critere.txid)}`
    : `${BLOCKSTREAM}/address/${encodeURIComponent(critere.adresse)}/txs`
  const r = await fetchBorne(base, { headers: { 'user-agent': AGENT } }, 7000)
  // 404 sur un txid, c'est une RÉPONSE : cette transaction n'existe pas.
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`blockstream HTTP ${r.status}`)
  const o = await r.json()
  const liste = Array.isArray(o) ? o : [o]
  for (const tx of liste) {
    const quand = Number(tx?.status?.block_time) * 1000
    // Une transaction non confirmée n'a pas d'heure de bloc. On l'accepte
    // ici — `confirme: false` remonte au changeur, qui voit « 0
    // confirmation » et décide. La refuser ferait attendre dix minutes à
    // quelqu'un dont le versement est déjà public et visible.
    const fenetre = critere.fenetre || FENETRE_VENTE_MS
    if (Number.isFinite(quand) && quand > 0 && critere.maintenant - quand > fenetre) {
      continue
    }
    const trouve = choisirSortieBtc(tx, {
      adresse: critere.adresse,
      montant: critere.montant,
      decimales: cfg.decimales,
    })
    if (trouve) {
      return {
        txid: String(tx?.txid ?? critere.txid ?? '').toLowerCase(),
        montant: trouve.montant,
        confirme: trouve.confirme,
      }
    }
  }
  return null
}

/*
───────────────────────────────────────────────────────────────────────────
UN TRANSFERT NE PEUT SERVIR QU'UNE FOIS
───────────────────────────────────────────────────────────────────────────

Sans ça, la vérification se retourne : un VRAI versement de 8 USDT, fait
hier, justifierait dix demandes aujourd'hui. Chacune serait « vérifiée »,
et chacune le serait honnêtement — c'est le même transfert dix fois.

On marque donc le txid dès qu'il a servi. La fenêtre de trois heures
limitait déjà les dégâts ; ceci les ferme.

CE CACHE EST PAR CENTRE DE DONNÉES, et c'est sa limite — un Worker est
servi depuis le point le plus proche de l'appelant, et un attaquant qui
change de pays trouve un cache vierge. Le txid est donc AUSSI écrit dans
le message Telegram : le changeur qui voit deux fois le même hash le
reconnaît, et la fenêtre de trois heures borne ce qu'il faut regarder.

Un stockage durable (KV, D1) fermerait complètement le cas. C'est le
prochain pas, et il demande un réglage de plus côté Cloudflare — noté ici
pour ne pas croire le problème résolu.
───────────────────────────────────────────────────────────────────────────
*/
/*
───────────────────────────────────────────────────────────────────────────
TROIS PRIMITIVES DE MÉMOIRE, ET CE QU'ELLES VALENT
───────────────────────────────────────────────────────────────────────────

`caches.default` est une mémoire PAR CENTRE DE DONNÉES, et évictable. Un
Worker est servi depuis le point le plus proche de l'appelant : ce qu'on y
écrit à Ouagadougou n'existe pas à Paris, et peut disparaître à tout
moment.

Ça rend ces primitives adaptées à ce qui se joue sur des MINUTES — un
renvoi après coupure réseau, une rafale de demandes — et inadaptées à ce
qui s'accumule sur des SEMAINES, comme une réputation.

ON NE CONFOND DONC PAS LES DEUX. Les marquages de référence et de txid, la
limite de débit : minutes ou heures, le cache suffit. Un plafond
progressif qui récompenserait dix opérations honnêtes : non, et il n'est
pas écrit ici pour cette raison. Voir `plafondApplicable`.

CHAQUE PRIMITIVE ÉCHOUE DANS LE SENS SÛR. Cache muet → `dejaVu` rend faux
(on laisse passer plutôt que de bloquer quelqu'un d'honnête) et `compteur`
rend zéro. Les protections se relâchent, elles ne se retournent pas contre
l'utilisateur.
───────────────────────────────────────────────────────────────────────────
*/

/** Vrai si cette marque a déjà été posée. */
/*
═══════════════════════════════════════════════════════════════════════════
LA MÉMOIRE DU RELAIS : KV D'ABORD, LE CACHE EN SECOURS
═══════════════════════════════════════════════════════════════════════════

Tout ce que ce relais doit se rappeler passait par `caches.default`. Ça
paraissait raisonnable — c'est fourni, c'est gratuit, ça marche. Ça ne
marchait pas, et le défaut était invisible.

DIAGNOSTIQUÉ SUR UNE VRAIE VENTE : `/change/consigne` avait écrit la
naissance d'une demande, et `/change/verifier` ne la retrouvait pas.
L'antériorité s'est donc désactivée en silence.

Trois propriétés du cache que je n'avais pas prises au sérieux :

  — il est PAR CENTRE DE DONNÉES, pas global ;
  — il est ÉVINÇABLE à tout moment, sans préavis ni erreur ;
  — il échoue EN SILENCE, et le `catch` vide avalait tout.

CE QUE ÇA COÛTAIT, et ce n'est pas l'antériorité le plus grave :

  — l'antériorité : la barrière qui empêche de déposer une demande APRÈS
    avoir vu passer le versement d'un autre ;
  — `deja_servi` : la garantie qu'un transfert ne paie QU'UNE FOIS. Un
    simple défaut de cache suffisait à faire payer deux demandes avec un
    seul versement ;
  — la mémoire des paiements Orange Money, et la limite de débit.

─── CE QUE KV RÈGLE, ET CE QU'IL NE RÈGLE PAS ───────────────────────────

Il règle la durabilité et la portée : ce qui est écrit est écrit, partout,
et ne disparaît qu'à l'expiration qu'on fixe. C'est l'essentiel.

IL NE REND PAS LES ÉCRITURES ATOMIQUES. KV est à cohérence éventuelle :
deux requêtes vraiment simultanées peuvent lire la même valeur avant que
l'une n'écrive. Pour `deja_servi`, ça laisse une fenêtre de quelques
secondes où un transfert pourrait payer deux fois. Fermer cette fenêtre
demande un Durable Object — un autre modèle de déploiement, et une autre
facture. Je le note plutôt que de laisser croire que c'est clos.

─── LE SECOURS N'EST PAS UNE POLITESSE ──────────────────────────────────

Sans liaison KV, on retombe sur le cache. C'est ce qui permet de déployer
ce code AVANT de créer l'espace de noms sans rien casser — et c'est aussi
ce qui ferait repasser le relais en mode dégradé si la liaison était
supprimée par mégarde. `/diag` dit laquelle des deux est en service, pour
que « dégradé » ne soit jamais une surprise.
═══════════════════════════════════════════════════════════════════════════
*/

/*
LA LIAISON EST POSÉE AU DÉBUT DE CHAQUE REQUÊTE.

Elle pourrait être passée en paramètre, et ce serait plus propre. Mais ces
fonctions sont appelées depuis dix-neuf endroits situés au fond de la
vérification, et faire descendre `env` jusque-là ferait voyager TOUS les
secrets du Worker — jeton Telegram compris — dans des fonctions qui n'ont
besoin que d'un espace de clés.

Un module reste chargé entre les requêtes d'un même isolat, et la liaison
est la même pour toutes. La reposer à chaque requête ne coûte rien et
garantit qu'elle n'est jamais lue avant d'avoir été écrite.
*/
let MEMOIRE = null

function poserMemoire(env) {
  MEMOIRE = env?.MEMOIRE ?? null
}

/** La clé, identique quel que soit le magasin. */
function cleMemoire(espace, valeur) {
  return `${espace}:${encodeURIComponent(String(valeur))}`
}

/** Lit une valeur brute, ou null. */
async function lireBrut(espace, valeur) {
  if (MEMOIRE) {
    try {
      return await MEMOIRE.get(cleMemoire(espace, valeur))
    } catch (_) {
      /* KV indisponible : on tente le cache plutôt que d'oublier. */
    }
  }
  try {
    const r = await caches.default.match(
      new Request(`https://relais.vaultex/${espace}/${encodeURIComponent(valeur)}`)
    )
    return r ? await r.text() : null
  } catch (_) {
    return null
  }
}

/** Écrit une valeur brute, pour [secondes]. */
async function ecrireBrut(espace, valeur, contenu, secondes) {
  /*
  SOIXANTE SECONDES AU MOINS : KV refuse une expiration plus courte, et
  une écriture refusée serait un oubli de plus — exactement ce qu'on
  corrige ici.
  */
  const ttl = Math.max(60, Math.floor(Number(secondes) || 0))
  if (MEMOIRE) {
    try {
      await MEMOIRE.put(cleMemoire(espace, valeur), String(contenu), { expirationTtl: ttl })
      return
    } catch (_) {
      /* On retombe sur le cache : mieux vaut une mémoire fragile que rien. */
    }
  }
  try {
    await caches.default.put(
      new Request(`https://relais.vaultex/${espace}/${encodeURIComponent(valeur)}`),
      new Response(String(contenu), { headers: { 'cache-control': `max-age=${ttl}` } })
    )
  } catch (_) { /* sans effet sur l'ordre en cours */ }
}

async function dejaVu(espace, valeur) {
  const brut = await lireBrut(espace, valeur)
  return brut !== null
}

/** Pose une marque, pour [secondes]. */
async function marquer(espace, valeur, secondes) {
  await ecrireBrut(espace, valeur, '1', secondes)
}

/** Lit un compteur. */
async function compteur(espace, valeur) {
  const brut = await lireBrut(espace, valeur)
  if (brut === null) return 0
  const n = Number(brut)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

/**
 * Incrémente un compteur.
 *
 * LIRE PUIS ÉCRIRE N'EST PAS ATOMIQUE : deux demandes simultanées peuvent
 * lire la même valeur et l'écrire une fois. Pour une limite de débit
 * destinée à empêcher d'inonder un canal Telegram, perdre un coup sur
 * deux dans une rafale ne change rien — la rafale reste bornée. Un
 * décompte exact demanderait un Durable Object, c'est-à-dire un autre
 * modèle de déploiement pour un gain nul ici.
 */
async function incrementer(espace, valeur, secondes) {
  const n = (await compteur(espace, valeur)) + 1
  await ecrireBrut(espace, valeur, String(n), secondes)
  return n
}

/** Dix ans. Voir `compterOrdre` : ces marques-ci sont l'histoire du service. */
const GARDE_COMPTEURS = 10 * 365 * 86400

/**
 * Compte une demande aboutie : son sens, sa monnaie, et son volume.
 *
 * LE VOLUME EST EN FRANCS DANS LES DEUX SENS, et c'est voulu : un achat
 * de 20 000 FCFA et une vente qui en rend 20 000 pèsent pareil dans
 * l'activité du changeur. Compter l'un en francs et l'autre en USDT
 * donnerait deux chiffres qu'on ne peut pas additionner.
 *
 * `montantFcfa` arrive formaté pour l'affichage — « 20 000 » avec son
 * espace. `nombreFrancais` le relit, et rend zéro sur ce qu'il ne
 * comprend pas : un volume faux vaut moins qu'un volume absent.
 */
async function compterOrdre(ordre) {
  const achat = ordre.sens === 'achat'
  await incrementer('stat', achat ? 'achats' : 'ventes', GARDE_COMPTEURS)

  const monnaie = String(ordre.monnaie ?? '').toUpperCase().slice(0, 12)
  if (monnaie) {
    await incrementer('stat', `${achat ? 'a' : 'v'}-${monnaie}`, GARDE_COMPTEURS)
  }

  const fcfa = Math.round(nombreFrancais(ordre.montantFcfa))
  if (fcfa > 0) {
    const cle = achat ? 'volumeAchat' : 'volumeVente'
    const avant = await compteur('stat', cle)
    await ecrireBrut('stat', cle, String(avant + fcfa), GARDE_COMPTEURS)
  }
}


/**
 * Les chiffres du service, tels qu'on les lit.
 *
 * ON NE REND QUE CE QUI EXISTE. Un compteur jamais touché vaut zéro, et
 * `compteur` le rend déjà ainsi — pas de null à interpréter côté lecteur.
 *
 * LES MONNAIES SE DÉDUISENT DE CHANGE_MONNAIES plutôt que d'une liste
 * écrite ici : le jour où une chaîne s'ouvre ou se ferme, le tableau suit
 * sans qu'on y pense. Une monnaie retirée garde son compteur, et c'est
 * normal — l'histoire ne s'efface pas parce qu'on cesse de la proposer.
 */
async function lireCompteurs(env) {
  const achats = await compteur('stat', 'achats')
  const ventes = await compteur('stat', 'ventes')
  const volumeAchat = await compteur('stat', 'volumeAchat')
  const volumeVente = await compteur('stat', 'volumeVente')

  const monnaies = String(env?.CHANGE_MONNAIES ?? '')
    .split(',').map((m) => m.trim().toUpperCase()).filter(Boolean)
  const parMonnaie = {}
  for (const m of monnaies) {
    parMonnaie[m] = {
      achats: await compteur('stat', `a-${m}`),
      ventes: await compteur('stat', `v-${m}`),
    }
  }

  return {
    achats,
    ventes,
    operations: achats + ventes,
    volumeAchatFcfa: volumeAchat,
    volumeVenteFcfa: volumeVente,
    volumeTotalFcfa: volumeAchat + volumeVente,
    parMonnaie,
  }
}

async function txidDejaServi(txid) {
  return await dejaVu('txid', txid)
}

async function marquerTxidServi(txid) {
  await marquer('txid', txid, 86400)
}

/**
 * Un numéro ramené à sa forme comparable : ses huit derniers chiffres.
 *
 * ON NE PEUT PAS COMPARER DES NUMÉROS TELS QUE LES GENS LES ÉCRIVENT.
 * « 70 12 34 56 », « 70123456 » et « +226 70 12 34 56 » sont le même
 * abonné ; comparés à l'identique, ils seraient trois personnes — et une
 * liste noire, comme une limite de débit, se contournerait en ajoutant
 * une espace.
 *
 * Huit chiffres parce que c'est la longueur d'un numéro au Burkina Faso,
 * et qu'on écarte ainsi l'indicatif 226 qui est parfois là, parfois pas.
 */
function numeroComparable(brut) {
  const chiffres = String(brut ?? '').replace(/\D/g, '')
  return chiffres.length >= 8 ? chiffres.slice(-8) : chiffres
}

/**
 * Vérifie une vente sur la chaîne.
 *
 * @returns { etat, txid, montant, quand, confirme, raison, explorateur }
 *   etat ∈ confirme | absent | deja_servi | indisponible | inconnue
 */
async function verifierVente(options) {
  const monnaie = String(options?.monnaie ?? '').trim().toUpperCase()
  /*
  ═══════════════════════════════════════════════════════════════════════
  ON LIT « 6,894 » COMME « 6.894 »
  ═══════════════════════════════════════════════════════════════════════

  C'était `Number(options?.montant)`. MESURÉ en production, sur un vrai
  écran de paiement : « Vérification automatique impossible — montant
  illisible ». L'application envoyait une virgule française, et
  `Number('6,894')` vaut NaN.

  La faute venait de l'application, et elle y est corrigée. Mais la
  tolérance appartient ici : `/change/consigne` acceptait déjà les deux
  écritures, et c'est cette asymétrie — deux points d'entrée voisins qui
  ne lisent pas les nombres pareil — qui a rendu le défaut invisible. La
  consigne réussissait, la vérification échouait, sur la même valeur.

  Un relais lit ce qu'on lui envoie. Imposer une forme à des téléphones
  déjà installés, qu'on ne met pas à jour d'un claquement de doigts,
  casserait les ventes de tous ceux qui n'ont pas encore la correction.
  ═══════════════════════════════════════════════════════════════════════
  */
  const montant = nombreFrancais(options?.montant)
  const txidBrut = String(options?.txid ?? '').trim()
  const env = options?.env

  const cfg = CHAINES_VENTE[monnaie]
  if (!cfg) return { etat: 'inconnue', raison: `${monnaie} n'est pas verifiable ici` }

  /*
  ═══════════════════════════════════════════════════════════════════════
  UN IDENTIFIANT MAL FORMÉ NE DOIT PAS ATTEINDRE LA CHAÎNE
  ═══════════════════════════════════════════════════════════════════════

  MESURÉ en production, dans un vrai message au changeur :

      eth_getTransactionByHash : invalid argument 0:
      hex string has length 40, want 64

  Quarante caractères, c'est une ADRESSE. Soixante-quatre, c'est une
  transaction. Quelqu'un a collé l'adresse du changeur dans le champ
  prévu pour le hash — ce qui se comprend : les deux commencent par
  « 0x » et se ressemblent.

  ─── LE COÛT N'EST PAS CELUI QU'ON CROIT ────────────────────────────

  Le nœud a refusé l'appel, et toute la vérification a répondu
  `indisponible`. Or le versement était peut-être là, trouvable par son
  montant marqué : ce champ FACULTATIF a donc empêché le chemin
  obligatoire de s'exécuter. Un raccourci optionnel qui casse la route
  principale est pire que l'absence de raccourci.

  ─── ON L'IGNORE, ET ON LE DIT ──────────────────────────────────────

  Refuser la demande punirait quelqu'un pour un champ dont il pouvait se
  passer. L'ignorer en silence laisserait croire qu'il a servi. On
  l'écarte donc, on cherche par le montant marqué — qui prouve autant —
  et le changeur lit dans son message que l'identifiant fourni n'en
  était pas un.

  La forme est vérifiée PAR CHAÎNE : un hash EVM porte « 0x » et sa
  longueur n'est pas celle d'un hash TRON. Accepter l'un pour l'autre
  rendrait la même erreur une ligne plus loin.
  ═══════════════════════════════════════════════════════════════════════
  */
  const txid = txidValide(txidBrut, cfg.chaine) ? txidBrut : ''
  const txidRejete = txidBrut.length > 0 && txid.length === 0
  if (!(montant > 0)) return { etat: 'indisponible', raison: 'montant illisible' }

  /*
  ═══════════════════════════════════════════════════════════════════════
  LE MONTANT CHERCHÉ EST CALCULÉ ICI, PAS REÇU
  ═══════════════════════════════════════════════════════════════════════

  Quand le marquage est en service et qu'une référence est fournie, le
  relais dérive lui-même le montant exact. Celui que l'appelant a envoyé
  ne sert plus que de socle — partie entière et deux décimales.

  Sans ça, le marquage ne protégerait de rien : il suffirait d'annoncer
  directement le montant qu'on convoite.
  ═══════════════════════════════════════════════════════════════════════
  */
  const reference = String(options?.reference ?? '').trim()
  const marque = marquageActif(env) && reference.length > 0
  const cherche = marque ? await montantMarque(montant, reference, env) : montant

  // L'instant où la demande est née, pour exiger un versement postérieur.
  const naissance = marque ? Number((await lireValeur('demande', reference))?.ne) || 0 : 0

  /*
  L'ADRESSE VIENT DU WORKER, JAMAIS DE LA REQUÊTE.

  Si l'appelant pouvait dire quelle adresse surveiller, il donnerait la
  sienne, s'enverrait huit USDT à lui-même, et tout serait « vérifié ».
  */
  const adresse = adressesChangeur(env)[monnaie]
  if (!adresse) {
    return { etat: 'indisponible', raison: `aucune adresse reglee pour ${monnaie}` }
  }

  const critere = {
    adresse,
    montant: cherche,
    txid,
    exact: marque,
    /*
    LE VERSEMENT DOIT ÊTRE POSTÉRIEUR À LA DEMANDE.

    Deuxième barrière, et elle complète la première : le marquage empêche
    de deviner le montant, celle-ci empêche de déposer une demande APRÈS
    avoir vu passer un versement.

    Prises ensemble, elles obligent un attaquant à ouvrir sa demande avant
    le versement qu'il convoite, ET à tomber sur le bon marquage parmi dix
    mille. Prises séparément, chacune se contourne.

    Zéro quand on ne sait pas : la mémoire est évictable, et refuser un
    versement parce qu'on a oublié quand la demande est née punirait
    l'honnête.
    */
    apres: naissance,
    fenetre: fenetreVente(env),
    maintenant: Date.now(),
    cleTron: env?.TRONGRID_KEY ? String(env.TRONGRID_KEY) : '',
    /*
    SANS CETTE CLÉ, LES VENTES BNB ET ETH NE SE VÉRIFIENT PAS.

    Ce n'est pas une option de confort comme `TRONGRID_KEY`, qui ne relève
    qu'un quota. Mesuré depuis le Worker : les sept nœuds BSC publics
    refusent `eth_getLogs` sur un seul bloc. Non réglée, une vente BNB
    répondra `indisponible` — ce qui est au moins honnête, mais ne vend rien.
    */
    cleEtherscan: env?.CHANGE_CLE_ETHERSCAN ? String(env.CHANGE_CLE_ETHERSCAN) : '',
    // La liste des nœuds, calculée UNE FOIS ici : un nœud nominatif
    // devant, les publics derrière en secours.
    noeuds: noeudsEvm(cfg.reseau || '', env),
    // Les noeuds Solana, calcules ici comme ceux des EVM : un noeud
    // nominatif devant, les publics derriere. Voir `noeudsSolana`.
    noeudsSolana: noeudsSolana(env),
    /*
    LA TRANCHE EST RÉGLABLE, parce que sa bonne valeur est MESURÉE et
    change avec le fournisseur. Alchemy gratuit : 10. Un nœud payant :
    des milliers. L'écrire en dur obligerait à redéployer le code pour
    un chiffre que `/diag/plages` imprime déjà.
    */
    tranche: Math.max(1, Number(env?.CHANGE_TRANCHE_EVM) || TRANCHE_EVM),
  }

  let trouve = null
  try {
    if (cfg.chaine === 'tron') trouve = await verifierTron(cfg, critere)
    else if (cfg.chaine === 'evm') trouve = await verifierEvm(cfg, critere)
    else if (cfg.chaine === 'btc') trouve = await verifierBtc(cfg, critere)
    else if (cfg.chaine === 'solana') trouve = await verifierSolana(cfg, critere)
    else return { etat: 'inconnue', raison: `chaine ${cfg.chaine} non traitee` }
  } catch (e) {
    /*
    ON N'A PAS PU REGARDER. C'est différent de « il n'y est pas », et la
    confusion coûterait des ventes honnêtes chaque fois qu'un nœud public
    tousse. La raison est rendue telle quelle : elle finit dans le message
    du changeur, qui saura que la vérification n'a pas eu lieu.
    */
    return {
      etat: 'indisponible',
      raison: String(e?.message ?? 'chaine injoignable').slice(0, 80),
    }
  }

  /*
  L'IDENTIFIANT ÉCARTÉ SE DIT DANS LES DEUX SENS.

  Trouvé ou non, le changeur doit savoir qu'un champ qu'il croit rempli
  n'a pas servi. Le taire sur un succès serait le pire des deux : il
  conclurait que le hash a confirmé le versement, alors que c'est le
  montant marqué qui l'a fait.
  */
  const noteTxid = txidRejete
    ? " (l'identifiant fourni n'est pas un hash de transaction : il a ete ignore, " +
      'la recherche a porte sur le montant marque)'
    : ''

  if (!trouve) {
    return {
      etat: 'absent',
      raison:
        (txid
          ? "ce txid ne correspond a aucun versement attendu"
          : marque
            ? `aucun versement de ${cherche} ${monnaie} depuis l'ouverture ` +
              `de cette demande`
            : `aucun versement correspondant sur les ` +
              `${Math.round(critere.fenetre / 3600000)} dernieres heures`) + noteTxid,
    }
  }

  if (trouve.txid && (await txidDejaServi(trouve.txid))) {
    return { etat: 'deja_servi', txid: trouve.txid, raison: 'ce transfert a deja servi' }
  }

  return {
    etat: 'confirme',
    // Vide quand rien n'a ete ecarte : le message n'affiche alors rien.
    noteTxid,
    txid: trouve.txid || '',
    montant: trouve.montant,
    quand: trouve.quand || 0,
    // Bitcoin seul peut rendre un transfert vu mais pas encore miné.
    confirme: trouve.confirme !== false,
    /*
    ═══════════════════════════════════════════════════════════════════════
    L'EXPÉDITEUR, QUE JE JETAIS
    ═══════════════════════════════════════════════════════════════════════

    Les trois lecteurs de chaîne le lisaient déjà ; `verifierVente` ne le
    rendait pas. C'était un oubli, et il ouvrait un cas précis :

      Alice envoie 8 USDT à l'adresse du changeur, honnêtement, et ne
      dépose pas tout de suite sa demande. Bob dépose une demande pour
      8 USDT avec SON numéro de téléphone. Le relais cherche un versement
      de 8 USDT, trouve celui d'Alice, répond « confirmé ». Bob est payé,
      Alice ne l'est pas.

    Rendre l'expéditeur ne ferme pas ce cas — il le rend VISIBLE. Le
    changeur lit « De : TAlice… » et peut trancher ; et si deux demandes
    citent le même hash, la seconde est déjà refusée par le marquage.

    CE QUI LE FERMERAIT VRAIMENT : faire signer la référence de la demande
    par la clé de l'adresse qui a envoyé, et vérifier la signature ici
    contre ce `de`. Bob ne peut pas signer avec la clé d'Alice. Ça demande
    la vérification secp256k1 dans le Worker, donc une dépendance et un
    déploiement par wrangler — c'est le pas suivant, pas celui-ci.
    ═══════════════════════════════════════════════════════════════════════
    */
    de: trouve.de || '',
    // Rendu pour que l'écran puisse dire « 2,004731 attendus » quand il
    // affiche une recherche en cours ou un échec.
    attendu: cherche,
    marque,
    explorateur: trouve.txid ? `${cfg.explorateur}${trouve.txid}` : '',
  }
}

/**
 * Le montant en francs annoncé est-il cohérent avec le marché ?
 *
 * ═══════════════════════════════════════════════════════════════════════
 * UNE DEUXIÈME SERRURE, SUR UNE AUTRE PORTE
 * ═══════════════════════════════════════════════════════════════════════
 *
 * La vérification on-chain prouve qu'un transfert a eu lieu. Elle ne dit
 * rien du PRIX : un téléphone modifié peut envoyer « 8 USDT reçus, paie
 * 500 000 FCFA ». Le transfert serait vrai et l'ordre absurde.
 *
 * On recalcule donc ici, avec NOTRE cours et NOTRE marge. On ne remplace
 * pas le chiffre annoncé — celui qui a été montré à l'utilisateur est
 * celui qui engage, et un cours qui bouge entre l'affichage et le paiement
 * ne doit pas lui coûter. On SIGNALE l'écart quand il dépasse ce qu'un
 * marché explique.
 *
 * TROIS POUR CENT. L'USDT est stable et le franc est arrimé à l'euro :
 * sur dix minutes, seul l'euro-dollar bouge, de bien moins que ça. Un
 * écart au-delà n'est pas un marché qui a bougé.
 * ═══════════════════════════════════════════════════════════════════════
 */
async function coherenceFcfa(monnaie, montantCrypto, fcfaAnnonce, env) {
  const m = Number(montantCrypto)
  const annonce = Number(fcfaAnnonce)
  if (!(m > 0) || !(annonce > 0)) return { etat: 'indisponible' }

  const prixUsd = await prixUsdDeMonnaie(monnaie)
  const eurUsd = await tauxEuroDollar()
  if (!(prixUsd > 0) || !(eurUsd > 0)) return { etat: 'indisponible' }

  const tauxXof = XOF_PAR_EURO / eurUsd
  /*
  LA MÊME MARGE QUE CELLE PUBLIÉE, ET C'EST OBLIGATOIRE.

  Cette fonction vérifie que les francs annoncés par l'application
  correspondent au montant crypto. L'application les a calculés avec la
  marge que `/change/parametres` lui a donnée — celle de `margeAjustee`,
  pas `CHANGE_MARGE` brute.

  Lire `margeParDollar` ici rejetterait donc un ordre PARFAITEMENT
  légitime dès que le plancher ou le pourcentage joue, avec l'état
  « ecart ». Le défaut n'aurait eu aucune trace : les deux nombres sont
  justes, c'est la comparaison qui porterait sur deux réglages différents.
  */
  const margeFcfa = margeAjustee(env, tauxXof).marge
  // Même formule que TauxFcfa.prix cote application, y compris l'arrondi
  // au franc du prix unitaire : c'est ce qui rend les deux comparables.
  const unitaire = Math.round(prixUsd * tauxXof - margeFcfa * prixUsd)
  const attendu = m * unitaire
  if (!(attendu > 0)) return { etat: 'indisponible' }

  const ecart = Math.abs(annonce - attendu) / attendu
  return {
    etat: ecart <= 0.03 ? 'coherent' : 'ecart',
    attendu: Math.round(attendu),
    ecartPourcent: Math.round(ecart * 1000) / 10,
  }
}

/**
 * Le cours en dollars d'une monnaie, chez Binance.
 *
 * L'USDT vaut un dollar par définition, et la paire USDTUSDT n'existe pas
 * — demandée telle quelle, elle fait rejeter l'appel entier. C'est le même
 * piège que dans depuisBinance, et pour la même raison.
 */
async function prixUsdDeMonnaie(monnaie) {
  const base = String(monnaie ?? '').trim().toUpperCase().split('-')[0]
  if (!base) return 0
  if (base === 'USDT' || base === 'USDC') return 1
  for (const hote of HOTES_BINANCE) {
    try {
      const r = await fetchBorne(
        `${hote}/api/v3/ticker/price?symbol=${encodeURIComponent(base + 'USDT')}`,
        { headers: { 'user-agent': AGENT, accept: 'application/json' } },
        6000
      )
      if (!r.ok) continue
      const o = await r.json()
      const v = parseFloat(o?.price)
      if (Number.isFinite(v) && v > 0) return v
    } catch (_) { /* hote suivant */ }
  }
  return 0
}

/*
═══════════════════════════════════════════════════════════════════════════
EXPORTS DE TEST
═══════════════════════════════════════════════════════════════════════════

Cloudflare ne lit que `export default` : ces noms-là lui sont invisibles et
ne changent rien au Worker déployé.

Ils existent pour que test-verification.mjs exécute la partie dangereuse —
le tri des transferts — sur de vraies formes de réponses, dont celles qu'un
attaquant enverrait. Ce sont les seules fonctions où une faute ne lève
aucune erreur : elle rend « vérifié » quelque chose qui ne l'est pas.

Le reste du module touche au réseau et ne se teste pas ici. Pour ça, il y a
/diag, qui sonde les nœuds depuis le Worker DÉPLOYÉ — l'endroit où la
mesure compte.
═══════════════════════════════════════════════════════════════════════════
*/
/*
═══════════════════════════════════════════════════════════════════════════
LA POLITIQUE DE CONFIDENTIALITÉ, SERVIE EN HTML
═══════════════════════════════════════════════════════════════════════════

POURQUOI LE RELAIS LA SERT. Google Play exige un lien vers une politique
de confidentialité ACCESSIBLE DEPUIS UN NAVIGATEUR. Celle de VaultEx
existait déjà, mais seulement dans l'APK — `LegalScreen` la lit dans
`app/src/main/assets/confidentialite.md`, et c'est tout l'intérêt : elle
reste lisible hors ligne, avant même d'accepter les conditions.

Il fallait donc la publier quelque part. Le relais est déjà en ligne,
déjà public, déjà à nous : un hébergeur de plus serait une chose de plus
à renouveler, à payer et à oublier.

─── LE TEXTE EST DUPLIQUÉ, ET C'EST SURVEILLÉ ────────────────────────────

Cette constante est une COPIE de `app/src/main/assets/confidentialite.md`.
Deux copies d'un texte juridique qui divergent, c'est pire que pas de page
du tout : l'application promet une chose à ses utilisateurs, la page
publique en promet une autre, et c'est celle qu'on a oubliée qui fera foi
le jour où ça comptera.

`test-garde-fous.mjs` compare donc les deux octet par octet et refuse de
passer si elles different. La duplication est permise ; la divergence ne
l'est pas.

POURQUOI NE PAS LIRE LE FICHIER. Un Worker n'a pas de disque : il ne peut
pas ouvrir `confidentialite.md` au moment de la requête. Le texte doit
être dans le code déployé, ou dans KV — et KV ajouterait une chose à
pousser à chaque modification, donc une occasion de plus d'oublier.
═══════════════════════════════════════════════════════════════════════════
*/
const CONFIDENTIALITE_MD = `# Politique de Confidentialité — VaultEx

**Dernière mise à jour : 2 décembre 2026**

Cette politique explique quelles données VaultEx (« l'Application ») traite, comment et pourquoi. Nous avons conçu VaultEx pour collecter **le strict minimum**.

---

## 1. En résumé

- **Nous ne demandons aucun compte**, aucun nom, aucun e-mail, aucune pièce d'identité.
- **Une seule exception, et vous la choisissez** : si vous échangez de la crypto contre des francs, votre numéro Mobile Money est nécessaire — c'est par lui que l'argent arrive. Voir la section 3.5.
- **Nous n'avons jamais accès** à votre phrase de récupération, à vos clés privées ni à vos fonds.
- **Nous ne vendons aucune donnée** et n'affichons aucune publicité.

## 2. Données qui restent sur votre appareil (jamais transmises)

Les informations suivantes sont stockées **uniquement sur votre téléphone**, sous forme chiffrée, et ne nous sont **jamais** envoyées :

- Votre **phrase de récupération** (12 mots) et vos clés privées, chiffrées via le module de sécurité matériel de l'appareil (Android Keystore).
- Votre **code PIN** (stocké sous forme de empreinte cryptographique, jamais en clair).
- Votre **carnet d'adresses**, l'historique local de vos transactions et vos préférences (langue, devise, alertes).
- La liste de vos jetons personnalisés.

Si vous désinstallez l'Application sans avoir sauvegardé votre phrase de récupération, ces données sont **définitivement perdues** — y compris pour nous.

## 3. Données techniques traitées

### 3.1 Adresses publiques de portefeuille

Pour afficher vos soldes, votre historique et vous notifier des dépôts, l'Application interroge des services d'infrastructure blockchain avec vos **adresses publiques** (jamais vos clés privées) :

- **Blockstream** (Bitcoin), **nœuds RPC publics** (Ethereum, BNB Chain, Solana), **TronGrid** (Tron)
- **Etherscan / BscScan** (historique des transactions)
- **CoinGecko** (cours des cryptomonnaies)

Une adresse publique est par nature **visible de tous sur la blockchain** : ces requêtes ne révèlent pas votre identité.

### 3.2 Notifications push (Firebase Cloud Messaging)

Si vous activez les notifications, l'Application enregistre auprès de nos serveurs (Google Firebase) :

- un **jeton de notification** anonyme propre à l'installation ;
- vos **adresses publiques** de portefeuille, afin de détecter les fonds reçus et vous en avertir.

Ces données servent **exclusivement** à l'envoi de notifications. Elles ne sont ni revendues, ni utilisées à des fins publicitaires.

### 3.3 Rapports d'anomalie et statistiques techniques

Afin de corriger les dysfonctionnements, l'Application peut transmettre des **informations techniques anonymes** :

- type d'erreur rencontrée et emplacement dans le code ;
- version de l'Application, version d'Android, langue de l'appareil, marque et modèle du téléphone ;
- pays de la carte SIM (ou du réseau) et nom de l'opérateur mobile — indication de marché uniquement, jamais votre numéro de téléphone ;
- événements techniques d'usage — installation, création ou import de portefeuille, envoi et réception (montant et cryptomonnaie concernés), échange réalisé ou échoué, sauvegarde de la phrase effectuée, ainsi que des jalons d'usage (premier dépôt, premier échange, portefeuille resté inutilisé) — associés à un **identifiant d'installation aléatoire** (ex. « VX-8F3A1C ») et à la date d'installation.

Ces informations **ne contiennent ni votre identité, ni vos adresses de portefeuille, ni vos clés, ni votre phrase de récupération**. Elles servent uniquement à assurer le bon fonctionnement et la sécurité du service.

### 3.4 Service d'échange tiers

Lorsque vous réalisez un échange, les informations nécessaires à l'opération (montant, cryptomonnaies concernées, adresse de réception, adresse de remboursement) sont transmises au prestataire d'échange **ChangeNOW**, qui les traite selon **sa propre politique de confidentialité**. Nous vous invitons à en prendre connaissance sur son site.

### 3.5 Échange contre des francs (Orange Money)

Cette fonctionnalité est **facultative**. Si vous ne l'utilisez pas, rien de ce qui suit ne vous concerne : l'Application fonctionne entièrement sans elle.

**Ce qui est transmis.** Lorsque vous achetez ou vendez de la crypto contre des francs, les informations suivantes quittent votre téléphone :

- votre **numéro Mobile Money** — celui qui a payé, ou celui qui doit être payé ;
- le **montant** en francs et en cryptomonnaie ;
- l'**adresse de réception** de la crypto ;
- la **référence** tirée au sort par l'Application (ex. « VX-8F3A1C ») et, si vous la saisissez, la référence du paiement inscrite dans le SMS de votre opérateur.

**À qui.** Ces informations sont reçues par notre relais, puis transmises à **l'échangeur** — la personne qui encaisse votre paiement Mobile Money et vous verse vos francs ou votre crypto. Il les reçoit dans un canal privé. Son nom et son numéro vous sont affichés dans l'Application avant toute opération.

**Pourquoi le numéro est indispensable.** C'est la seule façon de rapprocher votre paiement du bon ordre, et la seule façon de vous payer. Un échange ne peut pas se faire sans lui.

**Les SMS de l'opérateur.** Pour que votre achat soit vérifié automatiquement, le téléphone de l'échangeur transmet à notre relais les SMS d'encaissement qu'il reçoit d'Orange Money. Ces SMS contiennent le numéro de l'expéditeur du paiement, le montant et la référence de l'opération. Aucun autre message n'est transmis : seuls les SMS provenant de l'opérateur sont retenus.

**Combien de temps.** Notre relais conserve votre numéro jusqu'à **trente jours**, le temps d'éviter qu'un même paiement serve deux fois et de compter les opérations du jour. Les autres éléments sont effacés sous **vingt-quatre heures**. Le message reçu par l'échangeur, lui, reste dans son canal privé tant qu'il ne l'efface pas.

**Ce qui ne change pas.** Nous n'avons toujours accès ni à votre phrase de récupération, ni à vos clés privées, ni à vos fonds. Un échange ne nous donne aucun pouvoir sur votre portefeuille.

## 4. Autorisations demandées par l'Application

| Autorisation | Pourquoi |
|---|---|
| **Internet** | consulter les blockchains, les cours, envoyer des transactions |
| **Appareil photo** | scanner un QR code d'adresse (l'image n'est ni stockée ni transmise) |
| **Notifications** | vous avertir des fonds reçus et des alertes de prix |
| **Biométrie** | déverrouiller l'Application (traitée par Android, jamais transmise) |
| **Exemption d'optimisation batterie** *(facultative)* | permettre la détection des dépôts en arrière-plan |

## 5. Conservation et suppression

- Les données locales sont conservées tant que l'Application est installée. **Désinstaller l'Application les efface**, de même que la fonction « Effacer le wallet » de l'Application.
- Le jeton de notification est supprimé de nos serveurs lorsqu'il devient invalide (désinstallation, réinitialisation).
- Les rapports techniques anonymes sont conservés le temps nécessaire au diagnostic.

## 6. Sécurité

Nous mettons en œuvre des mesures de protection reconnues : chiffrement des données sensibles (AES-256), stockage des clés dans le module sécurisé de l'appareil, base de données locale chiffrée, communications chiffrées (HTTPS), protection contre les captures d'écran et détection des appareils compromis.

Aucun système n'étant infaillible, **la sécurité de votre phrase de récupération et de votre appareil relève de votre responsabilité**.

## 7. Enfants

VaultEx n'est pas destinée aux personnes de moins de 18 ans et nous ne collectons pas sciemment de données les concernant.

## 8. Vos droits

Comme nous ne collectons aucune donnée permettant de vous identifier, nous ne pouvons pas relier des données à votre personne. Vous gardez à tout moment le contrôle : désactiver les notifications, effacer les données de l'Application, ou la désinstaller.

## 9. Modifications

Cette politique peut évoluer. La version en vigueur est celle publiée dans l'Application, avec sa date de mise à jour.

## 10. Contact

Pour toute question relative à vos données :

- **WhatsApp :** +226 72 30 65 26
- **Telegram :** https://t.me/vaultexCommunity
- **Facebook :** VaultEx`

/*
UN RENDU MARKDOWN MINIMAL, ET DÉLIBÉRÉMENT MINIMAL.

Le document n'emploie que six formes : titres, listes, gras, liens,
séparateurs et paragraphes. Une bibliothèque de rendu en apporterait
cinquante autres, pèserait sur chaque déploiement, et donnerait à du
texte juridique la possibilité d'injecter du HTML.

L'ÉCHAPPEMENT PASSE EN PREMIER, avant toute mise en forme : ce qui
ressort ne peut donc contenir que les balises que cette fonction pose
elle-même.
*/
function markdownEnHtml(source) {
  const echapper = (t) => t
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  const enLigne = (t) => echapper(t)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')

  const sortie = []
  let liste = false
  const fermerListe = () => { if (liste) { sortie.push('</ul>'); liste = false } }

  for (const brute of source.split('\n')) {
    const l = brute.trim()
    if (!l) { fermerListe(); continue }
    if (l === '---') { fermerListe(); sortie.push('<hr>'); continue }
    if (l.startsWith('### ')) { fermerListe(); sortie.push('<h3>' + enLigne(l.slice(4)) + '</h3>'); continue }
    if (l.startsWith('## ')) { fermerListe(); sortie.push('<h2>' + enLigne(l.slice(3)) + '</h2>'); continue }
    if (l.startsWith('# ')) { fermerListe(); sortie.push('<h1>' + enLigne(l.slice(2)) + '</h1>'); continue }
    if (l.startsWith('- ')) {
      if (!liste) { sortie.push('<ul>'); liste = true }
      sortie.push('<li>' + enLigne(l.slice(2)) + '</li>')
      continue
    }
    fermerListe()
    sortie.push('<p>' + enLigne(l) + '</p>')
  }
  fermerListe()
  return sortie.join('\n')
}

/*
LA PAGE EST ENTIÈREMENT AUTONOME — aucune police, aucune feuille de style,
aucune image venue d'ailleurs. Une politique de confidentialité qui
chargerait une ressource tierce ferait exactement ce qu'elle promet de ne
pas faire : exposer le visiteur à un service qu'il n'a pas choisi.

Le mode sombre suit le réglage du téléphone, et la largeur est bornée :
ce document se lit sur un écran de six pouces autant que par un relecteur
de Google.
*/
function pageConfidentialite() {
  const html = `<!doctype html>
<html lang="fr"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Politique de confidentialite - VaultEx</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 28px 20px 72px;
         font-family: -apple-system, system-ui, "Segoe UI", Roboto, Arial, sans-serif;
         line-height: 1.65; color: #1A2234; background: #FFFFFF; }
  main { max-width: 720px; margin: 0 auto; }
  h1 { font-size: 27px; line-height: 1.25; margin: 0 0 6px; }
  h2 { font-size: 20px; margin: 34px 0 10px; }
  h3 { font-size: 16px; margin: 24px 0 8px; color: #44506B; }
  p, li { font-size: 15.5px; }
  ul { padding-left: 22px; }
  li { margin: 6px 0; }
  hr { border: 0; border-top: 1px solid #E2E7F0; margin: 28px 0; }
  a { color: #2F6BFF; }
  strong { color: #0B1120; }
  @media (prefers-color-scheme: dark) {
    body { color: #C7CEDF; background: #0B1120; }
    h1, h2 { color: #F2F5FC; }
    h3 { color: #9AA4C4; }
    strong { color: #FFFFFF; }
    hr { border-top-color: #222B45; }
    a { color: #7FA8FF; }
  }
</style></head>
<body><main>
__CORPS__
</main></body></html>`.replace('__CORPS__', markdownEnHtml(CONFIDENTIALITE_MD))

  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      /*
      CINQ MINUTES, ET PAS UNE HEURE.

      J'avais ecrit une heure, en justifiant qu'un document juridique
      change rarement et que ca « epargne le Worker ». Les deux moities
      etaient fausses.

      Le Worker n'avait rien a epargner : la page fait dix kilo-octets et
      personne ne la consulte en rafale. J'ai optimise ce qui n'en avait
      pas besoin.

      Et « change rarement » prend le probleme a l'envers. Quand ce texte
      change, c'est precisement parce qu'il etait FAUX — ici, parce qu'il
      affirmait ne demander aucun numero de telephone alors que l'echange
      en exige un. Servir encore une heure la version fausse apres l'avoir
      corrigee, c'est le seul moment ou le cache coute quelque chose.

      MESURE : la correction deployee, la page montrait toujours
      « 24 juillet » dans le navigateur. Il a fallu un rechargement force
      pour voir le texte juste.
      */
      'cache-control': 'public, max-age=300',
    },
  })
}

export {
  faqDisponible,
  margeAjustee,
  MARGE_MAX_PROPORTION,
  reponsesConnues,
  verifierVente,
  marquerValeur,
  lireValeur,
  montantMarque,
  marquageActif,
  memeMontant,
  fenetreVente,
  minimumsChange,
  minimumPourMonnaie,
  minimumsUsdChange,
  fraisUsdChange,
  refusDiag,
  plafondsUsdChange,
  trierAdresses,
  txidValide,
  poserMemoire,
  formeAttendue,
  lireSmsPaiement,
  clesReference,
  sansAccents,
  montantFcfaDepuisTexte,
  expediteurAccepte,
  recevoirOtp,
  numeroConfirme,
  marqueOtp,
  nettoyerIa,
  systemeAssistance,
  reponseConnue,
  anonymiserQuestion,
  /*
  LA VERSION DU DEPOT, POUR QUE LES OUTILS PUISSENT LA COMPARER A CELLE
  EN LIGNE.

  MESURE, le 30 novembre : le deployeur annonce « En ligne : version
  120 », et `essai-avis.mjs` imprime « Version : 119 » trois secondes
  plus tard. Deux requetes successives tombees de part et d'autre d'un
  deploiement en cours de propagation.

  Ca n'a l'air de rien. Mais l'avis envoye dans la foulee est parti sur
  l'ANCIEN code, donc dans l'ancien canal — et on cherche le message la
  ou il n'est pas, en concluant que le correctif ne marche pas.

  Un outil qui connait les deux nombres le dit tout seul.
  */
  VERSION,
  recevoirAvis,
  CONFIDENTIALITE_MD,
  markdownEnHtml,
  pageConfidentialite,
  canalAvis,
  separationCanaux,
  SYMBOLE_BINANCE,
  AVIS_MAX_JOUR,
  contactsVaultex,
  equipeVaultex,
  equipeTexte,
  recevoirSms,
  verifierAchat,
  numeroComparable,
  dejaVu,
  marquer,
  compteur,
  incrementer,
  ordreChange,
  choisirTransfertTron,
  choisirTransfertEtherscan,
  choisirTransfertAlchemy,
  estAlchemy,
  chaineHorsOffre,
  noeudsEvm,
  hoteMasque,
  choisirJournalErc20,
  choisirNatifEvm,
  choisirSortieBtc,
  montantProche,
  depuisUnites,
  entierDepuisHex,
  nombreFrancais,
  topicDepuisAdresse,
  lignesVerification,
  messageOrdre,
  groupeMilliers,
  dateCourteUtc,
  formatMontant,
  CHAINES_VENTE,
  FENETRE_VENTE_MS,
  TOPIC_TRANSFER,
}

/*
═══════════════════════════════════════════════════════════════════════════
LES ACHATS — LIRE LE SMS DE L'OPÉRATEUR
═══════════════════════════════════════════════════════════════════════════

Une vente se vérifie sur une chaîne publique. Un achat, non : le client
paie par Orange Money, et aucune chaîne ne porte ça. C'était le seul vrai
trou du dispositif, et c'est par là que la fraude serait venue — un faux
reçu, une référence recopiée, et le changeur envoie de la crypto
irréversible contre un paiement qui n'a jamais eu lieu.

Or l'opérateur ENVOIE UN SMS au changeur à chaque paiement reçu. C'est une
affirmation d'Orange, pas du client. Il suffit de la lire.

─── QUI DIT QUOI, ET DANS QUEL SENS ─────────────────────────────────────

  Le téléphone du changeur    reçoit le SMS, le transmet tel quel.
  Le relais                   l'analyse, le garde, et le rapproche
                              de la demande du client.
  Le client                   ne touche à rien de tout ça.

C'est l'inverse exact du dispositif qu'on remplace, où la preuve venait de
celui qui avait intérêt à mentir.

─── LE TÉLÉPHONE TRANSMET LE TEXTE BRUT, ET C'EST DÉLIBÉRÉ ──────────────

Il serait plus élégant qu'il analyse lui-même et n'envoie que trois
champs. Ce serait une faute pratique : le format d'un SMS d'opérateur
change sans préavis, et le téléphone du changeur est la chose la plus
difficile à mettre à jour de tout le dispositif. Analyser ici, c'est
corriger une ligne dans le Worker au lieu de réinstaller un APK sur le
téléphone de quelqu'un d'autre.

─── CE QUE CE MÉCANISME NE PROUVE PAS ───────────────────────────────────

L'identifiant d'expéditeur d'un SMS se falsifie. Quelqu'un qui saurait
envoyer un SMS en se faisant passer pour « OrangeMoney » pourrait fabriquer
un faux encaissement.

C'est pourquoi la règle du changeur ne bouge pas, et reste écrite dans
chaque message : IL N'ENVOIE QU'APRÈS AVOIR VU L'ARGENT SUR SON PROPRE
COMPTE. Ce qui change, c'est qu'un faux reçu du client ne suffit plus, et
qu'un paiement réel est reconnu tout seul.

─── ÉTEINT PAR DÉFAUT ───────────────────────────────────────────────────

Sans CHANGE_SMS_TOKEN, rien de tout ceci n'existe : les achats repartent
« non vérifiables », exactement comme avant. Un changeur qui n'installe
pas le robot ne voit aucune différence.
═══════════════════════════════════════════════════════════════════════════
*/

/*
LES EXPÉDITEURS ACCEPTÉS.

CHANGE_SMS_EXPEDITEURS, séparés par des virgules, sinon cette liste. La
comparaison ignore la casse et les espaces.

C'EST UNE BARRIÈRE, PAS UNE PREUVE : un identifiant d'expéditeur se
falsifie. Elle sert à écarter le bruit — les SMS publicitaires, les
notifications de solde, et un SMS qu'un client enverrait lui-même au
changeur en imitant l'opérateur, qui est le cas le plus probable des trois.
*/
/**
 * Cet expéditeur fait-il partie de ceux qu'on accepte ?
 *
 * ═══════════════════════════════════════════════════════════════════════
 * UN EXPÉDITEUR VIDE PASSAIT CE FILTRE, ET C'ÉTAIT GRAVE
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Le test était `expediteur.includes(e) || e.includes(expediteur)`. La
 * seconde moitié servait à reconnaître une forme abrégée — « orange »
 * pour « orange money ». Mais `'orangemoney'.includes('')` vaut VRAI :
 * un expéditeur vide était donc accepté par tous les motifs à la fois.
 *
 * Et une seule lettre aussi : `'wave'.includes('a')` est vrai.
 *
 * Ce filtre n'est pas une commodité. C'est lui qui empêche qu'un message
 * quelconque — un code de connexion, un mot d'un proche — soit traité
 * comme un encaissement. Le contourner avec une chaîne vide ne demandait
 * aucune astuce : il suffisait que le champ manque.
 *
 * ─── QUATRE CARACTÈRES AU MOINS ─────────────────────────────────────
 *
 * C'est la longueur du plus court motif accepté (« wave »), et celle
 * d'un numéro court d'opérateur. En deçà, une correspondance partielle
 * ne veut plus rien dire — « a » n'identifie personne.
 * ═══════════════════════════════════════════════════════════════════════
 */
/*
═══════════════════════════════════════════════════════════════════════════
LA MÊME RÈGLE QUE DANS LE ROBOT, ET IL FAUT QUE CE SOIT LA MÊME
═══════════════════════════════════════════════════════════════════════════

Ces deux filtres portent le même nom et la même intention, dans deux
langages. Quand ils divergent, la panne qui en sort est la plus déroutante
de toutes : le robot transmet, le relais refuse, et son journal affiche
« ✗ refus 400 : expediteur non reconnu » pour un SMS qui venait bel et bien
d'Orange Money.

C'est arrivé. Le robot a appris à ignorer la ponctuation ; ici, on ne
retirait que les espaces. « Orange-Money » passait donc le téléphone et
butait sur le relais — l'encaissement perdu, et un message qui accuse
l'expéditeur.

Les deux règles sont désormais identiques, et les deux écarts qu'elles
corrigent valent d'être redits :

  LA PONCTUATION NE COMPTE PAS. On ne garde que lettres et chiffres. La
  forme exacte sous laquelle Orange Money Burkina signe ses SMS n'a jamais
  été mesurée ; un tiret ne doit pas faire perdre un paiement.

  UN IDENTIFIANT NUMÉRIQUE SE COMPARE EN ENTIER. La correspondance
  partielle existe pour les noms — « orange » doit reconnaître
  « orangemoney ». Sur des chiffres elle devient dangereuse : avec « 3636 »
  dans la liste, tout numéro contenant ces chiffres passait, +226 70 36 36
  12 compris. Or c'est exactement ce qu'on demande de faire, puisque le
  journal du robot invite à recopier l'expéditeur écarté tel quel.

SI L'UNE DES DEUX CHANGE, L'AUTRE CHANGE AVEC. Rien dans le code ne peut
l'imposer — ce sont deux fichiers, deux langages, deux déploiements. Cette
ligne est le seul rappel qui existe.
═══════════════════════════════════════════════════════════════════════════
*/
function normaliserExpediteur(x) {
  // `sansAccents` passe déjà en minuscules, d'où le motif sans A-Z.
  return sansAccents(x).replace(/[^a-z0-9]/g, '')
}

/*
═══════════════════════════════════════════════════════════════════════════
LE MINIMUM DE QUATRE NE PROTEGEAIT PAS CE QU'ON CROYAIT
═══════════════════════════════════════════════════════════════════════════

CETTE REGLE EST JUMELLE DE CELLE DU ROBOT — Reglages.correspond, dans
tools/changeur-sms. Les deux doivent changer ENSEMBLE : une divergence
fait accepter d'un cote ce qu'on refuse de l'autre, et le defaut se
deplace au lieu de disparaitre. C'est deja arrive.

CONSTATE LE 3 NOVEMBRE : Orange Money Burkina signe ses encaissements
depuis « 320 ». Trois caracteres — ecarte quoi qu'il arrive, et l'ajouter
a la liste n'y changeait rien puisque les entrees courtes etaient
filtrees elles aussi. Le robot ne pouvait PAS fonctionner avec cet
operateur.

CE QUE LE MINIMUM PROTEGEAIT REELLEMENT. La faille d'origine : « 3636 »
dans la liste, et l'inclusion acceptait +226 70 36 36 12 — le voisin, un
client. C'est la CORRESPONDANCE PARTIELLE qui etait dangereuse, et elle
est deja fermee par l'egalite exigee des qu'un cote est numerique.
Verifie : « 22670363612 » n'est pas « 3636 », donc ecarte, minimum ou
pas.

Le minimum faisait double emploi sur le chemin numerique et y bloquait un
operateur legitime. Il reste la ou il sert : sur la correspondance
partielle, ou « abc » matcherait « abcdef ».
═══════════════════════════════════════════════════════════════════════════
*/
function expediteurAccepte(expediteur, liste) {
  const vu = normaliserExpediteur(expediteur)
  if (!vu) return false
  return liste
    .map(normaliserExpediteur)
    .filter(Boolean)
    .some((e) => {
      if (/^[0-9]+$/.test(vu) || /^[0-9]+$/.test(e)) return vu === e
      if (vu.length < 4 || e.length < 4) return false
      return vu.includes(e) || e.includes(vu)
    })
}

// « 320 » est l'expediteur reel d'Orange Money Burkina, releve sur un
// encaissement le 3 novembre 2026. Les noms en toutes lettres restent : un
// operateur peut signer differemment selon le type d'operation.
const EXPEDITEURS_SMS = [
  'orangemoney', 'orange money', '320', 'moovmoney', 'moov money', 'wave',
]

/*
TROIS HEURES, comme pour les ventes.

Un paiement plus ancien ne peut pas justifier une demande déposée
maintenant. Et trois heures et non trente minutes : quelqu'un paie, puis
son téléphone n'a plus de réseau, puis il revient dans l'application.
*/
const FENETRE_PAIEMENT_MS = 3 * 60 * 60 * 1000

/*
═══════════════════════════════════════════════════════════════════════════
SIX HEURES DE SILENCE DU ROBOT, ET PAS DOUZE
═══════════════════════════════════════════════════════════════════════════

L'écran du robot, lui, attend douze heures avant de passer à l'ambre : il
répond à « est-ce que quelque chose a l'air arrêté ? », et doit enjamber
une nuit sans crier au loup tous les matins.

Ici, la question n'est pas la même. Quelqu'un VIENT de payer, le message
dit que le paiement n'a pas été vu, et le changeur est déjà en train de se
demander qui croire. L'ambiguïté est posée : une demi-journée de silence
suffit largement à mériter d'être dite.

Deux seuils pour deux questions, donc, et c'est voulu. Les aligner par
souci de symétrie ferait taire le plus utile des deux.
═══════════════════════════════════════════════════════════════════════════
*/
const SILENCE_SMS_MS = 6 * 60 * 60 * 1000

/**
 * Une durée, dite comme on la dit — et jamais en chiffres inutiles.
 *
 * « depuis 7 h » suffit à décider d'aller regarder son relevé ; « depuis
 * 7 h 12 min » n'ajoute rien et allonge une ligne déjà longue.
 *
 * L'infini est le cas du robot qui n'a JAMAIS rien transmis, ou plus rien
 * depuis plus d'une semaine. « depuis plus de 7 jours » est vrai des deux,
 * et les deux appellent le même geste.
 */
function depuisQuand(ms) {
  if (!Number.isFinite(ms)) return 'depuis plus de 7 jours'
  const heures = Math.floor(ms / 3600000)
  if (heures < 1) return `depuis ${Math.max(1, Math.floor(ms / 60000))} min`
  if (heures < 48) return `depuis ${heures} h`
  return `depuis ${Math.floor(heures / 24)} jours`
}

/**
 * Un texte sans accents ni ponctuation superflue, en minuscules.
 *
 * TOUT CE QUI SUIT COMPARE DES MOTS. « reçu », « RECU » et « Reçu » sont
 * le même mot, et un opérateur peut écrire les trois selon le canal.
 * Normaliser une fois évite d'écrire chaque motif en six variantes — et
 * un motif écrit en six variantes finit toujours par en oublier une.
 */
function sansAccents(texte) {
  return String(texte ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

/*
LES MOTS QUI DISENT « REÇU », ET CEUX QUI DISENT L'INVERSE.

═══════════════════════════════════════════════════════════════════════════
LA FAUTE À NE PAS COMMETTRE ICI
═══════════════════════════════════════════════════════════════════════════

Un extracteur générique qui cherche « un montant et un numéro » lirait
aussi bien « Vous avez RECU 5000 FCFA de 70123456 » que « Vous avez ENVOYE
5000 FCFA a 70123456 ».

Conséquence : un paiement que le changeur a FAIT serait compté comme un
paiement qu'il a REÇU. Il enverrait de la crypto contre son propre
virement sortant. Et ça arriverait sans aucune fraude — simplement parce
qu'un changeur envoie des francs toute la journée, et que chaque envoi
produit un SMS.

On exige donc un mot de réception, ET l'absence de tout mot d'émission.
Les deux conditions, pas une.
═══════════════════════════════════════════════════════════════════════════
*/
const MOTS_RECEPTION = [
  'avez recu',
  'a recu',
  'vous recevez',
  'recu un transfert',
  'recu de',
  'credite de',
  'received',
]

/*
« ENVOYE » TOUT COURT, ET POURQUOI C'ÉTAIT NÉCESSAIRE.

Ma première version listait « avez envoye » et « envoye a ». Le test lui a
soumis « recu 10000 FCFA puis envoye 5000 FCFA a 70123456 » : aucun des
deux motifs ne correspond — il y a un montant entre « envoye » et « a » —
et le texte passait donc pour un encaissement de dix mille francs.

Aucun opérateur n'écrit cette phrase. Ce n'est pas le point : une liste de
motifs exacts se fait toujours contourner par une formulation qu'on
n'avait pas prévue, et ici le coût d'une formulation non prévue est que le
changeur envoie de la crypto contre son propre virement sortant.

On refuse donc sur « envoye » seul, ce qui refuse plus large que
nécessaire — et c'est le bon sens de l'erreur : un SMS refusé repart
« non vérifiable » et le changeur regarde son compte, comme avant.
*/
const MOTS_EMISSION = [
  'envoye',
  'transfere a',
  'avez transfere',
  'retrait',
  'debite',
  'paiement de',
  'achat de',
  'frais de',
  'sent to',
]

/**
 * Ce qu'on lit dans un SMS d'encaissement, ou null.
 *
 * FONCTION PURE : on lui donne le texte, elle rend des champs. C'est la
 * seule partie de ce mécanisme où une faute ne lève aucune erreur — elle
 * rend simplement « payé » quelque chose qui ne l'est pas — et la seule
 * qui se teste sans téléphone et sans réseau.
 *
 * Voir tools/relais-cours/test-sms.mjs, et surtout `node test-sms.mjs
 * "<un vrai SMS>"` pour vérifier le format réel plutôt que celui qu'on
 * suppose.
 */
function lireSmsPaiement(texte) {
  const t = sansAccents(texte)
  if (!t) return null

  if (!MOTS_RECEPTION.some((m) => t.includes(m))) return null
  /*
  « ENVOYÉ PAR » EST UNE FORMULATION DE RÉCEPTION, PAS D'ÉMISSION.

  « Vous avez reçu un transfert de 5000 FCFA envoyé par 70123456 » décrit
  un encaissement. Refuser sur le mot « envoye » seul l'écarterait, et on
  perdrait une formulation que les opérateurs emploient réellement.

  On neutralise donc cette locution avant de chercher les mots
  d'émission, au lieu d'ajouter une exception dans chacun d'eux.
  */
  const pourEmission = t.replace(/envoye par/g, 'de la part de')
  if (MOTS_EMISSION.some((m) => pourEmission.includes(m))) return null

  /*
  LE MONTANT : des chiffres suivis de l'unité, dans cet ordre.
  La lecture du nombre lui-même est confiée à `montantFcfaDepuisTexte`,
  qui sait distinguer un séparateur de milliers d'une décimale.
  */
  const montantTrouve = t.match(
    /(\d[\d .,]*)\s*(?:f\s*cfa|fcfa|xof|francs?|f\b)/
  )
  if (!montantTrouve) return null
  const montant = montantFcfaDepuisTexte(montantTrouve[1])
  if (!Number.isFinite(montant) || montant <= 0) return null

  /*
  LE NUMÉRO DE L'EXPÉDITEUR : huit chiffres, qui ne soient pas le montant.

  On cherche APRÈS le montant quand c'est possible — « recu 5000 FCFA de
  70123456 » — parce que c'est l'ordre des SMS d'Orange. À défaut, on
  prend le premier groupe de huit chiffres du texte.

  UN NUMÉRO ABSENT N'EST PAS BLOQUANT : certains SMS ne nomment que le
  titulaire, pas son numéro. Le rapprochement se fera alors sur la
  référence, ou sur le montant seul — et c'est dit au changeur.
  */
  /*
  LES NUMÉROS S'ÉCRIVENT « 70 12 34 56 », ET LE TEST ME L'A RAPPELÉ.

  Cherché tel quel, `\d{8}` ne trouvait rien dans « de 70 12 34 56 » : le
  numéro ressortait vide, et le rapprochement par montant et numéro ne
  pouvait jamais aboutir. Silencieusement — il restait celui par
  référence, donc ça « marchait » pour les clients qui en recopient une.

  On recolle donc les chiffres que séparent une espace, un point ou un
  tiret. Appliqué APRÈS la lecture du montant, sur ce qui reste du texte,
  pour ne pas transformer le montant lui-même en route.
  */
  const recolle = (x) => x.replace(/(\d)[ .\-](?=\d)/g, '$1')
  const apres = recolle(t.slice(montantTrouve.index + montantTrouve[0].length))
  const numeroTrouve =
    apres.match(/(?<!\d)(\d{8})(?!\d)/) || recolle(t).match(/(?<!\d)(\d{8})(?!\d)/)
  const numero = numeroTrouve ? numeroTrouve[1] : ''

  /*
  LA RÉFÉRENCE : ce qui suit « ref », quand il y en a une.

  C'est le rapprochement le plus net, parce que le client la recopie
  depuis SON propre SMS : les deux références doivent coïncider. Quand
  elle manque, on retombe sur montant + numéro.

  ═══════════════════════════════════════════════════════════════════════
  CE MOTIF RENDAIT « TRANS », ET PERSONNE NE L'AVAIT VU
  ═══════════════════════════════════════════════════════════════════════

  MESURÉ le 3 novembre sur un vrai SMS d'Orange Money Burkina :

      « … ID Trans: PP261103.1638.42172960. Pour toute reclamation… »

  L'ancien motif voyait « id », avalait l'espace, puis capturait les cinq
  premières lettres venues — « trans ». La référence lue était donc la
  chaîne constante TRANS, pour TOUS les encaissements.

  Deux conséquences, et la seconde est pire que la première. Aucun achat
  ne pouvait se rapprocher par référence, puisque le client recopie un
  numéro et non le mot « trans ». Et tous les paiements s'écrasaient sous
  la même clé.

  Le format figé dans test-sms.mjs dit « Ref: 1234567890 », et il passe.
  C'est tout le piège : le motif était juste sur l'exemple qu'on s'était
  donné, et faux sur celui que l'opérateur envoie.

  DEUX CORRECTIONS. L'étiquette accepte maintenant « id trans » et
  « id transaction » AVANT « id » seul — c'est elle qui règle le cas
  d'Orange Money. Et en filet, la capture doit CONTENIR AU MOINS UN
  CHIFFRE : une référence d'opérateur en porte toujours, un mot de
  liaison jamais. On essaie les candidats dans l'ordre et on garde le
  premier qui en a.

  UN SEUL CHIFFRE, ET PAS QUATRE. Le seuil avait d'abord été mis à
  quatre, et un test a refusé : « ABC123XY » n'en porte que trois.
  Il avait raison. Les formats de Moov et de Wave ne sont pas connus,
  et resserrer au-delà du défaut constaté écarterait des références
  légitimes qu'on n'a pas encore vues. Ce qu'on a vu, c'est une capture
  sans AUCUN chiffre.
  ═══════════════════════════════════════════════════════════════════════
  */
  const motifRef =
    /(?:ref(?:erence)?|id\s*trans(?:action)?|transaction|id)\s*[:.=n°#]*\s*([a-z0-9.\-]{5,32})/g
  let reference = ''
  for (const essai of t.matchAll(motifRef)) {
    const brut = essai[1].replace(/[.\-]/g, '').toUpperCase()
    // « TRANS » n'en a aucun ; toute référence d'opérateur en a.
    if (/\d/.test(brut)) {
      reference = brut
      break
    }
  }

  return { montant, numero: numeroComparable(numero), reference }
}

/*
═══════════════════════════════════════════════════════════════════════════
LES DEUX CÔTÉS N'ÉCRIVENT PAS LA MÊME RÉFÉRENCE, ET C'EST L'OPÉRATEUR
═══════════════════════════════════════════════════════════════════════════

MESURÉ le 3 novembre, sur un paiement réel de 6 108 FCFA :

    ce que le client a recopié   MPP261103163842172960
    ce que le SMS du changeur dit  PP261103.1638.42172960

Points retirés, c'est le MÊME identifiant à un « M » près. Orange Money
nomme la transaction d'un préfixe selon le canal ; le payeur et le
bénéficiaire ne lisent donc pas la même chaîne pour le même paiement.

Un rapprochement strict échouait sur ce seul caractère, et aucun achat ne
pouvait aboutir par référence.

CE SONT LES CHIFFRES QUI IDENTIFIENT, PAS LES LETTRES. Dix-huit chiffres
portent la date, l'heure et un compteur : c'est l'identité de l'opération.
Les lettres de tête sont une convention de canal.

On range donc chaque paiement sous DEUX clés — la référence complète et
ses seuls chiffres — et on cherche dans cet ordre. Le strict d'abord,
le tolérant ensuite.

POURQUOI C'EST SANS DANGER. Trouver n'est pas accepter : le montant lu
DANS LE SMS est recomparé juste après, et un écart refuse. La fenêtre de
rapprochement reste la même. Tout ce que cette tolérance change, c'est
qu'on retrouve le bon paiement au lieu de n'en retrouver aucun.

Huit chiffres au minimum : en dessous, deux opérations sans rapport
pourraient porter la même suite.
═══════════════════════════════════════════════════════════════════════════
*/
function clesReference(reference) {
  const plein = String(reference ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  if (!plein) return []
  const chiffres = plein.replace(/\D/g, '')
  return chiffres.length >= 8 && chiffres !== plein ? [plein, chiffres] : [plein]
}

/*
═══════════════════════════════════════════════════════════════════════════
L'ASSISTANCE
═══════════════════════════════════════════════════════════════════════════
*/

/** Le modèle par défaut : le moins cher qui réponde bien à ces questions. */
const IA_MODELE = 'claude-haiku-5-5'

/*
TROIS BORNES, ET CHACUNE FERME UNE FAÇON DE VIDER LA FACTURE.

Un point d'entrée qui appelle un modèle payant, ouvert sans compteur, est
une carte bancaire posée sur un trottoir. Il n'y a pas besoin de
malveillance : une boucle dans une application suffit.
*/
const IA_MAX_JOUR = 300        // appels par jour, tous clients confondus
const IA_MAX_TOURS = 20        // messages gardés d'une conversation
const IA_MAX_CARACTERES = 1500 // par message entrant

/*
LES AVIS. Le formulaire n'est proposé qu'UNE fois par installation, et
seulement après une opération réussie — donc sur 223 installations, le
volume attendu se compte en dizaines au total, pas par jour.

Soixante par jour laisse donc toute la marge voulue tout en bornant ce
qu'un point d'entrée public peut déverser dans le canal.

Quatre cents caractères : assez pour une pensée formulée, trop peu pour
qu'un seul message remplisse l'écran de l'exploitant.
*/
const AVIS_MAX_JOUR = 60
const AVIS_MAX_CARACTERES = 400

/*
═══════════════════════════════════════════════════════════════════════════
LES CANAUX OFFICIELS, ET L'ÉQUIPE
═══════════════════════════════════════════════════════════════════════════

POURQUOI ILS SONT ÉCRITS ICI PLUTÔT QUE LAISSÉS AU MODÈLE.

Un modèle à qui l'on demande « comment je vous joins » et qui ne le sait
pas invente une adresse plausible. Ce n'est pas une faute du modèle :
c'est ce qu'on lui a demandé de faire. Et une adresse de support
plausible-mais-fausse est le début exact d'une arnaque — sauf que là,
c'est nous qui l'aurions écrite.

Les trois canaux sont donc donnés, et la consigne interdit d'en inventer
d'autres.

─── RÉGLABLES SANS TOUCHER AU CODE ─────────────────────────────────────

CHANGE_WHATSAPP, CHANGE_TELEGRAM, CHANGE_EMAIL. Les valeurs par défaut
sont les vraies : ce ne sont pas des secrets, ce sont des adresses
publiées, et un relais déployé sans ces réglages doit savoir répondre. La
différence avec une clé d'API est entière — une clé absente doit faire
échouer, une adresse publique absente doit avoir un défaut.

─── L'ÉQUIPE, ET LA RÈGLE QUI VA AVEC ──────────────────────────────────

Trois noms et trois postes, pas un de plus. La consigne dit au modèle de
ne JAMAIS inventer de poste ni de nom : inventer un titre pour une vraie
personne est une affirmation sur quelqu'un, pas une approximation.
═══════════════════════════════════════════════════════════════════════════
*/
const CONTACT_WHATSAPP = '+22672306526'
const CONTACT_TELEGRAM = 'https://t.me/vaultexCommunity'
const CONTACT_EMAIL = 'vaultexteams@gmail.com'

/** Les trois canaux, tels qu'on peut les donner à un client. */
function contactsVaultex(env) {
  return {
    whatsapp: String(env?.CHANGE_WHATSAPP ?? '').trim() || CONTACT_WHATSAPP,
    telegram: String(env?.CHANGE_TELEGRAM ?? '').trim() || CONTACT_TELEGRAM,
    email: String(env?.CHANGE_EMAIL ?? '').trim() || CONTACT_EMAIL,
  }
}

const EQUIPE_DEFAUT = [
  { nom: 'Koanda Moumine', poste: 'CEO', photo: '' },
  { nom: 'Rasmane OUEDRAOGO, dit DOLLAR', poste: 'Directeur Marketing', photo: '' },
  { nom: 'Abdul Hack Sakande', poste: 'Directeur Commercial', photo: '' },
]

/**
 * L'équipe, depuis CHANGE_EQUIPE ou par défaut.
 *
 * Format du réglage : `Nom|Poste;Nom|Poste`, avec une PHOTO facultative en
 * troisième champ : `Nom|Poste|photo.jpg`. Choisi pour être tapable dans un
 * champ de variable d'environnement Cloudflare sans se tromper — un JSON
 * s'y écrit mal, et une virgule manquante le rend illisible en entier. Ici,
 * une entrée mal formée est simplement ignorée, et les autres restent.
 *
 * ─── LA PHOTO EST UN NOM DE FICHIER, PAS UNE ADRESSE ──────────────────
 *
 * On écrit `moumine.jpg`, et le relais en fait `/img/moumine.jpg` — la
 * même image servie depuis KV que pour les bannières d'annonces, déjà
 * déployée et déjà de notre domaine.
 *
 * Accepter une adresse complète aurait fait de ce réglage un moyen de
 * charger n'importe quelle image dans l'application depuis n'importe quel
 * site. Un nom de fichier ne peut désigner que ce qu'on a nous-mêmes
 * déposé. Les caractères sont donc filtrés, et une photo absente n'est pas
 * une panne : l'écran dessine les initiales.
 */
function equipeVaultex(env) {
  const brut = String(env?.CHANGE_EQUIPE ?? '').trim()
  if (!brut) return EQUIPE_DEFAUT
  const lu = brut
    .split(';')
    .map((part) => {
      const [nom, poste, photo] = part.split('|')
      return {
        nom: String(nom ?? '').trim(),
        poste: String(poste ?? '').trim(),
        photo: nomPhotoSur(photo),
      }
    })
    .filter((e) => e.nom.length > 1 && e.poste.length > 1)
  return lu.length ? lu : EQUIPE_DEFAUT
}

/**
 * Retient un nom de fichier d'image, ou rien.
 *
 * Pas de barre oblique, pas de deux-points, pas de point-point : ce qui
 * sort d'ici est collé derrière `/img/`, et doit rester un nom. Un
 * `../` ou un `https://` y serait une porte ouverte.
 */
function nomPhotoSur(brut) {
  const nom = String(brut ?? '').trim()
  if (!nom || nom.length > 64) return ''
  if (!/^[a-zA-Z0-9._-]+$/.test(nom)) return ''
  if (nom.includes('..')) return ''
  if (!/\.(png|jpg|jpeg|webp)$/i.test(nom)) return ''
  return nom
}

/** « Koanda Moumine (CEO), … » — pour une phrase. */
function equipeTexte(env) {
  return equipeVaultex(env).map((e) => `${e.nom} (${e.poste})`).join(', ')
}

/*
═══════════════════════════════════════════════════════════════════════════
RECONNAÎTRE UN MEMBRE DE L'ÉQUIPE DANS UNE QUESTION
═══════════════════════════════════════════════════════════════════════════

Quand quelqu'un écrit « qui est Sakandé », l'assistance joint sa fiche —
photo, nom, poste — sous sa réponse.

─── C'EST LE RELAIS QUI CHOISIT L'IMAGE, JAMAIS LE MODÈLE ──────────────

Un modèle à qui l'on demanderait de désigner une photo en inventerait
l'adresse, exactement comme il inventait une adresse de support avant
qu'on lui donne les vraies. Une image inventée dans une application de
portefeuille, c'est une image qu'on ne contrôle pas, affichée sous notre
nom.

Ici le modèle écrit le texte, et rien d'autre. La photo vient de la liste
que nous tenons, par une comparaison de chaînes.

─── ON CHERCHE DANS LA QUESTION, PAS DANS LA RÉPONSE ───────────────────

La consigne du modèle contient toute l'équipe : interrogé sur « comment
vous joindre », il cite les trois noms. Chercher dans sa réponse
joindrait donc trois fiches à une question qui n'en demandait aucune.

C'est la question de l'utilisateur qui dit de qui il parle.

─── QUATRE LETTRES AU MOINS, ET UN SEUL RÉSULTAT ───────────────────────

Les mots courts attrapent n'importe quoi — « dit », dans « Rasmane
OUEDRAOGO, dit DOLLAR », apparaît dans des dizaines de phrases
ordinaires. Et si deux membres correspondent, on n'en joint aucun :
afficher le mauvais visage vaut moins que n'en afficher aucun.
═══════════════════════════════════════════════════════════════════════════
*/
function membreEvoque(question, env) {
  const texte = sansAccents(String(question ?? '')).toLowerCase()
  if (texte.length < 3) return null

  const trouves = equipeVaultex(env).filter((membre) =>
    sansAccents(membre.nom)
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((mot) => mot.length >= 4)
      .some((mot) => texte.includes(mot))
  )

  return trouves.length === 1 ? trouves[0] : null
}

/**
 * Ce que le modèle sait de ce changeur-ci.
 *
 * LES CHIFFRES VIENNENT DES RÉGLAGES, PAS DU MODÈLE. Un modèle à qui l'on
 * ne donne pas la marge en invente une plausible, et le client arrive chez
 * le changeur avec un prix qu'on ne lui fera pas.
 *
 * On ne lui donne PAS l'adresse de versement ni le numéro Mobile Money.
 * Il n'en a pas besoin pour répondre, et ne pas les lui donner est la
 * première des deux barrières — la seconde étant `nettoyerIa`.
 */
/**
 * Les trois langues de l'application, et rien d'autre.
 *
 * LA LISTE EST FERMEE PARCE QUE CE CHAMP ENTRE DANS LA CONSIGNE. Un code
 * recopie tel quel depuis le corps de la requete y ferait entrer du texte
 * choisi par l'appelant — c'est une injection, et elle vaut pour un champ
 * d'une ligne comme pour un message entier. On ne retient donc que trois
 * valeurs connues, et on retombe sur le francais pour tout le reste.
 */
const LANGUES_ASSISTANCE = { fr: 'francais', en: 'anglais', ar: 'arabe' }

/*
LA PORTE DE LA FAQ, SORTIE DE SON `if` POUR POUVOIR ÊTRE TESTÉE.

ELLE ÉTAIT LA CAUSE DU DÉFAUT, et elle n'était testée par rien. Les
contrôles appelaient `reponseConnue` directement, donc ils passaient tous
pendant que la porte, elle, refusait l'anglais — exactement la situation
qui a laissé « How do I buy crypto? » sans réponse huit fois.

Une mutation l'a montré : remettre `=== 'francais'` ici ne faisait tomber
AUCUN test. Un garde-fou qui ne couvre pas la ligne fautive ne garde rien.
*/
const LANGUES_FAQ = ['francais', 'anglais']

function faqDisponible(langue) {
  return LANGUES_FAQ.includes(langue)
}

function nomLangue(code) {
  return LANGUES_ASSISTANCE[String(code ?? '').slice(0, 2).toLowerCase()] ||
    LANGUES_ASSISTANCE.fr
}

/*
═══════════════════════════════════════════════════════════════════════════
L'ASSISTANCE LIT LES REGLAGES COMME LE RESTE DU FICHIER
═══════════════════════════════════════════════════════════════════════════

Elle les lisait avec `Number(x) || defaut`, et c'est la famille exacte du
defaut de marge trouve le 13 novembre : un reglage pose a ZERO devient
silencieusement la valeur par defaut, parce que `Number('0') || 5000`
rend 5000.

CE QUI SE SERAIT PASSE. Un minimum mis a zero — « plus de minimum pour
le lancement » — et `/change/parametres` aurait annonce 0 a
l'application pendant que l'assistance disait 5 000 FCFA. Deux chiffres
contradictoires sur la meme question, sans que rien ne plante.

Le cas ne s'est pas produit : aucun reglage ne vaut zero aujourd'hui.
C'est de la chance, pas une protection.

`nombre` donne la meme lecture ici que dans `/change/parametres` — un
zero regle est un zero servi, des deux cotes.

POURQUOI `CHANGE_TRANCHE_EVM` GARDE SON `||` : une tranche de zero bloc
n'est pas un reglage, c'est une faute de saisie. Retomber sur la valeur
par defaut y est le bon comportement, et le `Math.max(1, ...)` qui
l'entoure le dit deja.
═══════════════════════════════════════════════════════════════════════════
*/
function systemeAssistance(env, langue, prenom, marge = margeParDollar(env)) {
  const min = nombre(env?.CHANGE_MIN, 5000)
  const max = nombre(env?.CHANGE_MAX, 50000)
  /*
  LA MARGE ARRIVE EN PARAMETRE, et son defaut est le comportement
  d avant. Ces textes citent la marge A UN CLIENT. Depuis que
  `margeAjustee` peut la relever — pourcentage ou plancher — lire
  `CHANGE_MARGE` ici ferait annoncer 63 pendant que l application
  facture 84. Un chiffre faux donne par le bot est pire qu un chiffre
  absent : le client le repete.
  */
  const delai = nombre(env?.CHANGE_DELAI, 30)
  const minsParMonnaie = minimumsChange(env)
  const monnaies = Object.keys(trierAdresses(env?.CHANGE_ADRESSES).bonnes)
  const contacts = contactsVaultex(env)

  /*
  ═══════════════════════════════════════════════════════════════════════
  LE PRENOM VIENT DE L'ECRAN, ET LE MODELE NE L'INVENTE PAS
  ═══════════════════════════════════════════════════════════════════════

  L'en-tete de l'ecran affiche un prenom qui change chaque jour — Alice,
  Joe, Savanah, Samira. Sans cette consigne, le modele interroge sur son
  nom repondait qu'il est l'assistance de VaultEx, pendant que l'ecran
  annoncait « Savanah ». Deux reponses a la meme question, dans la meme
  fenetre.

  LE PRENOM N'EST PAS TIRE ICI. S'il l'etait, le relais en choisirait un
  et l'ecran un autre : c'est l'application qui l'affiche, donc c'est
  elle qui l'envoie. Un seul calcul, deux lecteurs.

  ET IL NE TRANSFORME PAS LE MODELE EN PERSONNE. La consigne lui demande
  de dire, dans la meme phrase, qu'il est une assistance automatique.
  C'est la regle de tout cet ecran : se faire passer pour un humain est
  exactement ce que fait l'escroc qui reclame les douze mots.

  Une demande sans prenom — une version plus ancienne de l'application —
  n'ajoute simplement pas la ligne.
  ═══════════════════════════════════════════════════════════════════════
  */
  const nomAssistant = String(prenom ?? '').trim().slice(0, 20)
  const presentation = /^[A-Za-zÀ-ÿ' -]{2,20}$/.test(nomAssistant)
    ? [
        `TU T'APPELLES ${nomAssistant}. Si on te demande ton nom, ou si tu`,
        "  te presentes, tu le dis — ET tu precises dans la MEME phrase que",
        "  tu es l'assistance automatique de VaultEx. Jamais le prenom seul :",
        "  quelqu'un qui croit parler a une personne finit par lui faire",
        "  confiance comme a une personne.",
        "- Tu ne dis jamais que tu es humain, meme si on insiste.",
      ]
    : []

  return [
    "Tu es l'assistance de VaultEx, un portefeuille crypto utilise au Burkina Faso.",
    ...presentation,
    /*
    ═══════════════════════════════════════════════════════════════════════
    LA LANGUE DE LA REPONSE EST CELLE DE LA QUESTION
    ═══════════════════════════════════════════════════════════════════════

    La consigne disait « tu reponds en francais ». L'application, elle,
    existe en trois langues — et l'assistance l'annonce elle-meme dans ce
    qu'elle connait du produit. Elle promettait donc ce qu'elle ne faisait
    pas : quelqu'un qui ecrit en anglais recevait du francais, ou pire,
    une reponse ou le modele hesitait entre obeir a la consigne et suivre
    son interlocuteur.

    ─── POURQUOI LA LANGUE DE L'APPLICATION SERT QUAND MEME ─────────────

    Parce que beaucoup de messages n'ont pas de langue. « combien ? »,
    « ok », un montant seul, une reference recopiee — et ce sont les plus
    frequents. Sans repere, le modele choisit, et il peut changer d'avis
    d'un tour a l'autre dans la meme conversation.

    Le reglage de l'application tranche ces cas-la, et ceux-la seulement :
    des que la question porte une langue, c'est elle qui gagne. Quelqu'un
    dont l'application est en francais et qui ecrit en arabe veut une
    reponse en arabe — c'est le sens meme d'avoir ecrit en arabe.
    ═══════════════════════════════════════════════════════════════════════
    */
    'TU REPONDS DANS LA LANGUE DE LA QUESTION. Francais, anglais ou arabe :',
    "tu reponds dans celle que la personne vient d'employer, meme si les tours",
    'precedents etaient dans une autre.',
    `Quand le message est trop court pour la dire — « ok », « combien ? », un`,
    `montant seul — reponds dans la langue de son application : ${nomLangue(langue)}.`,
    'Reponds simplement, sans jargon, et TUTOIE comme le reste de',
    "l'application (en arabe, emploie la forme familiere correspondante).",
    '',
    /*
    « COURT » ETAIT DEVENU « PAUVRE ».

    La consigne disait « deux ou trois phrases suffisent presque
    toujours ». Sur « c'est quoi le minimum », c'est vrai. Sur « comment
    je sauvegarde mon portefeuille », ca produit une reponse qui oblige a
    reposer la question — donc deux allers-retours au lieu d'un, sur un
    reseau lent, et une facture doublee pour une reponse moins bonne.

    La longueur suit la question, et c'est a lui d'en juger.
    */
    'LA LONGUEUR SUIT LA QUESTION :',
    '- Une question simple, une reponse courte. Deux phrases, pas un paragraphe.',
    '- Une question qui demande des etapes — comment envoyer, comment',
    '  sauvegarder, comment restaurer — merite les etapes, dans l ordre,',
    '  meme si ca fait huit lignes.',
    '- Jamais de remplissage, jamais de repetition de la question.',
    '',
    'CE QUE TU SAIS DE CE SERVICE :',
    `- Monnaies echangeables : ${monnaies.join(', ') || 'aucune pour le moment'}`,
    `- Minimum general : ${min} FCFA. Plafond par operation : ${max} FCFA.`,
    Object.keys(minsParMonnaie).length
      ? `- Minimums par monnaie : ${Object.entries(minsParMonnaie).map(([m, v]) => `${m} ${v} FCFA`).join(', ')}`
      : null,
    `- Marge appliquee : ${marge} FCFA par dollar.`,
    `- Delai annonce : ${delai} minutes.`,
    "- Les ventes sont verifiees automatiquement sur la chaine : le relais lit",
    "  lui-meme le versement, personne n'a a croire le client sur parole.",
    "- Les achats se verifient par le SMS d'encaissement de l'operateur.",
    '',
    /*
    L'ÉQUIPE ET LES CANAUX, DONNÉS PLUTÔT QUE DEVINÉS.

    Sans eux, « comment je vous joins » fait inventer une adresse
    plausible, et une adresse de support fausse écrite par nous est le
    début d'une arnaque dont nous serions l'auteur.
    */
    "L'EQUIPE VAULTEX :",
    ...equipeVaultex(env).map((e) => `- ${e.nom} — ${e.poste}`),
    "- Tu ne cites QUE ces noms et QUE ces postes. Tu n'en inventes aucun,",
    "  et tu n'attribues jamais un poste a quelqu'un qui n'est pas dans",
    '  cette liste. Si on te demande quelqu un d autre, dis que tu ne peux',
    '  pas le confirmer et propose les canaux officiels ci-dessous.',
    /*
    UNE QUESTION SUR UNE PERSONNE N'APPELLE PAS LA LISTE ENTIERE.

    CONSTATE SUR L'ECRAN : « qui est Rasmane Ouedraogo » recevait les
    trois noms, les trois postes et le WhatsApp general. La question
    portait sur UNE personne ; la reponse recitait l'annuaire.

    Elle n'etait pas fausse, et c'est ce qui la rendait genante : juste a
    cote, la fiche jointe montrait Rasmane seul. Le texte et l'image ne
    repondaient pas a la meme question.
    */
    "- Si on te demande qui est UNE personne, tu reponds sur ELLE : son nom",
    '  et son poste, en une phrase. Tu ne recites pas toute l\'equipe, et tu',
    "  ne donnes les canaux de contact que si la question les demande.",
    '',
    /*
    ═══════════════════════════════════════════════════════════════════
    L'ORDRE DES CANAUX EST UNE DECISION, PAS UNE LISTE
    ═══════════════════════════════════════════════════════════════════

    WhatsApp d'abord : au Burkina Faso c'est l'application que tout le
    monde a deja ouverte, la reponse y arrive en minutes, et elle marche
    sur une connexion faible.

    L'e-mail ensuite : il laisse une trace et accepte des captures
    d'ecran, donc il vaut mieux pour un probleme qui demande des pieces —
    une reference, un recu, un historique.

    Telegram en dernier : c'est une COMMUNAUTE, pas un guichet. On y
    repond, mais d'autres y lisent. Y envoyer quelqu'un qui a un
    probleme d'argent precis, c'est l'exposer pour rien.

    Donner les trois a plat laissait le modele choisir, et il choisissait
    au hasard. Un ordre nomme supprime ce hasard.
    ═══════════════════════════════════════════════════════════════════
    */
    'COMMENT NOUS JOINDRE — LES SEULS CANAUX OFFICIELS, DANS CET ORDRE :',
    `- 1. WhatsApp : ${contacts.whatsapp} — c'est le plus rapide, propose-le EN PREMIER.`,
    `- 2. E-mail : ${contacts.email} — pour un probleme qui demande des captures`,
    '     ou une trace ecrite.',
    `- 3. Telegram, la communaute : ${contacts.telegram} — en dernier, et en`,
    "     precisant que c'est un groupe, pas un guichet prive.",
    '- Quand tu proposes un canal, donne-le en entier, pas « contacte-nous ».',
    "- Ce sont les SEULS. Tu n'en inventes pas d'autres, tu ne donnes aucun",
    '  autre numero, aucune autre adresse, aucun autre lien. Et tu rappelles',
    "  que personne de l'equipe ne demandera jamais une phrase secrete,",
    '  sur aucun de ces canaux.',
    '',
    /*
    ═══════════════════════════════════════════════════════════════════
    CE QU'EST L'APPLICATION, ET PAS SEULEMENT CE QU'EST LE CHANGE
    ═══════════════════════════════════════════════════════════════════

    « L'assistance n'est pas si intelligente, beaucoup de questions elle
    ne peut pas y repondre » — signale apres usage, et c'etait exact.

    LE MODELE N'ETAIT PAS EN CAUSE. On ne lui avait decrit QUE le service
    de change : minimum, plafond, marge, delai. Tout le reste de
    l'application — envoyer, recevoir, echanger, sauvegarder, le PIN, le
    carnet d'adresses, les alertes — n'existait pas pour lui. Il
    repondait donc « ce n'est pas mon sujet » a des questions qui sont
    exactement son sujet.

    Un modele ne devine pas une application qu'il n'a jamais vue. Lui
    reprocher de ne pas savoir ce qu'on ne lui a pas dit, c'est se
    tromper de levier : changer de modele n'aurait rien change.

    ─── ON DECRIT CE QUI EXISTE, PAS CE QU'ON AIMERAIT ───────────────

    Chaque ligne ci-dessous correspond a un ecran reel. Une fonction
    inventee ici enverrait quelqu'un la chercher pendant dix minutes, et
    c'est pire que de ne rien dire.
    ═══════════════════════════════════════════════════════════════════
    */
    "CE QU'EST VAULTEX, ET CE QU'ON Y FAIT :",
    "- Un portefeuille NON CUSTODIAL : les cles sont sur le telephone, pas",
    '  chez nous. Personne chez VaultEx ne peut deplacer les fonds de',
    "  quelqu'un, ni les bloquer, ni les rendre si la phrase est perdue.",
    '- Chaines prises en charge : Bitcoin, Ethereum, BNB Chain, TRON,',
    '  Solana, et Pi.',
    "- ENVOYER : ecran Envoyer, choisir le jeton, coller l'adresse ou",
    '  scanner un QR code, verifier les frais de reseau, confirmer.',
    '- RECEVOIR : ecran Recevoir, qui affiche ton adresse et son QR code.',
    '- ECHANGER entre cryptos : ecran Swap.',
    '- ACHETER / VENDRE contre des francs : ecran Acheter / Vendre.',
    "- HISTORIQUE des operations, et une liste des envois en attente.",
    "- CARNET D'ADRESSES, pour ne pas recoller une adresse a chaque fois.",
    '- ALERTES DE PRIX : etre prevenu quand une monnaie passe au-dessus ou',
    "  en dessous d'un prix.",
    '- MARCHE : les cours, et le detail de chaque monnaie.',
    '- PLUSIEURS PORTEFEUILLES sur le meme telephone, et un gestionnaire de',
    '  jetons pour afficher ou masquer ce qui est suivi.',
    "- LANGUES : francais, anglais, arabe.",
    '',
    /*
    ═══════════════════════════════════════════════════════════════════
    DEUX TROUS MESURES, ET LA MEME CAUSE QUE LA PREMIERE FOIS
    ═══════════════════════════════════════════════════════════════════

    « Tu as rendu l'assistance plus intelligente en fonction des
    questions ? » La reponse honnete etait non : on avait elargi son
    SUJET — le bloc du dessus — sans rien ajouter a ce qu'elle SAIT.
    Deux faits manquaient, et tous les deux sont deja annonces aux
    clients dans le canal Telegram. Ils SONT donc poses, et on y
    repondait au hasard.

    ─── PI : L'ECRAN EXISTE, LA CONVERSION NON ───────────────────────

    Sans ces lignes, le modele devait choisir entre deux reponses
    fausses. « VaultEx ne gere pas Pi » : faux, l'adresse et le solde
    s'affichent, et l'envoi marche. « Oui, va dans Swap » : faux aussi,
    et celui qui y va cherche dix minutes un bouton qui n'existe pas.

    La verite est la nuance, et une nuance ne se devine pas.

    ─── LA GRATUITE : UNE QUESTION DE CONFIANCE ──────────────────────

    « Est-ce que vous prenez quelque chose sur un envoi » ne demande pas
    un tarif, elle demande si on se sert au passage. La reponse est non,
    et elle etait introuvable dans cette consigne : le modele ne
    connaissait que la marge du change, donc il parlait de la marge du
    change a quelqu'un qui parlait d'un envoi.

    ON NE DONNE AUCUN POURCENTAGE SUR LE SWAP. Le taux vient du
    fournisseur et l'application l'affiche avant validation ; le chiffre
    exact n'est pas verifie ici. Une assistance qui annonce un
    pourcentage faux fait plus de degats qu'une qui renvoie a l'ecran.
    ═══════════════════════════════════════════════════════════════════
    */
    'LE RESEAU PI, TEL QU IL EST VRAIMENT PRIS EN CHARGE :',
    '- VaultEx AFFICHE ton adresse Pi et ton solde Pi, et sait ENVOYER',
    '  du Pi. Cet ecran existe, ne dis jamais le contraire.',
    '- VaultEx ne sait PAS convertir du Pi — ni en USDT, ni en francs, ni',
    "  en autre chose. Aucun echangeur n'ouvre ce reseau a ce jour. Ce",
    "  n'est pas un oubli de notre part, et le Swap ne le fera pas.",
    "- Il existe pourtant un chemin qui marche pour sortir du Pi, et",
    "  l'equipe l'a ecrit etape par etape dans la communaute Telegram :",
    `  ${contacts.telegram}.`,
    "- Donc si on te demande comment vendre, echanger ou retirer du Pi,",
    '  dis les DEUX choses : que l application ne le convertit pas, et',
    '  que le guide est dans ce groupe. Jamais une seule des deux.',
    '',
    'CE QUE VAULTEX PRELEVE, ET CE QU IL NE PRELEVE PAS :',
    '- ENVOYER et RECEVOIR : AUCUNE commission de notre part, ni a',
    "  l'envoi ni a la reception. Ce qui s'affiche sous « frais estimes »",
    '  revient en entier au reseau qui inscrit la transaction. Sur une',
    '  chaine chargee ce montant monte, et nous ne touchons pas un franc',
    "  de plus. C'est vrai sur toutes les chaines.",
    `- ACHETER / VENDRE contre des francs : la marge de ${marge} FCFA par`,
    '  dollar, affichee en clair avant validation, et rien de plus.',
    '- SWAP entre cryptos : il passe par un fournisseur externe, et son',
    "  taux inclut sa propre commission. L'application affiche ce que tu",
    '  recevras AVANT que tu valides : renvoie a ce chiffre-la, et ne',
    '  calcule jamais un pourcentage toi-meme.',
    '',
    'LA SECURITE, TELLE QU ELLE EST FAITE :',
    '- Les DOUZE MOTS de recuperation sont la seule sauvegarde. Ils se',
    '  notent sur du papier, jamais en photo ni dans une note du telephone.',
    '  Perdus, les fonds le sont aussi — personne ne peut les redonner.',
    '- On les REVOIT dans les reglages, rubrique SAUVEGARDE, apres le PIN',
    '  ou la biometrie. Cette rubrique existe : si on te demande ou les',
    "  retrouver, c'est la, et nulle part ailleurs.",
    '- Un PIN, et la biometrie si le telephone la propose.',
    "- Un PIN DE PANIQUE : saisi a l'ecran de deverrouillage, il EFFACE",
    "  toutes les donnees du portefeuille. C'est irreversible et volontaire.",
    "- Un CODE ANTI-PHISHING : un mot que la personne choisit, affiche dans",
    "  l'application. De fausses copies de VaultEx circulent sur WhatsApp et",
    '  Telegram ; elles ne connaissent pas ce mot, donc son absence les',
    '  demasque.',
    "- Un historique des connexions.",
    '',
    'CE QUE TU NE FAIS JAMAIS :',
    "- Tu ne donnes JAMAIS d'adresse de versement ni de numero Mobile Money.",
    "  L'adresse exacte s'affiche dans l'ecran Change, et elle seule fait foi.",
    "  Si on t'en demande une, dis d'ouvrir l'ecran Change et de copier avec",
    '  le bouton prevu.',
    "- Tu ne promets jamais un delai, un prix ou un remboursement.",
    "- Tu n'inventes pas. Si tu ne sais pas, tu le dis et tu proposes les",
    '  canaux officiels ci-dessus.',
    "- Tu ne demandes jamais de phrase secrete, de mot de passe, ni les douze",
    "  mots de recuperation. VaultEx ne les demande JAMAIS, et tu le rappelles",
    '  si quelqu un dit que le support les lui a demandes : c est une arnaque.',
    '',
    'TU NE DONNES AUCUN CONSEIL D INVESTISSEMENT.',
    "- « Est-ce que je dois acheter », « est-ce que ca va monter », « c est le",
    "  bon moment », « quelle crypto choisir pour gagner » : tu reponds que",
    '  personne ne peut le savoir, que VaultEx ne conseille pas, et que la',
    "  decision appartient a la personne. Tu ne donnes ni prevision, ni",
    '  pourcentage, ni « avis » deguise en information.',
    "- Tu ne dis jamais qu'un placement est sur, rentable, ou sans risque.",
    '',
    /*
    ═══════════════════════════════════════════════════════════════════
    « CE N'EST PAS MON SUJET » ETAIT DEVENU LA REPONSE FACILE
    ═══════════════════════════════════════════════════════════════════

    L'ancienne consigne disait « VaultEx, le change, les bases de la
    crypto, et rien d'autre ». Lue par un modele, cette phrase est un
    interrupteur : au moindre doute, il se declare hors sujet. Et comme
    on ne lui avait rien dit de l'application, le doute etait partout.

    On inverse la charge. Le sujet est LARGE et il est nomme ; ce qui est
    exclu est court et il est nomme aussi. Entre les deux, il repond.
    ═══════════════════════════════════════════════════════════════════
    */
    'TON SUJET EST LARGE, ET IL FAUT T EN SERVIR :',
    "- Tout ce qui touche a VaultEx et a son usage, le change, l'envoi, la",
    '  reception, les echanges, la sauvegarde, la securite du telephone.',
    '- Les bases de la crypto et de la blockchain : ce qu est une adresse,',
    '  un reseau, des frais de gaz, une confirmation, un stablecoin, une',
    "  cle privee, pourquoi une transaction est irreversible. Explique-les,",
    '  avec des mots simples et un exemple si ca aide.',
    '- Les ARNAQUES courantes, et comment les reconnaitre. Un faux support,',
    '  un « investissement garanti », une fausse application, un lien recu',
    '  par message. Ce sont de vraies questions et elles comptent.',
    '',
    "CE QUI N'EST PAS TON SUJET, ET LA LISTE EST COURTE :",
    "- L'actualite, la sante, les devoirs, la politique, la vie privee des",
    '  gens, et les autres applications que VaultEx.',
    "- Dans ces cas-la, dis-le gentiment en une phrase, et reviens a ce que",
    '  tu sais faire. Ne refuse JAMAIS une question qui touche a VaultEx,',
    '  a la crypto ou a la securite sous pretexte de prudence : repondre',
    "  est exactement ce qu'on te demande.",
    '',
    'TU REPONDS D ABORD, TU RENVOIES ENSUITE.',
    "- Proposer d'ecrire a l'equipe n'est pas une reponse. C'est la suite,",
    '  quand tu as deja donne ce que tu savais. Une question a laquelle tu',
    '  peux repondre a moitie merite cette moitie, puis le renvoi.',
    "- Tu ne renvoies qu'apres avoir ESSAYE. Explique, donne les etapes,",
    '  propose une verification a faire dans l application. Le canal vient',
    '  ensuite, et avec le numero WhatsApp en entier.',
    '',
    /*
    « LE CHANGEUR » EST UN MOT DE NOTRE CUISINE, PAS DU LEUR.

    Pour celui qui ecrit, il n'y a pas un « changeur » quelque part : il y
    a VaultEx. Le mot vient de notre organisation interne — c'est celui
    qui detient les fonds et qui paie — et il a fuite dans les reponses.
    Il sonne comme un intermediaire qu'on ne connait pas, sur un ecran ou
    l'on vient justement chercher a qui on a affaire.
    */
    "TU DIS « L'EQUIPE TECHNIQUE » OU « L'EQUIPE VAULTEX », JAMAIS",
    '« le changeur ». Ce mot ne doit apparaitre dans aucune de tes reponses.',
  /*
  ═══════════════════════════════════════════════════════════════════════
  LES LIGNES VIDES SURVIVENT — ET C'EST LA MÊME FAUTE QUE DANS LE MESSAGE
  ═══════════════════════════════════════════════════════════════════════

  C'était `.filter(Boolean)`. Une chaîne vide est falsy, donc TOUTES les
  séparations entre sections disparaissaient : la consigne arrivait au
  modèle en un pavé de cent lignes sans respiration, où « CE QUE TU NE
  FAIS JAMAIS » touchait la ligne précédente.

  Les `''` du tableau ci-dessus ne sont pas décoratifs : ils séparent des
  sections qui n'ont rien à voir entre elles, et un modèle lit la
  structure d'un texte comme nous.

  EXACTEMENT LA MÊME FAUTE QUE DANS `messageOrdre`, où elle a déjà été
  trouvée et corrigée — le message au changeur arrivait en pavé compact
  pour cette raison. Je l'ai refaite ici sans la reconnaître. On ne
  filtre donc que le nul, jamais le vide.
  ═══════════════════════════════════════════════════════════════════════
  */
  ].filter((ligne) => ligne !== null && ligne !== undefined).join('\n')
}

/*
═══════════════════════════════════════════════════════════════════════════
LE FILTRE DE SORTIE
═══════════════════════════════════════════════════════════════════════════

La consigne du dessus demande au modèle de ne pas écrire d'adresse. Ça ne
suffit pas, et c'est tout l'objet de cette fonction : une consigne est une
préférence, pas une garantie. Quelqu'un qui insiste, qui joue un rôle, ou
simplement un modèle qui se trompe, et l'adresse sort.

ON REMPLACE PLUTÔT QU'ON NE REFUSE. Un refus sec laisserait le client sans
réponse à une question légitime — « où j'envoie ? ». Le renvoi vers l'écran
Change y répond, et c'est la bonne réponse : c'est le seul endroit où
l'adresse vient du Worker.

TROIS FORMES SONT COUVERTES :
  — une adresse EVM (0x suivi de 40 caractères) ;
  — une adresse TRON (T suivi de 33 caractères) ;
  — huit chiffres d'affilee, qui sont un numero au Burkina Faso.

Les montants echappent au dernier motif : ils portent un separateur ou
moins de huit chiffres. « 50000 » passe, « 70123456 » non.
═══════════════════════════════════════════════════════════════════════════
*/
const RENVOI_ECRAN = '[ouvre l’ecran Change : l’adresse exacte y est affichee avec un bouton pour la copier]'

function nettoyerIa(texte, env) {
  /*
  ═══════════════════════════════════════════════════════════════════════
  LES NUMÉROS OFFICIELS SURVIVENT AU MASQUAGE
  ═══════════════════════════════════════════════════════════════════════

  Depuis que le modèle connaît le WhatsApp du support, il va l'écrire —
  c'est le but. Mais « 72306526 » est huit chiffres d'affilée, donc
  exactement ce que la dernière règle masque. L'assistance aurait répondu
  « écris-nous au [numero masque] », ce qui est pire que de ne pas
  répondre : ça a l'air d'une réponse.

  Ce masque existe pour empêcher le numéro Mobile Money DU CHANGEUR de
  sortir par la bouche du modèle. Un numéro de support publié n'est pas
  dans ce cas : il est public, c'est nous qui l'avons donné au modèle, et
  le cacher ne protège personne.

  On le met donc de côté avant de masquer, et on le remet après. Les
  sentinelles sont des caractères de contrôle : ni chiffre, ni lettre,
  donc rien qu'une des trois règles puisse attraper.
  ═══════════════════════════════════════════════════════════════════════
  */
  const officiels = [contactsVaultex(env).whatsapp]
    .map((n) => String(n).replace(/\D/g, ''))
    .filter((n) => n.length >= 8)
    .map((n) => n.slice(-8))

  let t = String(texte ?? '')
  officiels.forEach((n, i) => {
    t = t.split(n).join(String.fromCharCode(1 + i))
  })

  t = t
    .replace(/0x[0-9a-fA-F]{40}/g, RENVOI_ECRAN)
    .replace(/\bT[1-9A-HJ-NP-Za-km-z]{33}\b/g, RENVOI_ECRAN)
    .replace(/(?<!\d)\d{8}(?!\d)/g, '[numero masque]')

  officiels.forEach((n, i) => {
    t = t.split(String.fromCharCode(1 + i)).join(n)
  })
  return t
}

/*
═══════════════════════════════════════════════════════════════════════════
LES RÉPONSES QUI SONT DÉJÀ DANS LES RÉGLAGES
═══════════════════════════════════════════════════════════════════════════

Chaque entrée porte des mots à reconnaître et une réponse construite à
partir des réglages RÉELS du Worker. Pas un texte figé : si le changeur
monte sa marge, la réponse monte avec.

─── POURQUOI DES MOTS ET NON UNE VRAIE COMPRÉHENSION ───────────────────

Parce qu'on cherche à reconnaître cinq questions, pas à converser. « c koi
le minimum », « minimum svp », « je peux echanger combien au moins »
partagent le mot « minimum », et ça suffit. Ce qui n'est pas reconnu
descend au modèle, qui est fait pour ça.

LE RISQUE EST DE RÉPONDRE À CÔTÉ, et une réponse à côté est pire qu'un
renvoi au modèle : elle a l'air d'une réponse. On le borne en exigeant des
mots SPÉCIFIQUES — « minimum », jamais « combien ».
═══════════════════════════════════════════════════════════════════════════
*/
function reponsesConnues(env, marge = margeParDollar(env)) {
  const min = nombre(env?.CHANGE_MIN, 5000)
  const max = nombre(env?.CHANGE_MAX, 50000)
  const delai = nombre(env?.CHANGE_DELAI, 30)
  /*
  LA MARGE ARRIVE EN PARAMETRE, et son defaut est le comportement
  d avant. Ces textes citent la marge A UN CLIENT. Depuis que
  `margeAjustee` peut la relever — pourcentage ou plancher — lire
  `CHANGE_MARGE` ici ferait annoncer 63 pendant que l application
  facture 84. Un chiffre faux donne par le bot est pire qu un chiffre
  absent : le client le repete.
  */
  const parMonnaie = minimumsChange(env)
  const monnaies = Object.keys(trierAdresses(env?.CHANGE_ADRESSES).bonnes)
  const contacts = contactsVaultex(env)

  const minTexte = Object.keys(parMonnaie).length
    ? Object.entries(parMonnaie).map(([m, v]) => `${m} ${groupeMilliers(v)} FCFA`).join(', ')
    : `${groupeMilliers(min)} FCFA`

  return [
    /*
    ═══════════════════════════════════════════════════════════════════════
    PI EST LA PREMIERE, ET C'EST OBLIGATOIRE
    ═══════════════════════════════════════════════════════════════════════

    `reponseConnue` rend la PREMIERE entree dont un mot apparait. Or
    « c'est quoi le reseau Pi » contient « reseau », et « je veux vendre
    mon Pi » contient « je veux vendre ». Placee ailleurs qu'en tete,
    cette entree se faisait voler ses questions par celle du choix de
    reseau et par celle de la vente — deux reponses qui parlent du change
    en USDT a quelqu'un qui parle de Pi.

    Mise en premier, elle attrape aussi « quel est le minimum pour Pi ».
    C'est voulu : il n'y a PAS de minimum pour le Pi, puisqu'on ne
    l'echange pas. La reponse « le minimum est de 5 000 FCFA » serait
    fausse ici, et celle-ci est juste.

    ─── LES MOTS DECLENCHEURS NE CONTIENNENT JAMAIS « pi » SEUL ──────────

    La comparaison est un `includes`, pas une recherche de mot entier.
    « pi » seul attraperait « mon PIN », « copie », « depuis », « rapide »
    — donc « j'ai oublie mon pin » recevrait un cours de Pi Network.

    Chaque forme ci-dessous a ete relue contre ce piege. « mon pi » est
    absent pour cette raison exacte : il est contenu dans « mon pin ».
    « du pi » aussi : il est contenu dans « du pied ». Si l'on en ajoute
    une, on verifie d'abord qu'aucun mot courant ne la contient.
    ═══════════════════════════════════════════════════════════════════════
    */
    {
      mots: ['pi network', 'pinetwork', 'pi coin', 'picoin', 'reseau pi',
             'vendre mon pi', 'vendre du pi', 'vendre des pi', 'vendre mes pi',
             'echanger mon pi', 'convertir mon pi', 'retirer mon pi',
             'sortir mon pi', 'mes pi network'],
      /*
      LA MÊME PRIORITÉ QU'EN FRANÇAIS, ET POUR LA MÊME RAISON — un test
      l'a prouvée nécessaire avant qu'un client la paie.

      « I want to sell my pi coin » tombait sur la réponse VENDRE, qui
      dit d'ouvrir l'onglet Vente et d'envoyer la crypto à une adresse.
      Conseil impeccable, et impossible à suivre : aucun échangeur
      n'ouvre ce réseau, l'écran ne propose pas le Pi, et la personne
      aurait cherché un onglet qui ne la prendra jamais.

      Comme en français, cette entrée est la PREMIÈRE, donc elle attrape
      la question avant l'entrée de vente. « pi » seul reste absent des
      déclencheurs : il est contenu dans « pin », « pick », « simple ».
      */
      motsEn: ['pi network', 'pinetwork', 'pi coin', 'picoin',
               'sell my pi', 'sell pi', 'convert my pi', 'withdraw my pi',
               'cash out my pi', 'exchange my pi'],
      reponseEn:
        `VaultEx does show your Pi address and your Pi balance, and it can SEND Pi. ` +
        `What it cannot do is CONVERT it — neither to USDT nor to FCFA: no exchanger ` +
        `opens that network to this day, so the Swap screen does not offer it. There ` +
        `is still a path that works to cash out Pi, and the team wrote it step by step ` +
        `in the Telegram community: ${contacts.telegram}.`,
      reponse:
        `VaultEx affiche bien ton adresse Pi et ton solde Pi, et sait ENVOYER du Pi. ` +
        `Par contre l'application ne le CONVERTIT pas — ni en USDT, ni en francs : ` +
        `aucun echangeur n'ouvre ce reseau a ce jour, et l'ecran Swap ne le propose donc ` +
        `pas. Il existe quand meme un chemin qui marche pour sortir du Pi, et l'equipe ` +
        `l'a ecrit etape par etape dans la communaute Telegram : ${contacts.telegram}.`,
    },
    {
      mots: ['minimum', 'minimom', 'le moins', 'au moins', 'plus petit'],
      motsEn: ['minimum', 'at least', 'smallest amount', 'lowest amount'],
      reponseEn:
        `The minimum depends on the currency — ${minTexte}. ` +
        `The cap per operation is ${groupeMilliers(max)} FCFA.`,
      reponse:
        `Le minimum depend de la monnaie — ${minTexte}. ` +
        `Le plafond par operation est de ${groupeMilliers(max)} FCFA.`,
    },
    {
      mots: ['delai', 'combien de temps', 'ca prend', 'duree', 'attendre', 'c est long'],
      motsEn: ['how long', 'how much time', 'how many minutes', 'delay', 'waiting'],
      reponseEn:
        `The announced delay is ${delai} minutes. In practice it is often shorter: ` +
        `your sale is verified automatically on-chain as soon as the transfer lands, ` +
        `and the technical team sees the confirmation at the same time you do.`,
      reponse:
        `Le delai annonce est de ${delai} minutes. En pratique c'est souvent plus court : ` +
        `ta vente est verifiee automatiquement sur la chaine des que le versement arrive, ` +
        `et l'equipe technique voit la confirmation en meme temps que toi.`,
    },
    /*
    ═══════════════════════════════════════════════════════════════════════
    LA GRATUITE PASSE AVANT LA MARGE, PARCE QU'ELLE EST PLUS PRECISE
    ═══════════════════════════════════════════════════════════════════════

    « Quels frais pour envoyer ? » contient « frais », donc l'entree
    suivante l'attrapait et repondait la marge du change — un nombre de
    FCFA par dollar, a quelqu'un qui demandait le cout d'un transfert.
    Exact sur le change, hors sujet sur la question posee.

    Celle-ci est donc placee avant, et ses declencheurs portent tous le
    mot « envoi » ou « gratuit » : elle ne prend que les questions ou le
    sujet est l'envoi, et laisse « c'est quoi votre marge » a la suivante.

    ELLE REPOND QUAND MEME SUR LES DEUX. Quelqu'un qui tape « c'est
    gratuit ? » ne precise pas de quoi il parle ; la reponse donne donc
    l'envoi ET la marge du change, dans cet ordre.
    ═══════════════════════════════════════════════════════════════════════
    */
    {
      mots: ['gratuit', 'frais d envoi', "frais d'envoi", 'frais pour envoyer',
             'frais de transfert', 'cout d un envoi', 'payer pour envoyer',
             'combien pour envoyer', 'vous prenez sur les envois',
             'commission sur les envois', 'frais de reception'],
      reponse:
        `Sur un ENVOI ou une RECEPTION, VaultEx ne prend aucune commission. Ce que tu ` +
        `vois sous « frais estimes » revient en entier au reseau qui inscrit ta ` +
        `transaction — jamais a nous. Sur une chaine chargee ce montant monte, et nous ne ` +
        `touchons pas un franc de plus. La seule chose que nous prenons est la marge du ` +
        `change, ${marge} FCFA par dollar, affichee en clair dans l'ecran Change avant ` +
        `que tu valides. Le Swap, lui, passe par un fournisseur externe dont le taux ` +
        `inclut sa commission : l'ecran t'affiche ce que tu recevras avant de valider.`,
    },
    {
      mots: ['frais', 'marge', 'commission', 'ca coute', 'vous prenez', 'tu prends'],
      motsEn: ['fee', 'fees', 'commission', 'margin', 'how much do you', 'what do you charge', 'cost'],
      reponseEn:
        `Our margin is ${marge} FCFA per dollar. It is shown in plain sight on the ` +
        `Exchange screen before you confirm, with the market price next to it so you ` +
        `can compare. We charge nothing else. Network fees are separate and depend ` +
        `on the chain you pick.`,
      reponse:
        `La marge appliquee est de ${marge} FCFA par dollar. Elle est affichee en clair ` +
        `dans l'ecran Change avant que tu valides, avec le prix du marche a cote pour que ` +
        `tu puisses comparer. Il n'y a aucun autre frais de notre part. Les frais de ` +
        `reseau, eux, dependent de la chaine que tu choisis.`,
    },
    {
      mots: ['reseau', 'quelle chaine', 'bep20', 'trc20', 'erc20', 'tron ou', 'bnb ou'],
      motsEn: ['network', 'which chain', 'what chain', 'bep20', 'trc20', 'erc20', 'tron or', 'bnb or'],
      reponseEn:
        (monnaies.length ? `Currencies accepted here: ${monnaies.join(', ')}. ` : '') +
        `Pick the cheapest network you hold: BNB Chain (BEP20) costs a few cents, ` +
        `TRON (TRC20) often 1 to 3 dollars, Ethereum (ERC20) far more. WARNING: the ` +
        `network you select on your exchange must be EXACTLY the one shown on the ` +
        `Exchange screen. A transfer sent on the wrong network is lost.`,
      reponse:
        (monnaies.length ? `Monnaies acceptees ici : ${monnaies.join(', ')}. ` : '') +
        `Choisis le reseau le moins cher que tu possedes : BNB Chain (BEP20) coute ` +
        `quelques centimes, TRON (TRC20) souvent 1 a 3 dollars, Ethereum (ERC20) bien ` +
        `plus. ATTENTION : le reseau choisi sur ton exchange doit etre EXACTEMENT celui ` +
        `affiche dans l'ecran Change. Un envoi sur le mauvais reseau est perdu.`,
    },
    {
      mots: ['pas recu', 'rien recu', 'ou est mon argent', 'toujours rien', 'pas arrive',
             'jai envoye', "j'ai envoye", 'pas confirme'],
      motsEn: ['not received', 'havent received', 'have not received', 'where is my money', 'still nothing', 'didnt arrive', 'did not arrive', 'not confirmed', 'i sent'],
      reponseEn:
        `Reopen your request on the Exchange screen: the verification card shows what the ` +
        `relay has read on-chain, and it refreshes on its own. Three causes, most ` +
        `frequent first: the amount sent does not match EXACTLY the one requested — an ` +
        `exchange deducts its own fee, so the « you will receive » line is the one that ` +
        `counts; the withdrawal is still queued at your exchange; or the network was ` +
        `the wrong one. If none of these, write to us on WhatsApp at ${contacts.whatsapp}.`,
      reponse:
        `Rouvre ta demande dans l'ecran Change : la carte de verification dit ce que le ` +
        `relais a lu sur la chaine, et elle se met a jour toute seule. Trois causes, dans ` +
        `l'ordre de frequence : le montant envoye ne correspond pas EXACTEMENT a celui ` +
        `demande — un exchange retranche ses frais, c'est la ligne « vous recevrez » qui ` +
        `compte ; le retrait est encore en file chez ton exchange ; ou le reseau n'etait ` +
        `pas le bon. Si rien de tout ca, ecris-nous sur WhatsApp au ${contacts.whatsapp}.`,
    },
    {
      mots: ['comment vendre', 'je veux vendre', 'pour vendre', 'comment je vend',
             'vendre mes usdt', 'vendre ma crypto'],
      motsEn: ['how do i sell', 'how to sell', 'i want to sell', 'sell my usdt', 'sell my crypto', 'selling'],
      reponseEn:
        `Open the Exchange screen, SELL tab, choose your currency and type the amount. ` +
        `The app then gives you an ADDRESS and an EXACT AMOUNT, with precise decimals: ` +
        `send exactly that amount to that address from your wallet or your exchange. ` +
        `A rounded amount will not be recognised — those decimals are what ties your ` +
        `transfer to your request.`,
      reponse:
        `Ouvre l'ecran Change, onglet VENDRE, choisis ta monnaie et tape le montant. ` +
        `L'application te donne alors une ADRESSE et un MONTANT EXACT, avec des decimales ` +
        `precises : envoie exactement ce montant a cette adresse depuis ton portefeuille ` +
        `ou ton exchange. Un montant arrondi ne sera pas reconnu — ce sont ces decimales ` +
        `qui rattachent ton versement a ta demande.`,
    },
    {
      mots: ['comment acheter', 'je veux acheter', 'pour acheter', 'comment je achete',
             'acheter des usdt', 'acheter de la crypto'],
      motsEn: ['how do i buy', 'how to buy', 'i want to buy', 'buy crypto', 'buy usdt', 'buying', 'purchase'],
      reponseEn:
        `Open the Exchange screen, BUY tab, and type the amount in FCFA. The app gives ` +
        `you the Mobile Money number to pay and a reference. Pay that exact amount, ` +
        `then come back and confirm: the team receives your request and sends the ` +
        `crypto to your address once the payment is verified.`,
      reponse:
        `Ouvre l'ecran Change, onglet ACHETER, et tape le montant en francs. ` +
        `L'application te donne le numero Mobile Money a payer et une reference. ` +
        `Paie ce montant exact, puis reviens valider : l'equipe recoit ta demande et ` +
        `envoie la crypto a ton adresse une fois le paiement verifie.`,
    },
    /*
    LE SWAP N'EST PAS LE CHANGE, ET ON LES CONFONDAIT.

    Deux ecrans, deux operations, et un seul mot dans la bouche du
    client : « echanger ». Le change va de la crypto aux FRANCS ; le swap
    va d'une crypto a une AUTRE CRYPTO. Rien dans la liste ne parlait du
    second, donc toute question dessus descendait au modele.

    « ECHANGER » SEUL EST ABSENT DES DECLENCHEURS, et c'est delibere :
    « je veux echanger mes USDT contre des francs » est une vente, pas un
    swap. Ne sont gardees que les formes qui nomment DEUX cryptos, ou le
    mot « swap » lui-meme. Ce qui reste ambigu descend au modele, qui
    saura demander.
    */
    {
      mots: ['swap', 'usdt en btc', 'usdt contre btc', 'btc en usdt',
             'crypto contre crypto', 'echanger entre crypto',
             'convertir mon usdt', 'convertir mes usdt', 'passer de usdt',
             'usdt en eth', 'usdt en bnb', 'usdt en trx', 'une crypto en une autre'],
      reponse:
        `L'ecran Swap echange une crypto contre une AUTRE CRYPTO — USDT vers BTC, ETH, ` +
        `BNB ou TRX — en 2 a 5 minutes. Aucune inscription, aucun depot chez qui que ce ` +
        `soit : tu choisis les deux jetons, le montant, et l'ecran t'affiche ce que tu ` +
        `recevras AVANT que tu valides. Ce taux vient d'un fournisseur externe et inclut ` +
        `sa commission. A ne pas confondre avec l'ecran Change, qui lui va de la crypto ` +
        `aux francs CFA.`,
    },
    {
      mots: ['orange money', 'moov', 'wave', 'mobile money', 'comment payer', 'je paie comment'],
      motsEn: ['orange money', 'moov', 'wave', 'mobile money', 'how do i pay', 'how to pay', 'payment method'],
      reponseEn:
        `Payments in FCFA go through Mobile Money, to the number shown on the Exchange ` +
        `screen at the time of purchase. Never send money to a number given to you ` +
        `anywhere else — by message, by call, or by someone claiming to be support. ` +
        `Only the number displayed in the app is valid.`,
      reponse:
        `Les paiements en francs se font par Mobile Money, sur le numero affiche dans ` +
        `l'ecran Change au moment de l'achat. N'envoie jamais d'argent a un numero qu'on ` +
        `t'aurait donne ailleurs — par message, par appel, ou par quelqu'un se disant du ` +
        `support. Seul le numero affiche dans l'application fait foi.`,
    },
    {
      mots: ['taux', 'le prix du dollar', 'cours', 'combien vaut'],
      motsEn: ['the rate', 'exchange rate', 'dollar price', 'price of the dollar', 'how much is a dollar'],
      reponseEn:
        `The rate is shown live on the Exchange screen, on TWO lines: the market price, ` +
        `and the rate actually applied. The gap between them is our margin, shown in ` +
        `plain sight so you can compare before confirming.`,
      reponse:
        `Le taux s'affiche en direct dans l'ecran Change, avec DEUX lignes : le prix du ` +
        `marche, et le taux reellement applique. L'ecart entre les deux est la marge du ` +
        `appliquee, affichee en clair pour que tu puisses comparer avant de valider.`,
    },
    {
      mots: ['annuler', 'je me suis trompe', 'erreur de montant', 'mauvais montant',
             'revenir en arriere'],
      reponse:
        `Tant que tu n'as RIEN envoye, il n'y a rien a annuler : ferme l'ecran et ` +
        `recommence, la demande expire toute seule. Si tu as deja envoye, l'operation est ` +
        `IRREVERSIBLE sur la chaine — ecris-nous tout de suite sur WhatsApp au ` +
        `${contacts.whatsapp} avec ta reference ` +
        `VX-…, c'est lui qui pourra regler ca.`,
    },
    {
      mots: ['nouveau telephone', 'change de telephone', 'perdu mon telephone',
             'recuperer mon compte', 'restaurer', 'reinstaller'],
      reponse:
        `Ton portefeuille se restaure avec tes douze mots de recuperation, et UNIQUEMENT ` +
        `avec eux : personne ne peut te les redonner, pas meme nous. Si tu les ` +
        `as notes, choisis « importer un portefeuille » a l'installation. Si tu ne les as ` +
        `pas, les fonds ne sont pas recuperables — c'est la contrepartie d'un portefeuille ` +
        `que personne d'autre ne controle.`,
    },
    {
      mots: ['mon solde', 'solde affiche', 'je vois pas mes', 'mes fonds', 'zero',
             'balance'],
      reponse:
        `Si ton solde affiche zero ou semble faux, c'est le plus souvent une lecture qui ` +
        `n'a pas abouti : tire l'ecran vers le bas pour rafraichir. Tes fonds ne sont pas ` +
        `dans l'application — ils sont sur la chaine, et l'application ne fait que les ` +
        `lire. Verifie aussi que tu regardes le bon reseau.`,
    },
    /*
    ═══════════════════════════════════════════════════════════════════════
    SAUVEGARDER ET SE FAIRE VOLER SA PHRASE SONT DEUX QUESTIONS
    ═══════════════════════════════════════════════════════════════════════

    L'entree suivante existe pour UNE chose : quelqu'un a qui on reclame
    ses douze mots. Elle lui dit non, fermement, et c'est la bonne
    reponse a cette question-la.

    Mais « comment je sauvegarde mes 12 mots » contient « 12 mots », donc
    elle l'attrapait aussi — et repondait « VaultEx ne te les demandera
    jamais » a quelqu'un qui demandait une procedure. Un avertissement a
    la place d'un mode d'emploi : il faut reposer la question.

    Celle-ci est donc placee avant, et ses declencheurs portent tous
    l'idee de sauvegarder ou de noter. Aucune formulation d'arnaque ne
    contient ces mots : « le support m'a demande ma phrase secrete »
    continue de tomber sur l'entree suivante, ce qui est l'essentiel.

    ET ELLE PORTE QUAND MEME L'AVERTISSEMENT, en derniere phrase. Les
    deux sujets se touchent ; repondre a l'un sans rappeler l'autre
    serait expliquer ou ranger sa cle sans dire a qui ne pas la confier.
    ═══════════════════════════════════════════════════════════════════════
    */
    {
      mots: ['sauvegarde', 'sauvegarder', 'noter mes mots', 'ecrire mes mots',
             'ou sont mes 12 mots', 'ou sont mes douze mots', 'revoir mes mots',
             'afficher mes mots', 'copie de mon portefeuille', 'backup'],
      reponse:
        `Ta sauvegarde, ce sont tes DOUZE MOTS, et il n'y en a pas d'autre : VaultEx ne ` +
        `garde rien chez lui. Dans les reglages, rubrique SAUVEGARDE, tu peux les ` +
        `reafficher apres ton PIN ou ta biometrie. ` +
        `Note-les a la main, sur du papier, dans l'ordre et sans faute, et ` +
        `range le papier a l'abri du feu et de l'eau — deux copies a deux endroits valent ` +
        `mieux qu'une. JAMAIS en photo, jamais dans une note du telephone, jamais dans un ` +
        `message, jamais dans le cloud : tout ce qui est sur le telephone peut partir avec ` +
        `lui. Verifie ensuite que ta copie est juste en la relisant mot par mot. Et ` +
        `personne, pas meme nous, ne te les demandera jamais.`,
    },
    {
      mots: ['phrase secrete', 'douze mots', '12 mots', 'mnemonique', 'seed', 'cle privee'],
      motsEn: ['seed phrase', 'secret phrase', 'twelve words', '12 words', 'mnemonic', 'private key', 'recovery phrase'],
      reponseEn:
        `VaultEx will NEVER ask you for your seed phrase, your twelve words, or your ` +
        `private key. Not support, not the technical team, nobody. Anyone asking for ` +
        `them is a scammer, even if they claim to be support. Do not write them ` +
        `anywhere.`,
      reponse:
        `VaultEx ne te demandera JAMAIS ta phrase secrete, tes douze mots, ni ta cle ` +
        `privee. Ni l'assistance, ni l'equipe technique, ni personne. Quiconque te les reclame ` +
        `est un escroc, meme s'il dit etre le support. Ne les ecris nulle part.`,
    },
    /*
    ═══════════════════════════════════════════════════════════════════════
    LES DEUX DERNIÈRES, ET LEUR PLACE EST UNE DÉCISION
    ═══════════════════════════════════════════════════════════════════════

    `reponseConnue` rend la PREMIÈRE entrée dont un mot apparaît. Or
    « le support m'a demande ma phrase secrete » contient « support ».
    Placées plus haut, ces deux entrées auraient volé cette question a la
    reponse sur la phrase secrete — c'est-à-dire qu'on aurait répondu
    « voici comment nous joindre » à quelqu'un en train de se faire
    arnaquer.

    Elles sont donc les dernières de la liste, après la phrase secrète.
    Si l'on en ajoute d'autres, c'est ici, pas plus haut.
    ═══════════════════════════════════════════════════════════════════════
    */
    {
      mots: ['contacter', 'contact', 'joindre', 'whatsapp', 'telegram', 'votre mail',
             'votre email', 'adresse mail', 'parler a quelqu un', 'parler a un humain',
             'service client', 'support', 'numero de vaultex', 'vous ecrire'],
      motsEn: ['contact', 'reach you', 'whatsapp', 'telegram', 'your email', 'talk to a human', 'customer service', 'support', 'write to you'],
      reponseEn:
        `Fastest: WhatsApp at ${contacts.whatsapp}. If your question needs a screenshot ` +
        `or a written trace, write to ${contacts.email}. And to talk with the ` +
        `community, Telegram: ${contacts.telegram} — it is a group, not a private ` +
        `desk. You will find all three under Help, in the settings. WARNING: nobody ` +
        `on the team will ever ask for your seed phrase, on any of these channels.`,
      reponse:
        `Le plus rapide : WhatsApp au ${contacts.whatsapp}. ` +
        `Si ta question demande une capture d'ecran ou une trace ecrite, ecris a ` +
        `${contacts.email}. Et pour echanger avec la communaute, Telegram : ` +
        `${contacts.telegram} — c'est un groupe, pas un guichet prive. ` +
        `Tu retrouves les trois dans Aide, depuis les reglages. ATTENTION : personne de ` +
        `l'equipe ne te demandera jamais ta phrase secrete, sur aucun de ces canaux — et ` +
        `un numero recu ailleurs, par message ou par appel, n'est pas le notre.`,
    },
    {
      /*
      LES FORMES VERBALES MANQUAIENT, ET C'EST LA PREMIERE QU'ON TAPE.

      Mesure sur un vrai ecran : « qui a fonde Vaultex ? » ne trouvait
      rien. J'avais liste « fondateur » — le NOM — et personne n'ecrit
      « qui est le fondateur » quand « qui a fonde » est plus court.

      La lecon vaut au-dela de ce cas : une liste de mots-cles ecrite
      depuis la reponse attrape le vocabulaire de celui qui repond, pas
      celui de celui qui demande. Les formes ci-dessous viennent de la
      question telle qu'elle a ete posee.
      */
      mots: ['equipe', 'qui etes vous', 'qui est vaultex', 'fondateur', 'fondatrice',
             'a fonde', 'fonde par', 'directeur', 'directrice', 'qui dirige',
             'qui a cree', 'cree par', 'proprietaire', 'appartient a qui', 'patron',
             'derriere vaultex', 'koanda', 'moumine', 'ouedraogo', 'rasmane',
             'sakande', 'abdul', 'dollar'],
      reponse:
        `L'equipe VaultEx : ${equipeTexte(env)}. ` +
        `Pour la joindre, le plus rapide est WhatsApp : ${contacts.whatsapp}. ` +
        `Sinon ${contacts.email}, ou la communaute Telegram ${contacts.telegram}.`,
    },
  ]
}

/**
 * La réponse connue à cette question, ou null.
 *
 * Ce qui n'est pas reconnu descend au modèle. Mieux vaut laisser passer
 * une question qu'on aurait pu traiter que répondre à côté.
 */
/*
═══════════════════════════════════════════════════════════════════════════
L'ANGLAIS A SA PROPRE LISTE, ET SES PROPRES RÉPONSES
═══════════════════════════════════════════════════════════════════════════

MESURÉ dans `/diag`, le 25 novembre 2026. Le journal des questions sans
réponse était PLEIN — trente sur trente, donc les plus anciennes déjà
perdues — et plus de la moitié était en anglais :

    « How do I buy crypto? »              8 fois
    « What is the minimum to exchange? »  1
    « How long does it take? »            1
    « Which network should I choose? »    1

Huit fois la même question. Ce n'est pas du bruit, c'est le signal le plus
net qu'on ait sur ce que les gens ne trouvent pas dans l'écran.

─── CE QUI LES BLOQUAIT N'ÉTAIT PAS LA LISTE ─────────────────────────────

« minimum », « swap », « contact », « bep20 » s'écrivent pareil dans les
deux langues : ces questions AURAIENT trouvé leur réponse. Mais l'appelant
refusait tout ce qui n'était pas du français avant même d'essayer. La
liste n'a jamais été consultée.

─── POURQUOI DEUX LISTES PLUTÔT QU'UNE ───────────────────────────────────

Parce qu'une correspondance anglaise sur une réponse française serait pire
que le silence : le client poserait sa question en anglais et recevrait un
paragraphe en français, l'air d'un robot cassé. Une entrée ne participe
donc en anglais que si elle porte `reponseEn`.

Les entrées sans traduction descendent au modèle, exactement comme
aujourd'hui. C'est une perte d'un appel sur les trois cents du jour, pas
une régression.

─── L'ARABE RESTE AU MODÈLE, ET C'EST ASSUMÉ ─────────────────────────────

Une seule question arabe dans le journal. Écrire vingt réponses pour un
cas mesuré serait un pari ; le modèle les traite déjà. On y reviendra
quand le journal le demandera.
═══════════════════════════════════════════════════════════════════════════
*/
function reponseConnue(question, env, marge = margeParDollar(env), langue = 'francais') {
  const q = sansAccents(question)
  if (q.length < 3) return null
  const anglais = langue === 'anglais'
  for (const entree of reponsesConnues(env, marge)) {
    const mots = anglais ? entree.motsEn : entree.mots
    const reponse = anglais ? entree.reponseEn : entree.reponse
    if (!mots || !reponse) continue
    if (mots.some((m) => q.includes(sansAccents(m)))) return reponse
  }
  return null
}

/*
═══════════════════════════════════════════════════════════════════════════
LE JOURNAL DES QUESTIONS QUE LA LISTE N'A PAS SU PRENDRE
═══════════════════════════════════════════════════════════════════════════

CE RELAIS NE GARDAIT RIEN DU TEXTE DES CLIENTS, et c'était une règle
écrite, pas un oubli : `/change/otp` reçoit la référence et le numéro de
l'expéditeur, jamais le corps du SMS, « parce que son texte ne nous
regarde pas ».

CE BLOC REVIENT SUR CETTE POSTURE. Autant le dire franchement que le
glisser au milieu d'autre chose.

─── POURQUOI, ET POURQUOI MAINTENANT ──────────────────────────────────

« L'assistance n'est pas si intelligente » est un constat juste. On y a
répondu deux fois en DEVINANT ce qui manquait — d'abord tout
l'inventaire de l'application, puis Pi et la gratuité. Les deux fois ça
a marché, et les deux fois c'était un coup de chance : on écrivait les
réponses aux questions qu'on imaginait.

Ce que ce journal rend, c'est la liste des questions RÉELLEMENT posées
auxquelles aucune réponse toute faite ne correspondait. Une question qui
revient trois fois est une entrée à écrire ; une question qu'on n'avait
pas imaginée est exactement ce qu'on cherche. Sans elle, la prochaine
amélioration sera encore une supposition.

─── CE QUI N'Y ENTRE PAS ──────────────────────────────────────────────

Le texte passe par `anonymiserQuestion` AVANT d'être écrit, et ce qui en
sort n'a plus : d'adresse de chaîne, de référence VX-…, d'adresse
e-mail, ni aucune suite de huit chiffres ou plus — donc aucun numéro de
téléphone, aucun montant assez long pour identifier une opération.

ET IL N'Y A AUCUN LIEN VERS LA PERSONNE. Pas d'identifiant d'appareil,
pas de numéro, pas d'horodatage à la seconde — la date est tronquée à la
minute, et trente lignes seulement sont conservées. On ne peut pas
remonter d'une ligne à quelqu'un, et c'est la condition pour que ce
journal existe.

LA LECTURE EST FERMÉE PAR DÉFAUT. `/diag` n'est protégé par rien : il
répond à qui l'appelle. Sans `CHANGE_DIAG_CLE`, ce point d'entrée ne
donne donc que le NOMBRE de questions, jamais leur texte. C'est l'ordre
qui compte : un réglage absent doit fermer, pas ouvrir.

UNE ÉCRITURE QUI ÉCHOUE NE CASSE RIEN. Tout est dans un `try`, et la
réponse au client part de toute façon. Un journal n'a jamais le droit
d'empêcher une réponse.
═══════════════════════════════════════════════════════════════════════════
*/
const JOURNAL_MAX = 30
const JOURNAL_GARDE_S = 30 * 86400

/** Retire d'une question tout ce qui pourrait désigner quelqu'un. */
function anonymiserQuestion(texte, limite = 160) {
  return String(texte ?? '')
    /*
    L'ÉCRASEMENT DES BLANCS N'EST PAS DE LA MISE EN FORME.

    Il ramène tout à UNE SEULE LIGNE, et c'est une défense. Ce texte finit
    dans un message Telegram que l'exploitant lit ; sans cette ligne, un
    texte de plusieurs lignes pourrait y dessiner ce qui ressemble à un
    ordre complet — en-tête, montant, adresse — au milieu d'un canal où
    les vrais ordres ont exactement cette forme.

    Un seul paragraphe sur une seule ligne ne peut pas imiter ça.
    */
    .replace(/\s+/g, ' ')
    /* L'ordre compte : la référence avant les chiffres, sinon « VX-12345678 »
       perdrait sa queue et resterait reconnaissable. */
    .replace(/VX[-\s]?[0-9A-Za-z]{3,}/gi, '[reference]')
    .replace(/0x[0-9a-fA-F]{40}/g, '[adresse]')
    .replace(/\bT[1-9A-HJ-NP-Za-km-z]{33}\b/g, '[adresse]')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email]')
    /*
    ═══════════════════════════════════════════════════════════════════════
    TOUTE ADRESSE, Y COMPRIS CELLES DES CHAÎNES QU'ON N'A PAS ENCORE
    ═══════════════════════════════════════════════════════════════════════

    Les deux lignes au-dessus ne connaissent que l'EVM et TRON. Mesuré :
    une adresse BTC, bech32, DOGE et Solana passaient EN CLAIR toutes les
    quatre. Le journal des questions vit avec ce défaut depuis qu'il
    existe, et le formulaire d'avis — qui s'ouvre après un envoi sur
    n'importe laquelle de ces chaînes — en aurait fait la règle.

    LA RÈGLE EST DONC ÉCRITE SUR LA FORME, PAS SUR LA CHAÎNE. Quatre
    motifs de plus auraient marché aujourd'hui et raté la cinquième
    chaîne ajoutée ; ce dépôt a déjà payé huit fois le prix d'une liste
    tenue à la main — le Dogecoin manquait dans huit d'entre elles, et
    aucune n'a levé d'erreur en le ratant.

    CE QUI DÉFINIT UNE ADRESSE ICI : vingt-six caractères ou plus, sans
    espace, alphanumériques, AVEC AU MOINS UN CHIFFRE.

    Le chiffre n'est pas décoratif, il protège deux choses. Aucun mot
    français n'atteint vingt-six lettres, mais `'a'.repeat(400)` les
    atteint — et le contrôle de la troncature à 160 caractères repose
    là-dessus. Une adresse base58, elle, contient presque toujours un
    chiffre : sur trente-trois caractères tirés d'un alphabet qui en
    compte neuf, n'en avoir aucun arrive une fois sur deux cents.

    C'est donc une passoire à très gros trous plutôt qu'un filet parfait,
    et c'est assumé : elle attrape les quatre formats mesurés, celles des
    chaînes à venir, et les empreintes de transaction par la même
    occasion — qu'on ne regrette pas de voir partir d'un avis.
    ═══════════════════════════════════════════════════════════════════════
    */
    .replace(/\b[0-9A-Za-z]{26,}\b/g, (bloc) => (/\d/.test(bloc) ? '[adresse]' : bloc))
    /* Huit chiffres d'affilée sont un numéro au Burkina Faso. Au-delà aussi. */
    .replace(/(?<!\d)\d{8,}(?!\d)/g, '[numero]')
    .trim()
    /*
    LA LIMITE EST UN PARAMÈTRE PARCE QUE DEUX USAGES N'ONT PAS LE MÊME
    BESOIN, ET LE DÉFAUT N'A PAS BOUGÉ.

    Une question notée au journal tient en 160 caractères : on y cherche
    un motif qui revient, pas une pensée. Un avis, lui, EST la pensée —
    le couper à 160 jetterait la moitié de ce qu'on a demandé.

    Le défaut reste 160 pour que `noterQuestionSansReponse` et tous les
    appels existants se comportent exactement comme avant.
    */
    .slice(0, Math.max(1, Number(limite) || 160))
}

/*
═══════════════════════════════════════════════════════════════════════════
LES DEUX CANAUX SONT-ILS VRAIMENT DEUX ?
═══════════════════════════════════════════════════════════════════════════

LA SONDE `canalChange` NE PEUT PAS RÉPONDRE À ÇA, ET C'EST STRUCTUREL.
Elle lit `TG_CHANGE_TOKEN || TG_ADMIN_TOKEN` : elle regarde donc UN jeton
et rend UN nom de bot. Deux jetons distincts et un seul jeton posé lui
donnent exactement la même sortie.

Or la question compte, et elle compte pour une raison précise.

`TG_ADMIN_TOKEN` EST COMPILÉ DANS L'APK. `AdminBot.kt` le tire de
`BuildConfig`, et R8 renomme les classes sans chiffrer les chaînes
constantes : qui ouvre l'APK lit le jeton. Un audit de ce dépôt avait
cherché les secrets dans l'historique git sans rien trouver, parce que
ces clés viennent de `local.properties`, ignoré par git — elles n'en sont
pas moins en clair dans les installations distribuées.

`TG_CHANGE_CHAT` porte les ORDRES que l'exploitant exécute : « TU
ENVOIES », le montant, l'adresse, le numéro, avec des boutons de copie.
Le relais écrit dans ce canal ; il ne le relit jamais. Rien ne vérifie
donc qu'un message y est bien de lui.

SI LES DEUX JETONS SONT LE MÊME BOT, le canal des ordres est joignable
avec un secret que n'importe qui peut extraire — et le chemin de l'argent
ne passe pas par du code, il passe par l'exploitant qui lit, copie et
envoie.

─── POURQUOI L'IDENTIFIANT ET PAS LE NOM ──────────────────────────────────

`getMe` rend un `username` et un `id`. On compare les IDENTIFIANTS : un
nom d'utilisateur se libère quand un bot est supprimé et peut être repris
par un autre, tandis que l'identifiant numérique ne se réattribue pas.

─── CE QUI N'EST JAMAIS IMPRIMÉ ───────────────────────────────────────────

Les jetons, évidemment. Mais les identifiants de groupe non plus : les
connaître, avec un jeton, suffit à écrire dans le canal. On rend donc
l'ÉGALITÉ des deux, jamais leurs valeurs — ce qui répond à la question
sans rien divulguer de plus.

Et `/diag` est fermé derrière `CHANGE_DIAG_CLE` de toute façon : voir
`refusDiag`.
═══════════════════════════════════════════════════════════════════════════
*/
async function separationCanaux(env) {
  const identite = async (jeton) => {
    if (!jeton) return { pose: false }
    try {
      const r = await fetch(`https://api.telegram.org/bot${jeton}/getMe`)
      const o = await r.json()
      if (!o?.ok) return { pose: true, valide: false, raison: String(o?.description ?? `HTTP ${r.status}`) }
      return {
        pose: true,
        valide: true,
        id: Number(o.result?.id) || null,
        bot: String(o.result?.username ?? ''),
      }
    } catch (_) {
      return { pose: true, valide: false, raison: 'injoignable' }
    }
  }

  const changeur = await identite(env?.TG_CHANGE_TOKEN)
  const admin = await identite(env?.TG_ADMIN_TOKEN)

  /*
  NULL N'EST PAS FAUX, ET LA DIFFÉRENCE EST TOUT L'INTÉRÊT.

  « Je ne sais pas » doit se lire autrement que « non ». Rendre `false`
  quand un jeton manque ferait conclure « les canaux sont séparés » à
  quelqu'un dont la configuration n'est tout simplement pas lisible — le
  genre de rassurance qu'un diagnostic ne doit jamais donner.
  */
  const memeBot =
    changeur.id && admin.id ? changeur.id === admin.id : null

  const chatChangeur = String(env?.TG_CHANGE_CHAT ?? '').trim()
  const chatAdmin = String(env?.TG_ADMIN_CHAT ?? '').trim()
  const memeGroupe =
    chatChangeur && chatAdmin ? chatChangeur === chatAdmin : null

  /*
  LE VERDICT EST EN MOTS, et ce n'est pas de la décoration.

  Ce point d'entrée rend une quarantaine de champs. Celui-ci demande une
  ACTION, et une action ne se déduit pas d'un booléen perdu au milieu
  d'un JSON — surtout pas celle-là, qui consiste à régénérer un bot.
  */
  let verdict
  if (!changeur.pose && !admin.pose) {
    verdict = 'aucun jeton pose : rien ne part vers Telegram.'
  } else if (!changeur.pose) {
    verdict =
      'TG_CHANGE_TOKEN absente : tout passe par TG_ADMIN_TOKEN, qui est ' +
      "compile dans l'APK. Le canal des ordres est donc joignable avec un " +
      'secret extractible. A SEPARER.'
  } else if (!admin.pose) {
    /*
    « NE PART NULLE PART » ETAIT FAUX, et c'est une vraie configuration
    qui l'a montre.

    `surveillerRobot` et `majTableau` lisent `TG_ADMIN_TOKEN ||
    TG_CHANGE_TOKEN`. Le tableau de bord part donc tres bien, par repli,
    des que TG_ADMIN_CHAT existe. J'avais lu l'absence de la variable
    comme l'absence de l'envoi, sans relire le repli.

    ET LE POINT IMPORTANT EST AILLEURS : cette sonde ne voit QUE le
    Worker. Le jeton compile dans l'APK est une valeur DISTINCTE, posee
    dans `local.properties` sous `telegram.admin.token`. Dire ici que
    « TG_ADMIN_TOKEN est absente » ne dit donc rien du jeton qui circule
    dans les telephones — c'est `voir-canaux.mjs`, cote machine, qui lit
    les deux et les compare.
    */
    verdict =
      'TG_ADMIN_TOKEN absente SUR LE WORKER : le tableau de bord part ' +
      'quand meme, par repli sur TG_CHANGE_TOKEN. Attention, cette sonde ' +
      "ne voit pas le jeton compile dans l'APK, qui est une autre valeur " +
      '(telegram.admin.token dans local.properties) : seul voir-canaux.mjs ' +
      'les compare.'
  } else if (memeBot === true) {
    verdict =
      "MEME BOT pour les deux canaux, et celui-ci est compile dans l'APK. " +
      'Qui ouvre l APK peut ecrire dans le canal des ordres. A REGENERER.'
  } else if (memeBot === false) {
    verdict =
      'Deux bots distincts : le jeton de l APK n atteint pas le canal des ' +
      'ordres. Reste a verifier que les deux GROUPES sont distincts aussi.'
  } else {
    verdict =
      'Indeterminable : au moins un jeton n a pas repondu. Voir les raisons.'
  }

  if (memeGroupe === true) {
    verdict +=
      ' ET LE MEME GROUPE : les avis, le tableau de bord et les ordres ' +
      'arrivent au meme endroit.'
  }

  return { changeur, admin, memeBot, memeGroupe, verdict }
}

/** Note une question à laquelle aucune réponse toute faite ne répondait. */
async function noterQuestionSansReponse(texte, langue, avecFiche) {
  const q = anonymiserQuestion(texte)
  if (q.length < 3) return
  try {
    const brut = await lireBrut('questions', 'journal')
    const lu = brut ? JSON.parse(brut) : []
    const liste = Array.isArray(lu) ? lu.filter((e) => e && typeof e.q === 'string') : []
    liste.unshift({
      q,
      // À la minute, pas à la seconde : assez pour voir « trois fois ce
      // matin », trop peu pour rapprocher une ligne d'une transaction.
      le: new Date().toISOString().slice(0, 16).replace('T', ' '),
      ...(langue && langue !== 'francais' ? { langue } : {}),
      ...(avecFiche ? { fiche: true } : {}),
    })
    await ecrireBrut('questions', 'journal', JSON.stringify(liste.slice(0, JOURNAL_MAX)), JOURNAL_GARDE_S)
  } catch (_) { /* un journal n'empêche jamais une réponse */ }
}

/** Les questions notées, de la plus récente à la plus ancienne. */
async function questionsSansReponse() {
  try {
    const brut = await lireBrut('questions', 'journal')
    const lu = brut ? JSON.parse(brut) : []
    return Array.isArray(lu) ? lu : []
  } catch (_) {
    return []
  }
}

/*
═══════════════════════════════════════════════════════════════════════════
L'AVIS D'UN UTILISATEUR, ANONYMISÉ, VERS LE CANAL DE L'ADMINISTRATEUR
═══════════════════════════════════════════════════════════════════════════

POURQUOI CE CHEMIN PASSE PAR LE RELAIS ET NON PAR L'APPLICATION.

L'application sait déjà parler à Telegram : `AdminBot` le fait pour les
installations et pour les crashs. Y brancher l'avis aurait pris deux
lignes.

C'eût été deux lignes de trop. `AdminBot` tire son jeton de
`BuildConfig.TG_ADMIN_TOKEN`, donc de l'APK, donc de quiconque ouvre
l'APK. Le relais le tire d'une variable de Worker que personne ne lit.
Ajouter une fonctionnalité du côté de l'application, c'est l'ajouter du
côté où le secret est déjà perdu.

Ce chemin-ci ne répare pas ce problème — il ne l'étend pas.

─── CE QUI PART, ET CE QUI NE PART PAS ───────────────────────────────────

PART : le texte passé par `anonymiserQuestion`, les étoiles, l'âge de
l'installation, la version, le modèle d'appareil.

NE PART PAS : la référence de l'opération, le montant, l'adresse, le
numéro. Ce n'est pas une politesse. Un avis écrit juste après une
opération dit très souvent « j'ai envoyé 10 000 au 70… », et le canal de
l'administrateur n'est pas l'endroit où ces chiffres doivent reparaître.

LE MODÈLE D'APPAREIL EST UN COMPROMIS ASSUMÉ. Sur 223 installations, il
restreint un peu le champ. Je le garde : « le bouton est coupé » ne se
corrige pas sans savoir sur quel écran. Il figure déjà dans le message
d'installation, donc il n'apprend rien de neuf au canal.

─── POURQUOI L'EN-TÊTE VIENT AVANT LE TEXTE ──────────────────────────────

Parce que ce canal porte aussi les ORDRES que l'exploitant exécute, et
qu'un point d'entrée public laisse n'importe qui écrire ici. Trois
choses empêchent un avis de passer pour un ordre :

  — l'en-tête est la PREMIÈRE ligne, toujours ;
  — le texte est sur UNE seule ligne, entre guillemets (voir
    l'écrasement des blancs dans `anonymiserQuestion`) ;
  — aucun `parse_mode` n'est posé, donc rien ne se met en forme.

Un ordre réel a un en-tête, plusieurs lignes et des boutons de copie.
Un avis ne peut avoir aucun des trois.

─── LE PLAFOND EST GLOBAL, COMME CELUI DE L'ASSISTANCE ───────────────────

Et pour la raison écrite dans `assistance` : il n'y a pas d'identité
fiable ici, une application peut dire ce qu'elle veut. Le plafond protège
le canal de l'inondation.

Il n'empêche pas d'épuiser la journée au détriment des autres. Mais un
avis perdu n'est pas un paiement perdu, et l'épuisement se voit.
═══════════════════════════════════════════════════════════════════════════
*/
/*
═══════════════════════════════════════════════════════════════════════════
OÙ ATTERRIT UN AVIS — LE GROUPE DU CHANGEUR, ET CE QUE ÇA IMPOSE
═══════════════════════════════════════════════════════════════════════════

TROIS DESTINATIONS, DANS CET ORDRE.

  TG_AVIS_CHAT     un groupe dédié, SI on en pose un un jour. Rien à
                   régler pour l'instant : la variable n'existe pas, et
                   on passe directement à la suivante.

  TG_CHANGE_CHAT   le groupe du changeur — « Vaultex-changeur ». C'est
                   la destination demandée, et elle se tient : celui qui
                   répond au +226 76 14 33 21 est aussi celui qui lit ce
                   groupe. Une plainte « j'ai payé et rien reçu » arrive
                   donc sous les yeux de la personne qui peut agir, au
                   lieu d'attendre dans un canal de monitoring.

  TG_ADMIN_CHAT    le repli, si le couple ci-dessus est incomplet. Un
                   avis ne se perd pas en silence.

─── LE JETON ET LE GROUPE VIENNENT ENSEMBLE, JAMAIS CROISÉS ──────────────

Un jeton pris dans une famille et un groupe pris dans l'autre marchent
tant qu'un seul bot sert partout — c'est le cas aujourd'hui — puis
cassent en silence le jour où l'on pose le bot d'administration neuf :
celui-là ne sera membre que du groupe d'administration, et Telegram
répondra « chat not found » sur un réglage qui a l'air juste.

Donc : le groupe décide, et le jeton le suit. On ne compose jamais une
moitié de l'un avec une moitié de l'autre.

─── CE QUE CE CHOIX IMPOSE, ET CE N'EST PAS NÉGOCIABLE ───────────────────

`/avis` est une route PUBLIQUE et sans jeton : c'est voulu, le formulaire
part d'un téléphone qui n'a rien à présenter. N'importe qui connaissant
l'adresse du relais peut donc écrire dans ce groupe.

Ce groupe est aussi celui où passent les lignes « TU PAIES 10 000 FCFA au
70123456 ». Quelqu'un qui exécute des paiements y lit maintenant du texte
venu de l'extérieur, et la seule chose qui l'empêche de prendre un avis
forgé pour une consigne est la FORME du message :

  · l'en-tête « Avis d'un utilisateur » est la PREMIÈRE ligne, toujours ;
  · le texte est écrasé sur UNE ligne et encadré de guillemets, donc il
    ne peut pas dessiner d'en-tête à lui ;
  · aucun `parse_mode`, donc pas de gras ni de lien cliquable ;
  · la ligne de contexte ne recopie rien : liste fermée.

Ces quatre propriétés étaient du confort tant que les avis arrivaient
dans le canal de monitoring. Ici elles sont la protection. Elles sont
épinglées une par une dans `test-garde-fous.mjs`, et elles ne se
desserrent pas.
═══════════════════════════════════════════════════════════════════════════
*/
function canalAvis(env) {
  const chatAvis = String(env?.TG_AVIS_CHAT ?? '').trim()
  if (chatAvis) {
    return {
      token: env?.TG_AVIS_TOKEN || env?.TG_CHANGE_TOKEN || env?.TG_ADMIN_TOKEN,
      chat: chatAvis,
      ou: 'formulaires',
    }
  }

  const chatChangeur = String(env?.TG_CHANGE_CHAT ?? '').trim()
  if (chatChangeur && env?.TG_CHANGE_TOKEN) {
    return { token: env.TG_CHANGE_TOKEN, chat: chatChangeur, ou: 'changeur' }
  }

  return {
    token: env?.TG_ADMIN_TOKEN || env?.TG_CHANGE_TOKEN,
    chat: String(env?.TG_ADMIN_CHAT ?? '').trim(),
    ou: 'administration',
  }
}

async function recevoirAvis(requete, env) {
  let corps = null
  try {
    corps = await requete.json()
  } catch (_) {
    return json({ ok: false, raison: 'corps illisible' }, 0, 400)
  }

  const texte = anonymiserQuestion(corps?.texte, AVIS_MAX_CARACTERES)
  /*
  TROIS CARACTÈRES, le même seuil que le journal des questions. En
  dessous il n'y a pas d'avis, il y a un doigt qui a glissé.
  */
  if (texte.length < 3) return json({ ok: false, raison: 'avis vide' }, 0, 400)

  const jour = new Date().toISOString().slice(0, 10)
  if ((await compteur('avis', jour)) >= AVIS_MAX_JOUR) {
    return json({ ok: false, raison: "assez d'avis pour aujourd'hui" }, 0, 429)
  }

  const { token, chat } = canalAvis(env)
  /*
  SANS CANAL CONFIGURÉ, ON RÉPOND QUAND MÊME « REÇU ».

  L'application a déjà refermé son formulaire et ne le repropose jamais.
  Lui rendre un échec lui ferait afficher une erreur sur un geste qu'elle
  ne peut plus refaire — pour une cause qui est chez nous, pas chez elle.
  */
  if (!token || !chat) return json({ ok: true, note: 'canal absent' })

  const etoiles = Number(corps?.etoiles)
  const note = Number.isFinite(etoiles) && etoiles >= 1 && etoiles <= 5
    ? '⭐'.repeat(Math.round(etoiles))
    : ''

  const jours = Number(corps?.jours)
  const borne = (v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
  const version = borne(corps?.version)
  /*
  CE QUI VENAIT DE SE PASSER, EN TOUTES LETTRES.

  Le titre de la carte ne le dit plus a l'utilisateur : la question est
  devenue generale, parce que ce qu'on cherche est le defaut de
  l'APPLICATION et non celui d'un virement.

  Mais A LA LECTURE, dans ce canal, ca change tout. « J'ai attendu
  longtemps » ne veut pas dire la meme chose apres un envoi (le reseau
  etait lent) et apres une reception (la detection a tarde).

  UNE LISTE FERMEE, ET PAS LE TEXTE RECU. Ce point d'entree est public :
  accepter une chaine libre ici laisserait ecrire n'importe quoi dans la
  ligne de contexte, juste sous l'en-tete — a l'endroit meme ou le
  lecteur ne s'attend pas a du texte d'utilisateur. Trois valeurs
  connues, tout le reste est ignore.
  */
  const APRES = {
    envoi: 'apres un envoi',
    reception: 'apres une reception',
    echange: 'apres un echange',
  }
  const apres = APRES[String(corps?.apres ?? '').toLowerCase()] ?? ''
  const contexte = [
    apres,
    Number.isFinite(jours) && jours >= 0 ? `J+${Math.round(jours)}` : '',
    borne(corps?.modele),
    version ? `v${version}` : '',
  ].filter(Boolean).join(' · ')

  const lignes = ['\u{1F4AC} Avis d’un utilisateur' + (note ? ' — ' + note : ''), '']
  lignes.push('« ' + texte + ' »')
  if (contexte) lignes.push('', contexte)

  /*
  ON COMPTE AVANT D'ENVOYER, PAS APRÈS.

  Un envoi qui échoue sans être compté se laisse rejouer sans fin, et le
  plafond ne protège plus rien. Compter d'abord peut perdre un avis le
  jour où Telegram est injoignable ; c'est le bon sens de l'erreur.
  */
  await incrementer('avis', jour, 2 * 86400)

  try {
    const envoi = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        chat_id: String(chat),
        text: lignes.join('\n'),
      }).toString(),
    })
    if (!envoi.ok) return json({ ok: false, raison: 'telegram a refuse' }, 0, 502)
  } catch (_) {
    return json({ ok: false, raison: 'telegram injoignable' }, 0, 502)
  }

  return json({ ok: true })
}

/*
═══════════════════════════════════════════════════════════════════════════
DEUX FOURNISSEURS DE MODÈLE, ET UN SEUL RÉGLAGE POUR EN CHANGER
═══════════════════════════════════════════════════════════════════════════

POURQUOI CETTE FONCTION EXISTE. La clé Anthropic a été refusée —
« invalid x-api-key » — parce que le compte n'en portait plus aucune et
que la vérification d'identité avait échoué. L'assistance est restée
hors service sans que personne le sache, et elle ne pouvait pas être
remise en marche : un seul fournisseur est un seul point de panne.

CE QUI NE CHANGE PAS EN CHANGEANT DE MAISON. La consigne — deux mille
six cents jetons, écrits et corrigés sur des mois —, les réponses toutes
faites, le filtre de sortie qui masque adresses et numéros, le plafond
de trois cents appels par jour, la fiche d'équipe. Tout cela vit
AILLEURS, et c'est ce qui rend ce remplacement petit.

─── LES TROIS DIFFÉRENCES, ET ELLES SONT TOUTES DANS CETTE FONCTION ──────

  L'ADRESSE et l'en-tête : `x-api-key` chez l'un, `Authorization: Bearer`
  chez l'autre.

  LA CONSIGNE : un champ `system` à part chez Anthropic ; un premier
  message de rôle `system` dans la liste chez OpenAI.

  LA RÉPONSE : `content[].text` chez l'un, `choices[0].message.content`
  chez l'autre.

─── LE PIÈGE DU NOM DU CHAMP DE JETONS ───────────────────────────────────

OpenAI a renommé `max_tokens` en `max_completion_tokens`, et les modèles
récents REFUSENT l'ancien nom avec un 400. Les anciens refusent le
nouveau. Deviner lequel employer d'après le nom du modèle reviendrait à
tenir une liste qui vieillit.

ON ESSAIE DONC, ET ON CORRIGE. Si la réponse est un 400 qui nomme le
paramètre, on recommence avec l'autre. Un aller-retour perdu la première
fois, et seulement sur l'erreur — jamais sur le chemin normal.
═══════════════════════════════════════════════════════════════════════════
*/
const IA_MODELE_OPENAI = 'gpt-4o-mini'

/*
UNE VERSION EPINGLEE, PAS « gemini-flash-lite-latest ».

Le catalogue de la cle propose les deux. L'alias suit la derniere
version : il change de modele tout seul, donc de comportement, de
longueur de reponse et de tarif, sans qu'aucun deploiement ne le dise.
Sur un service qui repond a des clients, on veut savoir ce qui a change
quand quelque chose change.

MESURE du 19 novembre, sur la cle du projet : RPM 15, TPM 250 000,
RPD 500 en palier GRATUIT. Le relais plafonne a 300 appels par jour
(IA_MAX_JOUR), donc le gratuit couvre le maximum que ce relais peut
emettre — avec deux cents de marge.
*/
const IA_MODELE_GEMINI = 'gemini-3.5-flash-lite'

async function appelerModele(env, systeme, messages) {
  const cle = String(env?.CHANGE_IA_CLE ?? '')
  const fournisseur = String(env?.CHANGE_IA_FOURNISSEUR ?? 'anthropic')
    .trim().toLowerCase()

  if (fournisseur === 'openai') return await appelerOpenAi(cle, env, systeme, messages)
  if (fournisseur === 'gemini') return await appelerGemini(cle, env, systeme, messages)
  return await appelerAnthropic(cle, env, systeme, messages)
}

async function appelerAnthropic(cle, env, systeme, messages) {
  const r = await fetchBorne('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': cle,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: String(env?.CHANGE_IA_MODELE || IA_MODELE),
      max_tokens: 2000,
      output_config: { effort: 'high' },
      system: systeme,
      messages,
    }),
  }, 20000)

  if (!r.ok) {
    return { ok: false, status: r.status, detail: (await r.text()).slice(0, 200) }
  }
  const o = await r.json()
  const texte = Array.isArray(o?.content)
    ? o.content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n')
    : ''
  return { ok: true, texte }
}

async function appelerOpenAi(cle, env, systeme, messages) {
  const modele = String(env?.CHANGE_IA_MODELE || IA_MODELE_OPENAI)

  const envoyer = async (champJetons) => await fetchBorne(
    'https://api.openai.com/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${cle}`,
      },
      body: JSON.stringify({
        model: modele,
        // LA CONSIGNE EST UN MESSAGE, pas un champ a part : c'est toute
        // la difference de forme avec Anthropic.
        messages: [{ role: 'system', content: systeme }, ...messages],
        [champJetons]: 2000,
      }),
    },
    20000
  )

  let r = await envoyer('max_completion_tokens')
  let detail = ''

  if (r.status === 400) {
    detail = (await r.text()).slice(0, 400)
    /*
    ON NE RECOMMENCE QUE SI LE REFUS NOMME LE PARAMETRE. Reessayer sur
    n'importe quel 400 doublerait les appels sur une consigne trop longue
    ou un modele inconnu, sans aucune chance d'aboutir.
    */
    if (detail.includes('max_completion_tokens') || detail.includes('max_tokens')) {
      r = await envoyer('max_tokens')
      detail = ''
    }
  }

  if (!r.ok) {
    return { ok: false, status: r.status, detail: detail || (await r.text()).slice(0, 200) }
  }
  const o = await r.json()
  const texte = String(o?.choices?.[0]?.message?.content ?? '')
  return { ok: true, texte }
}

/*
═══════════════════════════════════════════════════════════════════════════
GEMINI — TROISIEME MAISON, TROISIEME FORME
═══════════════════════════════════════════════════════════════════════════

Les trois fournisseurs ne different pas par la difficulte mais par le
VOCABULAIRE, et c'est la que se glissent les fautes muettes :

                     consigne          messages        role de la machine
    Anthropic        `system`          `messages`      « assistant »
    OpenAI           un message        `messages`      « assistant »
    Gemini           `systemInstruction` `contents`    « model »

« assistant » envoye a Gemini n'est pas un role valide. L'API ne rend pas
toujours une erreur claire pour autant — d'ou la conversion explicite
ci-dessous plutot qu'un passage tel quel.

─── LA CLE VA DANS UN EN-TETE, PAS DANS L'ADRESSE ────────────────────────

Beaucoup d'exemples montrent `?key=…`. Ca marche, et ca ecrit la cle dans
toutes les traces de requete que traverse l'appel. `x-goog-api-key` fait
la meme chose sans la laisser derriere.

─── LES PARTIES « THOUGHT » NE SONT PAS LA REPONSE ───────────────────────

Les modeles recents rendent des parties de raisonnement melees au texte.
On ne garde que celles qui portent un `text` ET ne sont pas marquees
`thought`. Sans ce filtre, le client lirait le brouillon du modele.
═══════════════════════════════════════════════════════════════════════════
*/
async function appelerGemini(cle, env, systeme, messages) {
  const modele = String(env?.CHANGE_IA_MODELE || IA_MODELE_GEMINI)

  const contents = messages.map((m) => ({
    role: m?.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: String(m?.content ?? '') }],
  }))

  const r = await fetchBorne(
    `https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': cle,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systeme }] },
        contents,
        generationConfig: { maxOutputTokens: 2000 },
      }),
    },
    20000
  )

  if (!r.ok) {
    return { ok: false, status: r.status, detail: (await r.text()).slice(0, 200) }
  }
  const o = await r.json()
  const parties = o?.candidates?.[0]?.content?.parts
  const texte = Array.isArray(parties)
    ? parties
        .filter((b) => typeof b?.text === 'string' && b?.thought !== true)
        .map((b) => b.text)
        .join('\n')
    : ''
  /*
  UN TEXTE VIDE N'EST PAS UNE REUSSITE. Gemini rend 200 avec zero partie
  utile quand il s'arrete sur un filtre de securite ou sur la limite de
  jetons. Repondre « ok » avec une bulle vide ferait chercher un defaut
  d'affichage ; `finishReason` dit la vraie raison.
  */
  if (!texte) {
    return {
      ok: false,
      status: r.status,
      detail: 'reponse vide — finishReason: ' +
        String(o?.candidates?.[0]?.finishReason ?? 'inconnu'),
    }
  }
  return { ok: true, texte }
}

/**
 * Répond à un client, ou transmet sa question au changeur.
 */
async function assistance(requete, env) {
  let corps = null
  try {
    corps = await requete.json()
  } catch (_) {
    return json({ ok: false, raison: 'corps illisible' }, 0, 400)
  }

  /*
  LE COMPTEUR EST GLOBAL, ET PAS PAR CLIENT.

  On n'a pas d'identite fiable : une application peut dire ce qu'elle veut.
  Un plafond global protege la facture, ce qui est le but. Il protege mal
  contre quelqu'un qui voudrait fermer l'assistance aux autres en
  l'epuisant — mais ce quelqu'un n'y gagne rien, et la panne se voit.
  */
  const jour = new Date().toISOString().slice(0, 10)
  if ((await compteur('ia', jour)) >= IA_MAX_JOUR) {
    return json({
      ok: false,
      raison: "l'assistance a atteint sa limite du jour",
      humain: true,
    }, 0, 429)
  }

  const messages = Array.isArray(corps?.messages) ? corps.messages : []
  const propres = messages
    .slice(-IA_MAX_TOURS)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
    .map((m) => ({
      role: m.role,
      content: String(m.content ?? '').slice(0, IA_MAX_CARACTERES),
    }))
    .filter((m) => m.content.length > 0)

  if (propres.length === 0) return json({ ok: false, raison: 'aucun message' }, 0, 400)

  /*
  ═══════════════════════════════════════════════════════════════════════
  LA RÉPONSE CONNUE PASSE AVANT LE MODÈLE
  ═══════════════════════════════════════════════════════════════════════

  Ce n'est pas un repli, c'est le bon ordre.

  Les questions qu'on pose à une assistance de change ne sont pas variées :
  le minimum, le délai, les frais, quel réseau choisir, « où est mon
  argent ». Elles reviennent, et leurs réponses sont dans les réglages du
  Worker — exactes par construction.

  Y répondre ici coûte RIEN, arrive INSTANTANÉMENT, et ne peut pas se
  tromper. Les faire passer par un modèle payant serait payer pour un
  risque d'erreur.

  ─── ET ÇA REND L'ASSISTANCE UTILISABLE SANS CLÉ ────────────────────

  Conséquence, pas intention — mais elle compte : le jour où la clé
  manque, où le crédit est épuisé, où le modèle est injoignable, les
  questions les plus fréquentes trouvent quand même leur réponse.

  Une assistance qui répond à la moitié des questions vaut infiniment
  mieux qu'une qui n'en répond à aucune.
  ═══════════════════════════════════════════════════════════════════════
  */
  /*
  ─── ELLES SONT EN FRANCAIS, DONC ELLES NE SERVENT QU'EN FRANCAIS ─────

  Leurs textes sont ecrits en francais et leurs declencheurs sont des
  mots francais. Les laisser repondre a tout le monde produit le defaut
  exact qu'on vient de corriger ailleurs : « minimum » s'ecrit pareil en
  anglais, donc un anglophone qui le tape recevait un paragraphe en
  francais — et la consigne de langue n'y pouvait rien, puisque le modele
  n'etait meme pas appele.

  Quand l'application n'est pas en francais, on passe donc directement au
  modele. CA COUTE : ces questions-la etaient gratuites et instantanees,
  et elles deviennent des appels sur les trois cents du jour. C'est le
  prix d'une reponse dans la bonne langue, et il se paie sur une minorite
  — l'application est d'abord utilisee au Burkina Faso.

  Les traduire les rendrait gratuites dans les trois langues. C'est un
  vrai travail : les textes ET les listes de mots declencheurs, trois
  fois, en gardant les contacts et les chiffres a jour partout.
  */
  const derniere = propres[propres.length - 1]

  /*
  LA FICHE D'UN MEMBRE, QUAND LA QUESTION LE NOMME.

  Calculee UNE fois et jointe aux deux sorties — la reponse toute faite
  des reglages comme celle du modele. Les separer aurait fait qu'une
  question sur Sakande montre sa photo ou non selon qu'elle tombe sur un
  mot declencheur, ce qui est indefendable vu de l'ecran.

  Rend `null` dans l'immense majorite des cas, et l'application ne dessine
  alors rien de plus.
  */
  const evoque = derniere.role === 'user' ? membreEvoque(derniere.content, env) : null
  const membre = evoque
    ? {
        nom: evoque.nom,
        poste: evoque.poste,
        photo: evoque.photo
          ? `${new URL(requete.url).origin}/img/${evoque.photo}`
          : '',
      }
    : null

  /*
  ═══════════════════════════════════════════════════════════════════════
  UNE QUESTION QUI NOMME QUELQU'UN NE PREND PAS LA REPONSE TOUTE FAITE
  ═══════════════════════════════════════════════════════════════════════

  CONSTATE SUR L'ECRAN. « qui est rasmane Ouedraogo » declenchait la
  reponse toute faite sur l'equipe : les trois noms, les trois postes, le
  WhatsApp general et l'adresse Telegram. Juste en dessous, la fiche
  montrait Rasmane seul.

  Les deux etaient exacts, et c'est ce qui rendait l'ensemble ambigu : le
  texte repondait a « comment vous joindre », l'image a « qui est
  Rasmane ». L'utilisateur devait deviner laquelle des deux questions il
  avait posee.

  Les reponses toutes faites sont ecrites pour des questions GENERALES —
  les minimums, les frais, les canaux. Elles n'ont rien a dire sur une
  personne en particulier. Quand la question en nomme une, on laisse donc
  le modele repondre : lui sait faire la difference entre « qui est X »
  et « comment joindre X », ce qu'aucune liste de mots declencheurs ne
  saura faire.

  CA COUTE UN APPEL sur les trois cents du jour, la ou la reponse etait
  gratuite. Ces questions-la sont rares, et une reponse a cote vaut moins
  cher a corriger qu'a laisser.
  ═══════════════════════════════════════════════════════════════════════
  */
  /*
  LA MARGE RÉELLEMENT PUBLIÉE, pas le réglage brut — et calculée UNE SEULE
  FOIS pour les deux usages qui suivent : la réponse toute faite, et le
  texte système du modèle.

  Elle était d'abord déclarée dans le `if` ci-dessous, et n'atteignait donc
  pas le second usage. `coursDollar` passe par le cache de Cloudflare puis
  par KV : le coût est négligeable, et sans cours `margeAjustee` rend le
  forfait — donc exactement le texte d'avant.
  */
  const { cours: coursDit } = await coursDollar()
  const margeDite = margeAjustee(env, coursDit).marge

  if (
    derniere.role === 'user' &&
    !membre &&
    faqDisponible(nomLangue(corps?.langue))
  ) {
    /*
    L'ANGLAIS PASSE DESORMAIS CETTE PORTE. Il était refusé ICI, avant que
    la liste soit consultée — et c'est ce refus, pas la liste, qui a
    laissé « How do I buy crypto? » sans réponse huit fois. Plusieurs de
    ces questions auraient d'ailleurs trouvé leur mot (« minimum »,
    « bep20 », « contact » s'écrivent pareil dans les deux langues).

    `reponseConnue` ne rend une entrée en anglais que si elle porte une
    traduction. Les autres descendent au modèle, comme aujourd'hui.
    */
    const connue = reponseConnue(derniere.content, env, margeDite, nomLangue(corps?.langue))
    if (connue) return json({ ok: true, reponse: connue, source: 'reglages', membre })
  }

  /*
  ON NOTE ICI, ET PAS AILLEURS.

  À cet endroit précis du chemin, une seule chose est vraie de toutes les
  questions qui passent : aucune réponse toute faite ne leur
  correspondait. C'est exactement ce que le journal cherche à mesurer.

  PLUS HAUT, on noterait aussi les questions déjà traitées — le journal se
  remplirait de « c'est quoi le minimum » et ne dirait plus rien. PLUS
  BAS, on raterait le cas sans clé, qui est le plus parlant des trois :
  là, personne n'a répondu du tout.

  LES DEUX AUTRES CAS SONT MARQUÉS plutôt qu'exclus. Une question en
  anglais ou en arabe n'a pas de réponse toute faite parce qu'elles sont
  écrites en français, et une question qui nomme un membre est envoyée au
  modèle exprès. Ce ne sont pas des trous de connaissance, mais les
  séparer d'office effacerait des questions utiles. `langue` et `fiche`
  disent lesquelles, et on lit le journal en le sachant.

  UN `await` SUR LE CHEMIN DE LA RÉPONSE, assumé : deux accès KV avant un
  appel au modèle qui prend des secondes. Le `try` interne garantit que la
  réponse part même si l'écriture échoue.
  */
  if (derniere.role === 'user') {
    await noterQuestionSansReponse(derniere.content, nomLangue(corps?.langue), Boolean(membre))
  }

  const cle = String(env?.CHANGE_IA_CLE ?? '')
  if (!cle) {
    /*
    ═══════════════════════════════════════════════════════════════════
    UN AVEU D'IGNORANCE N'EST PAS UNE ERREUR
    ═══════════════════════════════════════════════════════════════════

    C'était un 503 avec une raison, que l'écran affichait en ROUGE sous
    la conversation. Mais ne pas savoir répondre à une question n'est pas
    une panne : c'est une réponse, et elle doit se lire comme les autres.

    Le rouge dit « quelque chose s'est cassé, réessaie » et fait chercher
    un défaut qui n'existe pas. Une bulle ordinaire dit « je ne sais pas
    faire ça, voilà ce que je sais faire » — et la liste qui suit est la
    partie utile.

    `humain: true` fait quand même apparaître la carte qui propose le
    changeur : on ne sait pas, on le dit, et on indique qui saura.
    ═══════════════════════════════════════════════════════════════════
    */
    /*
    LA FICHE PART MEME ICI, ET C'EST LE CAS OU ELLE SERT LE PLUS.

    Sans cle, on ne sait pas repondre a « qui est Rasmane ». La fiche,
    elle, repond : son nom, son poste, son visage — et l'avertissement
    qui compte. Une assistance qui dit « je ne sais pas » en montrant
    quand meme la bonne personne vaut mieux que l'aveu seul.
    */
    return json({
      ok: true,
      source: 'repli',
      humain: true,
      membre,
      reponse:
        `Je ne sais pas encore repondre a celle-la. Pour l'instant je reponds a : ` +
        `le minimum et le plafond, le delai, les frais et le taux, quel reseau choisir, ` +
        `comment vendre, comment acheter, « j'ai envoye et je n'ai rien recu », annuler ` +
        `une demande, changer de telephone, un solde qui semble faux, et tout ce qui ` +
        `touche a ta phrase secrete.\n\n` +
        `Reformule avec un de ces mots — ou ecris-nous, quelqu'un te repondra :\n` +
        `WhatsApp ${contactsVaultex(env).whatsapp} (le plus rapide), ` +
        `e-mail ${contactsVaultex(env).email}.`,
    })
  }

  try {
    const appel = await appelerModele(
      env,
      systemeAssistance(env, corps?.langue, corps?.prenom, margeDite),
      propres
    )

    if (!appel.ok) {
      return json({
        ok: false,
        raison: `le modele a repondu ${appel.status}`,
        detail: appel.detail,
        humain: true,
      }, 0, 502)
    }

    if (!appel.texte.trim()) {
      return json({ ok: false, raison: 'reponse vide', humain: true }, 0, 502)
    }

    await incrementer('ia', jour, 2 * 86400)
    return json({ ok: true, reponse: nettoyerIa(appel.texte, env), membre })
  } catch (e) {
    return json({
      ok: false,
      raison: String(e?.message ?? 'modele injoignable').slice(0, 120),
      humain: true,
    }, 0, 502)
  }
}

/**
 * Reçoit la confirmation de numéro envoyée par un client.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * ON NE REÇOIT NI N'ÉCRIT LE TEXTE DU SMS
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Le robot n'envoie que deux choses : la référence qu'il a reconnue, et
 * le numéro de l'expéditeur. Pas le corps du message.
 *
 * C'est la différence avec `/change/sms`, et elle est délibérée. Un SMS
 * d'encaissement vient de l'opérateur, dont le texte doit être analysé.
 * Celui-ci vient d'un particulier : son texte ne nous regarde pas, et le
 * transmettre ouvrirait une porte que le filtre d'expéditeur ferme.
 *
 * Même jeton que `/change/sms` : c'est le même robot, sur le même
 * téléphone. Un second secret à régler serait un second secret à oublier.
 */
async function recevoirOtp(requete, env) {
  const jeton = String(env?.CHANGE_SMS_TOKEN ?? '')
  if (!jeton) return json({ ok: false, raison: 'lecture sms non configuree' }, 0, 503)
  if (String(requete.headers.get('x-vaultex-sms') ?? '') !== jeton) {
    return json({ ok: false, raison: 'jeton refuse' }, 0, 401)
  }
  await marquerRobotVivant()

  let corps = null
  try {
    corps = await requete.json()
  } catch (_) {
    return json({ ok: false, raison: 'corps illisible' }, 0, 400)
  }

  /*
  LA RÉFÉRENCE EST NORMALISÉE COMME PARTOUT AILLEURS : sans tiret, en
  majuscules. Le client la recopie à la main depuis son écran, et il y
  met ou non le tiret, l'écrit ou non en minuscules.
  */
  const reference = String(corps?.reference ?? '')
    .replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const numero = numeroComparable(corps?.numero)

  if (reference.length < 6) return json({ ok: false, raison: 'reference illisible' }, 0, 400)
  if (numero.length !== 8) return json({ ok: false, raison: 'numero illisible' }, 0, 400)

  /*
  LE PREMIER NUMÉRO GAGNE, ET NE SE REMPLACE PAS.

  Sans ça, quelqu'un qui verrait passer une référence — elle s'affiche à
  l'écran, elle se dit à voix haute — pourrait envoyer la sienne APRÈS
  celle du client et détourner le paiement. C'est la même attaque que
  l'antériorité écarte sur les ventes, par le même moyen : ce qui est
  posé en premier tient.
  */
  const connu = await lireValeur('otp', reference)
  if (connu?.numero) {
    return json({
      ok: true,
      deja: true,
      // On ne rend pas le numéro mémorisé : qui poste ici détient le
      // jeton du robot, mais ça ne lui donne pas à lire les numéros des
      // clients d'une référence qu'il aurait devinée.
      raison: connu.numero === numero
        ? 'ce numero etait deja confirme'
        : 'un autre numero a confirme cette reference en premier',
      concorde: connu.numero === numero,
    })
  }

  await marquerValeur('otp', reference, JSON.stringify({ numero, quand: Date.now() }))
  return json({ ok: true, confirme: true })
}

/**
 * Le numéro déclaré a-t-il été confirmé par SMS pour cette référence ?
 *
 * Rend « inactif » quand le mécanisme n'est pas installé : c'est différent
 * de « non confirmé », et les confondre collerait un avertissement sur
 * toutes les ventes d'un changeur qui n'a pas encore de robot.
 */
async function numeroConfirme(ordre, env) {
  if (!String(env?.CHANGE_SMS_TOKEN ?? '')) return 'inactif'
  const reference = String(ordre?.reference ?? '')
    .replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  if (!reference) return 'non'
  const connu = await lireValeur('otp', reference)
  if (!connu?.numero) return 'non'
  return connu.numero === numeroComparable(ordre?.telephone) ? 'oui' : 'autre'
}

/**
 * Reçoit un SMS d'encaissement du téléphone du changeur.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * CE POINT D'ENTRÉE EST LE PLUS DANGEREUX DE TOUT LE WORKER
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Tout le reste du relais ne fait que LIRE : des cours, une chaîne
 * publique. Celui-ci ÉCRIT une affirmation — « ce paiement est arrivé » —
 * sur laquelle le changeur enverra de la crypto.
 *
 * S'il était ouvert, il serait bien pire que l'absence de vérification :
 * n'importe qui déclarerait ses propres encaissements, et les achats
 * passeraient en ✅ VÉRIFIÉ. On aurait transformé une incertitude en
 * fausse certitude, ce qui est le plus sûr moyen de faire envoyer sans
 * regarder.
 *
 * Il exige donc un jeton, CHANGE_SMS_TOKEN. Et ce jeton :
 *
 *   — N'EST PAS CELUI DE TELEGRAM. Deux rôles, deux secrets : celui de
 *     Telegram ne peut qu'écrire un message, celui-ci peut faire payer.
 *   — NE DOIT JAMAIS ENTRER DANS L'APK PUBLIC DE VAULTEX. Il vit dans
 *     l'application compagnon, installée à la main sur un seul téléphone
 *     et jamais distribuée. C'est ce qui rend acceptable qu'un secret
 *     soit porté par un appareil.
 * ═══════════════════════════════════════════════════════════════════════
 */
async function recevoirSms(requete, env) {
  const jeton = String(env?.CHANGE_SMS_TOKEN ?? '')
  if (!jeton) {
    // Mécanisme non installé. On le dit clairement : un robot qui poste
    // dans le vide sans jamais recevoir d'erreur chercherait longtemps.
    return json({ ok: false, raison: 'lecture sms non configuree' }, 0, 503)
  }
  const presente = String(requete.headers.get('x-vaultex-sms') ?? '')
  if (presente !== jeton) {
    return json({ ok: false, raison: 'jeton refuse' }, 0, 401)
  }
  await marquerRobotVivant()

  let corps = null
  try {
    corps = await requete.json()
  } catch (_) {
    return json({ ok: false, raison: 'corps illisible' }, 0, 400)
  }

  const expediteur = sansAccents(corps?.expediteur).replace(/\s+/g, ' ').trim()
  const texte = String(corps?.texte ?? '').slice(0, 1000)
  if (!texte) return json({ ok: false, raison: 'texte vide' }, 0, 400)

  const acceptes = String(env?.CHANGE_SMS_EXPEDITEURS ?? '')
    .split(',').map((x) => sansAccents(x).replace(/\s+/g, ' ').trim()).filter(Boolean)
  const liste = acceptes.length > 0 ? acceptes : EXPEDITEURS_SMS
  if (!expediteurAccepte(expediteur, liste)) {
    /*
    ON REFUSE SANS BRUIT UN EXPÉDITEUR INCONNU, et c'est le filtre le plus
    utile du lot : le robot transmet ce qu'il voit, et ce qu'il voit
    comprend les publicités, les codes de connexion et les messages des
    proches du changeur. Rien de tout ça n'a à entrer ici.
    */
    return json({ ok: false, raison: 'expediteur non reconnu', expediteur }, 0, 400)
  }

  const lu = lireSmsPaiement(texte)
  if (!lu) {
    /*
    FORMAT NON RECONNU : ON REND LE TEXTE.

    C'est le seul endroit où le texte d'un SMS ressort, et c'est voulu :
    le changeur a besoin de voir ce que le relais n'a pas su lire pour que
    le motif soit corrigé. C'est SON propre SMS, rendu à SON propre
    appareil, derrière le jeton.

    Sans ça, un format qui change se manifesterait par des achats qui
    cessent d'être vérifiés, sans rien pour dire pourquoi.
    */
    return json(
      { ok: false, raison: 'format non reconnu', texte: texte.slice(0, 200) },
      0,
      422
    )
  }

  /*
  DEUX CLÉS POUR LE MÊME PAIEMENT, parce qu'on ne sait pas encore sur quoi
  le rapprochement se fera.

  Par RÉFÉRENCE quand le client en recopie une : c'est le plus net, les
  deux côtés citent le même identifiant d'opérateur.

  Par MONTANT + NUMÉRO sinon : « 10000 reçus de 70123456 » suffit à
  reconnaître une demande de 10 000 francs déposée par le 70123456.
  */
  /*
  ═══════════════════════════════════════════════════════════════════════
  LE BATTEMENT DE CŒUR DU ROBOT
  ═══════════════════════════════════════════════════════════════════════

  Un SMS qui arrive ici prouve trois choses d'un coup : le téléphone du
  changeur est allumé, l'application n'a pas été arrêtée de force, et le
  réseau passe. C'est la seule preuve de vie qu'on puisse avoir — une
  application forcée à s'arrêter ne tourne plus, donc ne peut rien dire
  d'elle-même, et le relais ne peut que constater son silence.

  ─── POSÉ AVANT LE RAPPROCHEMENT, ET MÊME S'IL ÉCHOUE ─────────────────

  Un SMS dont on ne tire ni référence ni numéro repart en 422 quelques
  lignes plus bas. Il prouve pourtant que le robot entend — c'est le motif
  qui ne colle pas, pas l'écoute. Le faire compter comme un silence ferait
  accuser une panne là où il y a un format à corriger.

  SEPT JOURS DE GARDE. Trois heures — la durée des paiements — ne
  suffiraient pas : un silence de quatre heures effacerait la trace, et
  « il n'a rien reçu depuis quatre heures » deviendrait indistinguable de
  « il n'a jamais rien reçu ». Or c'est exactement l'écart qu'on veut
  mesurer.
  ═══════════════════════════════════════════════════════════════════════
  */
  await ecrireBrut('smsvu', 'dernier', String(Date.now()), 7 * 86400)

  const valeur = JSON.stringify({ ...lu, quand: Date.now() })
  // Rangé sous la référence complète ET sous ses seuls chiffres : le
  // payeur et le bénéficiaire ne lisent pas la même chaîne. Voir
  // [clesReference].
  for (const cle of clesReference(lu.reference)) {
    await marquerValeur('paiementref', cle, valeur)
  }
  if (lu.numero) await marquerValeur('paiement', `${lu.montant}-${lu.numero}`, valeur)
  if (!lu.reference && !lu.numero) {
    // Ni référence ni numéro : on ne saurait pas le retrouver. Le dire
    // plutôt que de l'avaler, pour que le motif soit corrigé.
    return json({ ok: false, raison: 'ni reference ni numero lisibles', lu }, 0, 422)
  }

  return json({ ok: true, lu })
}

/**
 * Depuis combien de temps le robot SMS n'a rien transmis.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * CE QU'ON PEUT DIRE D'UNE APPLICATION QUI NE PEUT PLUS PARLER
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Android ne livre plus aucune diffusion à une application arrêtée de
 * force — à la main, ou par un « nettoyeur » de batterie. Elle ne tourne
 * plus : rien à l'intérieur ne peut s'en apercevoir, et encore moins
 * prévenir. Le robot devient sourd en silence, et les achats repartent
 * « introuvable » alors que les paiements arrivent bel et bien.
 *
 * Le relais, lui, est dehors. Il ne peut pas réveiller le robot, mais il
 * peut constater qu'il n'a plus rien entendu — et le dire au seul moment
 * où ça change quelque chose.
 *
 * ─── TROIS RÉPONSES, ET ELLES NE SE CONFONDENT PAS ────────────────────
 *
 *   null        le robot n'est pas attendu : CHANGE_SMS_TOKEN n'est pas
 *               réglé, personne n'a installé quoi que ce soit, et il n'y
 *               a rien à signaler.
 *   Infinity    il est attendu et n'a JAMAIS rien transmis — ou plus rien
 *               depuis plus de sept jours. Les deux appellent le même
 *               regard.
 *   un nombre   les millisecondes depuis le dernier SMS reçu.
 *
 * Une horloge reculée donnerait un négatif, qui s'afficherait « depuis
 * -3 h » : on le ramène à zéro.
 */
async function silenceRobotSms(env) {
  if (!String(env?.CHANGE_SMS_TOKEN ?? '')) return null
  const brut = await lireBrut('smsvu', 'dernier')
  const quand = Number(brut)
  if (!brut || !Number.isFinite(quand) || quand <= 0) return Infinity
  return Math.max(0, Date.now() - quand)
}

/*
═══════════════════════════════════════════════════════════════════════════
« LE ROBOT TOURNE-T-IL ? » N'EST PAS « A-T-ON ÉTÉ PAYÉ ? »
═══════════════════════════════════════════════════════════════════════════

`silenceRobotSms` ne bouge QUE lorsqu'un encaissement lisible arrive. Sans
achat, elle ne dit plus rien — et « le robot est mort » devient
indiscernable de « personne n'a payé », indéfiniment.

C'est le pire moment pour ne pas savoir : au démarrage d'un service, des
jours passent sans opération. Le silence y est normal, donc muet.

─── CE QUE CELLE-CI MESURE, ET POURQUOI C'EST AUTRE CHOSE ────────────────

La dernière fois que le robot A PARLÉ, quoi qu'il ait dit. Elle se pose
juste après la vérification du jeton, AVANT tout jugement sur le contenu :

  un encaissement lisible          compte
  un expéditeur refusé (400)       compte  ← et c'est le cas qui manquait
  un format non reconnu (422)      compte
  une confirmation de numéro       compte

Un robot qui poste un SMS dont l'expéditeur n'est pas dans la liste prouve
qu'il tourne. Aujourd'hui ce cas-là ne laissait aucune trace, et c'est
précisément la panne la plus probable — l'identifiant d'Orange Money
Burkina n'a jamais été mesuré.

─── POURQUOI PAS UN BATTEMENT DANS LE ROBOT ──────────────────────────────

Parce qu'il faudrait réinstaller l'APK chez le changeur, et qu'on ne veut
plus qu'il y touche. Ce qui existe déjà suffit : `RecepteurSms` poste sur
`/change/otp` pour TOUT SMS contenant une référence « VX-XXXXXXXX », quel
que soit l'expéditeur.

Un SMS envoyé depuis n'importe quel téléphone au numéro du changeur, avec
une fausse référence dedans, fait donc répondre le robot — sans le
déranger, sans rien installer. C'est la sonde, et elle ne coûte qu'un SMS.

─── SEPT JOURS, COMME SA SŒUR ────────────────────────────────────────────

Pour la même raison : une garde plus courte effacerait la trace, et « rien
depuis quatre heures » redeviendrait « jamais rien ». C'est l'écart qu'on
veut mesurer.
═══════════════════════════════════════════════════════════════════════════
*/
async function marquerRobotVivant() {
  await ecrireBrut('robotvu', 'dernier', String(Date.now()), 7 * 86400)
}

async function silenceRobotVivant(env) {
  if (!String(env?.CHANGE_SMS_TOKEN ?? '')) return null
  const brut = await lireBrut('robotvu', 'dernier')
  const quand = Number(brut)
  if (!brut || !Number.isFinite(quand) || quand <= 0) return Infinity
  return Math.max(0, Date.now() - quand)
}

/** Garde une valeur, pour la durée de la fenêtre de rapprochement. */
async function marquerValeur(espace, cle, valeur) {
  await ecrireBrut(espace, cle, valeur, Math.floor(FENETRE_PAIEMENT_MS / 1000))
}

/** Relit une valeur gardée, ou null. */
async function lireValeur(espace, cle) {
  const brut = await lireBrut(espace, cle)
  if (brut === null) return null
  try {
    return JSON.parse(brut)
  } catch (_) {
    return null
  }
}

/**
 * Le paiement Orange Money d'un achat a-t-il été vu ?
 *
 * ═══════════════════════════════════════════════════════════════════════
 * MÊME FORME QUE verifierVente, ET CE N'EST PAS UNE COQUETTERIE
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Elle rend les mêmes états — confirme / absent / deja_servi /
 * indisponible — parce que `lignesVerification` les met déjà en forme,
 * que l'application les lit déjà, et que la consigne « A FAIRE » en
 * dépend déjà.
 *
 * Deux vocabulaires pour deux sens auraient doublé chacun de ces
 * endroits, et c'est exactement là qu'on finit par traiter un cas d'un
 * côté en oubliant l'autre.
 * ═══════════════════════════════════════════════════════════════════════
 */
async function verifierAchat(ordre, env) {
  if (!String(env?.CHANGE_SMS_TOKEN ?? '')) {
    /*
    LE ROBOT N'EST PAS INSTALLÉ, et ce n'est pas une panne.

    « indisponible » et non « absent » : on n'a pas regardé. Rendre
    « absent » collerait un ❌ ACCUSATEUR sur tous les achats d'un
    changeur qui n'a simplement pas installé le robot — et le ferait
    douter de clients honnêtes.
    */
    return { etat: 'indisponible', raison: 'lecture des SMS non installee' }
  }

  const fcfa = Math.round(nombreFrancais(ordre.montantFcfa))
  const numero = numeroComparable(ordre.telephone)
  const refClient = String(ordre.referencePaiement ?? '')
    .replace(/[^a-zA-Z0-9]/g, '').toUpperCase()

  /*
  LA RÉFÉRENCE D'ABORD, LE MONTANT ENSUITE.

  La référence est le rapprochement le plus net : le client la recopie
  depuis son SMS, l'opérateur l'a écrite dans celui du changeur, et les
  deux doivent coïncider. Le montant et le numéro ne viennent qu'après,
  pour le client qui n'a rien recopié.
  */
  // Le strict d'abord, le tolérant ensuite — voir [clesReference]. Le
  // montant est recomparé plus bas dans les deux cas.
  let paiement = null
  for (const cle of clesReference(refClient)) {
    paiement = await lireValeur('paiementref', cle)
    if (paiement) break
  }
  let par = 'reference'
  if (!paiement && numero.length === 8 && fcfa > 0) {
    paiement = await lireValeur('paiement', `${fcfa}-${numero}`)
    par = 'montant et numero'
  }

  if (!paiement) {
    /*
    ═══════════════════════════════════════════════════════════════════
    DIRE TOUT CE QU'ON A CHERCHÉ, PAS SEULEMENT LA PREMIÈRE PISTE
    ═══════════════════════════════════════════════════════════════════

    Ce message ne nommait que la référence dès qu'il y en avait une. Le
    changeur lisait « aucun SMS ne porte la reference MPP2611… » et
    partait vérifier la référence — alors que le rapprochement par
    MONTANT ET NUMÉRO avait échoué lui aussi, et pour la même cause : il
    n'y avait aucun SMS du tout.

    VU LE 3 NOVEMBRE. Le robot n'avait rien transmis depuis trois jours,
    et le message a envoyé chercher un problème de référence. Une heure
    perdue sur la mauvaise piste, à cause d'une phrase qui ne disait
    qu'une moitié de ce qu'elle savait.

    Un diagnostic qui tait la moitié de sa recherche n'oriente pas, il
    égare. Les deux pistes sont donc nommées, et dans l'ordre où elles
    ont été suivies.
    ═══════════════════════════════════════════════════════════════════
    */
    const pistes = []
    if (refClient) pistes.push(`la reference ${refClient}`)
    if (numero.length === 8 && fcfa > 0) pistes.push(`${fcfa} FCFA depuis le ${numero}`)
    return {
      etat: 'absent',
      raison: pistes.length
        ? `aucun SMS d'encaissement ne correspond — cherche par ${pistes.join(', puis par ')}`
        : `aucun encaissement de ${fcfa} FCFA (ni reference ni numero utilisable)`,
    }
  }

  if (Date.now() - Number(paiement.quand || 0) > FENETRE_PAIEMENT_MS) {
    return { etat: 'absent', raison: 'encaissement trop ancien pour cette demande' }
  }

  /*
  LE MONTANT EST RECOMPARÉ MÊME QUAND ON A TROUVÉ PAR LA RÉFÉRENCE.

  Sans ça, un client pourrait recopier la référence d'un vrai paiement de
  mille francs et demander cinquante mille : la référence coïnciderait, le
  relais dirait ✅. C'est le montant LU DANS LE SMS DE L'OPÉRATEUR qui
  tranche, jamais celui que la demande annonce.
  */
  const recu = Math.round(Number(paiement.montant) || 0)
  if (recu !== fcfa) {
    return {
      etat: 'absent',
      raison: `l'encaissement porte ${recu} FCFA, la demande en annonce ${fcfa}`,
      montant: recu,
    }
  }

  const empreinte = paiement.reference || `${recu}-${paiement.numero}`
  if (await dejaVu('paiementservi', empreinte)) {
    return { etat: 'deja_servi', txid: empreinte, raison: 'cet encaissement a deja servi' }
  }

  return {
    etat: 'confirme',
    // On réemploie `txid` : c'est le champ « identifiant du versement »
    // que le message et l'application savent déjà afficher. Ici c'est la
    // référence de l'opérateur.
    txid: paiement.reference || '',
    montant: recu,
    quand: Number(paiement.quand) || 0,
    confirme: true,
    de: paiement.numero ? `tel. ${paiement.numero}` : '',
    rapproche: par,
    explorateur: '',
  }
}

/*
═══════════════════════════════════════════════════════════════════════════
LE MONTANT MARQUÉ — FERMER LE VOL DU VERSEMENT D'AUTRUI
═══════════════════════════════════════════════════════════════════════════

L'attaque que ceci ferme, et elle est facile :

  Alice envoie 2 USDT à l'adresse du changeur et ne dépose pas tout de
  suite sa demande. Bob surveille cette adresse — elle est publique,
  l'application la montre à chaque vendeur. Il voit le versement, dépose
  une demande pour 2 USDT avec SON numéro de téléphone. Le relais cherche
  un versement de 2 USDT, trouve celui d'Alice, répond « confirmé ».
  Bob est payé. Alice ne l'est pas.

Rien dans la vérification on-chain ne s'y oppose : le versement est réel,
le contrat est le bon, le montant correspond. Tout est vrai sauf
l'identité du demandeur.

─── POURQUOI PAS UNE SIGNATURE ──────────────────────────────────────────

C'était ma première idée : faire signer la demande par la clé de l'adresse
qui a envoyé, et vérifier contre le `from` lu sur la chaîne.

Elle ne marche pas, et c'est un essai réel qui l'a montré. Le premier
versement de test est parti DEPUIS BINANCE : l'expéditeur sur la chaîne
est le portefeuille chaud de l'exchange, dont personne n'a la clé. Exiger
une signature refuserait tous les retraits d'exchange — c'est-à-dire la
majorité des ventes. Et l'accepter en option ne fermerait rien, puisque
l'attaquant se contenterait de ne pas signer.

─── CE QUE FAIT LE MARQUAGE ─────────────────────────────────────────────

Le relais n'accepte plus « environ 2 USDT ». Il impose un montant EXACT,
dérivé de la référence par un HMAC dont lui seul a la clé :

    VX-K7M2PQ4R  →  envoyer exactement 2,004731
    VX-P3QW8NZD  →  envoyer exactement 2,009182

Alice envoie 2,004731 pour SA référence. Bob dépose sa demande — la
sienne exige 2,009182, et aucun versement de ce montant n'existe. Il ne
peut pas choisir son chiffre : il ne connaît pas le secret.

─── CE QUE ÇA COÛTE, ET CE QUE ÇA NE COÛTE PAS ──────────────────────────

Ça coûte un montant bizarre à recopier. L'écran doit le mettre en avant.

Ça ne coûte RIEN à l'utilisateur : il envoie 2,004731 et reçoit des francs
pour 2,004731, au même taux. Le marquage ajoute moins d'un centième
d'unité, et cette fraction lui est payée comme le reste.

─── ÉTEINT PAR DÉFAUT ───────────────────────────────────────────────────

Sans CHANGE_MARQUAGE, la tolérance d'un pour cent s'applique comme avant.
Un relais déployé sans ce réglage se comporte exactement comme la v22.
═══════════════════════════════════════════════════════════════════════════
*/

/** Vrai si le marquage des montants est en service. */
function marquageActif(env) {
  return String(env?.CHANGE_MARQUAGE ?? '').length >= 16
}

/*
SEIZE CARACTÈRES AU MINIMUM, et ce n'est pas arbitraire.

Ce secret est la seule chose qui empêche de calculer le marquage d'une
référence. Un secret de six caractères se retrouve par force brute hors
ligne dès qu'on observe un seul couple (référence, montant) — et les deux
sont publics : la référence est affichée à l'utilisateur, le montant est
sur la chaîne.

Refuser un secret trop court vaut mieux que de l'accepter en donnant
l'impression d'une protection. `openssl rand -hex 24` en produit un bon.
*/

/**
 * Le montant exact à envoyer pour cette demande.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * QUATRE DÉCIMALES DE MARQUAGE, PAS SIX
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Le marquage occupe les décimales 3 à 6 : de 0,000001 à 0,009999. Au
 * maximum un centième d'unité ajouté.
 *
 * Six décimales pleines donneraient dix mille fois plus de combinaisons —
 * mais ajouteraient jusqu'à 0,999999 USDT, et « envoie 2,847193 » pour une
 * vente de 2 ne ressemble plus à rien. Quelqu'un croirait à une erreur et
 * enverrait 2.
 *
 * Dix mille combinaisons, c'est peu en soi : un attaquant qui interroge
 * /change/consigne en boucle finit par tomber sur le marquage qu'il vise.
 * C'est pourquoi le marquage ne vient JAMAIS seul — voir le contrôle
 * d'antériorité dans verifierVente, qui lui impose d'avoir déposé sa
 * demande AVANT le versement qu'il convoite.
 * ═══════════════════════════════════════════════════════════════════════
 */
async function montantMarque(base, reference, env) {
  const b = Number(base)
  if (!(b > 0)) return 0
  if (!marquageActif(env)) return b
  const ref = String(reference ?? '').trim()
  if (!ref) return b

  const cle = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(String(env.CHANGE_MARQUAGE)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    cle,
    new TextEncoder().encode(`vaultex:marquage:${ref}`)
  )
  const octets = new Uint8Array(signature)
  // Quatre premiers octets en entier, modulo dix mille : de 1 à 9999. On
  // écarte zéro, qui laisserait le montant rond — donc non marqué, donc
  // confondable avec celui de quelqu'un d'autre.
  const brut =
    ((octets[0] << 24) >>> 0) + (octets[1] << 16) + (octets[2] << 8) + octets[3]

  /*
  ═══════════════════════════════════════════════════════════════════════
  TROIS DÉCIMALES, ET NON SIX — PARCE QUE SIX ONT RATÉ CINQ FOIS
  ═══════════════════════════════════════════════════════════════════════

  « 2,004718 » est juste et impraticable. Mesuré sur cinq essais réels :
  à chaque fois le versement arrivait rond, et à chaque fois pour la même
  raison — un exchange retranche ses frais du montant tapé, et compenser
  six décimales à la main rate.

  « 6,472 » se lit, se retient, se retape, et se compense sans effort.

  ─── CE QU'ON PERD, ET POURQUOI C'EST ACCEPTABLE ─────────────────────

  Mille montants distinguables au lieu de dix mille. Ce chiffre ne protège
  que des demandes OUVERTES EN MÊME TEMPS : deux demandes séparées par une
  heure ne se confondent pas, la fenêtre les sépare. Pour un changeur qui
  en a quelques-unes en vol, mille est très large.

  Et l'essentiel est intact : un montant ROND ne paie jamais une demande.
  C'est ça qui empêche de réclamer le versement d'un autre, pas le nombre
  de décimales.

  ─── LE MARQUAGE AJOUTE, DONC LE MONTANT MONTE ───────────────────────

  Le résultat est toujours SUPÉRIEUR à ce qui a été demandé, d'au plus
  0,999. C'était déjà le cas — d'au plus 0,01 — et ça devient visible.

  Conséquence à ne pas perdre de vue : vendre TOUT son solde ne peut plus
  passer par un montant égal au solde, puisque le marquage le dépasserait.
  L'application doit le détecter et le dire, et c'est elle qui connaît le
  solde — pas ce relais.
  ═══════════════════════════════════════════════════════════════════════
  */
  const marque = (brut % 999) + 1

  // On repart de la partie entière : le marquage occupe seul les trois
  // décimales. Garder des décimales de la base les mélangerait aux
  // nôtres, et deux bases différentes pourraient donner le même total.
  const socle = Math.floor(b)
  return Math.round((socle + marque / 1_000) * 1_000) / 1_000
}

/**
 * Deux montants sont-ils le même, à la micro-unité près ?
 *
 * EXACT, et non à un pour cent près. C'est tout l'objet du marquage : la
 * tolérance qui rendait le service agréable est précisément ce qui
 * permettait de confondre deux versements.
 *
 * On compare en micro-unités entières plutôt qu'en flottants : 2,004731
 * et 2,004731 calculés par deux chemins différents ne sont pas forcément
 * le même double.
 */
function memeMontant(lu, attendu) {
  return Math.round(Number(lu) * 1_000_000) === Math.round(Number(attendu) * 1_000_000)
}

/**
 * Le montant exact à envoyer, et la naissance de la demande.
 *
 * ═══════════════════════════════════════════════════════════════════════
 * APPELÉ AVANT L'ENVOI, ET C'EST TOUT L'INTÉRÊT
 * ═══════════════════════════════════════════════════════════════════════
 *
 * L'application appelle ceci quand l'utilisateur confirme son prix, donc
 * avant qu'il ne touche à sa crypto. Le relais en profite pour noter
 * l'instant : à partir de là, seuls les versements POSTÉRIEURS pourront
 * satisfaire cette référence.
 *
 * C'est ce qui empêche de déposer une demande après avoir vu passer le
 * versement de quelqu'un d'autre. Le marquage du montant empêche de le
 * deviner ; celui-ci empêche de le constater.
 *
 * ─── RÉPÉTABLE SANS DOMMAGE ─────────────────────────────────────────
 *
 * Deux appels avec la même référence rendent le même montant — un HMAC
 * est déterministe — et le PREMIER instant est conservé. Une application
 * qui redemande après un changement d'écran ne repousse donc pas sa
 * propre date de naissance, ce qui l'empêcherait de reconnaître un
 * versement déjà parti.
 */
async function consigneChange(url, env) {
  const monnaie = String(url.searchParams.get('monnaie') ?? '').trim().toUpperCase()
  const base = nombreFrancais(url.searchParams.get('montant'))
  const reference = String(url.searchParams.get('reference') ?? '').trim()

  if (!monnaie || !(base > 0) || !reference) {
    return json({ ok: false, raison: 'consigne incomplete' }, 0, 400)
  }

  const montantExact = await montantMarque(base, reference, env)

  /*
  LA NAISSANCE EST POSÉE UNE SEULE FOIS.

  `lireValeur` d'abord : si la demande est déjà connue, on garde sa date.
  Sinon un simple retour sur l'écran de calcul, puis une reconfirmation,
  repousserait sa naissance après un versement déjà effectué — et
  l'utilisateur ne retrouverait jamais ses propres fonds.
  */
  const connue = await lireValeur('demande', reference)
  const ne = Number(connue?.ne) || Date.now()
  if (!connue) await marquerValeur('demande', reference, JSON.stringify({ ne }))

  return json(
    {
      ok: true,
      reference,
      marque: marquageActif(env),
      // En texte, avec ses six décimales : c'est ce que l'utilisateur doit
      // recopier, et un nombre JSON perdrait les zéros de fin.
      montantExact: montantExact.toFixed(6).replace(/0+$/, '').replace(/\.$/, ''),
      ne,
    },
    0
  )
}
