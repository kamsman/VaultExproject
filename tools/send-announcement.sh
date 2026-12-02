#!/usr/bin/env bash
# ==========================================================================
# VaultEx — Envoi d'une annonce a TOUS les utilisateurs
# ==========================================================================
#
# UTILISATION (Git Bash, depuis la racine du projet) :
#
#   ./tools/send-announcement.sh "Titre" "Corps du message" [SYMBOLE] [IMAGE]
#
# Exemples :
#   ./tools/send-announcement.sh "Mise a jour" "La version 1.1 est disponible"
#   ./tools/send-announcement.sh "BTC franchit un cap" "Nouveau sommet." BTC
#   ./tools/send-announcement.sh "Promotion" "Frais reduits." "" https://exemple.com/banniere.png
#
# AVANT D'ENVOYER A TOUT LE MONDE — voir le resultat d'abord :
#
#   --essai  affiche tout et n'envoie RIEN
#   --moi    envoie a ton seul appareil, pour voir la vraie notification
#            avant qu'elle parte aux autres. Le jeton se colle une fois
#            dans tools/.jeton-fcm ; rien a taper dans la commande.
#
# OU PRENDRE CE JETON, ET QUE FAIRE QUAND IL EXPIRE
#
#   Dans l'application : Reglages -> Notifications -> tout en bas,
#   carte « Jeton FCM » -> Copier.
#
#   Puis, depuis la racine du depot :
#
#       cat > tools/.jeton-fcm
#       <coller>  puis Entree  puis Ctrl+D
#
#   CE JETON N'EST PAS UN SECRET. C'est une ADRESSE de livraison : il
#   permet d'envoyer une notification a cet appareil, rien d'autre. Il ne
#   donne acces ni au portefeuille, ni aux cles, ni au compte Firebase.
#   On peut donc se l'envoyer par WhatsApp sans precaution.
#
#   IL EXPIRE, et le symptome ne ressemble pas a une expiration :
#
#       ECHEC : { "code": 404, "message": "NotRegistered",
#                 "errorCode": "UNREGISTERED" }
#
#   Ce 404 ne parle NI de l'image NI du texte : il dit que Firebase ne
#   connait plus cet appareil. Firebase invalide le jeton quand
#   l'application est desinstallee puis reinstallee, quand ses donnees
#   sont effacees, ou quand le telephone change. Une mise a jour posee
#   PAR-DESSUS, elle, le conserve.
#
#   La reparation est toujours la meme : relever le jeton a nouveau dans
#   l'application, le recoller ici. Rien d'autre n'est casse — les 223
#   autres destinataires ne sont pas concernes, ils passent par le canal
#   general et non par ce jeton.
#
# Les deux se placent en premier. Section « VOIR AVANT D'ENVOYER », plus
# bas, pour le detail.
#
# OU LANCER CE SCRIPT, SOUS WINDOWS
#
# Dans la fenetre Git Bash (MINGW64). C'est la seule voie simple :
#
#   bash tools/send-announcement.sh --moi --fichier tools/annonces/x.txt
#
# Depuis PowerShell, DEUX pieges, et ils ne se ressemblent pas :
#
#   ./tools/send-announcement.sh      ouvre une fenetre Git Bash separee
#                                     qui se referme aussitot : ni resultat
#                                     ni erreur a l'ecran.
#
#   bash tools/send-announcement.sh   appelle le bash de WSL, pas celui de
#                                     Git. Sans distribution installee :
#                                     « execvpe(/bin/bash) failed ».
#
# Si PowerShell est vraiment necessaire, designer le bash de Git :
#
#   & "C:\Program Files\Git\bin\bash.exe" tools/send-announcement.sh ...
#
# --------------------------------------------------------------------------
# LE LOGO DE LA NOTIFICATION
# --------------------------------------------------------------------------
#
# Le logo VaultEx s'affiche DEJA sur toute annonce, sans rien avoir a faire :
# l'application le pose comme grande icone quand aucun symbole n'accompagne
# le message (voir NotifLogo.forSymbol, qui retombe sur logoApplication).
#
# Le troisieme argument, facultatif, remplace ce logo par celui d'une MONNAIE
# — utile quand l'annonce porte sur elle. Une annonce generale n'en a pas
# besoin et gardera le logo de l'application.
#
# Le symbole doit exister chez le fournisseur d'icones (BTC, ETH, USDT...).
# S'il est inconnu ou le reseau indisponible, l'application retombe seule sur
# le logo VaultEx : une annonce ne peut pas etre perdue a cause d'une image.
#
# --------------------------------------------------------------------------
# UNE GRANDE IMAGE (4e argument)
# --------------------------------------------------------------------------
#
# Le SYMBOLE change la petite icone ronde. L'IMAGE, elle, ajoute un bandeau
# affiche en grand quand l'utilisateur DEROULE la notification — repliee,
# celle-ci garde son titre et son texte.
#
# Contraintes, toutes imposees par Android et non par ce script :
#   · une ADRESSE https publique, pas un fichier local ;
#   · format PNG ou JPEG ;
#   · proportions 2:1 environ (1024x512 est un bon choix) ; Android recadre ;
#   · quelques centaines de Ko au plus — l'image est telechargee sur le
#     reseau mobile de chaque utilisateur, au moment de la notification.
#
# Pour n'ajouter QUE l'image, laisser le symbole vide avec "" :
#   ./tools/send-announcement.sh "Titre" "Corps" "" https://exemple.com/x.png
#
# Une adresse injoignable ou un format illisible n'empechent RIEN : la
# notification s'affiche sans bandeau.
#
# --------------------------------------------------------------------------
# UN LIEN OUVERT AU TOUCHER (5e argument)
# --------------------------------------------------------------------------
#
# Par defaut, toucher une annonce ouvre VaultEx. Le cinquieme argument la fait
# ouvrir une ADRESSE — le groupe Telegram, une page du projet — depuis la
# banniere systeme comme depuis la cloche.
#
#   ./tools/send-announcement.sh --fichier msg.txt "" <image> https://t.me/xxx
#
# L'application n'accepte que t.me, telegram.me et vaultex.app, en https. Tout
# le reste fait simplement ouvrir l'accueil, sans un mot : voir LienAnnonce.kt,
# qui explique pourquoi cette liste est si courte.
#
# --------------------------------------------------------------------------
# PREPARATION — a faire UNE SEULE FOIS
# --------------------------------------------------------------------------
#
# 1. Console Firebase -> icone engrenage -> Parametres du projet
# 2. Onglet « Comptes de service »
# 3. Bouton « Generer une nouvelle cle privee » -> un fichier .json se
#    telecharge
# 4. Renommer ce fichier `firebase-service-account.json` et le placer a la
#    racine du projet
#
# CE FICHIER EST UN SECRET. Il donne un acces complet a ton projet Firebase.
# Il est deja couvert par .gitignore — ne jamais le versionner, ne jamais
# l'envoyer par message.
#
# --------------------------------------------------------------------------
# POURQUOI CE SCRIPT PLUTOT QUE LA CONSOLE FIREBASE
# --------------------------------------------------------------------------
#
# La console n'envoie que des messages de type « notification ». Le SDK
# Firebase les affiche lui-meme et n'appelle jamais `onMessageReceived` : le
# contenu n'atteint donc JAMAIS le code de l'application, et rien ne peut etre
# inscrit dans la cloche. Verifie sur appareil — l'intention de lancement
# arrive sans aucun extra, meme quand l'utilisateur touche la notification.
#
# Ce script envoie un message « data » (aucun champ `notification`). Celui-ci
# passe TOUJOURS par `VaultExFcmService.onMessageReceived`, application
# ouverte, fermee ou en arriere-plan. L'annonce s'affiche ET reste consultable
# dans la cloche, meme si la notification est balayee sans etre lue.
#
# Il vise le canal `vaultex_all`, auquel chaque appareil s'abonne au demarrage
# (voir VaultExApplication.ANNOUNCE_TOPIC). Aucun serveur n'a besoin de
# connaitre les jetons individuels : pas de Cloud Function, donc pas de plan
# Blaze, donc pas de carte bancaire.
# ==========================================================================

