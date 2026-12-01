/*
═══════════════════════════════════════════════════════════════════════════
LES EMPREINTES ÉPINGLÉES CORRESPONDENT-ELLES ENCORE AUX VRAIS SERVEURS ?
═══════════════════════════════════════════════════════════════════════════

    node tools/verifier-pins.mjs
      └── lit CERT_PINS dans NetworkModule.kt, ouvre une connexion TLS
          vers chaque hôte, et dit si l'application passerait encore

    node tools/verifier-pins.mjs --chaine
      └── imprime en plus la chaîne complète, prête à recopier

─── POURQUOI CET OUTIL EXISTE ───────────────────────────────────────────

NetworkModule.kt porte la phrase « Vérifier avant chaque publication »
depuis le 5 août 2026. Il n'existait aucun moyen de le faire.

Le 1er décembre 2026, TronGrid est passé d'Amazon à Google Trust
Services. Plus de cent rapports en quelques heures, les 223 installations
d'un coup, et TRX comme USDT-TRC20 injoignables. Aucune ligne de code
n'avait bougé.

Une panne de ce genre ne se corrige que par un nouvel APK : les
empreintes sont compilées dedans. Le seul moment où elle coûte zéro, donc,
est AVANT la publication — et c'est exactement le moment où personne n'y
pense. D'où cette commande, à lancer avec les tests.

─── CE QU'IL MESURE, ET CE QU'IL NE DEVINE PAS ──────────────────────────

Il calcule la MÊME empreinte qu'OkHttp : SHA-256 de la clé publique du
certificat (le SubjectPublicKeyInfo), encodé en base64. Pas l'empreinte
du certificat entier — ce sont deux nombres différents, et c'est le piège
classique de cette vérification.

Il dit « ça passe » dès qu'UNE empreinte de la liste correspond à UN
certificat de la chaîne, parce que c'est précisément la règle
qu'applique `CertificatePinner`.

─── CE QU'IL NE FAUT PAS FAIRE ──────────────────────────────────────────

NE PAS LE LANCER DERRIÈRE UN PROXY QUI DÉCHIFFRE LE TLS — antivirus
d'entreprise, pare-feu filtrant, environnement de développement
mandaté. Il verrait le certificat DU PROXY et calculerait des empreintes
parfaitement fausses, qu'on reporterait ensuite dans l'APK. Une épingle
fausse, c'est la même panne, mais causée par nous.

Le contrôle est en bas : si l'autorité racine n'est pas une autorité
publique connue, l'outil le dit.
═══════════════════════════════════════════════════════════════════════════
*/
import { connect } from 'node:tls'
import { createHash, X509Certificate } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ici = dirname(fileURLToPath(import.meta.url))
const SOURCE = join(ici, '..', 'app', 'src', 'main', 'java', 'com', 'vaultex', 'di', 'NetworkModule.kt')

const detaille = process.argv.includes('--chaine')

/*
ON LIT LE FICHIER KOTLIN PLUTÔT QUE DE RECOPIER LA LISTE ICI.

Une deuxième copie des empreintes serait une deuxième chose à tenir à
jour, et celle qu'on oublierait serait justement celle qui sert à
vérifier. L'outil doit lire la vérité, pas une transcription.
*/
function lireEpingles() {
  let source
  try {
    source = readFileSync(SOURCE, 'utf8')
  } catch (_) {
    console.log('❌ NetworkModule.kt introuvable.')
    console.log('   Attendu ici : ' + SOURCE)
    process.exit(1)
  }

  const bloc = source.match(/CERT_PINS[^=]*=\s*mapOf\(([\s\S]*?)\n\s{4}\)/)
  if (!bloc) {
    console.log('❌ Le bloc CERT_PINS n a pas la forme attendue dans NetworkModule.kt.')
    console.log('   L outil ne devine pas : corrige-le ici plutot que de l ignorer.')
    process.exit(1)
  }

  /*
  LES COMMENTAIRES SONT RETIRÉS D'ABORD. Le bloc en contient qui citent
  des empreintes — celles d'avant la bascule, par exemple. Les lire comme
  des épingles actives ferait dire « ça passe » à une liste périmée.
  */
  const propre = bloc[1]
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')

  const hotes = new Map()
  const parHote = /"([a-z0-9.-]+\.[a-z]{2,})"\s*to\s*listOf\(([\s\S]*?)\)/g
  let m
  while ((m = parHote.exec(propre)) !== null) {
    const pins = [...m[2].matchAll(/"sha256\/([A-Za-z0-9+/=]+)"/g)].map((p) => p[1])
    if (pins.length) hotes.set(m[1], pins)
  }
  return hotes
}

