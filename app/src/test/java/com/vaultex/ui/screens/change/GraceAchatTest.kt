package com.vaultex.ui.screens.change

import com.vaultex.domain.fiat.EtatVerification
import com.vaultex.domain.fiat.Verification
import com.vaultex.ui.viewmodel.ChangeState
import com.vaultex.ui.viewmodel.SensChange
import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * ═══════════════════════════════════════════════════════════════════════
 * LA GRÂCE DE L'ACHAT SE COMPTE DEPUIS LE NUMÉRO, PAS DEPUIS L'ÉCRAN
 * ═══════════════════════════════════════════════════════════════════════
 *
 * `GRACE_ACHAT_MS` existe pour une raison écrite dans le code : le
 * premier achat réel a affiché deux fois « Aucun paiement ne correspond »
 * sur un paiement parfaitement valide, parce que le SMS de l'opérateur
 * met quelques dizaines de secondes à remonter jusqu'au relais.
 *
 * Elle se comptait depuis `confirmeA`, c'est-à-dire depuis l'OUVERTURE DE
 * L'ÉCRAN DE PAIEMENT. Or l'acheteur passe ce temps-là ailleurs : il
 * compose son code USSD, tape son code secret, attend son SMS, et ne
 * revient saisir son numéro qu'après. Quand la grâce devait enfin servir,
 * elle était déjà périmée depuis une minute.
 *
 * ─── CE QUE CE FICHIER TIENT ───────────────────────────────────────────
 *
 * Une seule propriété : **deux minutes sont réellement laissées à partir
 * du moment où l'utilisateur déclare son paiement**. Pas « la constante
 * vaut deux minutes » — elle les valait déjà, et l'écran accusait quand
 * même.
 *
 * Le cas de la vente est tenu à côté, parce qu'il ne doit PAS bouger :
 * son attente à elle commence bien à l'ouverture de l'écran.
 * ═══════════════════════════════════════════════════════════════════════
 */
class GraceAchatTest {

    private val absent = Verification(etat = EtatVerification.ABSENT)

    /** Un état d'achat sur l'écran de paiement, aux deux instants donnés. */
    private fun achat(ecranOuvertIlYA: Long, numeroTapeIlYA: Long?): ChangeState {
        val maintenant = System.currentTimeMillis()
        return ChangeState(
            sens = SensChange.ACHAT,
            verification = absent,
            confirmeA = maintenant - ecranOuvertIlYA,
            rechercheDepuis = numeroTapeIlYA?.let { maintenant - it } ?: 0L,
        )
    }

    /*
    LE DÉROULÉ EXACT QUI CASSAIT : l'écran est ouvert depuis trois
    minutes — le temps de composer *144*2*1*…# et d'attendre le SMS — et
    l'utilisateur vient tout juste de taper ses huit chiffres.

    Avant le correctif : ORANGE, « Aucun paiement ne correspond », sur un
    paiement qui était bon. C'est le cas qui a coûté de l'argent.
    */
    @Test
    fun `numero tape a l instant, apres trois minutes sur l ecran`() {
        assertEquals(
            AffichageVerif.RECHERCHE,
            affichageVerification(achat(ecranOuvertIlYA = 3 * 60_000L, numeroTapeIlYA = 1_000L)),
        )
    }

    /*
    L'AUTRE BORNE, et elle compte autant : la grâce doit FINIR. Deux
    minutes après la saisie, si rien n'a été trouvé, il faut le dire —
    sinon l'écran tourne indéfiniment devant quelqu'un qui s'est trompé
    de numéro, et « Confirmer quand même » n'apparaît jamais.
    */
    @Test
    fun `deux minutes apres la saisie, on rend le verdict`() {
        assertEquals(
            AffichageVerif.ABSENT,
            affichageVerification(
                achat(ecranOuvertIlYA = 5 * 60_000L, numeroTapeIlYA = GRACE_ACHAT_MS + 5_000L),
            ),
        )
    }

    /*
    RIEN DE TAPÉ ENCORE : `rechercheDepuis` vaut zéro. On retombe sur
    `confirmeA`, donc sur l'ancien comportement — ce qui est voulu. Perdre
    la grâce entièrement dans ce cas serait un recul.
    */
    @Test
    fun `sans numero saisi, la grace part de l ouverture de l ecran`() {
        assertEquals(
            AffichageVerif.RECHERCHE,
            affichageVerification(achat(ecranOuvertIlYA = 30_000L, numeroTapeIlYA = null)),
        )
        assertEquals(
            AffichageVerif.ABSENT,
            affichageVerification(
                achat(ecranOuvertIlYA = GRACE_ACHAT_MS + 5_000L, numeroTapeIlYA = null),
            ),
        )
    }

    /*
    LA VENTE NE BOUGE PAS. Son attente est « le temps d'aller envoyer sa
    crypto », qui commence à l'ouverture de l'écran. Même si un champ a
    été modifié il y a une seconde, trois minutes passées doivent rendre
    le verdict — sans quoi on aurait déplacé le défaut au lieu de le
    corriger.
    */
    @Test
    fun `la vente garde son depart a l ouverture de l ecran`() {
        val maintenant = System.currentTimeMillis()
        val vente = ChangeState(
            sens = SensChange.VENTE,
            verification = absent,
            confirmeA = maintenant - (GRACE_VENTE_MS + 5_000L),
            rechercheDepuis = maintenant - 1_000L,
        )
        assertEquals(AffichageVerif.ABSENT, affichageVerification(vente))
    }
}
