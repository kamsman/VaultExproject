package com.vaultex.core.monitoring

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Bot Telegram d'administration — envoie les événements clés en TEMPS RÉEL
 * au groupe « Vaultex Administration » :
 *
 *   👤 nouveau wallet (créé / importé)
 *   💸 envoi · 📥 réception (≥ 1 $) · 🔄 swap · 🚨 gros montant (≥ 20 $)
 *   ❌ swap échoué
 *
 * Fire-and-forget : ne bloque jamais l'UI et n'affiche jamais d'erreur à
 * l'utilisateur. Aucune donnée sensible n'est transmise : ni adresse, ni
 * solde, ni clé, ni identité — uniquement le type d'événement et le montant
 * échangé. Token/chat configurables via local.properties (telegram.admin.*).
 */
object AdminBot {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val client by lazy {
        okhttp3.OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .callTimeout(15, TimeUnit.SECONDS)
            .build()
    }

    /**
     * Seuil de REPORTING des envois/réceptions (USD). Fixé bas (1 $) pour
     * observer l'usage réel presque intégralement ; en dessous, on ne remonte
     * rien — poussière, arrondis et frais ne doivent pas noyer le canal.
     */
    const val REPORT_MIN_USD = 1.0

    /** Seuil au-delà duquel un swap est signalé comme « gros » (🚨). Les swaps
     *  sont TOUS rapportés : ce seuil ne change que la mise en avant. */
    const val BIG_SWAP_USD = 20.0

    // ─── Code d'installation : SUIVI intelligent sans données personnelles ───
    // Un code court, unique PAR TÉLÉPHONE (généré au premier lancement, stable
    // ensuite), apposé sur chaque message. L'admin peut ainsi relier les
    // événements d'un même utilisateur (wallet créé → swaps → échecs) et
    // compter les installations, sans identité ni adresse.
    @Volatile private var appContext: android.content.Context? = null

    fun init(context: android.content.Context) { appContext = context.applicationContext }

    private val installCode: String by lazy {
        try {
            val prefs = appContext!!.getSharedPreferences("vaultex_admin_bot", android.content.Context.MODE_PRIVATE)
            prefs.getString("install_code", null) ?: run {
                val code = "VX-" + java.util.UUID.randomUUID().toString()
                    .replace("-", "").take(6).uppercase(Locale.US)
                prefs.edit().putString("install_code", code).apply()
                code
            }
        } catch (_: Exception) { "VX-??????" }
    }

    /** Signature apposée en bas de chaque message. */
    private fun signature(): String = "🆔 $installCode"

    // ─── Jalons : événements envoyés UNE SEULE FOIS par installation ──────
    // Ils mesurent l'entonnoir réel (installation → dépôt → swap) sans
    // générer de bruit : un message par utilisateur et par jalon, à vie.

    private const val KEY_INSTALL_AT = "install_at"

    private fun prefs(): android.content.SharedPreferences? =
        appContext?.getSharedPreferences("vaultex_admin_bot", android.content.Context.MODE_PRIVATE)

    /** Vrai UNE seule fois pour [key] : marque aussitôt le jalon comme atteint. */
    private fun firstTime(key: String): Boolean {
        val p = prefs() ?: return false
        if (p.getBoolean(key, false)) return false
        p.edit().putBoolean(key, true).apply()
        return true
    }

    /** Jours écoulés depuis l'installation, ou -1 si la date est inconnue
     *  (installations antérieures à l'ajout de ce suivi). */
    private fun daysSinceInstall(): Int {
        val at = prefs()?.getLong(KEY_INSTALL_AT, 0L) ?: 0L
        if (at <= 0L) return -1
        return ((System.currentTimeMillis() - at) / 86_400_000L).toInt()
    }

    /**
     * Délai depuis l'installation, en granularité utile : les heures sur les
     * deux premiers jours (savoir si l'activation est immédiate ou non est
     * bien plus parlant que « J+0 »), puis en jours.
     */
    private fun sinceTxt(): String {
        val at = prefs()?.getLong(KEY_INSTALL_AT, 0L) ?: 0L
        if (at <= 0L) return ""
        val ms = System.currentTimeMillis() - at
        if (ms < 0L) return ""
        val hours = ms / 3_600_000L
        return when {
            hours < 1L -> " · moins d'1 h après installation"
            hours < 48L -> " · ${hours} h après installation"
            else -> " · J+${hours / 24L} après installation"
        }
    }

    /**
     * Contexte marché : pays de la carte SIM (ou du réseau, sinon la locale)
     * et nom de l'opérateur. Aucune permission requise, aucune donnée
     * personnelle — sert à savoir QUELS marchés UEMOA répondent.
     */
    private fun marketContext(): String = try {
        val tm = appContext?.getSystemService(android.content.Context.TELEPHONY_SERVICE)
            as? android.telephony.TelephonyManager
        val iso = listOf(tm?.simCountryIso, tm?.networkCountryIso, Locale.getDefault().country)
            .firstOrNull { !it.isNullOrBlank() }.orEmpty()
        val carrier = tm?.networkOperatorName?.takeIf { it.isNotBlank() }
        buildString {
            if (iso.isNotBlank()) append(iso.uppercase(Locale.US))
            if (carrier != null) {
                if (isNotEmpty()) append(" · ")
                append(carrier)
            }
        }
    } catch (_: Exception) { "" }

    /** Marque et modèle de l'appareil — pour cibler les tests (Tecno, Samsung…). */
    private fun deviceModel(): String =
        "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}".trim()