/*
═══════════════════════════════════════════════════════════════════════════
L'EMPREINTE D'OKHTTP EST CELLE DU SubjectPublicKeyInfo — PAS DE `pubkey`
═══════════════════════════════════════════════════════════════════════════

PREMIÈRE VERSION DE CET OUTIL : `createHash('sha256').update(cert.pubkey)`.
Elle a déclaré les DEUX hôtes en échec le 1er décembre, dont ChangeNOW qui
marchait parfaitement, et a invité à recopier ses valeurs dans CERT_PINS.
Les recopier aurait coupé les deux hôtes chez les 223 utilisateurs — la
panne qu'on venait de réparer, causée par l'outil censé l'éviter.

MESURE, avec un serveur TLS local et deux certificats fabriqués pour ça :

    clé RSA   : cert.pubkey == SPKI   ✅ identiques
    clé EC    : cert.pubkey != SPKI   ❌ 29DHuamN… contre 8MKePGLC…

Pour RSA les deux coïncident, et c'est tout le piège : sur un hôte RSA
l'outil aurait eu raison, et on l'aurait cru. Il a fallu que les deux
hôtes épinglés soient servis par Google Trust Services — WE1 et GTS
Root R4 sont en ECDSA — pour que l'erreur se voie.

`cert.pubkey` rend alors le POINT EC BRUT, sans l'en-tête ASN.1 qui dit
de quelle courbe il s'agit. `CertificatePinner`, lui, hache la structure
complète. Deux nombres, tous deux « l'empreinte de la clé publique ».

LA FORME JUSTE passe par `X509Certificate`, qui réexporte explicitement
en SPKI. On ne demande plus « la clé » : on demande la structure qu'OkHttp
compare.
═══════════════════════════════════════════════════════════════════════════
*/
function empreinte(cert) {
  if (!cert?.raw) return null
  const spki = new X509Certificate(cert.raw).publicKey.export({
    type: 'spki',
    format: 'der',
  })
  return createHash('sha256').update(spki).digest('base64')
}

function chaineDe(hote) {
  return new Promise((resolve) => {
    const prise = connect(
      { host: hote, port: 443, servername: hote, timeout: 15000 },
      () => {
        const chaine = []
        const vus = new Set()
        let cert = prise.getPeerCertificate(true)
        while (cert && cert.fingerprint256 && !vus.has(cert.fingerprint256)) {
          vus.add(cert.fingerprint256)
          chaine.push({
            sujet: cert.subject?.CN ?? cert.subject?.O ?? '(sans nom)',
            emetteur: cert.issuer?.O ?? cert.issuer?.CN ?? '(inconnu)',
            pin: empreinte(cert),
          })
          cert = cert.issuerCertificate
        }
        prise.end()
        resolve({ chaine, erreur: null })
      },
    )
    prise.on('timeout', () => { prise.destroy(); resolve({ chaine: [], erreur: 'delai depasse' }) })
    prise.on('error', (e) => resolve({ chaine: [], erreur: e?.message ?? String(e) }))
  })
}

/*
LES AUTORITÉS PUBLIQUES QU'ON S'ATTEND À VOIR. La liste ne sert PAS à
valider — Node a déjà valide la chaine. Elle sert à reconnaitre un proxy
qui déchiffre : derriere un antivirus ou un pare-feu filtrant, la racine
porte le nom de ce produit, et toutes les empreintes relevées seraient
fausses.
*/
const RACINES_CONNUES = [
  'Google Trust Services', 'Amazon', 'DigiCert', 'Let\'s Encrypt',
  'Internet Security Research Group', 'Sectigo', 'GlobalSign', 'Cloudflare',
  'Baltimore', 'USERTrust', 'Starfield',
]

