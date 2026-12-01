package com.vaultex.ui.viewmodel

import com.vaultex.domain.fiat.ParametresChange
import com.vaultex.domain.fiat.PrixFcfa
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.ceil

/**
 * ═══════════════════════════════════════════════════════════════════════
 * « TOUT » NE PROPOSE QUE DES MONTANTS QUE L'ÉCRAN ACCEPTE
 * ═══════════════════════════════════════════════════════════════════════
 *
 * VU SUR L'APPAREIL, en USDT-BNB. Solde 12,538714. L'écran affiche, l'un
 * sous l'autre :
 *
 *     Tout : 11
 *     ❌ Minimum : 12 USDT-BNB.
 *
 * Le 11 est pourtant exact. La vente part en montant MARQUÉ — on tape 11
 * et on envoie 11,xxx, les décimales venant de la référence — donc il
 * faut garder de quoi payer cette décimale. Un montant marqué en 12
 * pourrait réclamer 12,999, et on ne les a pas. `floor(solde - 0.999)`
 * dit donc la vérité.
 *
 * Ce qui était faux, c'était de le PROPOSER : avec ce solde, aucune vente
 * n'est possible, et le bouton invitait à une opération que la ligne
 * suivante refuse.
 *
 * ─── CE QUE CE FICHIER TIENT ───────────────────────────────────────────
 *
 * Une seule propriété, la bonne : **ce que « Tout » écrit passe le
 * contrôle**. Pas « la réserve est correcte » — elle l'était déjà, et le
 * bouton mentait quand même.
 *
 * C'est le même défaut que `SeuilAfficheTest`, pris de l'autre côté : là,
 * un seuil affiché qu'on refusait ; ici, un montant proposé qu'on refuse.
 *
 * ─── POURQUOI AUCUN NOMBRE N'EST ÉCRIT EN DUR ──────────────────────────
 *
 * Le minimum se calcule à partir des réglages du relais, des frais de
 * réseau et du cours — il bouge. Un test qui attendrait « 12 » ne
 * tiendrait que le temps d'un réglage, et il tomberait un jour pour une
 * raison qui n'a rien à voir avec ce défaut.
 *
 * Chaque attente est donc dérivée de `minimumFcfa()`, exactement comme
 * `borne(..., versLeHaut = true)` le fait pour l'affichage.
 * ═══════════════════════════════════════════════════════════════════════
 */
class ToutVendableTest {

    /*
    LES VRAIS CHIFFRES DE LA CAPTURE : 11 USDT-BNB annonçaient 5 929 FCFA,
    soit un prix de vente de 539 pile. La scène se rejoue, elle n'est pas
    reconstituée de mémoire.
    */
    private val prixReel = PrixFcfa(baseFcfa = 600.0, achatFcfa = 660.0, venteFcfa = 539.0)

    private fun etat(solde: Double, plafond: Double = 500_000.0) = ChangeState(
        sens = SensChange.VENTE,
        monnaie = "USDT-BNB",
        solde = solde,
        prix = prixReel,
        fcfaParDollar = 600.0,
        parametres = ParametresChange(
            actif = true,
            margeFcfaParDollar = 63.0,
            fraisUsdAchat = 0.0,
            fraisUsdAchatParMonnaie = mapOf("USDT-BNB" to 0.01),
            minimumFcfa = 6_000.0,
            plafondFcfa = plafond,
            numeroMobileMoney = "76143321",
            nomChangeur = "RASMANE OUEDRAOGO",
            operateur = "Orange Money",
            delaiMinutes = 10,
            monnaies = listOf("USDT-BNB")
        )
    )

    /** Le minimum tel que l'écran l'écrit : `borne(..., versLeHaut = true)`. */
    private fun minimumAffiche(e: ChangeState): Double =
        ceil(e.minimumFcfa() / prixReel.venteFcfa)

    /*
    LE CAS EXACT DE LA CAPTURE. Avec ce solde, la réserve du montant marqué
    ramène le vendable juste en dessous du minimum : il ne doit donc rien
    être proposé — l'appelant fait `takeIf { it > 0.0 }` et le bouton
    disparaît, au lieu d'écrire un montant que l'écran refusera.
    */
    @Test
    fun `le solde de la capture ne propose rien`() {
        val e = etat(12.538714)
        val m = minimumAffiche(e)
        val v = e.plusGrandMontantVendable(12.538714)
        // La scène n'a de sens que si la réserve tombe bien sous le minimum.
        assertTrue(
            "Ce solde ne reproduit plus la capture (vendable brut >= minimum $m) : " +
                "les reglages ont bouge, il faut rechoisir le solde de ce test.",
            kotlin.math.floor(12.538714 - 0.999) < m
        )
        assertEquals(
            "« Tout » proposait un montant sous le minimum affiche ($m).",
            0.0, v, 0.0001
        )
    }

    /*
    ET IL NE FAUT PAS AVOIR TROP SERRÉ. Un solde qui permet vraiment une
    vente doit continuer à en proposer une — sinon on aurait échangé un
    bouton qui ment contre un bouton qui manque.

    `m + 1.0` est le plus petit solde qui laisse passer `m` : la réserve
    de 0,999 y retombe exactement sur `m`.
    */
    @Test
    fun `un solde juste suffisant propose toujours un montant`() {
        val m = minimumAffiche(etat(0.0))
        val solde = m + 1.0
        val v = etat(solde).plusGrandMontantVendable(solde)
        assertTrue("Un solde de $solde permet une vente de $m : « Tout » doit l'ecrire.", v > 0.0)
        assertEquals(m, v, 0.0001)
    }

    /*
    LA PROPRIÉTÉ, SUR TOUTE LA PLAGE PLUTÔT QUE SUR UN POINT.

    Un seul exemple se corrige en déplaçant une borne d'une unité. Ici on
    balaie le solde par pas fins : À AUCUN MOMENT « Tout » ne doit écrire
    un montant inférieur au minimum affiché. C'est ce balayage qui aurait
    attrapé la capture sans qu'on ait eu à la recevoir.
    */
    @Test
    fun `sur toute la plage, ce qui est propose est acceptable`() {
        var solde = 0.0
        var fautes = 0
        var premiere = ""
        while (solde < 60.0) {
            val e = etat(solde)
            val v = e.plusGrandMontantVendable(solde)
            if (v > 0.0 && v < minimumAffiche(e)) {
                if (fautes == 0) premiere = "solde=$solde -> Tout=$v, minimum=${minimumAffiche(e)}"
                fautes++
            }
            solde += 0.037   // pas irrégulier : il ne tombe pas sur les entiers
        }
        assertTrue(
            "« Tout » propose un montant refuse dans $fautes cas. Premier : $premiere",
            fautes == 0
        )
    }

    /*
    LE PLAFOND NE DOIT PAS AVOIR BOUGÉ. Il était déjà tenu — le plancher
    s'ajoute à côté, il ne le remplace pas.
    */
    @Test
    fun `le plafond borne toujours ce qui est propose`() {
        val plafond = 40_000.0
        val e = etat(solde = 500.0, plafond = plafond)
        val v = e.plusGrandMontantVendable(500.0)
        assertTrue(
            "Sans plafond on proposerait 499 ; ici il faut rester sous " +
                "${plafond / prixReel.venteFcfa}.",
            v > 0.0 && v <= ceil(plafond / prixReel.venteFcfa)
        )
    }
}