set -euo pipefail

# ==========================================================================
# VOIR AVANT D'ENVOYER
# ==========================================================================
#
# Une annonce part a TOUS les utilisateurs et ne se rattrape pas. Jusqu'ici
# on pouvait regarder la banniere d'un cote et le texte de l'autre, jamais
# le resultat — et le resultat, c'est une notification Android, avec son
# titre tronque, son corps replie et son image recadree.
#
# Deux facons de voir avant :
#
#   --essai        N'ENVOIE RIEN. Affiche le titre, le corps, l'image, le
#                  lien, et le message exact qui partirait. De quoi relire
#                  a tete reposee.
#
#   --moi          Envoie a UN SEUL appareil, le tien, au lieu du canal
#                  general. C'est le vrai apercu : la notification arrive
#                  pour de bon, avec son recadrage et sa troncature, et
#                  personne d'autre ne la recoit.
#
#                  Le jeton se colle UNE FOIS dans tools/.jeton-fcm, lu
#                  automatiquement ensuite. Voir plus haut.
#
# Les deux se placent AVANT le reste :
#
#   bash tools/send-announcement.sh --essai --fichier msg.txt "" <image>
#   bash tools/send-announcement.sh --moi --fichier msg.txt "" <image>
#
# POURQUOI L'APERCU SUR UN SEUL APPAREIL VAUT MIEUX QUE N'IMPORTE QUEL
# RENDU. Android recadre la banniere en 2:1 au centre, coupe le titre a la
# largeur de l'ecran, et replie le corps sur une ligne. Aucune maquette ne
# reproduit ca fidelement ; le telephone, si.
# ==========================================================================
ESSAI=0
JETON=""

