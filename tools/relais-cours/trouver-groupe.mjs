/*
═══════════════════════════════════════════════════════════════════════════
L'IDENTIFIANT D'UN GROUPE TELEGRAM, SANS COLLER LE JETON NULLE PART
═══════════════════════════════════════════════════════════════════════════

    cd tools/relais-cours
    node trouver-groupe.mjs
      └── demande le jeton du bot SANS L'AFFICHER, puis imprime les
          groupes que ce bot voit, avec leur identifiant

─── POURQUOI CET OUTIL EXISTE ───────────────────────────────────────────

Parce que la manière habituelle de trouver un `chat_id` est de coller

    https://api.telegram.org/bot<LE-JETON>/getUpdates

dans un navigateur. Le jeton part alors dans l'historique du navigateur,
dans la barre d'adresse, et — si la page est montrée ou capturée — sous
les yeux de qui regarde. Dans ce projet, un jeton vu sur une photo a déjà
coûté une rotation complète.

Ici le jeton est tapé en étoiles, utilisé une fois, et jamais écrit.

─── CE QU'IL FAUT FAIRE AVANT DE LE LANCER ──────────────────────────────

  1. Créer le groupe Telegram.
  2. Y AJOUTER LE BOT. Tant qu'il n'en est pas membre, il ne voit rien.
  3. Écrire UN message dans le groupe qui mentionne le bot —
     par exemple `/start@VaultexAdminsBot`.

LE POINT 3 N'EST PAS DU FOLKLORE. Par défaut un bot ne reçoit, dans un
groupe, que les messages qui commencent par « / » ou qui le mentionnent :
c'est le mode « vie privée », et il est actif à la création du bot. Un
« bonjour » tout simple ne lui parviendra pas, et cet outil n'affichera
rien alors que tout est correct.

L'ajout du bot au groupe, lui, produit toujours un événement
(`my_chat_member`) — c'est pourquoi on le demande explicitement plus bas.
Un groupe créé à l'instant apparaît donc même sans message.

─── CE QU'IL N'AFFICHE PAS ──────────────────────────────────────────────

Le jeton, ni rien qui permette de le reconstituer. Et pas les messages :
seulement les groupes, leur nom et leur identifiant. Le contenu ne nous
regarde pas, et l'imprimer ferait de cet outil un endroit où du texte
d'utilisateur peut atterrir.
═══════════════════════════════════════════════════════════════════════════
*/
import { createInterface } from 'node:readline'

/*
LE JETON SE TAPE EN ÉTOILES — même fonction que `voir-canaux.mjs`, et
pour la même raison : on vérifie souvent à deux devant un écran.

Un seul caractère neutre plutôt que rien du tout : un champ parfaitement
muet laisse croire que le clavier ne répond pas.

LE REPLI N'EST PAS DÉCORATIF. Sans terminal — dans un tube, sous un outil
de construction — il n'y a pas d'écho à remplacer, et on lit la ligne
normalement.
*/
function demanderJeton() {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    const muet = Boolean(process.stdin.isTTY)
    if (muet) {
      rl._writeToOutput = function (chaine) {
        if (chaine.includes('\n') || chaine.startsWith('Jeton')) rl.output.write(chaine)
        else rl.output.write('*')
      }
    }
    rl.question('Jeton du bot (il ne s affichera pas) : ', (reponse) => {
      rl.close()
      /*
      SANS CES DEUX LIGNES, NODE HURLE EN SORTANT, SOUS WINDOWS :
      « Assertion failed: !(handle->flags & UV_HANDLE_CLOSING) ». Ce n'est
      pas un plantage — le résultat est déjà affiché — mais ça s'imprime
      après le verdict, en rouge, et personne ne croit la ligne du dessus.
      `rl.close()` ne rend pas `process.stdin` inactif ; `pause()` l'arrête
      et `unref()` l'empêche de retenir la boucle d'événements.
      */
      try {
        process.stdin.pause()
        process.stdin.unref()
      } catch (_) { /* pas de stdin : rien a liberer */ }
      if (muet) process.stdout.write('\n')
      resolve(String(reponse).trim())
    })
  })
}

const jeton = await demanderJeton()
if (!jeton) {
  console.log('')
  console.log('❌ Aucun jeton saisi. Rien n a ete demande a Telegram.')
  process.exit(1)
}