const hotes = lireEpingles()
console.log('')
console.log('Source : app/src/main/java/com/vaultex/di/NetworkModule.kt')
console.log(`Hotes epingles : ${hotes.size}`)

let enEchec = 0
let suspect = 0
/*
LES HÔTES QU'ON N'A PAS PU JOINDRE SE COMPTENT.

Première version de cet outil : les deux hôtes injoignables, et le verdict
final affichait « ✅ Chaque hôte épinglé présente encore une empreinte
connue ». Il n'en avait vérifié aucun. Un vert qui ne distingue pas
« tout va bien » de « je n'ai rien pu regarder » est pire que pas d'outil :
on publie en croyant avoir contrôlé.
*/
let injoignables = 0

for (const [hote, pins] of hotes) {
  console.log('')
  console.log('──────────────────────────────────────────────────────────────')
  console.log(`  ${hote}`)
  console.log('──────────────────────────────────────────────────────────────')

  const { chaine, erreur } = await chaineDe(hote)
  if (erreur) {
    injoignables++
    console.log(`  ⚠️  injoignable : ${erreur}`)
    console.log('     Rien n est prouve ni infirme. Relance quand le reseau va.')
    continue
  }

  const servis = chaine.map((c) => c.pin).filter(Boolean)
  const correspond = pins.filter((p) => servis.includes(p))

  const racine = chaine[chaine.length - 1]?.emetteur ?? ''
  if (!RACINES_CONNUES.some((r) => racine.includes(r))) {
    suspect++
    console.log(`  ⚠️  racine inattendue : « ${racine} »`)
    console.log('     Un proxy dechiffre peut-etre ce TLS. NE REPORTE AUCUNE')
    console.log('     empreinte relevee ici — elles seraient celles du proxy.')
  }

  if (detaille || correspond.length === 0) {
    console.log('  Chaine presentee :')
    for (const c of chaine) {
      const marque = pins.includes(c.pin) ? '✅' : '  '
      console.log(`    ${marque} sha256/${c.pin}`)
      console.log(`       ${c.sujet}  —  emis par ${c.emetteur}`)
    }
  }

  if (correspond.length > 0) {
    console.log(`  ✅ ${correspond.length} empreinte(s) sur ${pins.length} correspondent.`)
    console.log('     L application passe.')
    const inutiles = pins.length - correspond.length
    if (inutiles > 0) {
      console.log(`     ${inutiles} autre(s) ne correspondent a rien aujourd hui —`)
      console.log('     normal pendant une bascule d autorite, a nettoyer ensuite.')
    }
  } else {
    enEchec++
    console.log('  ❌ AUCUNE empreinte ne correspond.')
    console.log('     L application REFUSE cet hote, chez tous les utilisateurs.')
    console.log('     Reporte dans CERT_PINS l intermediaire ET la racine')
    console.log('     ci-dessus — pas la feuille, qui tourne tous les trois mois.')
  }
}

console.log('')
console.log('──────────────────────────────────────────────────────────────')
if (enEchec > 0) {
  console.log(`❌ ${enEchec} hote(s) en echec. NE PUBLIE PAS avant d avoir corrige :`)
  console.log('   une epingle perimee coupe le service chez TOUT LE MONDE a la')
  console.log('   fois, et ne se repare que par un nouvel APK.')
  process.exitCode = 1
} else if (suspect > 0) {
  console.log('⚠️  Tout correspond, mais une racine inattendue a ete vue.')
  console.log('   Relance depuis un reseau sans proxy avant de conclure.')
  process.exitCode = 1
} else if (injoignables === hotes.size) {
  console.log('⚠️  AUCUN hote n a pu etre joint : rien n a ete verifie.')
  console.log('   Ce n est pas un feu vert. Relance quand le reseau repond.')
  process.exitCode = 1
} else if (injoignables > 0) {
  console.log(`⚠️  ${hotes.size - injoignables} hote(s) verifie(s) et conformes,`)
  console.log(`   mais ${injoignables} injoignable(s) : le controle est INCOMPLET.`)
  process.exitCode = 1
} else {
  console.log('✅ Chaque hote epingle presente encore une empreinte connue.')
}
console.log('──────────────────────────────────────────────────────────────')