# --------------------------------------------------------------------------
# LE JETON SE RANGE DANS UN FICHIER, IL NE SE TAPE PAS
# --------------------------------------------------------------------------
#
# Un jeton FCM fait cent cinquante caracteres. Ecrit dans la commande, il
# force a remplacer un mot par un collage — et c'est la qu'on envoie le mot
# a la place du jeton. Arrive trois fois : « TON_JETON », puis
# « LE_VRAI_JETON ». Firebase repond « not a valid FCM registration token »
# et l'apercu n'a pas lieu.
#
# Donc : le jeton se colle UNE FOIS dans tools/.jeton-fcm (ignore par git),
# et `--moi` seul le relit ensuite. Plus rien a substituer dans la commande.
#
#   Reglages -> Notifications -> carte « Jeton FCM » -> Copier
#   puis coller dans tools/.jeton-fcm
#
# Un jeton passe en argument reste accepte : --moi <JETON>.
FICHIER_JETON="$(dirname "$0")/.jeton-fcm"

# Garde-fou. Un vrai jeton contient « : » et depasse largement cent
# caracteres ; un mot reserve n'a ni l'un ni l'autre. On refuse AVANT
# l'appel reseau, avec la marche a suivre, au lieu de laisser Firebase
# repondre une erreur qui ne dit pas quoi faire.
verifier_jeton() {
  case "$1" in
    *:*) ;;
    *)
      echo "ERREUR : « $1 » n'est pas un jeton d'appareil." >&2
      echo >&2
      echo "Le vrai jeton fait ~150 caracteres et contient « : »." >&2
      echo "Il se copie dans l'application : Reglages -> Notifications" >&2
      echo "-> carte « Jeton FCM » -> Copier." >&2
      echo >&2
      echo "Colle-le dans $FICHIER_JETON, puis relance avec --moi seul," >&2
      echo "sans rien a remplacer dans la commande." >&2
      exit 1 ;;
  esac
  if [ "${#1}" -lt 100 ]; then
    echo "ERREUR : jeton trop court (${#1} caracteres, il en faut ~150)." >&2
    echo "Le collage s'est probablement arrete en route. Recopie-le." >&2
    exit 1
  fi
}

while [ $# -gt 0 ]; do
  case "${1:-}" in
    --essai) ESSAI=1; shift ;;
    --moi)
      # `--moi` suivi de `--fichier` ou de rien : on relit le fichier.
      case "${2:-}" in
        ""|--*)
          if [ ! -f "$FICHIER_JETON" ]; then
            echo "ERREUR : $FICHIER_JETON n'existe pas." >&2
            echo >&2
            echo "Copie le jeton dans l'application — Reglages ->" >&2
            echo "Notifications -> carte « Jeton FCM » -> Copier — puis :" >&2
            echo >&2
            echo "  echo 'COLLE_ICI' > $FICHIER_JETON" >&2
            echo >&2
            echo "Ce fichier est ignore par git et ne sera jamais versionne." >&2
            exit 1
          fi
          # tr retire les retours a la ligne et les espaces : un collage
          # depuis le telephone en traine souvent un.
          JETON=$(tr -d ' \t\r\n' < "$FICHIER_JETON")
          if [ -z "$JETON" ]; then
            echo "ERREUR : $FICHIER_JETON est vide." >&2
            exit 1
          fi
          verifier_jeton "$JETON"
          shift ;;
        *)
          JETON="$2"
          verifier_jeton "$JETON"
          shift 2 ;;
      esac ;;
    *) break ;;
  esac