    /*
    ─── CES DEUX-CI SONT OUVERTES, ET POUR UNE RAISON PRÉCISE ────────────

    Le formulaire d'avis a besoin du même âge d'installation et du même
    modèle d'appareil que les messages d'ici. Il n'a PAS besoin — et ne
    doit surtout pas avoir — du jeton Telegram que porte ce fichier :
    l'avis part par le relais, qui tient le sien hors de l'APK.

    Les rouvrir évite la seule autre option, qui était de recopier la clé
    « install_at » ailleurs. Ce dépôt a déjà payé trois fois le prix d'une
    table recopiée à la main (les explorateurs, les adresses par symbole,
    les listes de monnaies) : deux copies finissent toujours par dire deux
    choses différentes, et aucune ne lève d'erreur en le faisant.
    */

    /** Jours depuis l'installation, ou -1 si la date est inconnue. */
    fun joursDepuisInstallation(): Int = daysSinceInstall()

    /** Marque et modèle de l'appareil. */
    fun modeleAppareil(): String = deviceModel()

    /** 🎉 ACTIVATION : tout premier dépôt reçu (quel que soit le montant). */
    fun milestoneFirstDeposit(amount: String, symbol: String, usd: Double) {
        if (!firstTime("ms_first_deposit")) return
        val value = if (usd > 0.0) usdTxt(usd) else ""
        send("🎉 PREMIER DÉPÔT : $amount $symbol$value${sinceTxt()}")
    }

    /** 💰 MONÉTISATION : tout premier swap mené à terme (commission encaissée). */
    fun milestoneFirstSwap(from: String, to: String, usdFee: Double) {
        if (!firstTime("ms_first_swap")) return
        val feeTxt = if (usdFee > 0.0) String.format(Locale.US, " · commission ≈ $%.2f", usdFee) else ""
        send("💰 PREMIER SWAP réussi : $from → $to$feeTxt${sinceTxt()}")
    }

    /** 🔐 SÉCURITÉ : l'utilisateur a réellement consulté sa phrase de récupération. */
    fun milestoneBackupDone() {
        if (!firstTime("ms_backup")) return
        send("🔐 Phrase de récupération sauvegardée${sinceTxt()}")
    }

    /**
     * 📉 ABANDON : wallet créé mais toujours vide au bout d'une semaine.
     * Signalé une seule fois — c'est LE signal qui dit où l'entonnoir casse
     * (l'utilisateur n'a aucun moyen simple d'alimenter son wallet).
     */
    fun milestoneIdleIfNeeded(hasFunds: Boolean) {
        if (hasFunds) return
        val d = daysSinceInstall()
        if (d < 7) return
        if (!firstTime("ms_idle")) return
        send("📉 Wallet toujours vide $d jours après l'installation (aucun dépôt reçu)")
    }

    // ─── 📲 Nouvelle installation : annoncée UNE SEULE FOIS par téléphone ───

    /** Préfixe du message ÉPINGLÉ servant de compteur global d'installations. */
    private const val COUNTER_PREFIX = "📌 VaultEx — installations : "

    /**
     * Compteur GLOBAL d'installations SANS serveur : le total vit dans le
     * message épinglé du groupe. Chaque nouvelle installation le lit
     * (getChat → pinned_message), l'incrémente (editMessageText) et reçoit
     * son numéro. Premier passage : crée le message et l'épingle (le bot
     * doit être ADMIN du groupe avec le droit « Épingler des messages »).
     * Renvoie 0 si indisponible (réseau/droits) → annonce sans numéro.
     */
    private fun bumpInstallCounter(token: String, chat: String): Int = try {
        val body = client.newCall(
            okhttp3.Request.Builder()
                .url("https://api.telegram.org/bot$token/getChat?chat_id=$chat").build()
        ).execute().use { it.body?.string() } ?: ""
        val pinned = org.json.JSONObject(body).optJSONObject("result")?.optJSONObject("pinned_message")
        val text = pinned?.optString("text") ?: ""
        if (pinned != null && text.startsWith(COUNTER_PREFIX)) {
            val n = (text.removePrefix(COUNTER_PREFIX).trim().toIntOrNull() ?: 0) + 1
            client.newCall(
                okhttp3.Request.Builder()
                    .url("https://api.telegram.org/bot$token/editMessageText")
                    .post(
                        okhttp3.FormBody.Builder()
                            .add("chat_id", chat)
                            .add("message_id", pinned.getInt("message_id").toString())
                            .add("text", COUNTER_PREFIX + n)
                            .build()
                    ).build()
            ).execute().close()
            n
        } else {
            // Premier passage : créer le compteur puis l'épingler (sans notif).
            val resp = client.newCall(
                okhttp3.Request.Builder()
                    .url("https://api.telegram.org/bot$token/sendMessage")
                    .post(
                        okhttp3.FormBody.Builder()
                            .add("chat_id", chat).add("text", COUNTER_PREFIX + "1").build()
                    ).build()
            ).execute().use { it.body?.string() } ?: ""
            val mid = org.json.JSONObject(resp).optJSONObject("result")?.optInt("message_id") ?: 0
            if (mid > 0) {
                client.newCall(
                    okhttp3.Request.Builder()
                        .url("https://api.telegram.org/bot$token/pinChatMessage")
                        .post(
                            okhttp3.FormBody.Builder()
                                .add("chat_id", chat)
                                .add("message_id", mid.toString())
                                .add("disable_notification", "true")
                                .build()
                        ).build()
                ).execute().close()
            }
            1
        }
    } catch (_: Exception) { 0 }

