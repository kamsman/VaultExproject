package com.vaultex.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager

import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.platform.LocalView
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.launch
import androidx.navigation.compose.rememberNavController

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.GppBad
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

import com.vaultex.BuildConfig
import com.vaultex.R
import com.vaultex.core.monitoring.CrashReporter
import com.vaultex.core.security.AppIntegrity
import com.vaultex.core.security.DeviceIntegrity
import com.vaultex.core.session.LocaleManager
import com.vaultex.core.session.SessionLockManager
import com.vaultex.ui.navigation.Routes
import com.vaultex.ui.navigation.VaultExNavGraph
import com.vaultex.ui.theme.BgPrimary
import com.vaultex.ui.theme.ThemeController
import com.vaultex.ui.theme.ThemeMode
import com.vaultex.ui.theme.VaultExTheme

import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject

@AndroidEntryPoint
class MainActivity : FragmentActivity() {

    @Inject
    lateinit var sessionLock: SessionLockManager

    @Inject
    lateinit var themeController: ThemeController

    @Inject
    lateinit var toastController: com.vaultex.core.session.ToastController

    @Inject
    lateinit var notificationHub: com.vaultex.core.session.NotificationHub

    @Inject
    lateinit var secureStorage: com.vaultex.core.security.SecureStorage

    /**
     * Rattrape une notification touchée par l'utilisateur pour l'inscrire
     * dans la cloche.
     *
     * FILET DE SÉCURITÉ, PAS LE MÉCANISME PRINCIPAL — et sa portée réelle est
     * étroite. Mesuré sur appareil (Samsung, Android 16) : quand une annonce
     * envoyée depuis la console Firebase est touchée, l'application est lancée
     * avec `action = MAIN` et `extras = NULL`. Le SDK Firebase affiche ces
     * messages lui-même, n'appelle jamais `onMessageReceived`, et ne relaie
     * rien à l'ouverture. Ce chemin ne récupère donc RIEN dans ce cas de
     * figure.
     *
     * Il est conservé parce qu'il est gratuit et qu'il couvre le cas où un
     * message porte des données personnalisées, où les extras peuvent être
     * transmis. Ne pas compter dessus pour autant.
     *
     * LE VRAI CHEMIN est ailleurs : les annonces partent en messages « data »
     * vers le canal `vaultex_all` (voir tools/send-announcement.sh). Ceux-là
     * passent toujours par `VaultExFcmService.onMessageReceived`, application
     * ouverte, fermée ou en arrière-plan, notification touchée ou balayée.
     */
    private fun captureTappedNotification(intent: android.content.Intent?) {
        val extras = intent?.extras ?: return
        // Clés posées par FCM pour un message « notification ». Repli sur les
        // champs « data » si l'expéditeur a joint des données personnalisées.
        val title = extras.getString("gcm.notification.title")
            ?: extras.getString("title") ?: return
        val body = extras.getString("gcm.notification.body")
            ?: extras.getString("body") ?: ""

        // `google.message_id` identifie le message côté Firebase : c'est la
        // clé de déduplication la plus fiable. Sans elle, on retombe sur le
        // contenu, ce qui évite au moins les répétitions à l'identique.
        val key = extras.getString("google.message_id")?.let { "fcmtap:$it" }
            ?: "fcmtap:$title|$body"

        runCatching {
            notificationHub.record(key, title, body, extras.getString("symbol"))
        }
    }

    /**
     * Alerte de prix touchée : elle porte la monnaie et le sens.
     *
     * Les extras sont le SEUL transport possible. Le worker qui déclenche
     * l'alerte tourne application fermée, et la notification peut être
     * touchée des heures plus tard, une fois le processus tué — un tampon
     * posé au moment de notifier serait vide. Android, lui, conserve les
     * extras dans le PendingIntent.
     *
     * Appelé depuis onCreate ET onNewIntent, comme le deep link : le premier
     * couvre l'application fermée, le second l'application déjà en mémoire.
     * N'en câbler qu'un laisse la moitié des cas sans effet, et c'est
     * exactement le genre de moitié qu'on ne teste jamais.
     *
     * L'écran d'accueil fait ensuite la navigation, à la manière du deep
     * link — l'Activity n'a pas de NavController sous la main ici.
     */
    private fun capterEchangeSuggere(intent: android.content.Intent?) {
        // Intention déballée en premier, et non `intent?.extras` : la suite
        // doit ENLEVER des extras, donc tenir l'intention elle-même.
        val intention = intent ?: return
        val extras = intention.extras ?: return
        val jeton = extras.getString(com.vaultex.core.session.AlerteSwapBuffer.EXTRA_JETON)
            ?: return
        // Un jeton inconnu ou perime ne rend rien : cette activite est
        // exportee, et toute application peut la demarrer avec les extras
        // de son choix.
        val suggestion = com.vaultex.core.session.AlerteSwapBuffer.retirer(this, jeton) ?: return
        com.vaultex.core.session.AlerteSwapBuffer.offer(
            suggestion.symbole,
            suggestion.sens == com.vaultex.core.session.SensEchange.VENTE
        )
        /*
        ON RETIRE LES EXTRAS APRÈS LECTURE.

        L'intention de lancement SURVIT à l'Activity : un retour depuis la
        liste des applications récentes, ou une reconstruction après que le
        système a tué le processus, la rejoue telle quelle. Sans cet
        effacement, l'écran d'échange se rouvrirait tout seul sur une alerte
        traitée depuis longtemps — et l'utilisateur, qui ouvrait
        l'application pour tout autre chose, se retrouverait devant un
        formulaire qu'il n'a pas demandé.
        */
        intention.removeExtra(com.vaultex.core.session.AlerteSwapBuffer.EXTRA_JETON)
    }