done

# --fichier <chemin> : premiere ligne = titre, le reste = corps.
# L'argument ne passe alors plus par la ligne de commande, donc aucun
# encodage ne peut l'abimer. C'est la voie sure pour un texte accentue.
if [ "${1:-}" = "--fichier" ]; then
  FICHIER="${2:-}"
  if [ ! -f "$FICHIER" ]; then
    echo "ERREUR : fichier introuvable : $FICHIER" >&2
    exit 1
  fi
  TITLE=$(head -n 1 "$FICHIER")
  BODY=$(tail -n +2 "$FICHIER")
  # ----------------------------------------------------------------------
  # LES LIGNES VIDES DU DEBUT SONT RETIREES
  # ----------------------------------------------------------------------
  #
  # Plusieurs fichiers separent le titre du corps par une ligne vide, pour
  # se relire. Le corps commencait donc par un saut de ligne — invisible
  # dans un editeur, et pas du tout dans la notification : REPLIEE, Android
  # n'affiche qu'UNE ligne de corps, et cette ligne-la etait vide.
  #
  # L'annonce arrivait avec son titre et rien en dessous, pour tous ceux
  # qui ne la deroulent pas. Vu a l'essai sur esprit-04.
  #
  # `sed '/./,$!d'` supprime tout jusqu'a la premiere ligne non vide. Les
  # lignes vides DANS le texte sont gardees : elles separent des
  # paragraphes qu'on lit en deroulant.
  BODY=$(printf '%s\n' "$BODY" | sed '/./,$!d')
  SYMBOL="${3:-}"
  IMAGE="${4:-}"
  LIEN="${5:-}"
else
  TITLE="${1:-}"
  BODY="${2:-}"
  SYMBOL="${3:-}"
  IMAGE="${4:-}"
  LIEN="${5:-}"
fi
SA_FILE="${SA_FILE:-firebase-service-account.json}"
TOPIC="vaultex_all"   # doit correspondre a VaultExApplication.ANNOUNCE_TOPIC

# FCM veut « topic » OU « token », jamais les deux. Avec --moi, le message
# ne part que vers cet appareil-la.
if [ -n "$JETON" ]; then
  CIBLE_JSON=$(printf '"token":"%s"' "$JETON")
  CIBLE_LISIBLE="cet appareil seulement"
else
  CIBLE_JSON=$(printf '"topic":"%s"' "$TOPIC")
  CIBLE_LISIBLE="$TOPIC (TOUS les utilisateurs)"
fi

if [ -z "$TITLE" ] || [ -z "$BODY" ]; then
  echo "Usage : $0 \"Titre\" \"Corps du message\" [SYMBOLE] [IMAGE]" >&2
  echo "   ou : $0 --fichier message.txt [SYMBOLE] [IMAGE]   (titre = 1re ligne)" >&2
  echo >&2
  echo "Avant d'envoyer a tout le monde :" >&2
  echo "  --essai  affiche tout, n'envoie rien" >&2
  echo "  --moi    envoie a ton seul appareil (jeton dans $FICHIER_JETON)" >&2
  exit 1
fi

# L'ESSAI N'A BESOIN D'AUCUNE CLE : il n'envoie rien. L'exiger quand meme
# interdirait de relire une annonce depuis une machine qui n'a pas le
# secret — c'est-a-dire de la faire relire par quelqu'un d'autre.
if [ "$ESSAI" != "1" ] && [ ! -f "$SA_FILE" ]; then
  echo "ERREUR : $SA_FILE introuvable." >&2
  echo "Voir l'en-tete de ce script, section PREPARATION." >&2
  exit 1