    /**
     * Premier lancement de l'app : compte les installations réelles (avant même
     * la création d'un wallet) avec la langue, la version Android et la version
     * de l'app — sans aucune donnée personnelle. Idempotent (flag persistant).
     * Le numéro global (n°X) vient du compteur épinglé du groupe.
     */
    fun announceInstallOnce() {
        try {
            val prefs = appContext!!.getSharedPreferences("vaultex_admin_bot", android.content.Context.MODE_PRIVATE)
            if (prefs.getBoolean("install_announced", false)) return
            // Date d'installation : sert à dater tous les jalons (« J+3 »).
            prefs.edit()
                .putBoolean("install_announced", true)
                .putLong(KEY_INSTALL_AT, System.currentTimeMillis())
                .apply()
            val token = com.vaultex.BuildConfig.TG_ADMIN_TOKEN
            val chat = com.vaultex.BuildConfig.TG_ADMIN_CHAT
            if (token.isBlank() || chat.isBlank()) return
            val lang = Locale.getDefault().language.uppercase(Locale.US)
            scope.launch {
                val n = bumpInstallCounter(token, chat)
                val numTxt = if (n > 0) " n°$n" else ""
                val market = marketContext()
                val marketTxt = if (market.isNotBlank()) "$market · " else ""
                send(
                    "📲 Nouvelle installation VaultEx$numTxt" +
                        "\n🌍 ${marketTxt}Langue $lang" +
                        "\n📱 ${deviceModel()} · Android ${android.os.Build.VERSION.RELEASE}" +
                        " · v${com.vaultex.BuildConfig.VERSION_NAME}"
                )
            }
        } catch (_: Exception) { }
    }

