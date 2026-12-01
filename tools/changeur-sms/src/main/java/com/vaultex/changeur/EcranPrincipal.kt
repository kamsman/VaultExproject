package com.vaultex.changeur

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast

/*
═══════════════════════════════════════════════════════════════════════════
L'ÉCRAN, EN VUES NUES
═══════════════════════════════════════════════════════════════════════════

Pas de XML de mise en page, pas de Compose, pas d'AndroidX. Les vues sont
construites en Kotlin, et l'activité est une `android.app.Activity`.

C'est un choix de robustesse, pas d'esthétique : cette application doit se
construire du premier coup sur une machine dont l'auteur de ce fichier ne
peut rien vérifier. Chaque dépendance est une version à accorder, chaque
fichier de ressources une occasion de ne pas compiler pour une balise.

─── CE QUE L'ÉCRAN DOIT PERMETTRE, ET RIEN DE PLUS ──────────────────────

Régler l'adresse et le jeton. Allumer. ESSAYER — et c'est le bouton le
plus important : sans lui, on ne découvre qu'un jeton est faux qu'au
premier vrai paiement, c'est-à-dire au pire moment. Et lire le journal,
qui dit si le dernier SMS est parti ou pourquoi il ne l'est pas.
═══════════════════════════════════════════════════════════════════════════
*/
class EcranPrincipal : Activity() {

    private lateinit var reglages: Reglages
    private lateinit var champRelais: EditText
    private lateinit var champJeton: EditText
    private lateinit var champExpediteurs: EditText
    private lateinit var caseActif: CheckBox
    private lateinit var vueJournal: TextView
    private lateinit var vueEtat: TextView

    override fun onCreate(etat: Bundle?) {
        super.onCreate(etat)
        reglages = Reglages(this)

        val racine = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(40, 40, 40, 40)
        }

        racine.addView(titre("VaultEx Changeur"))
        racine.addView(
            paragraphe(
                "Transmet au relais les SMS d'encaissement de ton opérateur, " +
                    "pour que les ACHATS de tes clients soient vérifiés " +
                    "automatiquement.\n\n" +
                    "Seuls les SMS des expéditeurs listés plus bas quittent ce " +
                    "téléphone. Rien d'autre."
            )
        )

        vueEtat = TextView(this).apply {
            setPadding(0, 20, 0, 20)
            textSize = 14f
        }
        racine.addView(vueEtat)

        racine.addView(etiquette("Adresse du relais"))
        champRelais = EditText(this).apply {
            setText(reglages.relais)
            hint = "https://vaultex-prix.xxx.workers.dev"
            inputType = InputType.TYPE_TEXT_VARIATION_URI
            setSingleLine()
        }
        racine.addView(champRelais)

        racine.addView(etiquette("Jeton (CHANGE_SMS_TOKEN)"))
        champJeton = EditText(this).apply {
            setText(reglages.jeton)
            /*
            MASQUÉ PAR DÉFAUT. Ce jeton peut faire envoyer de la crypto :
            il n'a pas à rester lisible sur un écran qu'on ouvre devant un
            client, ni à partir dans une capture d'écran d'aide.
            */
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setSingleLine()
        }
        racine.addView(champJeton)
        racine.addView(
            petit(
                "Le même que dans Cloudflare → Variables. Ce n'est PAS celui " +
                    "du bot Telegram."
            )
        )

        racine.addView(etiquette("Expéditeurs transmis (séparés par des virgules)"))
        champExpediteurs = EditText(this).apply {
            setText(reglages.expediteurs)
            setSingleLine()
        }
        racine.addView(champExpediteurs)
        racine.addView(
            petit(
                "Si un encaissement n'est pas transmis, regarde le journal : " +
                    "il affiche l'expéditeur écarté. Ajoute-le ici tel quel."
            )
        )

        /*
        ═══════════════════════════════════════════════════════════════════
        LA CASE PREND EFFET TOUT DE SUITE
        ═══════════════════════════════════════════════════════════════════

        Elle ne faisait rien tant qu'on n'appuyait pas sur « Enregistrer ».
        Vu sur un vrai téléphone : la case COCHÉE, et l'état au-dessus qui
        affichait encore « ○ Éteint ». Les deux disaient vrai, et c'est bien
        le problème — l'un montrait une intention, l'autre un fait.

        Le robot était donc éteint devant quelqu'un qui venait de l'allumer.
        Sur un mécanisme dont la panne est SILENCIEUSE — des encaissements
        qui ne partent pas, et personne pour le dire —, c'est le pire
        endroit où laisser un écart entre ce qu'on voit et ce qui est.

        La case écrit maintenant le réglage à l'instant où on la touche, et
        rafraîchit l'état. Les deux ne peuvent plus se contredire.

        Le bouton « Enregistrer » reste, pour l'adresse et le jeton : ceux-là
        se tapent, et on ne veut pas les enregistrer à chaque lettre.
        ═══════════════════════════════════════════════════════════════════
        */
        caseActif = CheckBox(this).apply {
            text = "Transmettre les SMS"
            isChecked = reglages.actif
            setPadding(0, 30, 0, 10)
            // L'écouteur est posé APRÈS `isChecked` : sinon la pose
            // initiale le déclenche et réécrit le réglage qu'on vient de
            // lire.
            setOnCheckedChangeListener { _, coche ->
                reglages.actif = coche
                rafraichir()
            }
        }
        racine.addView(caseActif)