fi

if [ "$ESSAI" = "1" ]; then
  PROJECT_ID="(essai)"
  ACCESS_TOKEN=""
  # NOW sert aussi a la cle du message, plus bas, hors de ce bloc.
  NOW=$(date +%s)
else

# ─── Lecture du compte de service ─────────────────────────────────────────
# Extraction sans jq, qui n'est pas garanti present dans Git Bash.
PROJECT_ID=$(grep -o '"project_id"[[:space:]]*:[[:space:]]*"[^"]*"' "$SA_FILE" | head -1 | sed 's/.*"\([^"]*\)"$/\1/')
CLIENT_EMAIL=$(grep -o '"client_email"[[:space:]]*:[[:space:]]*"[^"]*"' "$SA_FILE" | head -1 | sed 's/.*"\([^"]*\)"$/\1/')
PRIVATE_KEY_ESC=$(grep -o '"private_key"[[:space:]]*:[[:space:]]*"[^"]*"' "$SA_FILE" | head -1 | sed 's/^"private_key"[[:space:]]*:[[:space:]]*"//; s/"$//')

if [ -z "$PROJECT_ID" ] || [ -z "$CLIENT_EMAIL" ] || [ -z "$PRIVATE_KEY_ESC" ]; then
  echo "ERREUR : $SA_FILE ne ressemble pas a une cle de compte de service." >&2
  exit 1
fi

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
# La cle est stockee avec des \n litteraux dans le JSON : on les restaure.
printf '%b\n' "$PRIVATE_KEY_ESC" > "$TMP/key.pem"

# ─── base64url, sans retour a la ligne ni caractere de remplissage ────────
b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }

# ─── Jeton d'acces OAuth2, obtenu par JWT signe (RS256) ──────────────────
NOW=$(date +%s)
EXP=$((NOW + 3600))
HEADER=$(printf '{"alg":"RS256","typ":"JWT"}' | b64url)
CLAIM=$(printf '{"iss":"%s","scope":"https://www.googleapis.com/auth/firebase.messaging","aud":"https://oauth2.googleapis.com/token","exp":%s,"iat":%s}' \
  "$CLIENT_EMAIL" "$EXP" "$NOW" | b64url)
SIG=$(printf '%s.%s' "$HEADER" "$CLAIM" | openssl dgst -sha256 -sign "$TMP/key.pem" | b64url)
JWT="$HEADER.$CLAIM.$SIG"

ACCESS_TOKEN=$(curl -s -X POST https://oauth2.googleapis.com/token \
  -d "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer" \
  --data-urlencode "assertion=$JWT" \
  | grep -o '"access_token"[[:space:]]*:[[:space:]]*"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/')

if [ -z "$ACCESS_TOKEN" ]; then
  echo "ERREUR : impossible d'obtenir un jeton d'acces." >&2
  echo "Verifie que $SA_FILE est bien la cle du projet $PROJECT_ID." >&2
  exit 1
fi

fi   # fin du bloc saute en mode essai

# ══════════════════════════════════════════════════════════════════════════
# ECHAPPEMENT JSON — ET LE PROBLEME DES ACCENTS
# ══════════════════════════════════════════════════════════════════════════
#
# Constate sur telephone : « VaultEx a  t  concu », « Vos cl s restent chez
# vous », « phrase de r cup ration ». Chaque lettre accentuee AVAIT DISPARU,
# en laissant son espace.
#
# La cause n'etait pas dans l'echappement. Le texte est tape dans PowerShell,
# qui passe les arguments au format de la page de codes Windows (CP-1252) :
# « e » y vaut UN octet, 0xE9. Or ce meme octet, seul, n'est pas de l'UTF-8
# valide. Le JSON partait donc avec des octets illegaux, et le premier
# maillon strict de la chaine — l'analyseur de Firebase — les jetait.
#
# DEUX PARADES, ET IL FAUT LES DEUX.
#
# 1. RECONNAITRE L'ENCODAGE D'ARRIVEE. On teste si le texte est de l'UTF-8
#    valide ; sinon on le lit comme du CP-1252 et on le convertit. Le cas
#    Windows se repare alors tout seul, sans rien changer a la commande.
#
# 2. N'ENVOYER QUE DE L'ASCII. Chaque caractere non-ASCII devient \uXXXX,
#    une sequence que JSON comprend et qu'aucun intermediaire ne peut
#    abimer. Plus aucun octet fragile ne circule.
#
# Pour une garantie totale, --fichier lit le texte depuis un fichier UTF-8 :
# l'argument ne traverse alors plus du tout la ligne de commande.
# ══════════════════════════════════════════════════════════════════════════

