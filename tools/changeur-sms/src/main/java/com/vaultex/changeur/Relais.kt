package com.vaultex.changeur

import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

/*
═══════════════════════════════════════════════════════════════════════════
L'ENVOI AU RELAIS
═══════════════════════════════════════════════════════════════════════════

Une requête, un en-tête, et une réponse qu'on lit vraiment.

─── ON LIT LA RÉPONSE, ET CE N'EST PAS DU LUXE ──────────────────────────

Un robot qui poste sans regarder ce qu'on lui répond est un robot qui
tombe en panne en silence. Les quatre refus du relais appellent quatre
gestes différents, et aucun ne se devine :

  401  le jeton ne correspond pas       → le corriger dans l'écran
  503  CHANGE_SMS_TOKEN n'est pas réglé → le poser dans Cloudflare
  400  expéditeur non reconnu           → corriger la liste des expéditeurs
  422  format non reconnu               → le motif du Worker doit changer

Les confondre dans un « échec » enverrait le changeur réinstaller
l'application alors que c'est une variable Cloudflare qui manque.

─── UN SEUL CAS JUSTIFIE DE REJOUER PLUS TARD ───────────────────────────

L'absence de réseau. Les autres sont des refus définitifs : rejouer un
format non reconnu mille fois ne le fera pas reconnaître, ça videra la
batterie. [Issue.reessayer] porte cette distinction, et c'est elle que la
file d'attente consulte.
═══════════════════════════════════════════════════════════════════════════
*/
object Relais {

    /**
     * Ce qu'il advient d'un envoi.
     *
     * @param reessayer vrai seulement quand une nouvelle tentative a du
     *   sens TOUT DE SUITE — c'est-à-dire pour une panne de réseau.
     * @param garder vrai quand l'envoi ne peut pas aboutir MAINTENANT mais
     *   aboutira une fois qu'un humain aura corrigé quelque chose.
     *
     * ═══════════════════════════════════════════════════════════════════
     * « NE PAS REJOUER » ET « JETER » NE SONT PAS LA MÊME CHOSE
     * ═══════════════════════════════════════════════════════════════════
     *
     * Un seul drapeau les confondait, et ça s'est vu le 3 novembre : dix
     * encaissements en attente, un jeton mal recopié, et le journal
     * affiche dix fois « jeton refuse par le relais ». Les dix SMS ont
     * été JETÉS — définitivement, alors que corriger le jeton les aurait
     * tous fait passer.
     *
     * Trois cas, et non deux :
     *
     *   réseau mort        on rejoue plus tard, tout seul
     *   jeton refusé       on GARDE, et on attend qu'un humain corrige
     *   format non reconnu on jette : rien ne le fera reconnaître
     *
     * Le deuxième était traité comme le troisième. C'est le pire des
     * deux : la donnée est perdue au moment précis où la réparation est
     * la plus simple — une ligne à recopier.
     * ═══════════════════════════════════════════════════════════════════
     */
    data class Issue(
        val ok: Boolean,
        val message: String,
        val reessayer: Boolean,
        val garder: Boolean = false
    )

    /*
    ═══════════════════════════════════════════════════════════════════════
    UNE RÉFÉRENCE VAULTEX DANS UN SMS DE PARTICULIER
    ═══════════════════════════════════════════════════════════════════════

    Sur une vente, le client envoie SA RÉFÉRENCE par SMS au numéro du
    changeur, pour prouver qu'il contrôle le numéro où les francs
    partiront. Ce message ne vient pas de l'opérateur : il vient de lui.

    ─── CE MOTIF EST LA FRONTIÈRE, ET IL DOIT ÊTRE ÉTROIT ──────────────

    Le filtre d'expéditeur ne peut rien ici — un client a un numéro
    ordinaire. C'est donc le TEXTE qui décide, et c'est pourquoi ce motif
    n'accepte qu'une forme exacte : « VX- » suivi de huit caractères de
    l'alphabet des références, sans O ni I ni 0 ni 1.

    Un motif plus large laisserait passer des messages personnels vers le
    relais. Celui-ci ne reconnaît que ce que l'application a elle-même
    tiré au sort.

    ─── ET ON N'ENVOIE QUE CE QU'ON A RECONNU ──────────────────────────

    La référence et le numéro de l'expéditeur. JAMAIS le texte. Même si
    quelqu'un écrivait sa référence au milieu d'une confidence, seule la
    référence quitterait ce téléphone.
    ═══════════════════════════════════════════════════════════════════════
    */
    private val MOTIF_REFERENCE = Regex("VX[- ]?([ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8})")

    /** La référence VaultEx contenue dans ce SMS, ou null. */
    fun referenceDans(texte: String): String? =
        MOTIF_REFERENCE.find(texte.uppercase())?.groupValues?.get(1)