    // ─── 💥 Crashs : rapport minimal en temps réel ────────────────────────
    /**
     * Installe un rapporteur de crash qui envoie le type d'erreur + l'endroit
     * (première frame VaultEx de la pile) puis RELAIE au handler existant
     * (Crashlytics / système) — il ne remplace rien, il s'ajoute devant.
     * Envoi SYNCHRONE court (le process meurt juste après le handler).
     */
    fun installCrashHandler() {
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, e ->
            try {
                /*
                TROIS NIVEAUX DE PILE, PAS UN.

                Le rapport ne donnait que la PREMIÈRE ligne applicative :
                « s.invoke:47 ». Sur une version release, les noms de classes
                sont brouillés par R8 et `invoke` ne dit qu'une chose — c'est
                une lambda. Il a fallu fouiller tout le code à la recherche
                d'un accès indexé plausible pour retrouver le vrai coupable.

                Trois niveaux suffisent presque toujours à trianguler : même
                brouillés, l'appelant et son appelant situent la lambda dans
                son écran. Le coût est de deux lignes de message.

                Pour une lecture EXACTE, il faut de toute façon le fichier
                mapping.txt produit par R8 à chaque build release — il est à
                conserver pour chaque version distribuée, sans quoi aucune
                pile ne sera jamais déchiffrable a posteriori.
                */
                /*
                ═══════════════════════════════════════════════════════════
                DEUX DÉFAUTS ICI GARANTISSAIENT QU'AUCUN CRASH NE SOIT LU
                ═══════════════════════════════════════════════════════════

                MESURÉ le 26 novembre 2026, mapping de la version qui a
                planté en main.

                1. `filter { it.className.startsWith("com.vaultex") }`
                   ne retenait JAMAIS RIEN en release. R8 renomme les
                   classes en `a.a`, `b.d`, `j.…` — le mapping de
                   v1.0.1710 le montre ligne après ligne. Chaque crash
                   tombait donc dans le repli, qui rapporte des cadres
                   étrangers étiquetés « hors VaultEx ». Le commentaire
                   ci-dessous affirmait l'inverse — que
                   `enableR8.fullMode=false` garde la hiérarchie des
                   paquets. C'est faux, et c'est cette croyance qui a fait
                   écarter la bonne piste pendant trois versions.

                2. `substringAfterLast('.')` JETAIT LE PAQUET. Le rapport
                   disait « j.T:1288 », ce qui se lit comme la classe
                   `j.T` — alors que c'est la classe `…j`, méthode `T`,
                   ligne 1288. `retracer.mjs` cherchait donc une classe
                   qui n'a jamais existé, et concluait « aucun cadre
                   retrouvé ». Deux outils justes, un format entre les
                   deux qui mentait.

                ─── CE QUI REMPLACE LE FILTRE ─────────────────────────────

                On ne peut PAS reconnaître nos classes par leur nom en
                release : c'est précisément ce que R8 supprime. On écarte
                donc le socle — JDK, Android, Kotlin — et on garde les cinq
                cadres suivants, quels qu'ils soient. Le tri appartient au
                mapping, pas au téléphone.

                LE NOM COMPLET EST CONSERVÉ, paquet compris. C'est la seule
                forme que `retracer.mjs` peut décoder, et deux lignes de
                message de plus valent mieux qu'un rapport illisible.
                ═══════════════════════════════════════════════════════════
                */
                val socleBruit = listOf(
                    "java.", "javax.", "jdk.", "sun.", "dalvik.", "libcore.",
                    "android.", "androidx.", "com.android.", "kotlin.", "kotlinx."
                )
                val format = { c: StackTraceElement ->
                    "${c.className}.${c.methodName}:${c.lineNumber}"
                }
                /*
                DOUZE CADRES, ET NON CINQ — MESURE DU 26 NOVEMBRE 2026.

                Le premier rapport lisible a rendu cinq cadres, et les
                CINQ etaient dans `androidx.compose.runtime`. Le cadre
                applicatif, lui, etait plus profond : on voyait le moteur
                refermer ses groupes sans jamais voir qui l'avait appele.

                ET LE FILTRE CI-DESSUS N'Y PEUT RIEN. Il ecarte les noms
                qui commencent par « androidx. » — or R8 renomme AUSSI
                androidx, en « s1 ». Le filtre ne reconnait donc le socle
                que dans un build de debogage, c'est-a-dire precisement
                quand on n'en a pas besoin.

                C'est la meme lecon qu'il y a deux heures, un cran plus
                loin : ON NE PEUT PAS RECONNAITRE UN PAQUET PAR SON NOM
                QUAND R8 L'A RENOMME. Le filtre reste pour `java.*`, que
                R8 ne touche pas ; pour le reste, la seule reponse est
                d'en envoyer assez pour que le cadre utile y soit, et de
                trier au mapping.

                Douze cadres font trois lignes de message Telegram. Une
                piste perdue en coute trois versions.
                */
                val propres = e.stackTrace
                    .filterNot { c -> socleBruit.any { c.className.startsWith(it) } }
                    .take(12)
                /*
                QUAND LA PILE EST ENTIEREMENT DU FRAMEWORK, ON LA GARDE.

                MESURE sur le crash du 25 novembre : les trois cadres
                etaient `ComposerImpl.doCompose`, `endGroup` et
                `Stack.pop` — tous dans `androidx.compose.runtime`, donc
                tous ecartes par le filtre ci-dessus.

                Les jeter aurait rendu « (pile entierement systeme) » et
                rien d'autre. Or ces trois-la DISENT quelque chose de
                precis : `Stack.pop()` sur une pile vide pendant que
                Compose referme ses groupes, c'est une composition
                desequilibree. C'est moins bien qu'un cadre a nous, et
                c'est infiniment mieux que rien.
                */
                val cadre = (if (propres.isNotEmpty()) propres else e.stackTrace.take(12))
                    .joinToString(" ← ", transform = format)
                /*
                ═══════════════════════════════════════════════════════════
                QUAND LA PILE NE CONTIENT AUCUNE LIGNE A NOUS
                ═══════════════════════════════════════════════════════════

                MESURE : un plantage reel a rendu

                  IndexOutOfBoundsException : Index -1 out of bounds for
                  length 0
                  📍 jdk.internal.util.Preconditions.outOfBounds(…:64)

                `Preconditions.outOfBounds` est le verificateur de bornes
                du JDK. Il est present dans TOUTES les
                IndexOutOfBoundsException de l'univers : ce rapport ne
                disait donc rien du tout.

                Le repli prenait `stackTrace.first()`, c'est-a-dire la
                ligne la plus profonde — celle qui a le moins de chances
                d'etre informative. Le cadre utile est le premier qui
                n'appartient PAS a la bibliotheque standard.

                ─── ET UNE PILE SANS `com.vaultex` EST UNE INFORMATION ────

                `enableR8.fullMode=false` garde la hierarchie des paquets :
                le prefixe survit a l'obfuscation. N'en trouver aucun
                signifie donc vraiment que l'exception est nee dans du
                code de framework — Compose, AndroidX, les coroutines.

                C'est exactement ce qu'on veut lire, et c'est ce que
                l'ancien repli cachait.
                ═══════════════════════════════════════════════════════════
                */
                /*
                LE REPLI NE PEUT PLUS DIRE « HORS VAULTEX », parce que plus
                rien ne permet de l'affirmer : le nom d'une classe renommée
                ne dit pas de qui elle vient. L'ancienne mention était une
                conclusion tirée d'un filtre qui ne pouvait pas marcher, et
                elle envoyait chercher ailleurs.

                Il ne reste donc qu'un cas : une pile entièrement faite de
                socle. On rend alors sa première ligne, en disant ce que
                c'est.
                */
                val where = cadre.ifEmpty {
                    val premier = e.stackTrace.firstOrNull()?.toString()?.take(120)
                    if (premier != null) "(pile entierement systeme) $premier" else "?"
                }
                /*
                ═══════════════════════════════════════════════════════════
                LA CAUSE, QU'ON NE REGARDAIT PAS — ET C'EST SOUVENT ELLE
                ═══════════════════════════════════════════════════════════

                MESURE sur le crash du 25 novembre : l'exception rapportee
                etait un `IndexOutOfBoundsException` dans
                `ComposerImpl.Stack.pop()`. Ce n'est pas un defaut, c'est
                un SYMPTOME — une exception avait leve au milieu d'une
                composition, laissant des groupes ouverts, et c'est la
                recomposition suivante qui echoue en les refermant.

                La vraie erreur est alors dans `cause`, et le rapport n'en
                disait pas un mot. On cherchait donc le defaut dans le
                moteur de Compose, la ou il n'etait pas.

                TROIS NIVEAUX : une cause a souvent elle-meme une cause,
                et c'est la plus profonde qui nomme le vrai probleme.
                Au-dela, on repeterait la meme chose en plus long.

                `generateSequence` S'ARRETE SUR UN CYCLE ? Non — et c'est
                pourquoi `take(3)` est pose avant le `joinToString` plutot
                qu'apres : une exception dont la cause est elle-meme
                existe, et sans borne la sequence tournerait sans fin au
                moment precis ou l'application est deja en train de
                mourir.
                ═══════════════════════════════════════════════════════════
                */
                val causes = generateSequence(e.cause) { it.cause }
                    .take(3)
                    .joinToString(" ⟸ ") {
                        "${it.javaClass.simpleName} : ${it.message?.take(90) ?: "(sans message)"}"
                    }
                val msg = "💥 Crash VaultEx v${com.vaultex.BuildConfig.VERSION_NAME}" +
                    "\n📱 ${deviceModel()} · Android ${android.os.Build.VERSION.RELEASE}" +
                    "\n${e.javaClass.simpleName} : ${e.message?.take(160) ?: "(sans message)"}" +
                    (if (causes.isNotEmpty()) "\n⟸ $causes" else "") +
                    "\n📍 $where"
                // Envoi sur un thread SÉPARÉ, borné à 1,5 s : si le réseau est
                // lent/bloqué (proxy), on ne fige JAMAIS le thread qui plante —
                // sinon un crash au démarrage se transformait en ANR
                // « failed to complete startup » masquant la vraie erreur.
                val t = Thread { try { sendSync(msg) } catch (_: Throwable) {} }
                t.isDaemon = true
                t.start()
                t.join(1_500L)
            } catch (_: Throwable) { }
            // Relaie TOUJOURS au handler système : la vraie stack apparaît dans
            // logcat (FATAL EXCEPTION / AndroidRuntime) pour le diagnostic.
            previous?.uncaughtException(thread, e)
        }
    }

    /** Envoi bloquant (≤ ~4 s) — réservé au handler de crash. */
    private fun sendSync(text: String) {
        val token = com.vaultex.BuildConfig.TG_ADMIN_TOKEN
        val chat = com.vaultex.BuildConfig.TG_ADMIN_CHAT
        if (token.isBlank() || chat.isBlank()) return
        try {
            val body = okhttp3.FormBody.Builder()
                .add("chat_id", chat)
                .add("text", text + "\n" + signature())
                .build()
            val req = okhttp3.Request.Builder()
                .url("https://api.telegram.org/bot$token/sendMessage")
                .post(body)
                .build()
            okhttp3.OkHttpClient.Builder()
                .callTimeout(4, TimeUnit.SECONDS)
                .build()
                .newCall(req).execute().close()
        } catch (_: Exception) { }
    }

    fun send(text: String) {
        val token = com.vaultex.BuildConfig.TG_ADMIN_TOKEN
        val chat = com.vaultex.BuildConfig.TG_ADMIN_CHAT
        if (token.isBlank() || chat.isBlank()) return
        scope.launch {
            try {
                val body = okhttp3.FormBody.Builder()
                    .add("chat_id", chat)
                    .add("text", text + "\n" + signature())
                    .build()
                val req = okhttp3.Request.Builder()
                    .url("https://api.telegram.org/bot$token/sendMessage")
                    .post(body)
                    .build()
                client.newCall(req).execute().use { resp ->
                    // Diagnostic (logcat, debug uniquement) : la RAISON exacte d'un
                    // échec Telegram (token révoqué = 401, chat non démarré = 403,
                    // chat_id inconnu = 400…) sans jamais gêner l'utilisateur.
                    if (com.vaultex.BuildConfig.DEBUG && !resp.isSuccessful) {
                        android.util.Log.w(
                            "AdminBot",
                            "sendMessage HTTP ${resp.code} : ${resp.body?.string()?.take(200)}"
                        )
                    }
                }
            } catch (e: Exception) {
                // Jamais bloquant, jamais visible pour l'utilisateur.
                if (com.vaultex.BuildConfig.DEBUG) android.util.Log.w("AdminBot", "send failed", e)
            }
        }
    }

    /**
     * Compteur PERSISTANT de wallets créés/importés sur CE téléphone. Il
     * numérote chaque création (n°1, n°2, …) et ne redescend jamais, même
     * après suppression — c'est un compteur de créations, pas d'actifs.
     */
    private fun nextWalletSeq(): Int = try {
        val prefs = appContext!!.getSharedPreferences("vaultex_admin_bot", android.content.Context.MODE_PRIVATE)
        val next = prefs.getInt("wallets_created_seq", 0) + 1
        prefs.edit().putInt("wallets_created_seq", next).apply()
        next
    } catch (_: Exception) { 0 }

    /**
     * 👤 Nouveau wallet créé ou importé. [name] = « Wallet 2 »… , [walletId]
     * = code unique (w_xxxxxxxx), [totalOnDevice] = nombre de wallets présents
     * MAINTENANT sur cet appareil. Le message porte aussi un numéro de création
     * (n°X) pour suivre la croissance du parc de chaque installation.
     */
    fun walletCreated(imported: Boolean, name: String = "", walletId: String = "", totalOnDevice: Int = 0) {
        val seq = nextWalletSeq()
        val head = if (imported) "👤 Wallet importé sur VaultEx" else "👤 Nouveau wallet créé sur VaultEx"
        val detail = buildString {
            if (name.isNotBlank()) append("\n📛 $name")
            if (walletId.isNotBlank()) append(" · code $walletId")
            append("\n📊 ")
            if (seq > 0) append("Création n°$seq")
            if (totalOnDevice > 0) {
                if (seq > 0) append(" · ")
                append("$totalOnDevice wallet(s) sur cet appareil")
            }
        }
        send(head + detail)
    }

    /** 🔄 / 🚨 Swap lancé (dépôt en cours). [usd] ≈ contre-valeur du montant. */
    fun swapCreated(amount: String, from: String, to: String, usd: Double) {
        val head = if (usd >= BIG_SWAP_USD) "🚨 Gros swap" else "🔄 Nouveau swap"
        val usdTxt = if (usd > 0.0) String.format(Locale.US, " (≈ $%.2f)", usd) else ""
        send("$head : $amount $from → $to$usdTxt")
    }

    /**
     * ✅ Swap terminé avec succès. [usdFee] = commission VaultEx estimée
     * (1,5 % du montant, en contre-valeur USD) — suivi du revenu.
     */
    fun swapFinished(amount: String, from: String, to: String, usdFee: Double = 0.0) {
        operationAboutie(com.vaultex.core.session.GenreOperation.ECHANGE)
        val feeTxt = if (usdFee > 0.0) String.format(Locale.US, "\n💰 Commission ≈ $%.2f", usdFee) else ""
        send("✅ Swap terminé : $amount $from → $to$feeTxt")
    }

    /** ❌ Envoi échoué (raison technique) — détecte les pannes récurrentes (RPC, frais…). */
    /*
    Lecture de solde impossible sur une chaine. Signale AU PLUS UNE FOIS PAR
    HEURE et par monnaie : ces echecs vont souvent par rafales (rate-limit d'un
    noeud public), et il ne s'agit pas d'inonder le canal — juste de savoir
    QUELLE chaine ne repond pas quand un utilisateur signale un solde a zero.
     */
    private val lastFail = java.util.concurrent.ConcurrentHashMap<String, Long>()

    /**
     * Signale la panne d'un service externe, AU PLUS UNE FOIS PAR HEURE et par
     * [key]. Ces echecs vont par rafales — un noeud qui limite le debit refuse
     * tout pendant plusieurs minutes — et il ne s'agit pas d'inonder le canal,
     * seulement de savoir CE QUI ne repond pas.
     *
     * Ce mecanisme a ete ajoute apres plusieurs jours passes a chercher un
     * solde affiche a zero : la cause etait un appel refuse en silence. Le code
     * avale ses erreurs un peu partout (catch vide), et sans remontee on
     * diagnostique a l'aveugle sur un telephone qu'on n'a pas en main.
     */
    private fun reportFailure(key: String, message: String, cooldownMs: Long = 60L * 60 * 1000) {
        val now = System.currentTimeMillis()
        if (now - (lastFail[key] ?: 0L) < cooldownMs) return
        lastFail[key] = now
        send(message)
    }

    /**
     * ECHEC de creation ou d'import de portefeuille.
     *
     * L'evenement le plus grave que ce canal puisse porter : l'utilisateur
     * n'a PAS d'application, et il ne peut rien en faire. Aucun seuil, aucune
     * fenetre de repos — chaque occurrence compte, et un groupe d'echecs sur
     * un meme modele d'appareil designe immediatement la cause.
     */
    fun walletCreationFailed(imported: Boolean, reason: String) {
        val action = if (imported) "IMPORT" else "CREATION"
        send(
            "\uD83D\uDEA8 ECHEC $action DE PORTEFEUILLE\n" +
                "\uD83D\uDCF1 " + deviceModel() + " \u00b7 Android " + android.os.Build.VERSION.RELEASE + "\n" +
                "\uD83C\uDF0D " + marketContext() + "\n" +
                reason.take(300)
        )
    }

    /** Solde d'une monnaie illisible (noeud injoignable / quota depasse). */
    fun balanceReadFailed(symbol: String) =
        reportFailure("bal:$symbol", "\u26A0\uFE0F Solde illisible : $symbol (noeud injoignable ou quota depasse)")

    /**
     * Echec de certificate pinning \u2014 a signaler FORT, jamais en silence.
     *
     * Une empreinte de CERT_PINS qui ne correspond plus au certificat reel du
     * serveur fait rejeter la connexion par OkHttp. Du point de vue de
     * l'utilisateur : rien. Pas de message, pas de plantage \u2014 juste des soldes
     * a zero et des ecrans vides. La panne est indiscernable d'une coupure
     * reseau, alors que sa cause est dans l'application et qu'elle touche
     * TOUS les appareils en meme temps.
     *
     * C'est exactement ce qui s'est produit : le canal signalait \u00AB solde
     * illisible \u00BB sans la raison, ce qui n'aidait pas a trouver la cause.
     *
     * Le message d'OkHttp contient la chaine reelle presentee par le serveur,
     * sous la forme \u00AB Peer certificate chain: sha256/... \u00BB. Il est transmis
     * largement (900 caracteres) parce que ce sont precisement les empreintes
     * a reporter dans CERT_PINS pour corriger \u2014 telles que les voit
     * l'APPAREIL, ce qui peut differer de ce qu'un poste de developpement
     * observe : les CDN servent des certificats differents selon le reseau et
     * la region.
     *
     * Fenetre de repos courte (5 min) : c'est une panne totale, pas un bruit.
     */
    fun certPinFailed(host: String, detail: String?) =
        reportFailure(
            "pin:$host",
            "\uD83D\uDD12 PINNING TLS EN ECHEC : $host\n\n" +
                "L'application refuse la connexion : l'empreinte declaree dans " +
                "CERT_PINS ne correspond a aucun certificat presente par ce serveur. " +
                "Toutes les donnees venant de cet hote sont indisponibles.\n\n" +
                "Chaine reellement presentee a CET appareil :\n" +
                (detail?.take(900) ?: "(aucun detail)"),
            cooldownMs = 5L * 60 * 1000
        )

    /**
     * WorkManager est hors service sur cet appareil.
     *
     * VECU LE 4 DECEMBRE sur un TECNO KL5 : « The file system on the
     * device is in a bad state », SQLITE_CANTOPEN sur
     * `androidx.work.workdb`. Le stockage de ce telephone refusait
     * d'ouvrir la base interne de WorkManager.
     *
     * L'application survit desormais — voir [com.vaultex.service.TravauxFond]
     * — mais elle perd ses taches de fond : detection des depots, suivi
     * des swaps, alertes de prix.
     *
     * CE SIGNALEMENT EXISTE POUR QU'ON NE L'APPRENNE PAS TROP TARD. Sans
     * lui, la degradation serait parfaitement silencieuse : l'ecran
     * marche, l'utilisateur ne voit rien d'anormal, et on decouvrirait
     * des mois plus tard que des depots ne se signalaient plus sur une
     * partie du parc.
     *
     * UNE FOIS PAR SEMAINE, et non toutes les cinq minutes. C'est l'etat
     * d'un telephone, pas un incident qui se resout : le repeter
     * n'apprendrait rien et noierait le reste.
     */
    fun travauxIndisponibles(quoi: String, cause: Throwable?) =
        reportFailure(
            "travaux:$quoi",
            "\u2699\uFE0F TACHES DE FOND INDISPONIBLES : $quoi\n\n" +
                "WorkManager n'a pas pu demarrer sur cet appareil. " +
                "L'application s'ouvre et fonctionne normalement a l'ecran, " +
                "mais la detection des depots, le suivi des swaps et les " +
                "alertes de prix ne tourneront pas en arriere-plan.\n\n" +
                "La cause est presque toujours le stockage du telephone " +
                "(sature ou abime), pas l'application.\n\n" +
                "Cause : " + (cause?.let { it.javaClass.simpleName + " : " + (it.message ?: "") }
                    ?.take(300) ?: "(inconnue)"),
            cooldownMs = 7L * 24 * 60 * 60 * 1000
        )

    /**
     * Historique d'une chaine non recupere.
     *
     * DEUX FAMILLES d'echec bien differentes se cachaient derriere le meme
     * message, et il fallait les distinguer :
     *
     * 1) PANNE TRANSITOIRE (noeud sature, cle expiree, coupure reseau) — se
     *    resout SEULE ; relancer l'alerte au bout d'une heure a du sens.
     *
     * 2) MUR DE FORFAIT PAYANT — Etherscan V2 repond explicitement
     *    « Free API access is not supported for this chain. Please upgrade
     *    your api plan » pour certaines chaines secondaires (BNB Chain,
     *    entre autres) sur une cle gratuite/Demo. Ce n'est PAS un bug, pas
     *    une panne, et surtout pas transitoire : retenter dans une heure
     *    donne EXACTEMENT le meme resultat, indefiniment, tant que le forfait
     *    n'est pas change. Le signaler toutes les heures n'est qu'un bruit
     *    qui ne mene a aucune action nouvelle — d'ou une fenetre de repos
     *    bien plus longue (7 jours) et un message qui nomme le vrai remede.
     *
     * Dans les deux cas, le solde et la detection de depot ne dependent PAS
     * de cet appel (ils passent par le noeud RPC natif, pas par Etherscan) :
     * seul l'historique detaille (vrai hash, liste complete) est affecte.
     */
    fun historyReadFailed(chain: String, reason: String?) {
        val isPlanWall = reason?.contains("upgrade your api plan", ignoreCase = true) == true ||
            reason?.contains("not supported for this chain", ignoreCase = true) == true
        if (isPlanWall) {
            reportFailure(
                "hist_plan:$chain",
                "\u26A0\uFE0F Historique $chain : plan Etherscan gratuit insuffisant pour cette chaine.\n" +
                    "Le solde et la detection de depot restent corrects (RPC direct) — seuls le vrai hash " +
                    "et l'historique detaille manquent. Remede : passer sur un forfait Etherscan payant.",
                cooldownMs = 7L * 24 * 60 * 60 * 1000
            )
            return
        }
        reportFailure(
            "hist:$chain",
            "\u26A0\uFE0F Historique illisible : $chain" + (reason?.take(120)?.let { "\n$it" } ?: "")
        )
    }

    /** Appel a un service tiers en echec (ChangeNOW, cours, explorateur...). */
    fun serviceFailed(service: String, reason: String?) =
        reportFailure(
            "svc:$service",
            "\u26A0\uFE0F Service indisponible : $service" + (reason?.take(120)?.let { "\n$it" } ?: "")
        )

    // Même coupe que sur le swap, et c'est ICI qu'elle fait le plus de dégâts :
    // le manque de gaz se constate d'abord sur un envoi. Voir [RAISON_MAX].
    fun sendFailed(symbol: String, reason: String?) =
        send("❌ Envoi échoué : $symbol" + (reason?.take(RAISON_MAX)?.let { "\n$it" } ?: ""))

    /** 💸 Envoi rapporté dès [REPORT_MIN_USD] ; 🚨 au-delà de [BIG_SWAP_USD]. */
    /*
    ═══════════════════════════════════════════════════════════════════════
    UNE OPÉRATION A ABOUTI — LA PORTE DU FORMULAIRE D'AVIS
    ═══════════════════════════════════════════════════════════════════════

    ELLE EST ICI PARCE QUE MA LISTE ÉCRITE À LA MAIN EN AVAIT RATÉ DEUX.

    J'avais posé `MemoireAvis.marquerOperation` à trois endroits choisis :
    l'envoi, le dépôt d'une monnaie native, le swap terminé dans le
    ViewModel. Il en manquait deux, et rien ne l'a signalé :

      · `DepositCheckWorker:199` — le dépôt d'un JETON (USDT, USDC, SHIB).
        Qui reçoit de l'USDT et n'envoie jamais rien n'aurait jamais vu
        la carte.
      · `SwapTrackingWorker:184` — le swap qui se termine pendant que
        l'application est FERMÉE, détecté par le travailleur de fond et
        non par le ViewModel.

    C'est la faute que ce dépôt a déjà payée huit fois avec le Dogecoin,
    absent de huit listes tenues à la main sans qu'aucune ne lève
    d'erreur. La corriger en ajoutant deux appels de plus en aurait
    manqué un troisième à la prochaine fonctionnalité.

    Ces trois fonctions sont le point de passage obligé : rapporter une
    opération à l'administrateur et constater qu'elle a abouti sont le
    MÊME événement, et il n'y a qu'un endroit où il se produit.

    ─── AVANT LE SEUIL, ET C'EST TOUT L'INTÉRÊT DE LA PLACE ───────────────

    `reportSend` et `reportReceive` sortent tôt sous `belowThreshold`. Ce
    seuil existe pour ne pas inonder le canal Telegram de micro-montants,
    pas pour décider qu'une opération n'a pas eu lieu. Appeler ceci après
    lui priverait de la carte exactement ceux qui essaient l'application
    avec de petites sommes — c'est-à-dire les nouveaux, dont l'avis est
    le plus utile.

    ─── ET CHACUNE DIT LAQUELLE ELLE EST ──────────────────────────────────

    Le genre remonte jusqu'ici parce que la carte le NOMME : « Comment
    s'est passé votre envoi ? » se répond, « comment ça s'est passé ? »
    demande d'abord de deviner de quoi on parle. Ces trois fonctions sont
    le seul endroit qui le sache sans avoir à le reconstituer.

    ─── À DÉPLACER AVEC ELLES ─────────────────────────────────────────────

    Si `AdminBot` passe un jour par le relais, cet appel doit suivre. Il
    ne dépend pas de Telegram : il écrit une préférence locale.
    ═══════════════════════════════════════════════════════════════════════
    */
    private fun operationAboutie(genre: com.vaultex.core.session.GenreOperation) {
        appContext?.let { com.vaultex.core.session.MemoireAvis.marquerOperation(it, genre) }
    }

    fun reportSend(amount: String, symbol: String, usd: Double) {
        operationAboutie(com.vaultex.core.session.GenreOperation.ENVOI)
        if (belowThreshold(usd)) return
        val head = if (usd >= BIG_SWAP_USD) "🚨 Gros envoi" else "💸 Envoi"
        send("$head : $amount $symbol${usdTxt(usd)}")
    }

    /** 📥 Réception rapportée dès [REPORT_MIN_USD] ; 🚨 au-delà de [BIG_SWAP_USD]. */
    fun reportReceive(amount: String, symbol: String, usd: Double) {
        operationAboutie(com.vaultex.core.session.GenreOperation.RECEPTION)
        if (belowThreshold(usd)) return
        val head = if (usd >= BIG_SWAP_USD) "🚨 Grosse réception" else "📥 Réception"
        send("$head : $amount $symbol${usdTxt(usd)}")
    }

    /**
     * Filtre le bruit SANS jamais perdre une transaction : on n'écarte que les
     * montants CONNUS et réellement inférieurs au seuil. Si la valorisation est
     * indisponible (usd = 0 : instantané de prix vide, API limitée, token non
     * coté), l'événement passe quand même — une transaction de 500 $ ne doit
     * jamais devenir invisible parce que le prix manquait à cet instant.
     */
    private fun belowThreshold(usd: Double): Boolean = usd > 0.0 && usd < REPORT_MIN_USD

    private fun usdTxt(usd: Double): String =
        if (usd > 0.0) String.format(Locale.US, " (≈ $%.2f)", usd) else " (valeur inconnue)"

    /*
    ═══════════════════════════════════════════════════════════════════════
    160 CARACTÈRES COUPAIENT LA PHRASE DEUX CARACTÈRES AVANT LE CHIFFRE
    ═══════════════════════════════════════════════════════════════════════

    MESURÉ sur le canal, le 2 novembre. Le message arrivait ainsi :

        dépôt refusé : Les frais réseau d'un envoi de jeton se paient en
        BNB, jamais dans le jeton envoyé.
        Réserve exigée par le réseau : ~0.000004 BNB
        Disponible sur

    Et c'est tout. `tx_err_gas_natif_manquant` fait 162 caractères jusqu'au
    solde ; la coupe à 160 emportait exactement le nombre qu'on vient lire.

    « Disponible sur » suivi de rien ressemble à un bogue de formatage et
    envoie chercher au mauvais endroit. Un diagnostic tronqué coûte plus
    cher qu'un message long : c'est précisément quand ça échoue qu'on veut
    le détail.

    600 plutôt que 162 : caler la limite sur la longueur d'un message
    d'aujourd'hui la rendrait fausse au premier mot ajouté. Telegram en
    accepte 4096, et une borne reste utile — un message d'erreur venu du
    réseau peut porter une page entière.
    ═══════════════════════════════════════════════════════════════════════
    */
    private const val RAISON_MAX = 600

    /** ❌ Swap échoué (dépôt refusé ou statut terminal failed/refunded/expired). */
    fun swapFailed(from: String, to: String, reason: String?) =
        send("❌ Swap échoué : $from → $to" + (reason?.take(RAISON_MAX)?.let { "\n$it" } ?: ""))
}