en_utf8() {
  if printf '%s' "$1" | iconv -f UTF-8 -t UTF-8 >/dev/null 2>&1; then
    printf '%s' "$1"
  else
    printf '%s' "$1" | iconv -f CP1252 -t UTF-8 2>/dev/null || printf '%s' "$1"
  fi
}

# od -tx1 et NON -tx2 : od lit les paires d'octets dans l'ordre de la machine
# (petit-boutiste sur PC et telephone), ce qui inversait chaque caractere et
# rendait « V » en 嘀. Octet par octet, l'ordre est celui d'iconv.
json_escape() {
  # Chaine vide : on rend une chaine vide et on s'arrete la.
  #
  # SANS CE GARDE, LE SCRIPT MOURAIT EN SILENCE. Le symbole et l'image sont
  # facultatifs ; quand ils ne sont pas fournis, json_escape recevait "".
  # Le tube ne produisait alors aucune ligne, grep n'en trouvait aucune et
  # rendait 1 — ce que `set -euo pipefail`, en tete de ce script, traite
  # comme une erreur fatale. L'annonce s'arretait avant d'etre envoyee, sans
  # un mot a l'ecran.
  if [ -z "$1" ]; then printf ''; return 0; fi
  en_utf8 "$1" \
  | iconv -f UTF-8 -t UTF-16BE 2>/dev/null \
  | od -An -tx1 -v \
  | tr -s ' \n' '\n' \
  | sed '/^$/d' \
  | while read -r hi && read -r lo; do
      u="$hi$lo"
      d=$((16#$u))
      if   [ "$d" -eq 34 ]; then printf '\\"'
      elif [ "$d" -eq 92 ]; then printf '\\\\'
      elif [ "$d" -eq 10 ]; then printf '\\n'
      elif [ "$d" -eq 13 ]; then :
      elif [ "$d" -eq 9  ]; then printf '\\t'
      elif [ "$d" -ge 32 ] && [ "$d" -lt 127 ]; then printf "\\$(printf '%03o' "$d")"
      else printf '\\u%s' "$u"
      fi
    done
}
TITLE_J=$(json_escape "$TITLE")
BODY_J=$(json_escape "$BODY")
SYMBOL_J=$(json_escape "$SYMBOL")

# Le champ `symbol` n'est ajoute QUE s'il a ete demande : envoyer une chaine
# vide ferait echouer le telechargement de l'icone au lieu de retomber
# proprement sur le logo de l'application.
if [ -n "$SYMBOL" ]; then
  SYMBOL_FIELD=$(printf ',"symbol":"%s"' "$SYMBOL_J")
else
  SYMBOL_FIELD=""
fi

IMAGE_J=$(json_escape "$IMAGE")
if [ -n "$IMAGE" ]; then
  case "$IMAGE" in
    https://*) ;;
    *)
      # Android refuse le http simple depuis Android 9, et un chemin local
      # n'existe evidemment pas sur le telephone de l'utilisateur. Mieux vaut
      # le dire ici que laisser partir une annonce sans image sans savoir
      # pourquoi.
      echo "ERREUR : l'image doit etre une adresse https:// publique." >&2
      exit 1
      ;;
  esac
  IMAGE_FIELD=$(printf ',"image":"%s"' "$IMAGE_J")
else
  IMAGE_FIELD=""
fi

LIEN_J=$(json_escape "$LIEN")
if [ -n "$LIEN" ]; then
  # --------------------------------------------------------------------------
  # LE VRAI CONTROLE EST DANS L'APPLICATION, PAS ICI
  # --------------------------------------------------------------------------
  #
  # LienAnnonce.kt n'accepte que t.me et les pages du projet, et c'est lui qui
  # decide : un lien refuse fait simplement ouvrir l'application. Ce controle
  # s'execute sur le telephone, donc il vaut aussi contre un message qui ne
  # serait PAS parti d'ici.
  #
  # Ce qui suit ne protege que de la faute de frappe. C'est utile — se tromper
  # de domaine produirait une annonce qui ouvre l'accueil sans qu'on comprenne
  # pourquoi — mais ce n'est pas une securite.
  case "$LIEN" in
    https://t.me/*|https://telegram.me/*|https://vaultex.app/*|https://*.vaultex.app/*) ;;
    *)
      echo "ERREUR : lien refuse. L'application n'ouvre que t.me et vaultex.app," >&2
      echo "         en https. Voir LienAnnonce.kt." >&2
      exit 1
      ;;
  esac
  LIEN_FIELD=$(printf ',"lien":"%s"' "$LIEN_J")
