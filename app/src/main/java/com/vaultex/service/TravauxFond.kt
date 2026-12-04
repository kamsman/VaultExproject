package com.vaultex.service

import android.content.Context
import androidx.work.WorkManager

/**
 * ═══════════════════════════════════════════════════════════════════════
 * WORKMANAGER PEUT ÊTRE MORT, ET L'APPLICATION DOIT S'OUVRIR QUAND MÊME
 * ═══════════════════════════════════════════════════════════════════════
 *
 * VÉCU LE 4 DÉCEMBRE 2026, sur un TECNO KL5 sous Android 14. Cinq
 * rapports, un seul appareil :
 *
 *     IllegalStateException : The file system on the device is in a bad
 *     state. WorkManager cannot access the app's internal data store.
 *     ⟸ SQLiteCantOpenDatabaseException : Cannot open database
 *       '/data/user/0/com.vaultex/no_backup/androidx.work.workdb'
 *     ⟸ unknown error (code 14 SQLITE_CANTOPEN)
 *
 * Le message vient de WorkManager lui-même et dit vrai : c'est le système
 * de fichiers de CE téléphone qui refuse d'ouvrir la base. Stockage
 * saturé, répertoire de données abîmé — rien que notre code ait causé.
 *
 * ─── CE QUI, EN REVANCHE, ÉTAIT DE NOTRE FAIT ──────────────────────────
 *
 * `VaultExApplication.onCreate()` appelait les trois planificateurs sans
 * protection. Une exception là-dedans ne fait pas rater une tâche de
 * fond : elle empêche l'Application de se construire. L'application ne
 * crashait donc pas une fois — elle crashait À CHAQUE LANCEMENT, et pour
 * toujours.
 *
 * ─── POURQUOI CE N'EST PAS UNE GÊNE MAIS UNE PERTE DE FONDS ────────────
 *
 * Quelqu'un dont l'application ne s'ouvre plus conclut qu'elle est
 * cassée, et fait le seul geste qui lui vienne : désinstaller pour
 * réinstaller. `allowBackup="false"` et la phrase secrète derrière le
 * Keystore font le reste. Ses fonds ne reviennent pas.
 *
 * Le chemin entre « le stockage de ce téléphone a un hoquet » et « cette
 * personne a perdu son argent » tenait en un `try` manquant.
 *
 * ─── CE QU'ON PERD EN SURVIVANT ────────────────────────────────────────
 *
 * Les tâches de fond : détection des dépôts, suivi des swaps, alertes de
 * prix. C'est réel, et c'est sans commune mesure avec une application qui
 * ne s'ouvre pas. Tout ce qui se fait à l'écran continue de marcher —
 * soldes, envois, échange, sauvegarde de la phrase.
 *
 * ET L'EXPLOITANT EST PRÉVENU, une fois, pour ne pas découvrir des mois
 * plus tard que des dépôts ne se signalaient plus sur certains appareils.
 * ═══════════════════════════════════════════════════════════════════════
 */
object TravauxFond {

    /**
     * Exécute [bloc] avec WorkManager, ou ne fait rien s'il est hors
     * service.
     *
     * [quoi] nomme la tâche dans le rapport — « alertes de prix »,
     * « dépôts ». Sans lui, on saurait que quelque chose a échoué sans
     * savoir quoi.
     *
     * ON ATTRAPE `Throwable` ET NON `Exception`. WorkManager lève une
     * `IllegalStateException` ici, mais une base SQLite abîmée peut aussi
     * faire remonter une `Error` depuis la couche native. Ce qu'on
     * protège, c'est le démarrage de l'application : il n'y a aucun cas
     * où le laisser tomber vaut mieux.
     */
    fun essayer(context: Context, quoi: String, bloc: (WorkManager) -> Unit) {
        try {
            bloc(WorkManager.getInstance(context))
        } catch (t: Throwable) {
            com.vaultex.core.monitoring.AdminBot.travauxIndisponibles(quoi, t)
        }
    }
}
