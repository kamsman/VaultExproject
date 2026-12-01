package com.vaultex.ui.viewmodel

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * ═══════════════════════════════════════════════════════════════════════
 * UN ÉCRAN QUI NE RÉPOND PAS EST PIRE QU'UN ÉCRAN QUI REFUSE
 * ═══════════════════════════════════════════════════════════════════════
 *
 * VÉCU SUR UN ACHAT RÉEL. Le paiement est fait. Dans « Numéro qui a payé »
 * on saisit le NUMÉRO DE LA TRANSACTION — celui que l'opérateur renvoie
 * par SMS, et donc celui qu'on a sous les yeux.
 *
 * Ce qui se passait : rien du tout. La carte de vérification ne s'affiche
 * que si `telephoneValide` est vrai ou qu'une référence existe ; aucune
 * des deux n'était remplie. Pas de carte, bouton « Confirmer le
 * paiement » éteint, aucun message. L'écran ne refusait pas — il se
 * taisait, devant quelqu'un qui venait d'envoyer de l'argent réel.
 *
 * ─── LA BORNE EST À HUIT, ET PAS EN DESSOUS ────────────────────────────
 *
 * Sous huit chiffres on est en train d'écrire : accuser à la troisième
 * touche serait le défaut inverse, celui que cet écran a déjà corrigé
 * deux fois. Au-dessus, ce n'est plus une saisie en cours — aucun numéro
 * Mobile Money d'ici n'a neuf chiffres.
 * ═══════════════════════════════════════════════════════════════════════
 */
class NumeroQuiAPayeTest {

    private fun etat(numero: String) = ChangeState(telephone = numero)

    /*
    LE CAS VÉCU : un numéro de transaction, plus long qu'un numéro de
    téléphone. C'est le seul où l'on peut accuser sans se tromper.
    */
    @Test
    fun `un numero de transaction est signale`() {
        val e = etat("250112345678")
        assertTrue("Douze chiffres ne peuvent pas etre un numero Mobile Money.", e.telephoneTropLong)
        assertFalse(e.telephoneValide)
    }

    /*
    ET LA SAISIE EN COURS NE L'EST PAS. Ces quatre états se succèdent
    pendant qu'on tape huit chiffres : aucun ne doit afficher d'erreur.
    */
    @Test
    fun `on n accuse pas pendant la frappe`() {
        for (partiel in listOf("", "7", "76", "7614", "7614332")) {
            assertFalse(
                "« $partiel » est une saisie en cours, pas une faute.",
                etat(partiel).telephoneTropLong
            )
        }
    }

    /*
    UN NUMÉRO JUSTE PASSE, ESPACES COMPRIS. Le champ les accepte — un
    numéro s'écrit naturellement par groupes de deux, et refuser cette
    forme ferait buter quelqu'un sur un champ correctement rempli.
    */
    @Test
    fun `huit chiffres passent, avec ou sans espaces`() {
        for (bon in listOf("76143321", "76 14 33 21", " 76143321 ")) {
            assertTrue("« $bon » est un numero valide.", etat(bon).telephoneValide)
            assertFalse("« $bon » ne doit rien declencher.", etat(bon).telephoneTropLong)
        }
    }

    /*
    LA FRONTIÈRE EXACTE, parce que c'est là qu'une borne se déplace d'un
    cran sans qu'on le remarque : huit passe, neuf est signalé.
    */
    @Test
    fun `la frontiere est entre huit et neuf`() {
        assertFalse(etat("12345678").telephoneTropLong)
        assertTrue(etat("123456789").telephoneTropLong)
    }
}