        val boutons = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        boutons.addView(
            Button(this).apply {
                text = "Enregistrer"
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                setOnClickListener { enregistrer() }
            }
        )
        boutons.addView(
            Button(this).apply {
                text = "Essayer"
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
                setOnClickListener { essayer() }
            }
        )
        racine.addView(boutons)

        /*
        ═══════════════════════════════════════════════════════════════════
        LA VERSION S'AFFICHE, PARCE QU'ON DIAGNOSTIQUE PAR CAPTURE
        ═══════════════════════════════════════════════════════════════════

        Le téléphone du changeur n'est jamais sous la main : il est chez
        quelqu'un d'autre, et ce qui arrive ici arrive en photo. Or
        `build.gradle.kts` dit pourquoi le numéro de version existe —
        répondre à « laquelle est installée chez lui ». Il fallait pour ça
        aller fouiller dans les paramètres d'Android, sur un appareil qu'on
        n'a pas.

        Posé juste au-dessus du journal, il part dans la même capture que
        les lignes qu'on vient lire. La question ne se repose plus.
        ═══════════════════════════════════════════════════════════════════
        */
        racine.addView(
            petit(
                "VaultEx Changeur " + try {
                    packageManager.getPackageInfo(packageName, 0).versionName
                } catch (_: Exception) {
                    "?"
                }
            )
        )

        racine.addView(etiquette("Journal"))
        vueJournal = TextView(this).apply {
            textSize = 12f
            typeface = android.graphics.Typeface.MONOSPACE
            setTextColor(Color.GRAY)
        }
        racine.addView(vueJournal)

        racine.addView(
            Button(this).apply {
                text = "Rejouer les envois en attente"
                setOnClickListener { rejouer() }
            }
        )

        val defilement = ScrollView(this)
        defilement.addView(racine)
        setContentView(defilement)