else
  LIEN_FIELD=""
fi

# `key` sert a la deduplication cote application : deux envois du meme
# contenu a quelques minutes d'intervalle ne produiront qu'une entree dans la
# cloche. L'horodatage la rend unique pour une annonce reellement nouvelle.
MSG_KEY="announce:$NOW"

# AUCUN champ `notification` : c'est ce qui force le passage par
# onMessageReceived. En ajouter un ferait retomber dans le probleme d'origine.
PAYLOAD=$(printf '{"message":{%s,"data":{"title":"%s","body":"%s","key":"%s"%s%s%s},"android":{"priority":"high"}}}' \
  "$CIBLE_JSON" "$TITLE_J" "$BODY_J" "$MSG_KEY" "$SYMBOL_FIELD" "$IMAGE_FIELD" "$LIEN_FIELD")

echo "Projet : $PROJECT_ID"
echo "Cible  : $CIBLE_LISIBLE"
echo "Titre  : $TITLE"
echo "Logo   : ${SYMBOL:-VaultEx}"
echo "Image  : ${IMAGE:-aucune}"
echo "Lien   : ${LIEN:-aucun, ouvre VaultEx}"
echo
echo "─── Corps ───"
echo "$BODY"
echo

if [ "$ESSAI" = "1" ]; then
  echo "─── Message qui partirait ───"
  echo "$PAYLOAD"
  echo
  echo "ESSAI : RIEN N'A ETE ENVOYE."
  echo "Pour envoyer a ton seul appareil, ajoute  --moi"
  if [ -f "$FICHIER_JETON" ]; then
    echo "Le jeton est deja en place dans $FICHIER_JETON."
  else
    echo "Colle d'abord le jeton (Reglages -> Notifications -> Jeton FCM)"
    echo "dans $FICHIER_JETON."
  fi
  exit 0
fi

RESPONSE=$(curl -s -X POST \
  "https://fcm.googleapis.com/v1/projects/$PROJECT_ID/messages:send" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD")

if echo "$RESPONSE" | grep -q '"name"'; then
  echo "ENVOYE."
  echo "$RESPONSE"
  # ------------------------------------------------------------------
  # LE RAPPEL ARRIVE AU SEUL MOMENT OU IL SERT
  # ------------------------------------------------------------------
  #
  # MESURE : l'alerte sur gbash.tools est restee seize jours sans
  # partir, et personne ne pouvait le savoir — le dossier des annonces
  # explique en 517 lignes QUOI envoyer et POURQUOI, et ne note nulle
  # part ce qui A ETE envoye.
  #
  # Une liste qu'on tient a la main se tient tant qu'on y pense. Ce
  # rappel s'affiche juste apres un envoi reussi, c'est-a-dire a la
  # seconde ou l'information existe et ou la noter coute une ligne.
  # `JETON` vide = diffusion au canal ; rempli = `--moi`, un seul
  # appareil. C'est la variable qui porte deja cette distinction plus
  # haut, et en inventer une seconde ferait diverger les deux.
  if [ -z "$JETON" ]; then
    echo
    echo "─── A NOTER ───"
    echo "Ajoutez une ligne a tools/annonces/JOURNAL-ENVOIS.md :"
    echo "  | $(date +%Y-%m-%d) | $(basename "${FICHIER:-?}") | tous |"
    echo "Sans ce journal, personne ne saura dans deux semaines si cette"
    echo "annonce est partie — c'est ainsi qu'une alerte a dormi seize jours."
  fi
else
  echo "ECHEC :" >&2
  echo "$RESPONSE" >&2
  exit 1
fi