    /** Transmet au relais la confirmation de numéro d'un client. */
    fun envoyerOtp(reglages: Reglages, reference: String, numero: String): Issue =
        poster(reglages, "/change/otp", org.json.JSONObject()
            .put("reference", reference)
            .put("numero", numero)
            .toString())

    /** Transmet un SMS au relais. Bloquant : à appeler hors du fil principal. */
    fun envoyer(reglages: Reglages, expediteur: String, texte: String): Issue {
        /*
        org.json CONSTRUIT LE CORPS, et non une concaténation de chaînes.
        Un SMS contient des apostrophes, des retours à la ligne, parfois
        des guillemets — une concaténation produirait du JSON invalide, le
        relais répondrait « corps illisible », et on chercherait du côté
        du réseau. org.json est fourni par Android : aucune dépendance.
        */
        val corps = org.json.JSONObject()
            .put("expediteur", expediteur)
            .put("texte", texte)
            .put("recu", System.currentTimeMillis())
            .toString()
        return poster(reglages, "/change/sms", corps)
    }

    /** L'envoi lui-même, commun aux deux points d'entrée. */
    private fun poster(reglages: Reglages, chemin: String, corps: String): Issue {
        if (!reglages.configure) {
            return Issue(false, "adresse ou jeton manquant", reessayer = false)
        }

        var connexion: HttpURLConnection? = null
        return try {
            val url = URL("${reglages.relais}$chemin")
            connexion = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                /*
                DIX SECONDES, ET C'EST UN PLAFOND IMPOSÉ PAR ANDROID.

                Un BroadcastReceiver dispose d'environ dix secondes avant
                que le système ne le considère bloqué et ne tue le
                processus. Deux fois cinq secondes tiennent dedans ; un
                délai par défaut — illimité sur certaines implémentations
                — ferait tuer l'application au lieu d'échouer proprement,
                et l'envoi ne serait même pas mis en file.
                */
                connectTimeout = 5000
                readTimeout = 5000
                setRequestProperty("content-type", "application/json; charset=utf-8")
                setRequestProperty("x-vaultex-sms", reglages.jeton)
                // Pas de compression : les corps font quelques centaines
                // d'octets, et un en-tête de moins est une chose de moins
                // qui peut mal tourner sur un réseau mobile capricieux.
                setRequestProperty("accept-encoding", "identity")
            }

            connexion.outputStream.use { flux ->
                flux.write(corps.toByteArray(Charsets.UTF_8))
            }

            val code = connexion.responseCode
            /*
            LE CORPS D'ERREUR SE LIT SUR errorStream, PAS SUR inputStream.

            Sur un code 4xx, `inputStream` lève une IOException : on
            perdrait la raison que le relais a pris soin de donner, pour
            n'afficher qu'« erreur réseau ». C'est une erreur classique, et
            elle transforme un diagnostic en devinette.
            */
            val flux = if (code in 200..299) connexion.inputStream else connexion.errorStream
            val reponse = flux?.let {
                BufferedReader(InputStreamReader(it, Charsets.UTF_8)).use { l -> l.readText() }
            }.orEmpty()

            when {
                code in 200..299 -> Issue(true, resume(reponse), reessayer = false)
                /*
                LES DEUX REFUS QUI SE RÉPARENT À LA MAIN.

                401 : le jeton de cet écran ne correspond pas à
                CHANGE_SMS_TOKEN dans Cloudflare. 503 : la variable n'est
                pas posée du tout.

                Dans les deux cas l'encaissement est VALIDE et partira
                sans rien changer d'autre, dès que la ligne sera
                corrigée. On le garde, et on cesse d'essayer.
                */
                code == 401 ->
                    Issue(false, "jeton refuse par le relais", reessayer = false, garder = true)
                code == 503 ->
                    Issue(false, "CHANGE_SMS_TOKEN absent du Worker", reessayer = false, garder = true)
                else -> Issue(false, "refus $code : ${raison(reponse)}", reessayer = false)
            }
        } catch (e: Exception) {
            /*
            LE SEUL CAS QUI MÉRITE D'ÊTRE REJOUÉ.

            Pas de réseau au moment où le SMS arrive — ce qui est le cas le
            plus probable ici, et pas une anomalie. L'encaissement attend
            dans la file et repart au prochain SMS.
            */
            Issue(false, "reseau : ${e.javaClass.simpleName}", reessayer = true)
        } finally {
            connexion?.disconnect()
        }
    }

    /** « 10000 FCFA de 70123456 », depuis la réponse du relais. */
    private fun resume(reponse: String): String = try {
        val lu = org.json.JSONObject(reponse).optJSONObject("lu")
        if (lu == null) "transmis" else {
            val montant = lu.optInt("montant", 0)
            val numero = lu.optString("numero")
            val ref = lu.optString("reference")
            buildString {
                append("$montant FCFA")
                if (numero.isNotEmpty()) append(" de $numero")
                if (ref.isNotEmpty()) append(" [$ref]")
            }
        }
    } catch (_: Exception) {
        "transmis"
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    SUR UN 422, LA RAISON NE SUFFIT PAS — IL FAUT LE TEXTE
    ═══════════════════════════════════════════════════════════════════════

    VU DANS LE JOURNAL D'UN VRAI TÉLÉPHONE DE CHANGEUR :

        01/12 16:02  ✗ rattrape : refus 422 : format non reconnu
        01/12 16:02  ✗ rattrape : refus 422 : format non reconnu
        01/12 16:02  ✗ rattrape : refus 422 : format non reconnu

    Trois encaissements que le relais n'a pas su lire, et pas un mot sur
    CE QU'IL A VU. Or chacun de ces trois est peut-être un client qui a
    payé et dont l'achat ne sera jamais vérifié tout seul.

    Le relais, lui, fait sa part. Son commentaire le dit mot pour mot :
    « le changeur a besoin de voir ce que le relais n'a pas su lire pour
    que le motif soit corrigé. C'est SON propre SMS, rendu à SON propre
    appareil, derrière le jeton. » Il renvoie donc `texte` à côté de
    `raison` — et cette fonction ne lisait que `raison`.

    La moitié du mécanisme existait, l'autre jetait le résultat. Sans
    cela, un format d'opérateur qui change se manifeste par des achats
    qui cessent d'être vérifiés, sans rien pour dire pourquoi : exactement
    ce que le relais cherchait à éviter.

    ─── COURT, PARCE QUE C'EST UNE LIGNE DE JOURNAL ──────────────────────

    Le relais borne déjà à 200 caractères. On en garde 80 : assez pour
    reconnaître le motif et le recopier, pas assez pour noyer les lignes
    voisines. Les blancs sont écrasés — un SMS en porte, et une ligne de
    journal n'en veut pas.
    ═══════════════════════════════════════════════════════════════════════
    */
    private fun raison(reponse: String): String = try {
        val o = org.json.JSONObject(reponse)
        val r = o.optString("raison").ifEmpty { "sans raison" }
        val t = o.optString("texte").replace(Regex("\\s+"), " ").trim()
        if (t.isEmpty()) r else "$r — « ${t.take(80)} »"
    } catch (_: Exception) {
        "reponse illisible"
    }

    /**
     * Rejoue les envois en attente.
     *
     * ═══════════════════════════════════════════════════════════════════
     * UN ÉCHEC DÉFINITIF SORT DE LA FILE, UN ÉCHEC RÉSEAU Y RESTE
     * ═══════════════════════════════════════════════════════════════════
     *
     * Sans cette distinction, un SMS dont le format n'est pas reconnu
     * resterait en file pour toujours et serait rejoué à chaque SMS
     * suivant — des centaines de requêtes pour un refus qui ne changera
     * pas, et une file qui ne se vide jamais.
     *
     * ON S'ARRÊTE AU PREMIER ÉCHEC RÉSEAU. Si le relais est injoignable,
     * il l'est pour les cinquante suivants : insister ne ferait que tenir
     * le receveur éveillé jusqu'à ce que le système le tue.
     * ═══════════════════════════════════════════════════════════════════
     */
    fun rejouerFile(reglages: Reglages) {
        val file = reglages.lireFile()
        if (file.isEmpty()) return
        val restants = mutableListOf<Reglages.EnAttente>()
        var reseauMort = false

        var bloque: String? = null

        for (e in file) {
            /*
            UN SEUL ÉCHEC ARRÊTE LA SÉRIE, ET IL NE S'ÉCRIT QU'UNE FOIS.

            Dix lignes identiques dans un journal qui en garde soixante,
            c'est tout le reste effacé — y compris l'expéditeur écarté
            qu'on était venu y chercher. Le premier refus dit la cause ;
            les neuf suivants ne disent rien de plus.
            */
            if (reseauMort || bloque != null) {
                restants.add(e)
                continue
            }
            val issue = envoyer(reglages, e.expediteur, e.texte)
            when {
                issue.ok -> reglages.journaliser("✓ (file) ${issue.message}")
                issue.reessayer -> {
                    restants.add(e)
                    reseauMort = true
                }
                issue.garder -> {
                    restants.add(e)
                    bloque = issue.message
                }
                else -> reglages.journaliser("✗ (file) ${issue.message}")
            }
        }
        if (bloque != null) {
            reglages.journaliser("⏸ ${restants.size} en attente — $bloque")
        }
        reglages.ecrireFile(restants)
    }
}