    // Demande de permission notifications (Android 13+). Sans elle, AUCUNE
    // notification (alertes prix, push) n'apparaît — elle est refusée par défaut.
    private val notifPermissionLauncher =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { /* résultat ignoré */ }

    /** Demande POST_NOTIFICATIONS si nécessaire (uniquement sur Android 13+). */
    private fun ensureNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val granted = ContextCompat.checkSelfPermission(
                this, Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!granted) notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(LocaleManager.wrap(newBase))
    }

    /**
     * Exemption d'optimisation batterie, demandée UNE seule fois. Les surcouches
     * agressives (Tecno/Infinix/itel = Transsion, Xiaomi…) — très répandues sur
     * notre marché — tuent les workers en arrière-plan : sans exemption, plus
     * AUCUNE notification de dépôt ni d'alerte prix n'arrive.
     */
    private fun ensureBatteryExemption() {
        try {
            val prefs = getSharedPreferences("vaultex_boot", MODE_PRIVATE)
            if (prefs.getBoolean("battery_asked", false)) return
            prefs.edit().putBoolean("battery_asked", true).apply()
            val pm = getSystemService(android.os.PowerManager::class.java)
            if (pm != null && !pm.isIgnoringBatteryOptimizations(packageName)) {
                startActivity(
                    android.content.Intent(
                        android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        android.net.Uri.parse("package:$packageName")
                    )
                )
            }
        } catch (_: Exception) { /* refus/indispo : sans impact sur l'app */ }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        // P5 : deep link reçu alors que l'app tourne déjà
        com.vaultex.core.session.DeepLinkBuffer.offer(intent.dataString)
        // Notification touchée alors que l'app était déjà en mémoire.
        captureTappedNotification(intent)
        capterEchangeSuggere(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // P5 : adresse de paiement issue d'un deep link — validée par
        // AddressValidator avant toute mémorisation/préremplissage.
        com.vaultex.core.session.DeepLinkBuffer.offer(intent?.dataString)

        // Notification touchée alors que l'app était fermée : son contenu
        // arrive dans les extras de l'intention de lancement.
        captureTappedNotification(intent)
        capterEchangeSuggere(intent)

        /*
        =========================
        CAPTURES D'ÉCRAN — interdites PAR DÉFAUT, désormais réglables (M-02)
        =========================
        FLAG_SECURE était posé ici une fois pour toutes. Le défaut ne change
        pas — l'écran de réception affiche un QR, celui de sauvegarde affiche
        la phrase de récupération, et toute application capable de lire la
        galerie peut ensuite relire ces images.

        Mais le refus avait un coût que rien ne compensait : impossible
        d'envoyer la preuve d'une transaction à un correspondant, ni une
        capture d'un problème au support. Sur un marché où tout passe par
        WhatsApp, c'est un usage quotidien. L'utilisateur peut donc lever
        l'interdiction depuis les Réglages, en sachant ce qu'il échange.

        Un seul endroit manipule le drapeau : ProtectionEcran.
         */
        com.vaultex.core.security.ProtectionEcran.appliquer(
            this,
            secureStorage.areScreenshotsAllowed()
        )

        /*
        =========================
        ANTI-TAPJACKING (superposition d'écran)
        =========================
        FLAG_SECURE empêche les captures, PAS les superpositions. Une app
        malveillante peut afficher une fenêtre transparente par-dessus la
        nôtre : l'utilisateur croit toucher « Annuler », le clic atteint en
        réalité « Confirmer l'envoi ». Android sait ignorer les touches
        reçues pendant qu'une fenêtre étrangère recouvre la vue — encore
        faut-il le demander.
         */
        findViewById<android.view.View>(android.R.id.content)?.apply {
            filterTouchesWhenObscured = true
        }

        /*
        =========================
        ANTI-REPACKAGING (faux VaultEx)
        =========================
        Sur notre marché les APK circulent par WhatsApp et Telegram. Un
        attaquant peut décompiler l'application, injecter l'envoi de la phrase
        de récupération vers son serveur, resigner avec SA clé et rediffuser :
        même icône, même nom, l'utilisateur ne voit rien. On vérifie donc que
        la signature est bien la nôtre AVANT tout accès au wallet.
        Inactif tant qu'aucune empreinte n'est configurée (voir AppIntegrity).
         */
        if (!BuildConfig.DEBUG && AppIntegrity.isRepackaged(this)) {
            CrashReporter.log("Accès bloqué : signature de l'application invalide (repackaging)")
            setContent {
                VaultExTheme {
                    BlockedScreen(stringResource(R.string.error_app_repackaged))
                }
            }
            return
        }

        /*
        =========================
        ROOT DETECTION BLOQUANTE (C-01)
        En release, un appareil rooté ne peut pas accéder au wallet.
        =========================
         */
        if (!BuildConfig.DEBUG && DeviceIntegrity.isCompromised(this)) {
            val hooked = DeviceIntegrity.isHookingDetected(this)
            CrashReporter.setKey("device_rooted", DeviceIntegrity.isDeviceRooted(this))
            CrashReporter.setKey("device_hooked", hooked)
            CrashReporter.log("Accès bloqué : appareil rooté ou instrumenté (hooking=$hooked)")
            setContent {
                VaultExTheme {
                    BlockedScreen(stringResource(R.string.error_root_detected))
                }
            }
            return
        }

        // Android 13+ : demander l'autorisation d'afficher des notifications.
        ensureNotificationPermission()
        // Surcouches Transsion/Xiaomi : exemption batterie pour que les
        // notifications de dépôt continuent d'arriver en arrière-plan.
        ensureBatteryExemption()

        // ─── Détection RAPIDE des dépôts quand l'app est OUVERTE ───
        // Le worker périodique tourne au mieux toutes les 15 min (minimum
        // imposé par Android en arrière-plan). Au premier plan, on relance la
        // MÊME vérification toutes les 30 s : un dépôt reçu pendant que
        // l'utilisateur regarde l'app est signalé en secondes, plus en minutes.
        // (Le vrai temps réel en arrière-plan vient de la Cloud Function
        // checkDeposits + push FCM, une fois déployée.)
        lifecycleScope.launch {
            lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
                while (true) {
                    /*
                    KEEP, et surtout pas REPLACE.

                    J'avais mis REPLACE pour éviter qu'un travail bloqué en
                    attente de reprise ne gèle la détection. Le remède était
                    pire : REPLACE ANNULE le travail en cours. Or ce cycle tourne
                    toutes les 30 s alors qu'un balayage complet — cinq chaînes,
                    plus les reprises — dépasse largement ce délai. Chaque cycle
                    tuait donc le précédent en plein vol, et les chaînes situées
                    en fin de liste (Solana, jetons ERC-20) n'étaient JAMAIS
                    atteintes : « Job was cancelled » à chaque fois.

                    KEEP laisse le balayage aller à son terme. Le risque de
                    blocage qui m'avait fait choisir REPLACE est traité à la
                    source : le worker ne renvoie plus `retry`, il ne peut donc
                    plus rester en attente de reprise.
                     */
                    /*
                    PROTEGE DEPUIS LE 4 DECEMBRE. Sur un telephone dont le
                    stockage refuse d'ouvrir la base de WorkManager, cette
                    ligne levait — et une exception dans cette boucle tue
                    l'Activity, donc l'ecran. Voir [TravauxFond].
                    */
                    com.vaultex.service.TravauxFond.essayer(
                        this@MainActivity, "depots a l ecran"
                    ) { wm -> wm.enqueueUniqueWork(
                        com.vaultex.service.DepositCheckWorker.WORK_NAME + "_fg",
                        androidx.work.ExistingWorkPolicy.KEEP,
                        androidx.work.OneTimeWorkRequest.Builder(
                            com.vaultex.service.DepositCheckWorker::class.java
                        ).build()
                    ) }
                    kotlinx.coroutines.delay(30_000L)
                }
            }
        }

        /*
        ─── SUIVI RAPIDE DES ÉCHANGES QUAND L'APP EST OUVERTE ─────────────

        Constaté sur appareil : échange lancé, retour à l'accueil, coupure
        réseau, reconnexion deux minutes plus tard. Les fonds arrivent
        normalement — mais « Échange en cours » continue de tourner.

        La cause n'est pas la coupure : c'est la cadence. Le suivi d'un
        échange ne vivait qu'à deux endroits. Dans le ViewModel de l'écran
        Swap, qui interroge toutes les 20 s — mais meurt dès qu'on quitte
        l'écran, donc dès la redirection vers l'accueil. Et dans le worker
        périodique, qu'Android ne lance pas plus souvent que toutes les
        15 minutes.

        Autrement dit : dès l'instant où l'on quitte l'écran de suivi, la
        ligne de l'accueil pouvait rester à tourner un quart d'heure après
        la fin réelle de l'échange. Un échange dure 2 à 5 minutes : on
        passait donc plus de temps à regarder une roue mensongère qu'à
        attendre l'opération.

        Même remède que pour les dépôts, une ligne plus bas : au premier
        plan, on relance le MÊME worker à la minute. Le coût est nul quand
        il n'y a rien à suivre — doWork sort immédiatement si aucun échange
        n'est en attente, sans toucher au réseau.

        Une minute et non trente secondes : contrairement à un dépôt, qui se
        détecte en scrutant cinq chaînes, un échange se demande au
        fournisseur, dont le quota n'est pas illimité.
        */
        lifecycleScope.launch {
            lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
                while (true) {
                    com.vaultex.service.TravauxFond.essayer(
                        this@MainActivity, "swaps a l ecran"
                    ) { wm -> wm.enqueueUniqueWork(
                        com.vaultex.service.SwapTrackingWorker.WORK_NAME + "_fg",
                        // KEEP, pour la raison exposée juste au-dessus : REPLACE
                        // annulerait une interrogation en cours.
                        androidx.work.ExistingWorkPolicy.KEEP,
                        androidx.work.OneTimeWorkRequest.Builder(
                            com.vaultex.service.SwapTrackingWorker::class.java
                        ).setConstraints(
                            // Sans réseau, le travail attend au lieu d'échouer :
                            // WorkManager le lance de lui-même au retour de la
                            // connexion, ce qui couvre exactement le cas d'une
                            // coupure pendant l'échange.
                            androidx.work.Constraints.Builder()
                                .setRequiredNetworkType(androidx.work.NetworkType.CONNECTED)
                                .build()
                        ).build()
                    ) }
                    kotlinx.coroutines.delay(60_000L)
                }
            }
        }

        setContent {

            val themeMode by themeController.mode.collectAsState()

            VaultExTheme(themeMode = themeMode) {

                // Barres système (icônes + couleurs) alignées sur le thème RÉSOLU.
                // Sans ça, en mode CLAIR les icônes de la barre d'état restaient
                // blanches (invisibles sur fond blanc) : réglage codé en dur dans
                // themes.xml. Ici, tout suit le thème effectif (système par défaut).
                val barsView = LocalView.current
                val darkTheme = when (themeMode) {
                    ThemeMode.LIGHT -> false
                    ThemeMode.DARK -> true
                    ThemeMode.SYSTEM -> isSystemInDarkTheme()
                }
                val barColor = BgPrimary
                SideEffect {
                    window.statusBarColor = barColor.toArgb()
                    window.navigationBarColor = barColor.toArgb()
                    val controller = WindowCompat.getInsetsController(window, barsView)
                    controller.isAppearanceLightStatusBars = !darkTheme
                    controller.isAppearanceLightNavigationBars = !darkTheme
                }

                val navController = rememberNavController()

                /*
                =========================
                VERROUILLAGE AUTO AU RETOUR D'ARRIÈRE-PLAN
                =========================
                 */
                val lifecycleOwner = LocalLifecycleOwner.current
                // Écrans où il ne faut PAS forcer le PIN (auth / onboarding / le PIN lui-même).
                val authRoutes = remember {
                    setOf(
                        Routes.SPLASH, Routes.PIN_UNLOCK, Routes.WELCOME, Routes.FIRST_LAUNCH,
                        Routes.ONBOARDING, Routes.MNEMONIC_DISPLAY, Routes.MNEMONIC_VERIFY,
                        Routes.IMPORT_WALLET, Routes.PIN_SETUP, Routes.BIOMETRIC_SETUP, Routes.PANIC_PIN
                    )
                }
                /*
                BOUCLIER DE CONFIDENTIALITÉ
                Le verrouillage était décidé au retour au premier plan (ON_START) :
                l'image restaurée par le système était donc le DERNIER écran dessiné
                — le tableau de bord, soldes affichés — qui « flashait » avant le PIN.
                On couvre désormais l'app dès ON_PAUSE, tant qu'elle est encore
                visible : c'est le bouclier qui est mémorisé et restauré, et il ne
                tombe qu'une fois l'écran de PIN réellement dessiné.
                 */
                val shield = remember { mutableStateOf(false) }
                val reveal = remember { mutableStateOf(false) }

                DisposableEffect(lifecycleOwner) {
                    fun forceUnlock() {
                        sessionLock.lock()
                        navController.navigate(Routes.PIN_UNLOCK) {
                            popUpTo(0) { inclusive = true }
                            launchSingleTop = true
                        }
                    }
                    val observer = LifecycleEventObserver { _, event ->
                        when (event) {
                            // Encore au premier plan : on a le temps de dessiner
                            // le bouclier avant que l'app ne parte en arrière-plan.
                            Lifecycle.Event.ON_PAUSE -> {
                                val current = navController.currentDestination?.route
                                if (current != null && current !in authRoutes) shield.value = true
                            }
                            Lifecycle.Event.ON_STOP -> sessionLock.onEnterBackground()
                            // Le bouclier ne se retire pas ici mais après stabilisation
                            // de la navigation (LaunchedEffect ci-dessous).
                            Lifecycle.Event.ON_RESUME -> {
                                reveal.value = true
                                /*
                                 * Relire la cloche depuis le disque.
                                 *
                                 * Elle peut avoir ete ecrite pendant que
                                 * l'application etait en arriere-plan — par le
                                 * service FCM ou par un worker, parfois depuis
                                 * un processus demarre pour eux seuls. Le
                                 * singleton qui sert l'interface ne le sait
                                 * pas : sans cette relecture, il continue
                                 * d'afficher la liste qu'il avait au demarrage,
                                 * et une annonce recue application fermee reste
                                 * invisible alors qu'elle est bien sur le
                                 * disque.
                                 */
                                notificationHub.reloadCenter()
                            }
                            Lifecycle.Event.ON_START -> {
                                val current = navController.currentDestination?.route
                                when {
                                    // Auto-verrouillage après le délai passé en arrière-plan.
                                    sessionLock.shouldLockOnForeground() -> forceUnlock()
                                    // GARDE-FOU : session verrouillée mais l'app affiche un
                                    // écran protégé (retour arrière depuis le PIN, restauration
                                    // d'état de navigation, démarrage « chaud ») → on force le PIN.
                                    sessionLock.requiresUnlock() && current != null && current !in authRoutes -> forceUnlock()
                                    else -> {}
                                }
                            }
                            else -> {}
                        }
                    }
                    lifecycleOwner.lifecycle.addObserver(observer)
                    onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
                }

                // Retrait du bouclier : on laisse passer deux images pour que la
                // navigation forcée vers le PIN (décidée en ON_START) soit non
                // seulement appliquée mais DESSINÉE. Si aucun verrouillage n'a eu
                // lieu, le délai (~30 ms) est imperceptible.
                LaunchedEffect(reveal.value) {
                    if (!reveal.value) return@LaunchedEffect
                    withFrameNanos { }
                    withFrameNanos { }
                    shield.value = false
                    reveal.value = false
                }

                Box(Modifier.fillMaxSize()) {
                    VaultExNavGraph(navController)
                    // Toasts maison (logo + texte) affichés par-dessus toute l'app.
                    com.vaultex.ui.components.ToastHost(toastController)
                    // Par-dessus TOUT, y compris les toasts.
                    if (shield.value) PrivacyShield()
                }
            }
        }
    }
}

/**
 * Écran opaque affiché pendant que l'app quitte / revient au premier plan.
 * Volontairement identique au démarrage (fond de l'app + logo) : l'utilisateur
 * voit une reprise nette, jamais ses montants.
 */
@Composable
private fun PrivacyShield() {
    Box(
        modifier = Modifier.fillMaxSize().background(BgPrimary),
        contentAlignment = Alignment.Center
    ) {
        com.vaultex.ui.components.VaultexWordmark(height = 40.dp)
    }
}

/** Écran de blocage (appareil compromis, application repackagée). */
@Composable
private fun BlockedScreen(message: String) {
    Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier.fillMaxSize().padding(32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Icon(
                Icons.Default.GppBad,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(bottom = 16.dp)
            )
            Text(
                message,
                color = MaterialTheme.colorScheme.onBackground,
                textAlign = TextAlign.Center
            )
        }
    }
}