        demanderPermission()
    }

    override fun onResume() {
        super.onResume()
        rafraichir()
        /*
        ON REJOUE LA FILE À CHAQUE OUVERTURE.

        Le réseau revient souvent pendant que l'application est fermée. Si
        on n'essayait qu'à la réception d'un SMS, un encaissement en attente
        pourrait y rester jusqu'au paiement suivant — et sortir de la
        fenêtre de trois heures du relais entre-temps, donc ne plus servir
        à rien.
        */
        if (reglages.actif && reglages.configure) {
            Thread { Relais.rejouerFile(reglages) }.start()
        }

        /*
        LA VEILLE DEMARRE A CHAQUE OUVERTURE, ET C'EST ICI QU'ELLE REPART.

        Une application forcee a l'arret ne recoit RIEN tant que personne
        ne la rouvre : ni diffusion, ni service, ni rattrapage. Ce moment
        precis — quelqu'un vient de l'ouvrir — est donc le seul ou l'on
        puisse reprendre la main apres un arret.

        [ServiceVeille] balaie immediatement au demarrage : le SMS manque
        pendant l'arret est repeche dans la seconde qui suit cette
        ouverture, au lieu d'etre perdu.
        */
        if (reglages.configure) ServiceVeille.demarrer(this)
    }

    private fun enregistrer() {
        reglages.relais = champRelais.text.toString()
        reglages.jeton = champJeton.text.toString()
        reglages.expediteurs = champExpediteurs.text.toString()
        reglages.actif = caseActif.isChecked
        rafraichir()
        Toast.makeText(this, "Enregistré", Toast.LENGTH_SHORT).show()
    }

    /**
     * Envoie un SMS d'exemple pour vérifier l'adresse et le jeton.
     *
     * ═══════════════════════════════════════════════════════════════════
     * LE BOUTON LE PLUS IMPORTANT DE CET ÉCRAN
     * ═══════════════════════════════════════════════════════════════════
     *
     * Sans lui, on ne découvre qu'un jeton est mal collé qu'au premier
     * vrai paiement d'un client — c'est-à-dire au moment où quelqu'un
     * attend sa crypto, et où le message dit « aucun encaissement
     * trouvé ». Le changeur chercherait du côté du client, qui n'y est
     * pour rien.
     *
     * Le texte envoyé est volontairement RECONNAISSABLE comme un essai :
     * un franc, et un numéro qui n'existe pas. S'il était rapproché par
     * erreur d'une vraie demande, le montant ne correspondrait à rien.
     * ═══════════════════════════════════════════════════════════════════
     */
    private fun essayer() {
        enregistrer()
        if (!reglages.configure) {
            Toast.makeText(this, "Adresse ou jeton manquant", Toast.LENGTH_LONG).show()
            return
        }
        Toast.makeText(this, "Essai en cours…", Toast.LENGTH_SHORT).show()
        Thread {
            val issue = Relais.envoyer(
                reglages,
                "OrangeMoney",
                "Vous avez recu 1 FCFA de 00000000. Ref: ESSAI-VAULTEX"
            )
            reglages.journaliser(if (issue.ok) "✓ essai : ${issue.message}" else "✗ essai : ${issue.message}")
            runOnUiThread {
                rafraichir()
                Toast.makeText(
                    this,
                    if (issue.ok) "Le relais répond et accepte le jeton" else issue.message,
                    Toast.LENGTH_LONG
                ).show()
            }
        }.start()
    }

    private fun rejouer() {
        Thread {
            Relais.rejouerFile(reglages)
            runOnUiThread { rafraichir() }
        }.start()
    }

    private fun rafraichir() {
        val attente = reglages.lireFile().size
        val permission = aLaPermission()
        val silence = silenceDepuis()
        vueEtat.text = buildString {
            append(if (reglages.actif) "● Actif" else "○ Éteint")
            append("   ·   ")
            append(if (permission) "SMS autorisés" else "⚠ SMS NON autorisés")
            if (attente > 0) append("   ·   $attente en attente")
            /*
            SUR SA PROPRE LIGNE, parce que c'est une phrase et non une
            pastille d'état. Collée aux autres par un point médian, elle
            allongeait la ligne au point de la faire passer à la ligne
            n'importe où.
            */
            append("\n")
            append(texteDernierSms())
        }
        vueEtat.setTextColor(
            when {
                // La permission d'abord : sans elle rien n'arrive, et le
                // reste de la ligne ne décrit plus qu'un passé.
                !permission -> Color.rgb(200, 80, 60)
                /*
                L'AMBRE DIT « REGARDE », PAS « C'EST CASSÉ ».

                Un long silence a deux causes qui ont la même trace : le
                robot est sourd, ou personne n'a payé. L'écran ne peut pas
                trancher — mais il peut cesser d'afficher du vert franc
                pendant que l'une des deux se produit.
                */
                reglages.actif && silence != null && silence > SEUIL_SILENCE ->
                    Color.rgb(200, 140, 40)
                reglages.actif -> Color.rgb(40, 150, 90)
                else -> Color.GRAY
            }
        )
        vueJournal.text = reglages.journal().ifEmpty { "(rien encore)" }
    }

    /** Depuis combien de temps aucun SMS accepté, ou null si jamais aucun. */
    private fun silenceDepuis(): Long? {
        val dernier = reglages.dernierSms
        if (dernier <= 0L) return null
        /*
        UNE DATE DANS LE FUTUR N'EST PAS UNE ERREUR D'ICI : il suffit que
        l'horloge du téléphone ait été reculée. On rend zéro plutôt qu'un
        nombre négatif, qui s'afficherait « il y a -3 h ».
        */
        return (System.currentTimeMillis() - dernier).coerceAtLeast(0L)
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    « JAMAIS » N'EST PAS « PLUS RIEN »
    ═══════════════════════════════════════════════════════════════════════

    Une installation neuve n'a jamais rien reçu, et ce n'est pas une panne.
    Elle le dit donc autrement, et sans ambre : l'écran d'un robot qu'on
    vient de régler ne doit pas avoir l'air en difficulté avant même le
    premier paiement.
    ═══════════════════════════════════════════════════════════════════════
    */
    private fun texteDernierSms(): String {
        val silence = silenceDepuis() ?: return "Aucun SMS reçu pour l'instant"
        return "Dernier SMS : " + ilYA(silence)
    }

    /**
     * Une durée, dite comme on la dit.
     *
     * LES PALIERS SUIVENT CE QU'ON EN FAIT. À la minute près dans l'heure,
     * parce qu'un paiement vient d'arriver et qu'on veut le voir remonter.
     * À l'heure ensuite, parce que « il y a 7 h » et « il y a 7 h 12 »
     * mènent au même geste. Au jour au-delà de deux jours, où la question
     * n'est plus quand mais pourquoi.
     */
    private fun ilYA(ms: Long): String {
        val minutes = ms / 60_000
        if (minutes < 1) return "à l'instant"
        if (minutes < 60) return "il y a $minutes min"
        val heures = minutes / 60
        if (heures < 48) return "il y a $heures h"
        return "il y a ${heures / 24} j"
    }

    private companion object {
        /*
        ═══════════════════════════════════════════════════════════════════
        DOUZE HEURES, ET C'EST UN ARBITRAGE
        ═══════════════════════════════════════════════════════════════════

        Plus court, l'ambre s'allumerait chaque nuit — et un avertissement
        qui se déclenche tous les matins cesse d'être lu au bout d'une
        semaine. C'est le pire résultat possible : l'indicateur serait
        toujours là, et ne servirait plus.

        Plus long, un arrêt forcé du matin ne se verrait pas avant le
        lendemain, et toute une journée d'achats repartirait « introuvable ».

        Douze heures enjambent une nuit sans la signaler, et rattrapent un
        silence de journée le soir même. Le chiffre n'a rien de sacré :
        c'est le seul réglage de cet indicateur, et il se change ici.
        ═══════════════════════════════════════════════════════════════════
        */
        const val SEUIL_SILENCE = 12L * 60 * 60 * 1000
    }

    // ─── La permission ──────────────────────────────────────────────

    private fun aLaPermission(): Boolean =
        checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED

    /*
    ═══════════════════════════════════════════════════════════════════
    DEUX PERMISSIONS, ET ELLES NE SERVENT PAS A LA MEME CHOSE
    ═══════════════════════════════════════════════════════════════════

    RECEIVE_SMS est INDISPENSABLE : sans elle, le robot n'entend rien et
    plus aucun achat n'est verifie. [aLaPermission] ne regarde donc
    qu'elle, et l'ecran crie quand elle manque.

    READ_SMS n'est qu'un FILET : le rattrapage des messages manques. Sans
    elle, le robot fonctionne exactement comme avant — c'est-a-dire bien,
    tant que la diffusion passe. On la demande, on ne l'exige pas, et un
    refus ne doit pas donner l'impression que tout est casse.

    POST_NOTIFICATIONS (Android 13+) ne conditionne pas le service : il
    tourne sans. Elle conditionne la NOTIFICATION, donc la seule facon
    pour le changeur de voir que le robot vit sans ouvrir l'application.
    ═══════════════════════════════════════════════════════════════════
    */
    private fun demanderPermission() {
        val manquantes = mutableListOf<String>()
        if (!aLaPermission()) manquantes += Manifest.permission.RECEIVE_SMS
        if (!BalayageSms.permissionLecture(this)) manquantes += Manifest.permission.READ_SMS
        if (android.os.Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission("android.permission.POST_NOTIFICATIONS") !=
            PackageManager.PERMISSION_GRANTED
        ) {
            manquantes += "android.permission.POST_NOTIFICATIONS"
        }
        if (manquantes.isNotEmpty()) requestPermissions(manquantes.toTypedArray(), 1)
    }

    override fun onRequestPermissionsResult(
        code: Int,
        permissions: Array<out String>,
        resultats: IntArray
    ) {
        super.onRequestPermissionsResult(code, permissions, resultats)
        rafraichir()
        if (!aLaPermission()) {
            /*
            SANS LA PERMISSION, RIEN NE MARCHE ET IL FAUT LE DIRE FORT.

            Le receveur ne serait jamais appelé, l'application aurait l'air
            de fonctionner, et les achats ne seraient jamais vérifiés. Un
            écran qui ment par omission est pire qu'un écran en panne.
            */
            Toast.makeText(
                this,
                "Sans l'accès aux SMS, rien ne sera transmis. " +
                    "Réglages → Applications → VaultEx Changeur → Autorisations.",
                Toast.LENGTH_LONG
            ).show()
        }
    }

    // ─── Les briques d'affichage ────────────────────────────────────

    private fun titre(texte: String) = TextView(this).apply {
        text = texte
        textSize = 22f
        gravity = Gravity.CENTER
        setPadding(0, 0, 0, 20)
    }

    private fun paragraphe(texte: String) = TextView(this).apply {
        text = texte
        textSize = 13f
        setTextColor(Color.GRAY)
    }

    private fun etiquette(texte: String) = TextView(this).apply {
        text = texte
        textSize = 13f
        setPadding(0, 26, 0, 4)
    }

    private fun petit(texte: String): View = TextView(this).apply {
        text = texte
        textSize = 11f
        setTextColor(Color.GRAY)
        setPadding(0, 4, 0, 0)
    }
}