/*
`allowed_updates` EST OBLIGATOIRE ICI, et c'est le piège de cet outil.

`getUpdates` sans paramètre ne rend PAS `my_chat_member` : ce type
d'événement n'est servi qu'à qui le demande nommément. Or c'est justement
celui qui est produit quand on ajoute le bot au groupe — c'est-à-dire le
seul qui existe à coup sûr sur un groupe qu'on vient de créer.

Sans cette ligne, l'outil répondrait « aucun groupe » sur une
installation parfaitement correcte, et on chercherait la panne ailleurs.
*/
const adresse =
  `https://api.telegram.org/bot${jeton}/getUpdates` +
  '?limit=100&allowed_updates=' +
  encodeURIComponent(JSON.stringify(['message', 'my_chat_member', 'channel_post']))

let charge = null
try {
  const reponse = await fetch(adresse)
  charge = await reponse.json()
} catch (erreur) {
  console.log('')
  console.log('❌ Telegram injoignable :', erreur?.message ?? erreur)
  process.exit(1)
}

if (charge?.ok !== true) {
  console.log('')
  /*
  LES DEUX REFUS QU'ON RENCONTRE VRAIMENT, nommés — parce que « 401 » et
  « 409 » envoient chercher au mauvais endroit.
  */
  const code = Number(charge?.error_code)
  if (code === 401) {
    console.log('❌ 401 — Telegram ne reconnait pas ce jeton.')
    console.log('   Soit il a ete mal recopie, soit il a ete revoque.')
  } else if (code === 409) {
    console.log('❌ 409 — un webhook est pose sur ce bot.')
    console.log('   Tant qu il est la, getUpdates refuse de servir. Ce depot')
    console.log('   n en pose aucun : si tu en vois un, il vient d ailleurs.')
  } else {
    console.log('❌ Telegram refuse :', charge?.description ?? JSON.stringify(charge))
  }
  process.exit(1)
}

/*
UN GROUPE PEUT APPARAÎTRE DANS PLUSIEURS ÉVÉNEMENTS. On range par
identifiant, et le dernier nom vu gagne : c'est celui d'aujourd'hui si le
groupe a été renommé.
*/
const groupes = new Map()
for (const maj of charge.result ?? []) {
  const chat =
    maj?.message?.chat ?? maj?.my_chat_member?.chat ?? maj?.channel_post?.chat
  if (!chat?.id) continue
  groupes.set(String(chat.id), {
    id: String(chat.id),
    titre: String(chat.title ?? chat.username ?? '(sans titre)'),
    genre: String(chat.type ?? '?'),
  })
}

console.log('')
console.log('──────────────────────────────────────────────────────────────')
console.log('CE QUE CE BOT VOIT')
console.log('──────────────────────────────────────────────────────────────')

if (groupes.size === 0) {
  console.log('')
  console.log('⚠️  Aucune conversation. Telegram ne garde les evenements que')
  console.log('   24 h, et ne les sert qu une fois — si un autre outil a')
  console.log('   deja lu la file, elle est vide.')
  console.log('')
  console.log('   Dans cet ordre :')
  console.log('     1. le bot est-il bien MEMBRE du groupe ?')
  console.log('     2. ecris dans le groupe un message qui le MENTIONNE,')
  console.log('        par exemple  /start@NomDuBot')
  console.log('        (un message ordinaire ne lui parvient pas : mode')
  console.log('         vie privee)')
  console.log('     3. relance cette commande')
  process.exit(1)
}

for (const g of groupes.values()) {
  const prive = g.genre === 'private'
  console.log('')
  console.log(`  ${prive ? '👤' : '👥'}  ${g.titre}`)
  console.log(`      identifiant : ${g.id}`)
  console.log(`      genre       : ${g.genre}`)
}

console.log('')
console.log('──────────────────────────────────────────────────────────────')
console.log('   Pour TG_AVIS_CHAT, prends la ligne du groupe des')
console.log('   FORMULAIRES — pas une conversation privee (👤), pas le')
console.log('   groupe du changeur.')
console.log('')
console.log('   L identifiant d un groupe commence par un tiret. Celui')
console.log('   d un supergroupe commence par -100.')
console.log('──────────────────────────────────────────────────────────────')
