package com.vaultex.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.vaultex.core.security.SecureStorage
import com.vaultex.domain.fiat.ChangeService
import com.vaultex.domain.fiat.DemandeChange
import com.vaultex.domain.fiat.EtatVerification
import com.vaultex.domain.fiat.HistoriqueChange
import com.vaultex.domain.fiat.OrdreChange
import com.vaultex.domain.fiat.ParametresChange
import com.vaultex.domain.fiat.SaisieMontant
import com.vaultex.domain.fiat.PrixFcfa
import com.vaultex.domain.fiat.ResultatOrdre
import com.vaultex.domain.fiat.ResultatParametres
import com.vaultex.domain.fiat.TauxFcfa
import com.vaultex.domain.fiat.Verification
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject

enum class SensChange { ACHAT, VENTE }

/**
 * Une consigne obtenue AVANT que l'utilisateur appuie sur « Continuer ».
 *
 * ═══════════════════════════════════════════════════════════════════════
 * POURQUOI ON PEUT LA PREPARER
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Le relais derive le montant a envoyer ainsi :
 *
 *     a_envoyer = floor(montant tape) + HMAC(reference) / 1000
 *
 * Il ne depend donc que de DEUX choses : la reference, et la PARTIE
 * ENTIERE du montant. Les deux sont connues des que la frappe s'arrete.
 *
 * On peut donc poser la question pendant que l'utilisateur relit son
 * ecran, au lieu d'attendre qu'il appuie — et sur un reseau mobile
 * burkinabe, cet aller-retour prend trois a cinq secondes pendant
 * lesquelles il regarde un bouton qui tourne.
 *
 * ─── CE QU'ON NE PREPARE PAS ─────────────────────────────────────────
 *
 * Rien n'est engage : aucune demande n'est transmise au changeur, aucun
 * fonds ne bouge. Le relais note seulement qu'une reference existe et
 * quand elle est nee.
 *
 * ─── D'OU LA DUREE DE VALIDITE ───────────────────────────────────────
 *
 * Cette naissance sert a l'anteriorite : un versement arrive AVANT elle
 * ne compte pas pour cette demande. Preparer tot la recule d'autant, ce
 * qui elargit la fenetre. Deux minutes est le prix qu'on accepte de
 * payer ; au-dela on redemande, et la naissance redevient celle du
 * moment ou l'on confirme.
 */
data class ConsignePreparee(
    val reference: String,
    val monnaie: String,
    /** La partie entiere du montant tape, seule chose dont depend le calcul. */
    val socle: Long,
    /** Le montant exact a envoyer, tel que le relais l'a rendu. */
    val exact: String,
    val quand: Long
)

/** Les trois temps de l'opération, dans l'ordre. */
enum class EtapeChange { CALCUL, PAIEMENT, TRANSMIS }

/**
 * Le facteur du minimum de reseau : envoyer doit valoir au moins TROIS
 * FOIS le transport.
 *
 * IL EST COPIE DE `SendViewModel.FACTEUR_MINIMUM`, et c'est la seule raison
 * de sa valeur. Les deux ecrans du meme parcours doivent repondre la meme
 * chose ; en choisir un autre ici ne corrigerait pas le desaccord, il le
 * deplacerait. Si celui de l'envoi change, celui-ci doit suivre.
 *
 * AU NIVEAU DU FICHIER parce que `ChangeState` et `ChangeViewModel` sont
 * deux classes : la regle est portee par l'etat, l'estimation est posee par
 * le ViewModel, et il leur faut la meme constante.
 */
private const val FACTEUR_RESEAU = 3.0

/*
═══════════════════════════════════════════════════════════════════════════
LES CHAINES DONT ON PEUT CHIFFRER LE COUT DU CHANGEUR
═══════════════════════════════════════════════════════════════════════════

`plancherMargeFcfa` protege la marge du changeur sur un achat. Pour ca il
faut savoir ce que SON envoi va lui couter — et l'application ne voit que
le portefeuille de SON utilisateur. La question est donc : les frais
dependent-ils de l'expediteur ?

  ETH, BNB et leurs USDT      NON. Gaz x prix du gaz, identique pour
                              tout le monde. Mesurable.

  SOL et USDT-SOL             NON. Cinq mille lamports, plus la rente du
                              compte jeton si le DESTINATAIRE n'en a pas
                              — et sur un achat le destinataire est notre
                              propre utilisateur, dont on connait
                              l'adresse. Mesurable, et c'est le cas ou ce
                              plancher sert le plus : 409 fois les frais.

  USDT sur TRON et TRX        OUI, et c'est redhibitoire. Le cout depend
                              de l'ENERGIE GELEE PAR L'EXPEDITEUR : vingt-
                              sept TRX sans energie, presque rien avec.
                              L'expediteur est le changeur, et son energie
                              n'est pas lisible d'ici.

  BTC                         OUI. Le nombre d'entrees depend du
                              portefeuille de l'expediteur.

─── POURQUOI L'EXCLUSION DE TRON N'EST PAS UN OUBLI ──────────────────────

C'est le cas qui compte le plus — l'USDT-TRC20 est le plus demande — et
c'est pour ca qu'il faut resister a la tentation de l'inclure. Sans
l'adresse du changeur, l'estimation retombe sur vingt-sept TRX par
prudence. Ce chiffre porterait le minimum d'achat a plus de cent mille
francs, donc au-dessus du plafond : Tron se fermerait tout seul a l'achat,
y compris quand le changeur a gele de l'energie et que ses transferts ne
lui coutent presque rien.

Fermer une chaine rentable sur une supposition est pire que ne pas la
controler. Tron reste donc une affaire de tarif, dans
`CHANGE_MINIMUMS_USD`, jusqu'au jour ou le relais nous dira l'energie du
changeur — et ce jour-la c'est ici qu'on l'ajoutera.
═══════════════════════════════════════════════════════════════════════════
*/
private fun coutEnvoiMesurable(monnaie: String): Boolean =
    when (monnaie.uppercase()) {
        "ETH", "USDT-ETH", "BNB", "USDT-BNB", "SOL", "USDT-SOL" -> true
        else -> false
    }

data class ChangeState(
    val parametres: ParametresChange? = null,
    /*
    ═══════════════════════════════════════════════════════════════════════
    SANS RÉGLAGES, IL FAUT ENCORE DIRE POURQUOI
    ═══════════════════════════════════════════════════════════════════════

    `parametres == null` servait pour les deux causes, et l'écran affichait
    « Service indisponible pour le moment. Réessaie dans un instant. »

    Vu sur un vrai téléphone, sans données mobiles : l'écran accusait le
    service alors que c'était la connexion, et conseillait d'attendre —
    exactement le geste qui ne marchera jamais. On peut rester devant cet
    écran indéfiniment sans penser à activer ses données.

    Ce drapeau est la réponse à « est-ce nous ou est-ce toi », et c'est le
    relais qui tranche par le type de son échec, pas une devinette.
    ═══════════════════════════════════════════════════════════════════════
    */
    val horsLigne: Boolean = false,
    /**
     * La connexion securisee a ete refusee — ce n'est PAS « hors ligne ».
     *
     * `SSLException` herite d'`IOException` : tout ce qui touche au TLS
     * tombait dans `horsLigne`, et l'ecran disait « verifie tes donnees
     * mobiles » a quelqu'un dont les donnees marchaient. La cause la plus
     * frequente est la DATE du telephone, qu'il peut corriger seul.
     */
    val securise: Boolean = false,
    /**
     * Le nom de l'exception, affiche en petit sous le message.
     *
     * Sans lui, une capture d'ecran ne permet pas de distinguer
     * « pas de donnees » de « DNS muet » ou « certificat refuse » — et on
     * en est reduit a deviner. Il a deja fallu quatre echanges pour
     * trancher une question que cette ligne repond seule.
     */
    val causeReseau: String = "",
    val chargement: Boolean = true,
    val sens: SensChange = SensChange.ACHAT,
    val monnaie: String = "USDT",
    /** Saisie libre : des francs pour un achat, de la crypto pour une vente. */
    val saisie: String = "",
    val prix: PrixFcfa? = null,
    val fcfaParDollar: Double? = null,
    val etape: EtapeChange = EtapeChange.CALCUL,
    val reference: String = "",
    /** Ce que l'utilisateur déclare après avoir payé. */
    val referencePaiement: String = "",
    val telephone: String = "",
    /*
    ═══════════════════════════════════════════════════════════════════════
    LE NUMERO SE RETAPE, MAIS UNE FOIS SEULEMENT
    ═══════════════════════════════════════════════════════════════════════

    Un chiffre de travers envoie les francs chez un inconnu, sans
    recours. Le retaper attrape cette faute — c'est la seule verification
    possible sur un nombre qu'aucun calcul ne peut recouper.

    MAIS LE REDEMANDER A CHAQUE VENTE NE PROTEGE DE RIEN. Le numero est
    pre-rempli depuis la derniere fois ; le confirmer reviendrait a
    recopier un chiffre qu'on a sous les yeux, et au troisieme passage on
    le ferait sans regarder.

    La confirmation est donc la ou le risque est : premiere saisie, ou
    changement de numero — qui est une premiere saisie deguisee.

    LA MEME REGLE QUE L'ECRAN D'ENVOI, parce que les deux chemins
    demandent le meme numero. Un seul des deux qui le fasse confirmer
    serait le genre d'incoherence qu'on remarque sans savoir la nommer.
    ═══════════════════════════════════════════════════════════════════════
    */
    val telephoneConfirmation: String = "",
    /** Le numero retenu de la derniere vente, pour savoir s'il est connu. */
    val telephoneMemorise: String = "",
    val envoiEnCours: Boolean = false,
    val erreur: String? = null,
    /** Les demandes deja transmises, de la plus recente a la plus ancienne. */
    val historique: List<DemandeChange> = emptyList(),
    /** Solde detenu de la monnaie choisie, pour la vente. */
    val solde: Double? = null,
    /*
    ═══════════════════════════════════════════════════════════════════════
    LE JETON QUI PAIE LE GAZ, ET CE QU'ON EN DETIENT
    ═══════════════════════════════════════════════════════════════════════

    Un USDT ne paie pas ses propres frais. Envoyer un BEP-20 coute du BNB,
    un TRC-20 coute du TRX, un ERC-20 coute de l'ETH — et un portefeuille
    peut etre plein d'USDT et vide de BNB.

    C'ETAIT LE SEUL BLOCAGE QUI ARRIVAIT APRES COUP. Tout l'ecran disait
    oui : le montant passe les bornes, le solde suffit, le prix est fige,
    la reference est emise, le numero est saisi deux fois. Et c'est la
    diffusion qui echouait, sur un ecran d'envoi, avec un message de
    chaine — apres avoir traverse six ecrans et tape un code PIN.

    Vide pour une monnaie native : le BNB paie ses propres frais, et c'est
    `plusGrandMontantVendable` qui garde la marge.
    */
    val jetonGaz: String = "",
    /** Ce qu'on detient de [jetonGaz]. Null = on n'a pas regarde. */
    val soldeGaz: Double? = null,
    /*
    ═══════════════════════════════════════════════════════════════════════
    CE QUE LE TRANSPORT COUTE, ET PAS SEULEMENT CE QU'ON A POUR LE PAYER
    ═══════════════════════════════════════════════════════════════════════

    `soldeGaz` disait ce qu'on DETIENT. Il manquait ce que ca COUTE — et
    sans lui, deux defauts qui se voient surtout sur Tron.

    LE PREMIER : le controle du gaz ne refusait que le zero franc. Le
    commentaire d'alors l'assumait — « on ne compare pas a un montant de
    frais : il n'est pas connu ici ». Il l'est maintenant. Quelqu'un qui
    detient 2 TRX passait l'ecran, signait, et voyait l'envoi echouer : un
    transfert TRC-20 sans energie en brule vingt-sept.

    LE SECOND, et c'est le plus couteux : le minimum du changeur ignorait
    le transport. L'ecran acceptait une vente de 10 USDT sur Tron — ou les
    frais valent entre 4 et 8 dollars — et l'ecran d'ENVOI la refusait
    trois ecrans plus loin, au nom de sa propre regle (envoyer doit valoir
    au moins trois fois le transport). Deux ecrans du meme parcours, deux
    reponses opposees a la meme question.

    C'est la meme famille de defaut que les bornes du relais : celui qui
    dit oui n'est pas celui qui decide.

    ─── EN UNITES NATIVES, PARCE QUE C'EST AINSI QU'ON PAIE ──────────────

    27 TRX, 0,000105 BNB. `prixFcfaGaz` les ramene en francs, qui est
    l'unite de toutes les bornes de cet ecran.

    NULL VEUT DIRE « PAS ENCORE ESTIME », jamais « gratuit ». L'estimation
    demande un aller-retour reseau ; tant qu'elle n'est pas revenue, on
    retombe exactement sur les regles d'avant — on ne refuse personne sur
    une ignorance.
    ═══════════════════════════════════════════════════════════════════════
    */
    val fraisGaz: Double? = null,
    /** Le cours du jeton de gaz, en francs. Null = inconnu. */
    val prixFcfaGaz: Double? = null,
    /*
    ═══════════════════════════════════════════════════════════════════════
    L'ADRESSE OU LE CHANGEUR ENVERRA LA CRYPTO ACHETEE
    ═══════════════════════════════════════════════════════════════════════

    Elle est derivee de la phrase secrete, et elle peut manquer : phrase
    illisible — le Keystore Android perd sa cle plus souvent qu'on ne le
    croit — ou monnaie absente de la table de derivation.

    SANS ELLE, LA DEMANDE PARTAIT QUAND MEME. Le message du changeur disait
    « ENVOYER 2,15 USDT-BNB a l'adresse ci-dessous » et il n'y avait pas
    d'adresse ci-dessous : la ligne est simplement omise quand le champ est
    vide. Le client avait paye, et le changeur n'avait nulle part ou
    envoyer.

    NULL VEUT DIRE « PAS ENCORE CALCULE », pas « absente ». La derivation
    coute une centaine de millisecondes — c'est du PBKDF2 — donc elle se
    fait hors du fil principal, et l'ecran ne doit pas accuser pendant ce
    temps. Vide, en revanche, veut dire qu'on a regarde et qu'il n'y a
    rien.
    ═══════════════════════════════════════════════════════════════════════
    */
    val adresseReception: String? = null,
    /**
     * Instant ou le prix a ete fige, en millisecondes.
     *
     * Sert au compte a rebours de l'etape de paiement. Zero tant qu'on
     * n'a rien confirme.
     */
    val confirmeA: Long = 0L,
    /*
    ═══════════════════════════════════════════════════════════════════════
    LA VERIFICATION ON-CHAIN, POUR UNE VENTE
    ═══════════════════════════════════════════════════════════════════════

    Ce que le RELAIS a lu sur la chaine, pas ce que le telephone a calcule.
    L'application affiche ce verdict ; elle ne le produit pas et ne peut pas
    le changer — c'est ce qui en fait une preuve pour le changeur.
    ═══════════════════════════════════════════════════════════════════════
    */
    val verification: Verification? = null,
    /**
     * Instant ou la recherche A REELLEMENT COMMENCE a chercher CE
     * paiement-ci, en millisecondes. Zero tant qu'on ne cherche rien.
     *
     * ═══════════════════════════════════════════════════════════════════
     * POURQUOI CE CHAMP N'EST PAS `confirmeA`
     * ═══════════════════════════════════════════════════════════════════
     *
     * `GRACE_ACHAT_MS` laisse deux minutes avant d'afficher « aucun
     * paiement ne correspond », pour que le SMS de l'operateur ait le
     * temps d'arriver chez le changeur et de remonter au relais.
     *
     * Elle se comptait depuis `confirmeA`, c'est-a-dire depuis
     * L'OUVERTURE DE L'ECRAN DE PAIEMENT. Or voici ce que fait un
     * acheteur entre les deux :
     *
     *     t=0      l'ecran s'ouvre            ← l'ancien depart
     *     t=0..3mn *144*2*1*...#, code secret, il attend son SMS
     *     t=3mn    il revient, tape ses huit chiffres
     *              premier sondage → ABSENT, le SMS n'a pas fini
     *              de remonter — et les deux minutes sont deja
     *              consommees depuis longtemps
     *     t=3mn    « Aucun paiement ne correspond », en orange
     *
     * C'est exactement l'incident du 4 novembre que `GRACE_ACHAT_MS` a
     * ete ecrit pour empecher : « quand j'ai mis le numero ca a refuse
     * deux fois, dix secondes plus tard c'etait confirme ». La
     * constante etait bonne ; elle protegeait la mauvaise fenetre.
     *
     * ─── LA VENTE N'EST PAS CONCERNEE, ET CE N'EST PAS UN OUBLI ───────
     *
     * Sa grace couvre « le temps d'aller envoyer sa crypto », qui
     * commence bien a l'ouverture de l'ecran. Elle garde `confirmeA`.
     * Meme idee, deux horloges, parce que les deux attentes ne
     * commencent pas au meme instant.
     * ═══════════════════════════════════════════════════════════════════
     */
    val rechercheDepuis: Long = 0L,
    /** Un sondage est en vol. */
    val rechercheEnCours: Boolean = false,
    /** Combien de fois on a demande : affiche pour que l'attente soit lisible. */
    val essais: Int = 0,
    /*
    ═══════════════════════════════════════════════════════════════════════
    COMBIEN DE SONDAGES AVANT DE DEPOSER TOUT SEUL
    ═══════════════════════════════════════════════════════════════════════

    Zero veut dire « personne n'attend » : le depot se fait a la main.

    Au-dessus de zero, c'est une vente partie de l'ecran d'envoi. La crypto
    est diffusee, son hash est connu, et la demande DOIT arriver chez le
    changeur — mais pas a la seconde ou elle est diffusee.

    Car a cette seconde-la, aucune chaine ne la montre encore. Le relais
    regarderait, ne trouverait rien, et le message dirait au changeur
    « ❌ AUCUN VERSEMENT TROUVE — N'ENVOIE RIEN ». Sur un versement
    parfaitement reel, et sans que rien ne revienne jamais corriger ce
    verdict : le depot ne se fait qu'une fois.

    On laisse donc quelques tours a la chaine. Le compteur descend a chaque
    sondage ; la demande part des que le verdict tombe, ou quand il atteint
    zero — parce qu'alors attendre plus longtemps devient le risque
    inverse, celui d'une crypto envoyee dont le changeur n'a jamais
    entendu parler.
    ═══════════════════════════════════════════════════════════════════════
    */
    val depotAutoRestant: Int = 0,
    /**
     * Hash de la transaction, si l'utilisateur l'a sous la main.
     *
     * FACULTATIF, et l'ecran le dit. Sur les chaines ou les versements
     * s'enumerent, le relais trouve sans. On ne demande a personne de
     * recopier soixante-quatre caracteres hexadecimaux.
     */
    val txidSaisi: String = "",
    /**
     * L'utilisateur a choisi de transmettre sans attendre la confirmation.
     *
     * CE CHOIX DOIT EXISTER. Ses fonds sont deja partis — c'est
     * irreversible. Si son retrait traine chez une plateforme d'echange, ou
     * si le relais n'arrive pas a lire la chaine, l'empecher de deposer sa
     * demande le laisserait avec de la crypto envoyee et rien chez le
     * changeur. On freine, on n'interdit pas.
     */
    val forcer: Boolean = false,
    /** La consigne obtenue d'avance, quand la frappe s'est arretee. */
    val consignePrete: ConsignePreparee? = null
) {
    /*
    ═══════════════════════════════════════════════════════════════════════
    UNE SEULE LECTURE DU TEXTE SAISI
    ═══════════════════════════════════════════════════════════════════════

    C'était `saisie.replace(',', '.').replace(" ", "").toDoubleOrNull()`,
    écrit deux fois. Deux copies d'une même règle finissent par ne plus
    dire la même chose — et celle-ci laissait passer un cas :

        "2," → "2." → toDoubleOrNull() rend 2.0

    Java accepte un point final. On affichait donc le montant reçu pour
    DEUX à l'instant où la virgule se pose, avant le premier chiffre
    décimal. `SaisieMontant.valeur` refuse cet état de frappe, et c'est
    elle qui tranche désormais pour tout le monde.
    ═══════════════════════════════════════════════════════════════════════
    */
    private val saisi: Double? get() = SaisieMontant.valeur(saisie)

    /**
     * La partie entiere du montant tape — la seule chose, avec la
     * reference, dont depende le montant marque. Taper 2,9 ou 2,0 donne
     * le meme socle, donc la meme consigne.
     */
    val socleVente: Long?
        get() = saisi?.takeIf { it > 0.0 }?.let { kotlin.math.floor(it).toLong() }

    /** Montant en francs de l'opération, quel que soit le sens de la saisie. */
    val montantFcfa: Double?
        get() {
            val n = saisi ?: return null
            val p = prix ?: return null
            return if (sens == SensChange.ACHAT) n else TauxFcfa.fcfaPourCrypto(n, p)
        }

    /**
     * Les frais FIXES de l'operation, en francs. Zero hors achat.
     *
     * ═══════════════════════════════════════════════════════════════════
     * CONVERTIS AU COURS DU MARCHE, PAS AU PRIX APPLIQUE
     * ═══════════════════════════════════════════════════════════════════
     *
     * C'est un cout qu'on REPERCUTE — les frais de reseau que le changeur
     * paie pour envoyer la crypto. Le convertir au prix d'achat
     * reviendrait a prendre une marge sur un frais, et ce serait
     * indefendable le jour ou quelqu'un refait le calcul.
     *
     * Le cours du marche est donc le bon taux, et c'est [fcfaParDollar].
     *
     * ─── SEULEMENT A L'ACHAT ──────────────────────────────────────────
     *
     * A la vente, c'est le CLIENT qui envoie la crypto et paie son propre
     * gaz. Le changeur, lui, paie en francs par Mobile Money. Retenir un
     * dollar sur une vente ferait payer au client un frais que personne
     * n'a engage.
     * ═══════════════════════════════════════════════════════════════════
     */
    val fraisFixesFcfa: Double
        get() {
            if (sens != SensChange.ACHAT) return 0.0
            /*
            LE FRAIS DEPEND DE LA MONNAIE, depuis qu'il n'est plus un
            forfait. `fraisUsdAchatPour` retombe sur l'ancien reglage pour
            toute monnaie que le relais ne tarife pas nommement — donc ce
            changement ne touche aucun prix tant que
            CHANGE_FRAIS_USD_PAR_MONNAIE n'est pas posee.
            */
            val usd = parametres?.fraisUsdAchatPour(monnaie) ?: return 0.0
            val taux = fcfaParDollar ?: return 0.0
            if (usd <= 0.0 || taux <= 0.0) return 0.0
            return usd * taux
        }

    /**
     * Montant en crypto, quel que soit le sens de la saisie.
     *
     * ═══════════════════════════════════════════════════════════════════
     * LES FRAIS FIXES SORTENT AVANT LA CONVERSION
     * ═══════════════════════════════════════════════════════════════════
     *
     * A l'achat, l'utilisateur tape des FRANCS. Ce qu'il recoit, c'est ce
     * qui reste une fois les frais d'envoi retires — les diviser par le
     * prix sans les avoir retires lui promettrait une quantite que le
     * changeur ne peut pas envoyer sans perdre de l'argent.
     *
     * NULL PLUTOT QUE ZERO quand le montant ne couvre pas les frais.
     * Zero s'afficherait comme un resultat ; null laisse l'ecran vide, et
     * le minimum — qui inclut desormais ces frais — dit pourquoi.
     * ═══════════════════════════════════════════════════════════════════
     */
    val montantCrypto: Double?
        get() {
            val n = saisi ?: return null
            val p = prix ?: return null
            if (sens != SensChange.ACHAT) return n
            val net = n - fraisFixesFcfa
            if (net <= 0.0) return null
            return TauxFcfa.cryptoPourFcfa(net, p)
        }

    /**
     * Pourquoi le bouton est éteint, ou null s'il ne l'est pas.
     *
     * UNE RAISON PLUTÔT QU'UN BOUTON GRIS. Un bouton éteint sans explication
     * laisse chercher : est-ce le montant ? la monnaie ? le service ? Sur un
     * écran où l'on vient pour envoyer de l'argent, cette hésitation suffit
     * à faire fermer l'application.
     */
    /**
     * Vrai si la demande peut partir depuis l'etape du paiement.
     *
     * ═══════════════════════════════════════════════════════════════════
     * UNE VENTE N'ATTEND PLUS UNE REFERENCE RECOPIEE
     * ═══════════════════════════════════════════════════════════════════
     *
     * Elle attend la CHAINE. La reference Mobile Money n'a aucun sens
     * ici : il n'y a pas eu de paiement Mobile Money, c'est le changeur
     * qui va en faire un.
     *
     * Un achat, lui, exige de quoi RATTACHER le paiement a la demande :
     * la reference recopiee depuis le SMS de l'operateur, ou le numero
     * qui a paye. L'un des deux, jamais rien — c'est exactement ce que
     * la recherche demande de son cote.
     * ═══════════════════════════════════════════════════════════════════
     */
    fun peutTransmettre(): Boolean = when {
        envoiEnCours -> false
        reference.isBlank() -> false
        /*
        ═══════════════════════════════════════════════════════════════
        L'ACHAT AUSSI PASSE PAR LE VERDICT, MAIS IL FREINE SANS INTERDIRE
        ═══════════════════════════════════════════════════════════════

        Ce que ça attrape : une référence Orange Money recopiée de
        travers — un O pour un zéro, un chiffre sauté. Avant, l'écran
        disait « demande transmise » et c'est le CHANGEUR qui découvrait
        le ❌, dans son canal, parmi d'autres messages. Il fallait
        rappeler, faire corriger, redéposer ; pendant ce temps le client
        croyait sa demande en cours.

        ─── TROIS CAS, ET UN SEUL FREINE ─────────────────────────────

        VERT : rien à dire, le bouton s'allume.

        ABSENT : aucun encaissement ne correspond. C'est là que le
        freinage sert, et c'est le seul endroit. Il faut alors un geste
        explicite — « transmettre quand même » — parce que l'argent est
        déjà parti et qu'on n'a pas le droit de le bloquer.

        RIEN VÉRIFIÉ : le changeur n'a pas installé la lecture des SMS,
        ou le relais n'a pas répondu. On n'a RIEN à opposer, donc on
        n'oppose rien : le bouton reste comme avant. Freiner ici aurait
        fait payer à chaque client, sur chaque achat, l'absence d'un
        réglage côté changeur.
        ═══════════════════════════════════════════════════════════════
        */
        sens == SensChange.ACHAT -> when {
            /*
            ═══════════════════════════════════════════════════════════
            LA REFERENCE *OU* LE NUMERO, LE MEME CRITERE QUE LA
            RECHERCHE
            ═══════════════════════════════════════════════════════════

            C'etait « referencePaiement.isBlank() -> false » : la
            reference, et rien d'autre.

            Or la recherche, elle, accepte les deux. `boucleVerification`
            ne s'arrete que si la reference ET le numero manquent, et
            `relancerVerificationAchat` repart sur une modification du
            numero seul. Le commentaire qui l'explique dit meme pourquoi :
            le numero est « le chemin de ceux qui n'ont rien recopie,
            c'est-a-dire la plupart ».

            Les deux moities se contredisaient donc, et le resultat est
            le pire qui soit : quelqu'un qui tape seulement son numero
            voit le relais retrouver son paiement, lit « paiement recu »
            en vert — et le bouton reste eteint. Son argent est parti, et
            l'ecran lui affirme que tout va bien en lui refusant le seul
            geste qui depose sa demande.

            Un seul critere, ecrit une fois : il faut de quoi rattacher
            le paiement a la demande, et ce lien est la reference de
            l'operateur OU le numero qui a paye. Jamais rien.

            ─── SI LA REFERENCE DOIT RESTER OBLIGATOIRE ────────────────

            Alors c'est l'autre moitie qu'il faut corriger : cesser de
            chercher sur le numero seul, pour ne plus jamais afficher un
            verdict vert qu'on refuse ensuite d'honorer. Ce qui ne peut
            pas tenir, c'est que les deux regles different.
            ═══════════════════════════════════════════════════════════
            */
            referencePaiementUtile.isBlank() && !telephoneValide -> false
            verification?.estVert == true -> true
            forcer -> true
            // Un sondage est en vol : la réponse arrive dans l'instant,
            // et laisser passer pendant ce temps viderait le contrôle de
            // son sens.
            rechercheEnCours -> false
            /*
            RIEN VÉRIFIÉ : soit la boucle n'a pas encore rendu de verdict,
            soit elle a rendu « on n'a pas pu regarder ». Dans les deux cas
            on n'a rien à opposer.

            ─── INCONNUE COMPTE AUSSI, ET C'EST UN PIÈGE ÉVITÉ ──────────

            Elle ne vient pas du relais : elle vient d'une réponse que
            l'application n'a pas su lire. Le cas concret est le jour du
            déploiement — l'APK connaît /change/verifier-achat, le Worker
            pas encore. La requête tombe alors dans le relais de cours,
            qui répond poliment autre chose, et `etat` est illisible.

            Sans cette branche, le bouton « J'ai payé » resterait éteint
            sur CHAQUE achat jusqu'à la mise à jour du Worker, et il
            faudrait passer outre à la main à chaque fois. Un écran qui se
            bloque parce qu'un serveur n'a pas suivi est pire que pas de
            vérification du tout.

            Appel sûr plutôt que cast implicite : ce `when` n'a pas de
            sujet, et compter sur la propagation d'un `== null` écrit dans
            une autre branche est le genre de pari qui se perd en
            réordonnant les lignes.
            */
            else -> verification?.etat.let {
                it == null ||
                    it == EtatVerification.INDISPONIBLE ||
                    it == EtatVerification.INCONNUE
            }
        }
        /*
        ═══════════════════════════════════════════════════════════════
        SUR UNE VENTE, LE NUMERO EST CE QUI PERMET D'ETRE PAYE
        ═══════════════════════════════════════════════════════════════

        Il n'etait pas exige. Une vente pouvait donc partir sans numero,
        et le message disait au changeur « ENVOYER 5 000 FCFA au numero
        du client » — sans numero. Il n'avait aucun moyen de payer, et
        l'utilisateur avait deja envoye sa crypto.

        Ce n'est pas la verification qui a introduit ce defaut : il etait
        la. Il s'est vu en relisant la ligne « A FAIRE » du message, qui
        est justement ce que la verification a rendu lisible.
        ═══════════════════════════════════════════════════════════════
        */
        // PRET, et non seulement valide : sur une vente, un numero neuf
        // doit avoir ete retape. Voir `telephoneConfirmation`.
        !telephonePret -> false
        verification?.estVert == true -> true
        else -> forcer
    }

    /**
     * Huit chiffres, la longueur d'un numero au Burkina Faso.
     *
     * On compte les CHIFFRES et non les caracteres : « 70 12 34 56 »
     * s'ecrit naturellement avec des espaces, et refuser cette forme
     * ferait buter quelqu'un sur un champ qu'il a correctement rempli.
     */
    val telephoneValide: Boolean
        get() = telephone.count { it.isDigit() } == 8

    /**
     * Le champ porte quelque chose qui ne PEUT PAS etre un numero.
     *
     * ═══════════════════════════════════════════════════════════════════
     * L'ECRAN DEVENAIT INERTE, ET NE DISAIT PAS POURQUOI
     * ═══════════════════════════════════════════════════════════════════
     *
     * VECU SUR L'APPAREIL, sur un achat reel. Le paiement est fait, et
     * dans « Numero qui a paye » on met le NUMERO DE LA TRANSACTION —
     * celui que l'operateur renvoie par SMS. C'est une confusion
     * naturelle : les deux s'appellent « numero », et celui de la
     * transaction est justement celui qu'on a sous les yeux.
     *
     * Ce qui se passait alors : rien. La carte de verification ne
     * s'affiche que si `telephoneValide` ou une reference existe, le
     * bouton « Confirmer le paiement » reste eteint, et AUCUN message
     * n'apparait. L'ecran ne refuse pas — il ne repond pas.
     *
     * Quelqu'un qui vient d'envoyer de l'argent reel se retrouve devant
     * un ecran mort, sans savoir si c'est lui, le reseau, ou le
     * changeur. C'est le pire moment du parcours pour ne rien dire.
     *
     * ─── POURQUOI SEULEMENT AU-DESSUS DE HUIT ─────────────────────────
     *
     * En dessous, on est en train d'ecrire : accuser a la troisieme
     * touche serait le defaut qu'on vient de corriger deux fois sur cet
     * ecran — reprocher avant que le reproche ait un sens.
     *
     * Au-dessus de huit, en revanche, ce n'est plus une saisie en cours :
     * aucun numero Mobile Money d'ici n'a neuf chiffres. Le dire est sur,
     * et c'est exactement le cas de la confusion ci-dessus.
     * ═══════════════════════════════════════════════════════════════════
     */
    val telephoneTropLong: Boolean
        get() = telephone.count { it.isDigit() } > 8

    /*
    ELLE EST TOUJOURS LA, SUR UNE VENTE.

    Elle n'apparaissait qu'a la premiere saisie ou au changement de
    numero — le raisonnement etait qu'un numero deja confirme n'a pas a
    l'etre a nouveau, et qu'une verification machinale ne verifie plus.

    Il tenait en theorie. En pratique on l'a cherchee deux fois sans la
    trouver, et une protection qu'on ne voit jamais ne rassure personne.
    Sur un geste irreversible, la retaper coute huit chiffres ; se
    tromper coute tout ce qu'on vend.

    Elle reste conditionnee au numero COMPLET : affichee des la premiere
    touche, elle demanderait de confirmer un numero qu'on est encore en
    train d'ecrire.
    */
    val confirmationNumeroDemandee: Boolean
        get() = telephoneValide

    /** Le numero est utilisable : complet, et confirme s'il est nouveau. */
    val telephonePret: Boolean
        get() = telephoneValide &&
            (!confirmationNumeroDemandee || telephoneConfirmation == telephone)

    /** Les deux saisies different, et la seconde est commencee. */
    val numerosDifferents: Boolean
        get() = confirmationNumeroDemandee &&
            telephoneConfirmation.isNotBlank() &&
            telephoneConfirmation != telephone

    /*
    ═══════════════════════════════════════════════════════════════════════
    DEUX FAUTES DE SAISIE QUI SE RECONNAISSENT SANS LE RESEAU
    ═══════════════════════════════════════════════════════════════════════

    Le vrai controle, celui qui compte, est ailleurs : le relais compare
    la reference au SMS reel de l'operateur. Rien d'ecrit ici ne peut le
    remplacer, et rien ici ne doit le doubler.

    Ce que ces controles ajoutent est autre chose : DIRE LEQUEL DES DEUX
    EST EN CAUSE. Jusqu'ici, une reference mal tapee et un paiement
    absent rendaient le meme ❌ — « aucun encaissement ne porte cette
    reference » — qui accuse le paiement alors que c'est le champ qui est
    faux. Quelqu'un qui vient de payer lit que son argent n'est pas
    arrive.

    ─── ON NE VALIDE PAS UN FORMAT D'OPERATEUR ──────────────────────────

    Et c'est deliberement. Le relais accepte ce qui suit « ref », « id »
    ou « transaction », sur 5 a 32 caracteres, parce qu'Orange, Moov et
    Wave redigent differemment et changent leurs libelles. Coder
    « MP + 12 chiffres » ici ferait refuser une reference valable le jour
    ou l'un d'eux change de forme — un refus que personne ne saurait
    expliquer, sur un paiement deja fait.

    On ne reconnait donc que ce qui ne PEUT PAS etre une reference
    d'operateur, jamais ce qui devrait en etre une.
    ═══════════════════════════════════════════════════════════════════════
    */

    /**
     * La reference telle que le relais la rangera : alphanumerique, en
     * capitales. C'est `verifierAchat` qui impose cette forme — il
     * applique exactement ce nettoyage avant de chercher sa cle.
     */
    val referenceNormalisee: String
        /*
        L'ASCII SEUL, parce que le relais retire `[^a-zA-Z0-9]`.
        `isLetterOrDigit` laisserait passer les lettres accentuees : la
        reference envoyee ne serait plus celle que le relais range, et la
        longueur mesuree ici ne serait pas la sienne.
        */
        get() = referencePaiement
            .filter { it in 'a'..'z' || it in 'A'..'Z' || it in '0'..'9' }
            .uppercase()

    /**
     * Ce qui cloche dans la reference saisie, ou `null` si elle est
     * plausible. Un champ vide ne cloche pas : on ne reproche pas a
     * quelqu'un de ne pas avoir encore tape.
     */
    fun problemeReference(): String? {
        if (referencePaiement.isBlank()) return null
        val r = referenceNormalisee
        /*
        LA CONFUSION ENTRE LES DEUX REFERENCES, et c'est le piege le plus
        probable de cet ecran : les deux y sont affichees, et les deux
        s'appellent « reference ».

        « VX-A7K2M4P9 » est celle de la DEMANDE, celle qu'on met en motif.
        Le champ, lui, attend celle du PAIEMENT, lue dans le SMS.

        Le format VaultEx se reconnait sans ambiguite utile : VX suivi de
        huit caracteres d'un alphabet qui exclut O, I, 0 et 1. Un
        identifiant d'operateur qui tomberait par hasard dans ce moule
        serait une coincidence; la confusion, elle, est quotidienne.
        */
        if (OrdreChange.MOTIF_REFERENCE_DEMANDE.matches(r)) return "ref_demande"
        /*
        UNE LONGUEUR IMPOSSIBLE. Le relais ne range jamais que des
        references de 5 a 32 caracteres : sa propre extraction ne peut
        pas en produire d'autres. En dessous ou au-dessus, il n'y a rien
        a trouver, et le dire tout de suite epargne un aller-retour et un
        ❌ trompeur.
        */
        if (r.length < 5) return "courte"
        if (r.length > 32) return "longue"
        // Aucun chiffre : aucun operateur ne numerote ses transactions
        // en lettres seules. C'est un mot recopie a la place du numero.
        if (r.none { it.isDigit() }) return "sans_chiffre"
        return null
    }

    /**
     * La reference qu'on envoie reellement — vide tant qu'elle cloche.
     *
     * Une reference mal formee n'est pas un lien vers un paiement : la
     * chercher rendrait un « absent » sur un paiement bien reel, et la
     * transmettre occuperait chez le relais une cle de dedoublonnage
     * avec du bruit.
     *
     * Le numero, lui, reste utilisable : quelqu'un qui s'est trompe de
     * reference mais a donne son numero sera retrouve par le montant et
     * le numero, et c'est exactement ce que fait le relais.
     */
    val referencePaiementUtile: String
        get() = if (problemeReference() == null) referenceNormalisee else ""

    /**
     * Le plus grand montant qu'on puisse vendre d'un solde donne.
     *
     * UNE SEULE DEFINITION, parce qu'elle sert a deux endroits qui
     * doivent s'accorder : le bouton « Tout », qui l'ecrit dans le champ,
     * et le message d'erreur du marquage, qui le PROPOSE quand on a tape
     * trop haut. Deux formules voisines finiraient par differer d'une
     * unite, et l'ecran proposerait un chiffre que son propre bouton
     * n'ecrit pas.
     *
     * Rend 0 quand le solde ne permet aucune vente — a l'appelant de ne
     * rien proposer dans ce cas plutot que d'ecrire zero.
     */
    fun plusGrandMontantVendable(solde: Double): Double {
        var v = kotlin.math.floor(solde - 0.999)
        /*
        ═══════════════════════════════════════════════════════════════════
        LE PLAFOND COMPTE AUSSI, ET IL MANQUAIT
        ═══════════════════════════════════════════════════════════════════

        Cette fonction ne regardait que le solde. Avec un solde superieur
        au plafond — ce qui arrive des qu'une monnaie porte le sien, comme
        le BNB borne a dix dollars — « Tout » ecrivait un montant que
        `blocage` refusait a la ligne suivante.

        Un bouton qui propose un montant refuse est le defaut qu'on vient
        de corriger deux fois sur cet ecran. Il se referme ici pour de
        bon : « Tout » rend le plus petit des deux, ce qu'on detient et ce
        qu'on a le droit de vendre.

        SANS COURS, ON NE BORNE PAS. Le plafond se lit en francs et la
        saisie en crypto : sans le taux, la conversion donnerait un
        chiffre invente, et c'est sur lui qu'on ecrirait le montant.
        ═══════════════════════════════════════════════════════════════════
        */
        val p = parametres
        val venteFcfa = prix?.venteFcfa
        if (p != null && venteFcfa != null && venteFcfa > 0.0) {
            // `achat = false` : la quantite vendable se borne au PRIX DE
            // VENTE, celui qui s'applique ici. Voir `facteurPrix`.
            val plafondCrypto =
                p.plafondPour(monnaie, fcfaParDollar, prix, achat = false) / venteFcfa
            v = minOf(v, kotlin.math.floor(plafondCrypto))
        }

        /*
        ═══════════════════════════════════════════════════════════════════
        LE PLANCHER COMPTE AUTANT QUE LE PLAFOND — ET IL MANQUAIT
        ═══════════════════════════════════════════════════════════════════

        VU SUR L'APPAREIL, en USDT-BNB. Solde 12,538714. L'ecran affiche
        cote a cote :

            Tout : 11                        ← ce bouton
            ❌ Minimum : 12 USDT-BNB.        ← et ce refus

        Le 11 est pourtant JUSTE : la vente part en montant marque, on tape
        11 et on envoie 11,xxx, donc il faut garder de quoi payer la
        decimale. Avec 12,538714, un montant marque en 12 pourrait reclamer
        12,999 — impossible. La reserve de `floor(solde - 0.999)` est la
        pour ca.

        CE QUI EST FAUX, c'est de le PROPOSER. Ce solde ne permet aucune
        vente : le bouton invite a une operation que l'ecran refusera a la
        ligne suivante, et l'utilisateur doit le decouvrir en essayant.

        C'est le meme defaut que le commentaire du dessus dit avoir referme
        « pour de bon » en bornant par le plafond. Il manquait l'autre
        cote. Un bouton qui propose un montant refuse reste un bouton qui
        ment, que le refus vienne du haut ou du bas.

        ─── LA MEME FORMULE QUE CELLE QUI S'AFFICHE ───────────────────────

        `ceil(minimumFcfa / venteFcfa)` est exactement ce que calcule
        `borne(..., versLeHaut = true)` dans ChangeScreen pour ecrire
        « Minimum : 12 USDT-BNB ». Les deux doivent rendre le meme nombre,
        sinon on reconstruit le defaut que `SeuilAfficheTest` surveille :
        un seuil affiche qui n'est pas le seuil applique.

        A TERME ce calcul n'aura qu'un seul domicile et `borne` le lira
        ici. En attendant, `ToutVendableTest` epingle leur accord.
        ═══════════════════════════════════════════════════════════════════
        */
        if (venteFcfa != null && venteFcfa > 0.0) {
            val minFcfa = minimumFcfa()
            if (minFcfa > 0.0 && v < kotlin.math.ceil(minFcfa / venteFcfa)) return 0.0
        }

        return if (v >= 1.0) v else 0.0
    }

    /**
     * Trois fois les frais de reseau, en francs — ou null si on l'ignore.
     *
     * ═══════════════════════════════════════════════════════════════════
     * LE FACTEUR TROIS N'EST PAS CHOISI ICI
     * ═══════════════════════════════════════════════════════════════════
     *
     * C'est celui de `SendViewModel.FACTEUR_MINIMUM`, et c'est tout
     * l'interet : les deux ecrans du meme parcours doivent repondre la
     * meme chose. En choisir un autre ici ne corrigerait pas le desaccord,
     * il le deplacerait.
     *
     * Sa justification, elle, est la-bas : envoyer doit valoir au moins
     * trois fois le transport. Plus bas, on laisse quelqu'un bruler son
     * argent en frais ; plus haut, on bloque des envois legitimes.
     *
     * ─── SEULEMENT A LA VENTE ──────────────────────────────────────────
     *
     * C'est la que l'utilisateur paie le gaz, de son propre portefeuille.
     * A l'achat, c'est le changeur qui paie, et ce plancher-ci ne le
     * regarde pas : trois fois les frais n'a aucun sens pour quelqu'un
     * dont la contrainte est sa MARGE, pas le rapport entre un montant et
     * son transport.
     *
     * ─── CE QUE DISAIT CE COMMENTAIRE, ET CE QUI A CHANGE ──────────────
     *
     * Il disait que le cout du changeur « est une affaire de tarif, pas
     * de blocage », qu'il se regle dans `CHANGE_MINIMUMS_USD`, et que
     * l'imposer ici « reviendrait a inventer une regle technique la ou il
     * y a une decision commerciale ».
     *
     * La derniere phrase etait juste et elle le reste — c'est pourquoi
     * [plancherMargeFcfa] ne decide rien : il lit `facteurMargeAchat` sur
     * le relais. Ce qui etait faux, c'est que `CHANGE_MINIMUMS_USD`
     * suffise. Un seuil fixe ne peut pas suivre le gaz d'Ethereum, qui
     * bouge d'heure en heure, ni savoir que CE client-ci n'a pas encore
     * de compte USDT sur Solana — deux cas ou le cout varie sans que la
     * variable change. Un seuil assez haut pour le pire cas ferme la
     * porte le reste du temps.
     */
    fun plancherReseauFcfa(): Double? {
        if (sens != SensChange.VENTE) return null
        val f = fraisGaz?.takeIf { it > 0.0 } ?: return null
        val pxGaz = prixFcfaGaz?.takeIf { it > 0.0 } ?: return null
        val p = prix ?: return null
        if (p.baseFcfa <= 0.0 || p.venteFcfa <= 0.0) return null
        /*
        ═══════════════════════════════════════════════════════════════════
        LE MEME CALCUL QUE L'ECRAN D'ENVOI, PAS UN CALCUL EQUIVALENT
        ═══════════════════════════════════════════════════════════════════

        Trois fois les frais, convertis par les deux cours de MARCHE — pas
        par le prix applique. C'est `minimumEconomique` mot pour mot, et il
        le faut : ce qu'on cherche ici n'est pas une borne raisonnable, mais
        EXACTEMENT celle que l'envoi opposera.

        L'ARRONDI EN FAIT PARTIE. Il paraissait cosmetique — deux chiffres
        significatifs vers le haut — et il ne l'est pas : au bas d'une
        decade, il deplace le seuil de pres de dix pour cent. Un minimum
        « economiquement equivalent » mais arrondi autrement rouvrirait, sur
        une bande etroite, exactement le desaccord qu'on ferme ici. On
        accepterait 10,6 et l'envoi exigerait 11.

        PUIS EN FRANCS, au prix applique. C'est l'unite de toutes les bornes
        de cet ecran, et celle de `montantFcfa` qu'on compare. La conversion
        se simplifie des deux cotes de l'inegalite : refuser en dessous de
        `arrondi x venteFcfa` francs, c'est refuser en dessous de `arrondi`
        unites — le chiffre meme de l'ecran d'envoi.
        ═══════════════════════════════════════════════════════════════════
        */
        val brut = FACTEUR_RESEAU * f * pxGaz / p.baseFcfa
        val arrondi = java.math.BigDecimal.valueOf(brut)
            .round(java.math.MathContext(2, java.math.RoundingMode.CEILING))
            .toDouble()
        return arrondi * p.venteFcfa
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    L'ACHAT EN DESSOUS DUQUEL LE CHANGEUR PERDRAIT DE L'ARGENT
    ═══════════════════════════════════════════════════════════════════════

    Sur un achat, l'utilisateur paie en francs et le CHANGEUR envoie la
    crypto. Les frais de reseau sortent donc de la poche du changeur, et
    sa marge est bornee par le plafond : 2 049 FCFA au maximum avec les
    reglages d'aujourd'hui, soit 3,50 $. Au-dela, c'est une perte seche,
    et aucun montant plus gros ne la rattrape.

    ─── ON RELEVE LE MINIMUM, ON NE REFUSE PAS ───────────────────────────

    C'est la meme reponse que pour la vente, et pour la meme raison : un
    refus sec laisse chercher. Un minimum releve DIT ce qui marcherait.

    La marge croit avec le montant, les frais non — il existe donc toujours
    un montant a partir duquel l'operation redevient saine, et c'est
    exactement ce chiffre-la qu'on calcule :

        marge(X) = X x (achat - base) / achat        >=  facteur x frais
        donc  X  >=  facteur x frais x achat / (achat - base)

    Avec 25 FCFA de marge par dollar a 585, le rapport achat/(achat-base)
    vaut 610/25, soit 24,4 : il faut vingt-quatre francs encaisses par
    franc de frais. Des frais de 527 FCFA — du gaz ERC-20 a cinq gwei —
    portent donc le minimum de 6 100 a 12 900 francs, et il redescend tout
    seul quand le gaz retombe.

    SI LE CHIFFRE DEPASSE LE PLAFOND, la monnaie n'est pas achetable pour
    l'instant, et `blocage` le dit autrement : relever un minimum au-dessus
    du maximum donnerait un ecran qui exige l'impossible.

    ─── SEULEMENT LA OU LE COUT SE MESURE SANS RIEN SUPPOSER ─────────────

    Voir [coutEnvoiMesurable]. Tron en est exclu, et c'est le point
    delicat de toute cette affaire.

    ─── NULL VEUT DIRE « ON N'A PAS REGARDE » ────────────────────────────

    Pas « c'est gratuit ». Tant que l'estimation n'est pas revenue, ce
    plancher ne participe pas — l'ecran s'ouvre sur la borne du changeur,
    comme avant, puis se resserre quand le reseau a repondu.
    ═══════════════════════════════════════════════════════════════════════
    */
    fun plancherMargeFcfa(): Double? {
        if (sens != SensChange.ACHAT) return null
        val p = parametres ?: return null
        val facteur = p.facteurMargeAchat.takeIf { it > 0.0 } ?: return null
        if (!coutEnvoiMesurable(monnaie)) return null
        val f = fraisGaz?.takeIf { it > 0.0 } ?: return null
        val pxGaz = prixFcfaGaz?.takeIf { it > 0.0 } ?: return null
        val px = prix ?: return null
        val marge = px.achatFcfa - px.baseFcfa
        if (px.achatFcfa <= 0.0 || marge <= 0.0) return null
        /*
        ═══════════════════════════════════════════════════════════════
        LES FRAIS DEJA FACTURES NE SONT PAS A REFACTURER A LA MARGE
        ═══════════════════════════════════════════════════════════════

        Ce plancher existe pour qu'un achat ne fasse pas PERDRE d'argent
        au changeur : il exige que la marge couvre le cout d'envoi.

        Depuis que `fraisUsdAchat` facture ce cout explicitement, les
        deux se superposent. Exiger de la marge qu'elle couvre la
        TOTALITE du cout revient a le faire payer deux fois — une fois
        dans les frais, une fois dans un minimum gonfle.

        Ce qui reste a couvrir, c'est le cout MOINS ce qu'on a deja
        encaisse. Si les frais suffisent, il n'y a plus de plancher du
        tout.

        ─── CE QUE CA CHANGE, CONCRETEMENT ────────────────────────────

        Sur Solana, rien : le cout d'envoi est d'une fraction de centime
        et le plancher etait deja invisible sous le minimum.

        Sur Ethereum, tout. Avec un gaz a 3 $ et un dollar facture, la
        marge n'a plus que 2 $ a couvrir au lieu de 3 — et des achats
        parfaitement rentables cessent d'etre refuses.

        L'erreur allait dans le bon sens — on bloquait trop, jamais trop
        peu — mais elle fermait des operations que le changeur aurait eu
        interet a faire.
        ═══════════════════════════════════════════════════════════════
        */
        val coutEnvoi = f * pxGaz
        val resteACouvrir = coutEnvoi - fraisFixesFcfa
        if (resteACouvrir <= 0.0) return null
        return facteur * resteACouvrir * px.achatFcfa / marge
    }

    /**
     * Le minimum qui s'applique vraiment, en francs.
     *
     * LE PLUS HAUT DES TROIS : ce que le changeur accepte, ce que le reseau
     * rend raisonnable pour l'utilisateur qui vend, et ce qu'il faut
     * encaisser pour que l'achat ne coute pas au changeur plus qu'il ne lui
     * rapporte. Les trois se resserrent, aucun ne doit pouvoir ouvrir ce
     * qu'un autre ferme — c'est la regle deja posee entre `minimumFcfa` et
     * les seuils en dollars.
     *
     * LES DEUX PLANCHERS NE SE RENCONTRENT JAMAIS : l'un ne vaut qu'a la
     * vente, l'autre qu'a l'achat. Ils sont additionnes ici par un `maxOf`
     * plutot que par un `if` sur le sens, parce que la condition vit deja
     * dans chacun d'eux — la dupliquer ici serait un troisieme endroit ou
     * elle pourrait divergir.
     *
     * ECRITE UNE SEULE FOIS, et c'est delibere : `blocage` l'applique et
     * `messageBlocage` l'affiche. Dupliquer la condition, c'est se garantir
     * que les deux finiront par repondre differemment — l'ecran refuserait
     * un montant en en annoncant un autre.
     */
    fun minimumFcfa(): Double {
        val p = parametres ?: return 0.0
        val borne = p.minimumPour(
            monnaie, fcfaParDollar, prix, sens == SensChange.ACHAT
        )
        /*
        ═══════════════════════════════════════════════════════════════
        LES FRAIS FIXES S'AJOUTENT AU MINIMUM, ILS NE S'Y FONDENT PAS
        ═══════════════════════════════════════════════════════════════

        Le minimum dit « dix dollars de crypto ». Depuis que les frais
        d'envoi sortent du montant avant la conversion, dix dollars de
        FRANCS n'en donnent plus dix de crypto — il en manque un.

        Sans cette addition, l'ecran accepterait un montant qui ne peut
        pas honorer sa propre borne, et le refus viendrait plus tard,
        d'ailleurs, sans dire pourquoi.

        Les deux autres planchers, eux, ne s'additionnent pas : ils
        expriment chacun un seuil ALTERNATIF — le reseau, la marge — et
        c'est le plus haut qui gagne. Celui-ci est d'une autre nature :
        c'est un cout qui s'ajoute a tout ce qui precede.
        ═══════════════════════════════════════════════════════════════
        */
        val sansFrais = maxOf(
            borne,
            plancherReseauFcfa() ?: 0.0,
            plancherMargeFcfa() ?: 0.0
        )
        return sansFrais + fraisFixesFcfa
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    UN MINIMUM QUI TRIPLE SANS RIEN DIRE SE LIT COMME UN BOGUE
    ═══════════════════════════════════════════════════════════════════════

    SIGNALE A L'USAGE, et c'etait un defaut de ma part. L'ecran affichait
    « Minimum : 30 459 FCFA » sur un achat en USDT-ERC20, la ou il
    annoncait 6 100 la veille. Le chiffre etait juste — le gaz d'Ethereum
    valait 2,13 $ ce jour-la, et en dessous de ce montant le changeur perd
    de l'argent — mais rien ne le disait.

    Un seuil qui quintuple sans explication, sur un ecran d'argent, n'a pas
    l'air d'une protection : il a l'air d'un defaut. Et la premiere
    personne a l'avoir lu comme tel, c'est celui qui a demande ce
    garde-fou.

    ─── CE QUE CETTE FONCTION PERMET DE DIRE ─────────────────────────────

    « Les frais du reseau sont eleves en ce moment » plutot qu'un nombre
    nu. La difference est qu'on sait alors quoi faire : changer de chaine,
    ou revenir plus tard. Un nombre seul n'offre que de taper plus gros.

    ─── ELLE NE RECALCULE RIEN ────────────────────────────────────────────

    Elle compare les deux memes valeurs que `minimumFcfa` vient de prendre
    en compte. Recrire l'une des deux ici rouvrirait l'ecart entre ce qui
    refuse et ce qui s'affiche, que `minimumFcfa` existe justement pour
    fermer.
    ═══════════════════════════════════════════════════════════════════════
    */
    fun minimumVientDesFrais(): Boolean {
        val p = parametres ?: return false
        val plancher = plancherMargeFcfa() ?: return false
        val borne = p.minimumPour(
            monnaie, fcfaParDollar, prix, sens == SensChange.ACHAT
        )
        return plancher > borne && plancher >= (plancherReseauFcfa() ?: 0.0)
    }

    fun blocage(): String? {
        val p = parametres ?: return "indisponible"
        if (!p.utilisable) return "ferme"
        if (sens == SensChange.VENTE && !p.rachetable(monnaie)) return "pas_de_rachat"
        if (prix == null) return "sans_cours"
        val fcfa = montantFcfa ?: return "montant"
        /*
        ═══════════════════════════════════════════════════════════════════
        UN SOLDE NUL PASSE AVANT LES BORNES
        ═══════════════════════════════════════════════════════════════════

        VU SUR TROIS CAPTURES. Portefeuille vide, un USDT tape : l'ecran
        repond « Minimum : 11 USDT ». On tape 11 — et on se fait refuser
        une seconde fois, pour le solde. Deux refus d'affilee pour un seul
        probleme.

        Les bornes parlent du CHIFFRE : les corriger, c'est retaper. Un
        solde nul ne se corrige par aucun chiffre — il faut d'abord
        recevoir. Annoncer le minimum a quelqu'un qui ne detient rien,
        c'est l'envoyer chercher la mauvaise reponse.

        ON NE DEVANCE QUE LE ZERO FRANC. Un solde insuffisant mais non nul
        garde l'ordre d'avant : la borne vient en premier parce qu'elle
        peut, elle, etre plus haute que ce qu'on detient — et c'est alors
        le minimum qu'il faut lire.

        NULL NE BLOQUE PAS : l'instantane peut ne rien savoir de cette
        monnaie, et « on n'a pas regarde » n'est pas « il n'y a rien ».
        ═══════════════════════════════════════════════════════════════════
        */
        if (sens == SensChange.VENTE && solde != null && solde <= 0.0) return "solde"
        // Par monnaie : TRON coute 13 a 27 TRX par transfert, BNB Chain
        // vingt centimes. Un seuil unique ferait du plus cher un piege.
        /*
        LE SENS ET LE PRIX ENTRENT DANS LA BORNE, et ils y manquaient.

        Un seuil en dollars borne la QUANTITE DE CRYPTO, pas les francs :
        sans le prix applique, l'ecran acceptait un achat que le relais
        refusait quatre pour cent plus loin. `facteurPrix` le dit en
        entier.
        */
        val achat = sens == SensChange.ACHAT
        /*
        ═══════════════════════════════════════════════════════════════════
        QUAND LE MINIMUM PASSE AU-DESSUS DU PLAFOND
        ═══════════════════════════════════════════════════════════════════

        `plancherMargeFcfa` releve le minimum d'achat jusqu'a ce que la
        marge couvre les frais du changeur. Sur un reseau devenu cher, ce
        chiffre peut depasser le plafond d'encaissement — et il n'existe
        alors AUCUN montant acceptable.

        Laisser passer ce cas donnerait « Minimum : 118 000 FCFA » sur un
        ecran dont le plafond est 50 000 : un ordre qu'on ne peut pas
        suivre, et qui a l'air d'un bogue. Pire, le plafond se verifiant
        apres, quelqu'un qui taperait 118 000 se ferait refuser une
        seconde fois, pour la raison inverse.

        LE REFUS DOIT DONC PORTER SUR LA CHAINE, PAS SUR LE CHIFFRE. Ce
        n'est pas « tape autre chose », c'est « pas celle-la, pas
        maintenant » — et la bonne action est de changer de reseau, ce que
        le message dit.

        PASSE AVANT LE MINIMUM, parce que les deux sont vrais a la fois et
        que celui-ci est le seul actionnable.
        ═══════════════════════════════════════════════════════════════════
        */
        val plafondEffectif = p.plafondPour(monnaie, fcfaParDollar, prix, achat)
        if (minimumFcfa() > plafondEffectif) return "frais_trop_eleves"
        if (fcfa < minimumFcfa()) return "minimum"
        /*
        LE PLAFOND EFFECTIF, PAS LE GENERAL. Certaines monnaies portent
        le leur, en dollars — le BNB ne sert qu'a payer le gaz, et dix
        dollars en couvrent des centaines de transferts. `plafondPour`
        rend le plus bas des deux.
        */
        // `plafondEffectif` est deja calcule plus haut, pour la comparaison
        // avec le minimum. Le recalculer ici donnerait deux lectures d'une
        // meme borne dans une meme passe.
        if (fcfa > plafondEffectif) return "plafond"
        /*
        ═══════════════════════════════════════════════════════════════
        ON NE PEUT PAS VENDRE CE QU'ON N'A PAS
        ═══════════════════════════════════════════════════════════════

        Ce controle existait — mais dans `confirmer()`, APRES l'appel au
        relais, et sur le montant MARQUE. Deux consequences.

        La premiere est un aller-retour reseau pour rien, qui enregistre
        au passage la naissance d'une demande qui n'aboutira jamais.

        La seconde est pire : le bouton restait ALLUME. On appuyait, on
        attendait, et un message rouge venait dire que le solde ne suffit
        pas — alors que l'ecran savait des la saisie.

        Ici, le bouton s'eteint et la raison s'ecrit au-dessus, comme
        pour le minimum et le plafond. C'est la meme famille de refus :
        un chiffre qui ne peut pas marcher.

        LE MONTANT MARQUE RESTE CONTROLE DANS `confirmer()`, et il le
        faut : il s'AJOUTE a la saisie, jusqu'a 0,999. Quelqu'un qui
        detient 6,5 et tape 6 passe ici, et se verra refuser la-bas si
        la marque porte le total a 6,7. Les deux controles ne disent pas
        la meme chose.
        ═══════════════════════════════════════════════════════════════
        */
        if (sens == SensChange.VENTE) {
            val detenu = solde
            val demande = saisi
            if (detenu != null && demande != null && demande > detenu) return "solde"
            /*
            ═══════════════════════════════════════════════════════════════
            ET DE QUOI PAYER LE GAZ
            ═══════════════════════════════════════════════════════════════

            ASSEZ, ET PLUS SEULEMENT NON NUL.

            Ce controle ne refusait que le zero franc, et son commentaire
            d'alors disait pourquoi : « on ne compare pas a un montant de
            frais, il n'est pas connu ici ». C'etait vrai. Ca ne l'est
            plus — `fraisGaz` porte l'estimation du reseau, la meme que
            celle de l'ecran d'envoi.

            La difference se mesure sur Tron : un transfert TRC-20 sans
            energie brule vingt-sept TRX. Quelqu'un qui en detient deux
            passait ici, signait, et voyait l'envoi echouer apres le code
            PIN — au seul endroit du parcours ou un refus coute vraiment
            quelque chose.

            ON NE DEVINE TOUJOURS RIEN : quand l'estimation n'est pas
            revenue, `fraisGaz` est null et on retombe exactement sur
            l'ancienne regle, le zero franc. Une ignorance ne refuse
            personne.

            NULL NE BLOQUE PAS. L'instantane peut ne rien savoir de ce
            jeton — monnaie jamais affichee, instantane ancien. « On n'a
            pas regarde » n'est pas « il n'y a rien », et refuser sur une
            ignorance serait pire que le defaut qu'on corrige.
            ═══════════════════════════════════════════════════════════════
            */
            if (jetonGaz.isNotBlank() && soldeGaz != null) {
                val requis = fraisGaz
                val insuffisant =
                    if (requis != null && requis > 0.0) soldeGaz < requis
                    else soldeGaz <= 0.0
                if (insuffisant) return "gaz"
            }
        }
        /*
        ═══════════════════════════════════════════════════════════════════
        ET A L'ACHAT, DE QUOI RECEVOIR
        ═══════════════════════════════════════════════════════════════════

        Meme famille que le gaz : un refus que l'ecran peut voir, et que
        personne ne voyait avant le message du changeur.

        `null` ne bloque pas — la derivation n'a pas encore rendu. Vide
        bloque : on a regarde, il n'y a pas d'adresse, et laisser partir la
        demande ferait payer quelqu'un pour une crypto qui n'a nulle part
        ou aller.
        ═══════════════════════════════════════════════════════════════════
        */
        if (sens == SensChange.ACHAT && adresseReception != null && adresseReception.isBlank()) {
            return "sans_adresse"
        }
        return null
    }
}

@HiltViewModel
class ChangeViewModel @Inject constructor(
    private val service: ChangeService,
    private val secureStorage: SecureStorage,
    private val historique: HistoriqueChange,
    /**
     * Pour `estimerFrais`, et pour rien d'autre.
     *
     * CELUI DE L'ECRAN D'ENVOI, et c'est le point : l'estimation qui
     * refusera la vente trois ecrans plus loin doit etre celle qu'on
     * applique ici. Recalculer les frais autrement reviendrait a se donner
     * deux reponses et a esperer qu'elles coincident.
     */
    private val sendCryptoUseCase: com.vaultex.domain.usecase.SendCryptoUseCase
) : ViewModel() {

    private val _state = MutableStateFlow(ChangeState())
    val state: StateFlow<ChangeState> = _state.asStateFlow()

    private val gson = com.google.gson.Gson()

    init {
        /*
        L'historique est POSE AVANT tout appel reseau, et sans attendre.
        C'est une lecture de preferences : elle coute moins qu'une frame.
        Quelqu'un qui ouvre l'ecran pour retrouver une reference — parce
        qu'il attend sa crypto depuis vingt minutes — la voit tout de suite,
        meme si le relais ne repond pas.
        */
        _state.update {
            it.copy(
                historique = historique.lire(),
                // Seulement la MEMOIRE, pas le champ : sur un achat le
                // numero signifie « qui a paye », et pre-remplir une
                // declaration la fait signer a la place de quelqu'un.
                telephoneMemorise = secureStorage.getNumeroChange()
            )
        }
        charger()
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    CE QU'ON RETROUVE AU RETOUR D'ORANGE MONEY
    ═══════════════════════════════════════════════════════════════════════

    Entre la confirmation d'un prix et la declaration du paiement,
    l'utilisateur QUITTE l'application. Sur un telephone peu puissant,
    Android la ferme pendant ce temps — c'est le fonctionnement normal du
    systeme, pas un incident.

    Sans cette reprise, il reviendrait sur un ecran de calcul vierge apres
    avoir envoye de l'argent en portant une reference que l'application ne
    connait plus. Il n'aurait plus aucun moyen de rattacher son paiement a
    sa demande, et nous non plus.

    On le ramene donc exactement ou il etait : a l'etape du paiement, avec
    SA reference et LES MONTANTS QU'IL A LUS. Rien n'est recalcule — le
    prix a pu bouger entre-temps, et c'est celui qu'on lui a montre qui
    engage.
    ═══════════════════════════════════════════════════════════════════════
    */
    private data class ChangeEnCours(
        val reference: String = "",
        val sens: String = "",
        val monnaie: String = "",
        val saisie: String = "",
        val baseFcfa: Double = 0.0,
        val achatFcfa: Double = 0.0,
        val venteFcfa: Double = 0.0,
        val fcfaParDollar: Double = 0.0,
        /*
        ═══════════════════════════════════════════════════════════════════
        LE NUMERO ET LA REFERENCE DE PAIEMENT SONT DANS LA TRACE
        ═══════════════════════════════════════════════════════════════════

        Ils n'y etaient pas, et c'est l'ACHAT qui payait l'oubli — le sens
        le plus utilise.

        Sur un achat, ces deux champs ne sont pas du decor : ce sont les
        CRITERES avec lesquels le relais retrouve l'encaissement. Tant
        qu'ils sont vides, `boucleVerification` ne cherche rien, et c'est
        voulu.

        Or ils se tapent APRES la confirmation, sur l'ecran de paiement,
        donc apres l'ecriture de la trace. Et juste apres les avoir tapes,
        l'utilisateur part dans Orange Money — le moment precis ou Android
        ferme l'application sur un telephone peu puissant.

        Il revenait donc sur un ecran de paiement correct mais avec ses
        deux champs vides, a retaper son numero debout dans la rue, et sans
        verdict : la recherche ne redemarrait pas non plus pour un achat.

        Le commentaire de `reprendre` disait deja que c'est « le cas qui en
        a le plus besoin ». Il ne couvrait que la vente.
        ═══════════════════════════════════════════════════════════════════
        */
        val referencePaiement: String = "",
        val telephone: String = "",
        /*
        LE HASH FAIT PARTIE DE LA TRACE, et il y manquait.

        Sur une vente partie de l'ecran d'envoi, c'est la SEULE piece qui
        rattache la crypto diffusee a la demande. Elle n'etait qu'en
        memoire : Android fermant l'application pendant l'attente de la
        chaine, l'utilisateur revenait sur son ecran de paiement avec sa
        crypto partie et plus rien pour le dire.

        Il reste alors le bouton « Confirmer l'envoi », qui s'allume
        justement parce que ce hash est la.
        */
        val txid: String = "",
        val horodatage: Long = 0L
    )

    /**
     * La trace, construite en UN SEUL endroit.
     *
     * Elle s'ecrit a deux moments — a la confirmation, puis a chaque fois
     * que le numero ou la reference de paiement changent. Deux listes de
     * champs recopiees cote a cote finiraient par diverger, et le champ
     * oublie serait invisible jusqu'au jour ou quelqu'un revient d'Orange
     * Money sans lui.
     */
    private fun traceDe(
        s: ChangeState,
        reference: String,
        prix: PrixFcfa,
        saisie: String,
        horodatage: Long
    ) = ChangeEnCours(
        reference = reference,
        sens = if (s.sens == SensChange.ACHAT) "achat" else "vente",
        monnaie = s.monnaie,
        saisie = saisie,
        baseFcfa = prix.baseFcfa,
        achatFcfa = prix.achatFcfa,
        venteFcfa = prix.venteFcfa,
        fcfaParDollar = s.fcfaParDollar ?: 0.0,
        referencePaiement = s.referencePaiement,
        telephone = s.telephone,
        txid = s.txidSaisi,
        horodatage = horodatage
    )

    /**
     * Reecrit la trace depuis l'etat courant, en gardant son horodatage
     * d'origine.
     *
     * L'HORODATAGE NE BOUGE PAS. C'est lui qui fait courir le compte a
     * rebours et qui decide qu'une trace est perimee ; le rafraichir a
     * chaque frappe rendrait indefiniment valide un prix fige il y a une
     * heure.
     *
     * Ne fait rien hors de l'etape de paiement : il n'y a alors aucune
     * demande en cours a decrire.
     */
    private fun sauverTrace() {
        val s = _state.value
        val prix = s.prix ?: return
        if (s.etape != EtapeChange.PAIEMENT || s.reference.isBlank()) return
        secureStorage.saveChangeEnCours(
            gson.toJson(traceDe(s, s.reference, prix, s.saisie, s.confirmeA))
        )
    }

    private fun reprendre() {
        val json = secureStorage.getChangeEnCours() ?: return
        val trace = try {
            gson.fromJson(json, ChangeEnCours::class.java)
        } catch (_: Exception) { null }

        /*
        Une trace illisible, sans reference, ou VIEILLE DE PLUS D'UN JOUR
        est effacee. Les deux premieres ne menent nulle part ; la troisieme
        est pire : ramener quelqu'un sur un prix d'hier l'enverrait payer un
        montant qui n'a plus cours, et le changeur recevrait une somme qui
        ne correspond a rien.
        */
        if (trace == null || trace.reference.isBlank() ||
            System.currentTimeMillis() - trace.horodatage > VALIDITE_TRACE
        ) {
            secureStorage.saveChangeEnCours(null)
            return
        }
        _state.update {
            it.copy(
                etape = EtapeChange.PAIEMENT,
                reference = trace.reference,
                sens = if (trace.sens == "vente") SensChange.VENTE else SensChange.ACHAT,
                monnaie = trace.monnaie.ifBlank { it.monnaie },
                saisie = trace.saisie,
                prix = PrixFcfa(trace.baseFcfa, trace.achatFcfa, trace.venteFcfa),
                fcfaParDollar = trace.fcfaParDollar,
                /*
                L'INSTANT D'ORIGINE, PAS CELUI DU RETOUR.

                Le compte a rebours part de la confirmation. Le repartir a
                l'ouverture de l'ecran rendrait a quelqu'un dix minutes
                qu'il a deja consommees — et lui laisserait croire que son
                prix tient encore alors que le marche a bouge.
                */
                confirmeA = trace.horodatage,
                // Sur un achat, les criteres de recherche. Vides sur une
                // vente, qui se lit sur la chaine et n'en a pas besoin.
                referencePaiement = trace.referencePaiement,
                telephone = trace.telephone,
                // Le hash d'une vente deja diffusee, s'il y en a un.
                txidSaisi = trace.txid
            )
        }
        /*
        LA RECHERCHE REPREND, et c'est le cas qui en a le plus besoin.

        Si l'application a ete fermee par Android pendant que l'utilisateur
        envoyait sa crypto depuis une autre application, il revient ici
        sans rien. C'est exactement le moment ou le versement a eu le temps
        d'arriver sur la chaine : on redemande.

        ─── ET MAINTENANT POUR L'ACHAT AUSSI ───────────────────────────

        La ligne ne couvrait que la vente. Sur un achat, celui qui revient
        d'Orange Money est dans la meme situation, en plus courante : son
        paiement vient d'etre encaisse, le SMS de l'operateur est peut-etre
        deja arrive au relais, et l'ecran n'allait pas le chercher.

        A une condition pres : il faut un critere. Sans numero ni reference
        recopiee, `boucleVerification` s'arrete immediatement — on ne lance
        pas une boucle pour qu'elle reparte aussitot.
        */
        /*
        ═══════════════════════════════════════════════════════════════════
        L'ENVOI FAIT DEPUIS VAULTEX DEPOSE LA DEMANDE TOUT SEUL
        ═══════════════════════════════════════════════════════════════════

        Quand la vente est partie de l'ecran d'envoi, la crypto est DEJA
        diffusee et son hash est connu. Il ne reste rien a DECIDER : aucun
        bouton de confirmation a chercher, aucune reference a recopier. La
        demande part d'elle-meme.

        C'est le formulaire sans retour : un montant, un numero, une
        authentification — et le changeur est prevenu.

        MAIS PAS A LA SECONDE DE LA DIFFUSION. On laisse d'abord la chaine
        parler, quelques tours de sondage, sinon le changeur recoit un
        « aucun versement trouve » sur une vente parfaitement reelle. Le
        detail est dans le bloc qui pose `depotAutoRestant`, plus bas.

        ─── ON NE DEPOSE QUE SI L'ON SAIT OU PAYER ─────────────────────

        Sans numero valide, le message dirait « envoyer 1 513 FCFA au
        numero du client » sans numero. On pose alors le hash et on laisse
        l'ecran de paiement demander ce qui manque ; le bouton s'allumera,
        puisque le versement est verifiable.

        ─── LA TRACE DE L'ENVOI EST EFFACEE AVANT L'APPEL ──────────────

        Si le depot echoue, l'utilisateur retrouve son ecran de paiement
        avec le hash en place et peut reessayer a la main. La rejouer a
        chaque ouverture deposerait la meme demande en boucle.
        ═══════════════════════════════════════════════════════════════════
        */
        if (ramasserEnvoi(trace.reference)) return

        val reprise = _state.value
        if (reprise.sens == SensChange.VENTE ||
            reprise.referencePaiementUtile.isNotBlank() || reprise.telephoneValide
        ) {
            demarrerVerification()
        }
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    LE RETOUR DE L'ECRAN D'ENVOI N'OUVRE PAS UN NOUVEL ECRAN DE CHANGE
    ═══════════════════════════════════════════════════════════════════════

    Et c'est pour ca que RIEN N'ARRIVAIT CHEZ LE CHANGEUR.

    « Termine » fait `popBackStack(Routes.CHANGE, false)` — et c'est le bon
    geste : l'ecran de change est SOUS nous dans la pile, il n'y a rien a
    creer, seulement a revenir. Mais revenir sur une entree existante rend
    le MEME ViewModel. `init` ne rejoue pas, `charger()` ne rejoue pas,
    donc `reprendre()` non plus.

    Le hash etait ecrit sur le disque, correctement, par l'ecran d'envoi.
    Personne ne venait jamais le lire. La demande ne partait pas — pas
    « avec un mauvais verdict », pas du tout. Aucun message, aucune erreur,
    rien a l'ecran : la seule facon de s'en apercevoir etait de regarder le
    canal du changeur et de n'y rien trouver.

    Le commentaire de `onDone` disait pourtant exactement ce qui devait se
    passer : l'ecran de change previent le changeur « tout seul, en
    relisant ce que l'envoi vient d'ecrire sur le disque ». Il decrivait
    une intention, pas le code — rien ne declenchait cette relecture.

    Le ramassage est donc sorti de `reprendre()` pour etre appelable des
    deux endroits : a la creation du ViewModel (application fermee puis
    rouverte par Android) et au RETOUR SUR L'ECRAN (le cas courant, celui
    de quelqu'un qui appuie sur « Termine »).

    ─── APPELABLE AUTANT DE FOIS QU'ON VEUT ─────────────────────────────

    La marque est consommee des qu'elle est lue, donc le second appel ne
    trouve plus rien. Et un depot en cours ou deja fait est de toute facon
    refuse par `transmettre`, qui sort sur `envoiEnCours`.

    Rend vrai quand il a pris la main : l'appelant n'a alors plus a lancer
    de recherche, elle vient de partir.
    ═══════════════════════════════════════════════════════════════════════
    */
    fun ramasserEnvoi(reference: String = _state.value.reference): Boolean {
        if (reference.isBlank()) return false
        val envoi = try {
            secureStorage.getEnvoiDeChange()
                ?.let { gson.fromJson(it, EnvoiDeChange::class.java) }
        } catch (_: Exception) { null }

        if (envoi != null && envoi.reference == reference && envoi.hash.isNotBlank()) {
            secureStorage.saveEnvoiDeChange(null)
            _state.update {
                it.copy(
                    txidSaisi = envoi.hash,
                    // Le numero tape sur l'ecran d'envoi.
                    telephone = it.telephone.ifBlank { secureStorage.getNumeroChange() }
                )
            }
            if (_state.value.telephoneValide) {
                /*
                ═══════════════════════════════════════════════════════════
                ON NE DEPOSE PAS A LA SECONDE DE LA DIFFUSION
                ═══════════════════════════════════════════════════════════

                C'est ce que faisait la ligne precedente : `transmettre()`,
                ici, tout de suite. Or « ici » est une ou deux secondes
                apres que la transaction a ete diffusee — avant qu'aucun
                bloc ne la porte.

                Le relais regardait donc une chaine qui ne montrait rien
                encore, et le changeur recevait, en haut du message et en
                lettres capitales :

                    ❌ AUCUN VERSEMENT TROUVE SUR LA CHAINE
                    N'ENVOIE RIEN MAINTENANT

                Sur une vente parfaitement reelle. Et definitivement : le
                depot a lieu une seule fois, le sondage s'arrete avec lui,
                rien ne revient corriger ce verdict. Le travail du marquage
                et de la verification on-chain ne servait a rien ici : le
                chemin le plus courant du produit etait celui qui arrivait
                toujours trop tot.

                On laisse donc la chaine parler d'abord. Le hash est en
                place, la boucle part, et le depot suit le verdict. La trace
                reste sur le disque jusqu'au depot reussi, et elle porte
                maintenant le hash : si Android ferme l'application pendant
                l'attente, on revient ici avec de quoi reessayer.
                ═══════════════════════════════════════════════════════════
                */
                _state.update { it.copy(depotAutoRestant = DEPOT_AUTO_ESSAIS) }
                sauverTrace()
                demarrerVerification()
                return true
            }
            // Sans numero valide, il n'y a pas ou payer : on garde le hash
            // et l'ecran de paiement demande ce qui manque.
            sauverTrace()
        }
        return false
    }

    /** Ce que l'ecran d'envoi laisse derriere lui apres une vente. */
    private data class EnvoiDeChange(
        val reference: String = "",
        val hash: String = ""
    )

    /*
    ═══════════════════════════════════════════════════════════════════════
    L'ÉCRAN S'OUVRE SUR LE RÉSEAU LE MOINS CHER, PAS SUR LE PREMIER
    ═══════════════════════════════════════════════════════════════════════

    C'ÉTAIT `p.monnaies.firstOrNull()` — le premier de la liste du relais,
    c'est-à-dire l'ordre des clés dans `CHANGE_ADRESSES`. Aucun rapport
    avec le prix, et aujourd'hui ça tombait sur l'USDT TRON.

    CE QUE ÇA COÛTAIT, MESURÉ au cours du 25 novembre 2026 :

        TRC20    2,00 $   1 195 FCFA    18 % d'un achat de 10 $
        ERC20    0,60 $     358 FCFA     5 %
        BEP20    0,01 $       6 FCFA   0,1 %

    Quelqu'un qui ouvrait l'écran, tapait 6 600 et validait payait donc
    1 195 francs de frais là où 6 suffisaient — sans jamais savoir qu'un
    autre réseau existait à côté dans la liste déroulante.

    ─── POURQUOI « LE MOINS CHER » ET NON « BEP20 » EN DUR ───────────────

    Parce qu'un nom écrit en dur se périme. Les frais viennent de
    `CHANGE_FRAIS_USD_PAR_MONNAIE`, qui se règle sans redéployer
    l'application : le jour où BNB Chain devient cher, ou qu'un réseau
    moins cher s'ajoute, ce choix suit tout seul.

    `minByOrNull` rend le PREMIER minimum, donc une égalité garde l'ordre
    du relais — le comportement d'avant, exactement, pour un relais qui ne
    tarifie rien par monnaie.
    ═══════════════════════════════════════════════════════════════════════
    */
    fun charger() {
        viewModelScope.launch {
            _state.update { it.copy(chargement = true, erreur = null) }
            val lu = withContext(Dispatchers.IO) { service.parametres() }
            val p = (lu as? ResultatParametres.Ok)?.parametres
            _state.update {
                it.copy(
                    parametres = p,
                    horsLigne = lu is ResultatParametres.HorsLigne,
                    securise = lu is ResultatParametres.Securise,
                    causeReseau = when (lu) {
                        is ResultatParametres.HorsLigne -> lu.detail
                        is ResultatParametres.Securise -> lu.detail
                        else -> ""
                    },
                    chargement = false,
                    monnaie = p?.let { r -> monnaieParDefaut(r) } ?: it.monnaie
                )
            }
            recalculer()
            // APRES recalculer : la reprise ecrase le prix frais par celui
            // qui a ete montre a l'utilisateur, et c'est l'ordre voulu.
            reprendre()
        }
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    LE PRIX VIENT DU PORTEFEUILLE, PAS D'UN APPEL DE PLUS
    ═══════════════════════════════════════════════════════════════════════

    L'instantané du portefeuille contient déjà, pour chaque monnaie, son
    cours en dollars ET en francs. Leur rapport donne le taux du jour ; le
    cours en francs donne la base. Tout est là, sur le disque, sans réseau.

    Un appel supplémentaire n'apporterait rien et coûterait une attente sur
    un écran où l'on tape un montant — donc un prix qui saute pendant la
    saisie. Ici il est posé dès l'ouverture et ne bouge plus.

    SI LE PORTEFEUILLE N'A PAS ENCORE DE COURS, ON N'AFFICHE PAS DE PRIX.
    C'est la règle de TauxFcfa : mieux vaut « indisponible » qu'un montant
    inventé sur lequel quelqu'un s'engagerait.
    ═══════════════════════════════════════════════════════════════════════
    */
    private fun recalculer() {
        val s = _state.value
        val p = s.parametres ?: return
        val cours = coursDe(s.monnaie) ?: run {
            _state.update { it.copy(prix = null, fcfaParDollar = null) }
            return
        }
        val taux = TauxFcfa.fcfaParDollar(cours.second, cours.first)
        val prix = taux?.let { TauxFcfa.prix(cours.second, p.margeFcfaParDollar, it) }
        val solde = soldeDe(s.monnaie)
        val gaz = jetonDeGaz(s.monnaie)
        _state.update {
            it.copy(
                prix = prix,
                fcfaParDollar = taux,
                solde = solde,
                jetonGaz = gaz.orEmpty(),
                soldeGaz = gaz?.let { j -> soldeDe(j) }
            )
        }
        /*
        LA DERIVATION EST HORS DU FIL PRINCIPAL, et il le faut : elle fait
        du PBKDF2 sur deux mille tours. Appelee ici telle quelle, elle
        figerait l'ecran a chaque changement de monnaie — sur les
        telephones vises, ca se voit.

        LE RESULTAT N'EST ECRIT QUE S'IL CONCERNE ENCORE LA MONNAIE
        AFFICHEE. Deux changements rapides lancent deux derivations, et
        rien ne garantit leur ordre d'arrivee : sans ce garde, la plus
        lente ecraserait la bonne.
        */
        val monnaieDemandee = s.monnaie
        viewModelScope.launch(Dispatchers.Default) {
            val a = adresseDeReception(monnaieDemandee)
            _state.update {
                if (it.monnaie == monnaieDemandee) it.copy(adresseReception = a) else it
            }
        }
        estimerFrais(monnaieDemandee, gaz.orEmpty())
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    CE QUE LE TRANSPORT COUTE, DEMANDE AU RESEAU
    ═══════════════════════════════════════════════════════════════════════

    L'ecran de change raisonnait jusqu'ici en francs et en cours, et jamais
    en frais. C'etait tenable tant qu'une seule chaine servait ; ca a cesse
    de l'etre avec Tron, ou un transfert TRC-20 coute entre quatre et huit
    dollars — c'est-a-dire plus que la vente entiere, sur les petits
    montants que cet ecran accepte.

    ─── L'ADRESSE DE L'EXPEDITEUR CHANGE LE CHIFFRE ──────────────────────

    Sur Tron, les frais dependent de l'ENERGIE gelee par celui qui envoie :
    vingt-sept TRX sans energie, presque rien avec. `estimerFrais` la
    demande a la chaine quand on lui donne l'adresse, et c'est la notre —
    sur une vente, c'est nous qui envoyons. La derivation est deja en
    cache, donc elle ne coute rien de plus ici.

    Sans elle, l'estimation retombe sur les vingt-sept TRX : prudent, et
    donc du bon cote.

    ─── A CHAQUE CHANGEMENT DE MONNAIE, PAS A CHAQUE FRAPPE ──────────────

    Les frais ne dependent pas du montant. Un appel par monnaie suffit, et
    c'est aussi ce qui garde le quota public de TronGrid tranquille.

    ON ESTIME DANS LES DEUX SENS, meme si seule la vente s'en sert. Le
    chiffre appartient a la MONNAIE, pas au sens ; le lier au sens ferait
    qu'un basculement achat → vente travaillerait sur une estimation
    absente ou perimee, et `onSens` ne repasse pas par ici.

    LE GARDE SUR LA MONNAIE, comme pour la derivation d'adresse : deux
    changements rapides lancent deux estimations, et rien ne garantit leur
    ordre de retour. Sans lui, la plus lente ecraserait la bonne.
    ═══════════════════════════════════════════════════════════════════════
    */
    private fun estimerFrais(monnaie: String, jetonGaz: String) {
        /*
        LE SENS EST FIGE ICI, AVEC LA MONNAIE, ET POUR LA MEME RAISON.

        Il entre maintenant dans le chiffre — `destinationSolana` n'est
        donnee qu'a l'achat — donc une estimation lancee a l'achat ne
        decrit plus la vente. Le garde-fou du bas ne regardait que la
        monnaie ; basculer achat/vente sans changer de monnaie aurait
        laisse passer le resultat de l'autre sens.

        On le lit UNE fois, hors de la coroutine, pour que la valeur
        comparee a l'arrivee soit bien celle qui a servi au calcul.
        */
        val sensDemande = _state.value.sens
        viewModelScope.launch {
            val adresses = runCatching {
                withContext(Dispatchers.Default) { adressesDeriveesOuNull() }
            }.getOrNull()
            val frais = runCatching {
                sendCryptoUseCase.estimerFrais(
                    chain = monnaie,
                    adresseTron = adresses?.trx,
                    /*
                    ═══════════════════════════════════════════════════════
                    SUR UN ACHAT, LE DESTINATAIRE C'EST NOUS
                    ═══════════════════════════════════════════════════════

                    Sur Solana, creer le compte USDT de celui qui recoit
                    coute 2 039 280 lamports — QUATRE CENT NEUF FOIS les
                    frais d'un transfert. Sans l'adresse du destinataire,
                    `estimerFrais` provisionne cette creation par prudence.

                    A l'achat, c'est le changeur qui envoie et notre
                    utilisateur qui recoit : l'adresse est la notre, deja
                    derivee, deja en cache. La donner remplace une
                    provision prudente par le chiffre exact — et l'ecart
                    est tout sauf cosmetique, puisqu'il porte le plancher
                    de marge de un franc a cinq mille six cents.

                    A LA VENTE ON NE LA DONNE PAS, et ce n'est pas un
                    oubli : c'est le changeur qui recoit, et savoir si SON
                    compte jeton existe demanderait son adresse — qui est
                    bien dans les parametres, mais que `plancherReseauFcfa`
                    n'utilise pas. La provision prudente est alors du bon
                    cote : elle protege l'utilisateur qui paie.
                    ═══════════════════════════════════════════════════════
                    */
                    destinationSolana =
                        if (sensDemande == SensChange.ACHAT) adresses?.sol else null
                )
            }.getOrNull()
            // Le cours du jeton qui paie : celui du gaz pour un jeton, le
            // sien propre pour une monnaie native.
            val px = coursDe(jetonGaz.ifBlank { monnaie })?.second
            /*
            ═══════════════════════════════════════════════════════════════
            UNE ESTIMATION RATEE N'EFFACE PAS CELLE QUI A REUSSI
            ═══════════════════════════════════════════════════════════════

            SIGNALE A L'USAGE, ET C'EST LE PIRE DEFAUT DE CE FICHIER : « le
            message rouge s'affiche par flash et disparait ». Sur un achat
            en USDT-ERC20, l'ecran annoncait « les frais du reseau sont
            eleves, le minimum passe a 30 599 FCFA », puis l'avertissement
            s'effaçait et le bouton se rallumait — pour un montant que le
            garde-fou venait de refuser.

            ─── LE MECANISME ─────────────────────────────────────────────

            `estimerFrais` est relancee a chaque recalcul. Les appels se
            suivent, et les noeuds publics refusent parfois — quota, delai,
            reseau mobile. Un appel rate donne `frais = null`, et cette
            ligne ecrivait ce null PAR-DESSUS une mesure qui avait abouti.

            `plancherMargeFcfa` exige `fraisGaz != null`. Perdre la valeur,
            c'est donc desactiver le plancher — et avec lui le refus qu'il
            venait de prononcer.

            ─── POURQUOI C'EST PLUS GRAVE QU'UN CLIGNOTEMENT ─────────────

            Un avertissement qui s'efface n'est pas seulement desagreable :
            il LAISSE PASSER. Deux secondes plus tard, le meme montant
            devient acceptable, et l'achat part sur une chaine ou le
            changeur perd de l'argent. Le garde-fou s'eteint tout seul, sans
            que personne n'ait rien decide.

            ─── LA REGLE DE LA MAISON, APPLIQUEE ICI ─────────────────────

            « Null veut dire qu'on n'a pas regarde, pas qu'il n'y a rien. »
            Une tentative qui echoue n'a pas regarde : elle ne doit donc
            rien dire. On garde ce qu'on savait.

            CE QU'ON PERD, et il faut le nommer : un frais devenu obsolete
            survit a un echec. Sur un gaz qui bouge, l'ecran peut annoncer
            la valeur d'il y a une minute. C'est sans commune mesure avec
            le fait de retomber a « aucune idee » — et le prochain appel qui
            aboutit corrige.
            ═══════════════════════════════════════════════════════════════
            */
            _state.update {
                if (it.monnaie != monnaie || it.sens != sensDemande) it
                else it.copy(
                    fraisGaz = frais?.attendu ?: it.fraisGaz,
                    prixFcfaGaz = px ?: it.prixFcfaGaz
                )
            }
        }
    }

    /** Solde detenu de cette monnaie, ou null si l'instantane ne le dit pas. */
    /*
    ═══════════════════════════════════════════════════════════════════════
    NULL VEUT DIRE « INCONNU », PAS « ZERO »
    ═══════════════════════════════════════════════════════════════════════

    C'etait `?.amountRaw?.takeIf { it > 0.0 }` : un solde de zero rendait
    null, exactement comme une monnaie absente de l'instantane.

    ET CA DESACTIVAIT LE GARDE-FOU QUI COMPTE. `confirmer()` refuse une
    vente dont le montant marque depasse le solde — mais seulement si le
    solde est CONNU :

        if (exactNombre != null && soldeConnu != null && exactNombre > soldeConnu)

    Avec un solde nul rendu comme inconnu, la condition ne se declenchait
    jamais. Quelqu'un qui ne detient rien pouvait aller jusqu'a l'ecran de
    paiement et se voir demander d'envoyer 6,47 USDT qu'il n'a pas — et
    l'ecran lui donnait une adresse, un montant, un compte a rebours, tout
    l'appareil d'une operation qui ne peut pas aboutir.

    Le garde-fou etait precisement la pour ce cas-la, et il etait
    desactive par le cas qu'il devait attraper.

    DESORMAIS : null UNIQUEMENT quand la monnaie n'est pas dans
    l'instantane — c'est-a-dire quand on ne sait vraiment pas. Un zero
    present est un zero.
    ═══════════════════════════════════════════════════════════════════════
    */
    /**
     * Le jeton natif qui paie les frais de cette monnaie, ou null si la
     * monnaie EST son propre jeton de gaz.
     *
     * Les memes correspondances que `reseauDe` cote ecran, et c'est voulu :
     * ce sont les trois chaines que le change traite. Une monnaie inconnue
     * rend null — on ne bloque pas sur ce qu'on ne sait pas nommer.
     */
    private fun jetonDeGaz(monnaie: String): String? = when (monnaie.uppercase()) {
        "USDT", "USDT-TRX" -> "TRX"
        "USDT-BNB" -> "BNB"
        "USDT-SOL" -> "SOL"
        "USDT-ETH" -> "ETH"
        else -> null
    }

    private fun soldeDe(symbole: String): Double? = try {
        val json = secureStorage.getPortfolioSnapshot()
        val snap = json?.let { gson.fromJson(it, SnapLiteChange::class.java) }
        snap?.tokens?.firstOrNull { it.symbol.equals(symbole, ignoreCase = true) }
            ?.amountRaw
    } catch (_: Exception) { null }

    /** (cours en dollars, cours en francs) depuis l'instantané du portefeuille. */
    private fun coursDe(symbole: String): Pair<Double, Double>? = try {
        val json = secureStorage.getPortfolioSnapshot()
        val snap = json?.let { gson.fromJson(it, SnapLiteChange::class.java) }
        snap?.tokens?.firstOrNull { it.symbol.equals(symbole, ignoreCase = true) }
            ?.takeIf { it.priceUsd > 0.0 && it.priceXof > 0.0 }
            ?.let { it.priceUsd to it.priceXof }
    } catch (_: Exception) { null }

    fun onSens(sens: SensChange) {
        /*
        ═══════════════════════════════════════════════════════════════════
        ON N'OUVRE PAS UN ECRAN SUR UN REFUS QU'ON POUVAIT EVITER
        ═══════════════════════════════════════════════════════════════════

        VU A L'USAGE. Le changeur a retire l'adresse BNB de ses reglages :
        l'USDT-BNB reste achetable, il n'est plus rachete. Or c'est la
        PREMIERE monnaie de sa liste, donc celle choisie par defaut — et
        l'ecran Vendre s'ouvrait sur un pave rouge « cette monnaie n'est
        pas rachetee », avant qu'on ait touche a quoi que ce soit.

        Un refus est une reponse a un geste. Posé avant le geste, ce n'est
        plus un refus, c'est un accueil — et il donne a croire que le
        service ne marche pas, alors que deux monnaies sur trois se vendent
        parfaitement.

        ─── ON BASCULE SUR LA PREMIERE VENDABLE ───────────────────────────

        Et seulement si celle qui est choisie ne l'est pas : quelqu'un qui
        avait deja selectionne sa monnaie ne doit pas la voir changer sous
        ses doigts.

        SI AUCUNE N'EST RACHETEE, ON NE TOUCHE A RIEN. Le message rouge
        reprend alors sa place, et il est juste : il n'y a rien a faire de
        cet ecran. C'est le seul cas ou il doit accueillir.

        ─── POURQUOI ICI ET PAS DANS LA LISTE DU RELAIS ───────────────────

        Reordonner `CHANGE_MONNAIES` reglerait le cas d'aujourd'hui en dix
        secondes, et laisserait le defaut entier : il reviendrait le jour
        ou une autre monnaie cesse d'etre rachetee. L'ecran doit savoir
        s'ouvrir correctement quelle que soit la liste.
        ═══════════════════════════════════════════════════════════════════
        */
        _state.update {
            val p = it.parametres
            val monnaie =
                if (sens == SensChange.VENTE && p != null && !p.rachetable(it.monnaie)) {
                    p.monnaies.firstOrNull { m -> p.rachetable(m) } ?: it.monnaie
                } else it.monnaie
            // La saisie change d'unité avec le sens : la garder tromperait.
            // Les frais tombent AUSSI au changement de sens : la
            // destination change de camp — a l'achat c'est nous qui
            // recevons, a la vente c'est le changeur — et `estimerFrais`
            // n'interroge pas le meme compte. Voir `onMonnaie`.
            it.copy(
                sens = sens, monnaie = monnaie, saisie = "", erreur = null,
                fraisGaz = null, prixFcfaGaz = null
            )
        }
        /*
        LE PRIX SUIT LA MONNAIE. Sans ce recalcul, un basculement qui change
        aussi la monnaie garderait le cours de la precedente — deux USDT de
        chaines differentes ont des cours tres proches, donc l'ecart ne se
        verrait pas, et c'est exactement ce qui le rend dangereux.
        */
        recalculer()
        preparerConsigne()
    }

    /**
     * Change la monnaie traitee.
     *
     * ═══════════════════════════════════════════════════════════════════
     * LA SAISIE NE S'EFFACE QUE SI SON UNITE CHANGE
     * ═══════════════════════════════════════════════════════════════════
     *
     * A LA VENTE, elle doit s'effacer : on y tape des unites de crypto, et
     * huit USDT ne sont pas huit bitcoins. Garder le chiffre reviendrait a
     * proposer une vente de huit bitcoins a quelqu'un qui en voulait huit
     * dollars — soit six cents mille fois trop.
     *
     * A L'ACHAT, non. On y tape des FRANCS, et cinq mille francs restent
     * cinq mille francs qu'on achete de l'USDT ou du bitcoin. Les effacer
     * obligeait a tout retaper pour comparer deux monnaies, ce qui est
     * exactement le geste que le selecteur existe pour permettre.
     *
     * Ca ne se voyait pas tant que la monnaie vivait DANS le champ de
     * saisie. Depuis que « tu donnes » et « tu recois » sont deux cartes,
     * le selecteur de l'achat est sur l'autre carte que le montant — et
     * voir disparaitre un chiffre en touchant une carte voisine n'a plus
     * aucun sens.
     * ═══════════════════════════════════════════════════════════════════
     */
    fun onMonnaie(monnaie: String) {
        _state.update {
            it.copy(
                monnaie = monnaie,
                saisie = if (it.sens == SensChange.VENTE) "" else it.saisie,
                erreur = null,
                /*
                ═══════════════════════════════════════════════════════════
                LES FRAIS D'UNE CHAINE NE VALENT RIEN POUR UNE AUTRE
                ═══════════════════════════════════════════════════════════

                Ils ne l'ont jamais valu, et ils survivaient pourtant au
                changement de monnaie — le temps que la nouvelle estimation
                revienne, l'ecran raisonnait sur ceux de la precedente.
                Entre Ethereum et Solana, c'est un facteur cent.

                ET DEPUIS QU'UNE ESTIMATION RATEE NE LES EFFACE PLUS, ce
                serait pire : sans cette remise a zero, un echec juste apres
                un changement de monnaie figerait les frais de l'ancienne
                chaine pour de bon.

                Les deux regles se tiennent et ne marchent qu'ensemble : on
                garde ce qu'on sait de CETTE monnaie, on ne garde rien d'une
                autre.
                ═══════════════════════════════════════════════════════════
                */
                fraisGaz = null,
                prixFcfaGaz = null
            )
        }
        recalculer()
        preparerConsigne()
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    CE QUI EST TAPÉ PASSE PAR UN FILTRE
    ═══════════════════════════════════════════════════════════════════════

    C'était `it.copy(saisie = valeur)`, sans rien regarder. Un pavé
    numérique construit dans l'application tenait alors les règles : il
    n'autorisait que les frappes valides.

    LE PAVÉ A ÉTÉ RETIRÉ, ET LES RÈGLES NE DOIVENT PAS PARTIR AVEC LUI.
    Le clavier décimal d'Android accepte le point, plusieurs séparateurs,
    et autant de décimales qu'on veut — y compris plus que le jeton n'en
    possède. Sans filtre, l'écran réaffiche « 8,19672131 USDT » : deux
    chiffres qui n'existent pas sur un jeton à six décimales, donc une
    somme que personne ne peut envoyer. Ce défaut a déjà existé ici.

    ─── LE NOMBRE DE DÉCIMALES DÉPEND DE CE QU'ON TAPE ─────────────────

    Zéro pour les francs, qui n'ont pas de centimes. Celui de la monnaie
    pour une vente — six sur l'USDT, huit sur le bitcoin. C'est le sens de
    l'opération qui le dit, donc il se calcule ici et nulle part ailleurs.
    ═══════════════════════════════════════════════════════════════════════
    */
    fun onSaisie(valeur: String) {
        _state.update { etat ->
            /*
            ═══════════════════════════════════════════════════════════════
            AUCUNE DECIMALE, DANS LES DEUX SENS
            ═══════════════════════════════════════════════════════════════

            A L'ACHAT, parce que le franc CFA n'a pas de centimes. C'etait
            deja le cas.

            A LA VENTE, parce que LE MARQUAGE LES JETTE. Le relais calcule
            floor(montant tape) plus un marquage : taper 2,432 fait envoyer
            2,708, et non 2,432 plus quelque chose. Les decimales ne sont
            pas arrondies, elles sont remplacees.

            Un champ qui accepte 2,432 pour en faire 2,708 demande une
            explication a chaque fois — et on l'a vu sur capture, trois
            fois, sans que personne comprenne. N'acceptant que des entiers,
            le marquage se lit enfin pour ce qu'il est : une fraction
            ajoutee a un nombre rond.

            CE QU'ON PERD. Vendre 2,5 USDT devient impossible ; on vend 2.
            Sur les montants echanges ici — le minimum tourne autour d'une
            unite — c'est une perte reelle mais faible, et elle achete la
            seule chose qui comptait : que le chiffre affiche ensuite ne
            surprenne personne.
            ═══════════════════════════════════════════════════════════════
            */
            etat.copy(saisie = SaisieMontant.filtrer(valeur, 0), erreur = null)
        }
        preparerConsigne()
    }

    /**
     * Remplit le champ d'un coup, depuis une pastille de montant.
     *
     * TROIS MONTANTS COURANTS PLUTOT QU'UN CLAVIER. « 5 000 » se tape en
     * quatre frappes sur un telephone qu'on tient d'une main, dans la rue.
     * Les pastilles suppriment ces frappes pour les montants que les gens
     * echangent reellement — et elles rappellent au passage l'ordre de
     * grandeur attendu a celui qui ouvre l'ecran pour la premiere fois.
     */
    fun onMontantRapide(valeur: Double) {
        _state.update {
        it.copy(saisie = montantTexte(valeur), erreur = null)
        }
        preparerConsigne()
    }

    /**
     * Met tout le solde dans le champ, pour une vente.
     *
     * ON NE RETIRE RIEN POUR LES FRAIS, contrairement au bouton MAX d'un
     * envoi ordinaire. Les frais de reseau se paient en TRX ou en BNB,
     * pas dans le jeton vendu : vendre tout son USDT est possible, a
     * condition d'avoir de quoi payer le gaz — ce que l'ecran d'envoi
     * verifiera a son tour.
     */
    /*
    ═══════════════════════════════════════════════════════════════════════
    « TOUT » NE MET PAS TOUT, ET IL NE PEUT PAS
    ═══════════════════════════════════════════════════════════════════════

    Il mettait le solde entier. Ça ne pouvait pas aboutir.

    Le relais derive le montant a envoyer ainsi :

        marque  = 1 a 999
        a_envoyer = floor(montant tape) + marque / 1000

    Avec un solde de 3, taper 3 demande d'envoyer entre 3,001 et 3,999 —
    toujours plus que ce qu'on detient. `confirmer()` le voyait et le
    disait, mais apres l'aller-retour, et apres avoir laisse croire que le
    bouton menait quelque part.

    Pour un solde ENTIER, « tout » echouait a tous les coups. Pour un
    solde decimal — 3,5 — environ une fois sur deux, selon le marquage
    tire. Un bouton qui echoue au hasard est pire qu'un bouton absent :
    on l'essaie deux fois avant de renoncer.

    ─── LES DECIMALES QU'ON TAPE SONT JETEES ────────────────────────────

    C'est la cle, et elle n'est pas evidente : le marquage repart de la
    PARTIE ENTIERE. Taper 2,9 ou 2,0 donne exactement le meme montant a
    envoyer. Proposer des parts — 25 %, 50 % — n'aurait donc aucun sens
    ici : trois pastilles sur quatre tomberaient sur la meme valeur reelle.

    ─── LE PLUS GRAND MONTANT QUI PASSE TOUJOURS ────────────────────────

    Il faut floor(tape) + 0,999 <= solde, donc floor(tape) <= solde − 0,999.
    Le plus grand entier qui convienne est floor(solde − 0,999), et il
    passe quel que soit le marquage tire.

    Sur 3 il rend 2 ; sur 3,999 il rend 3 — la ou « une unite de moins »
    aurait rendu 2 et perdu une unite vendable pour rien.
    ═══════════════════════════════════════════════════════════════════════
    */
    fun onToutVendre() {
        _state.update { etat ->
        val solde = etat.solde ?: return@update etat
        val vendable = etat.plusGrandMontantVendable(solde)
        if (vendable <= 0.0) return@update etat
        etat.copy(saisie = montantTexte(vendable), erreur = null)
        }
        preparerConsigne()
    }
    /*
    ═══════════════════════════════════════════════════════════════════════
    SUR UN ACHAT, CES DEUX CHAMPS SONT LE CRITÈRE DE RECHERCHE
    ═══════════════════════════════════════════════════════════════════════

    La référence d'abord : le client la recopie depuis son SMS, l'opérateur
    l'a écrite dans celui du changeur, et les deux doivent coïncider. À
    défaut, le montant et le numéro — c'est le chemin de ceux qui n'ont
    rien recopié, c'est-à-dire la plupart.

    Les modifier relance donc la vérification. Sans ça, quelqu'un qui
    corrige une référence fausse resterait devant le ❌ qu'il vient de
    corriger, et conclurait que la correction n'a servi à rien.
    ═══════════════════════════════════════════════════════════════════════
    */
    fun onReferencePaiement(v: String) {
        _state.update { it.copy(referencePaiement = v) }
        // SAUVE A CHAQUE FRAPPE, et non a la fin de la saisie : la frappe
        // n'a pas de fin reperable, et c'est juste apres le dernier
        // caractere qu'on part dans Orange Money.
        sauverTrace()
        relancerVerificationAchat()
    }

    fun onTelephoneConfirmation(v: String) {
        _state.update { it.copy(telephoneConfirmation = v) }
        val etat = _state.value
        if (etat.sens == SensChange.VENTE && etat.telephonePret) {
            secureStorage.saveNumeroChange(etat.telephone)
        }
    }

    fun onTelephone(v: String) {
        _state.update { it.copy(telephone = v) }
        /*
        ═══════════════════════════════════════════════════════════════════
        ON NE RETIENT QUE LE NUMERO D'UNE VENTE
        ═══════════════════════════════════════════════════════════════════

        Le champ est partage par les deux sens, et il n'y veut pas dire la
        meme chose.

        A LA VENTE, c'est celui qui doit ETRE PAYE : une preference, qui
        ne change pas d'une operation a l'autre. La retenir a du sens.

        A L'ACHAT, c'est celui qui A PAYE : une declaration sur un fait
        passe. Elle appartient a cette operation-la et a aucune autre.

        LES CONFONDRE COUTE L'ARGENT DE QUELQU'UN. Le code anticipe
        explicitement qu'on paie depuis le telephone d'un proche — le
        message au changeur porte « ⚠️ Ce numero n'est PAS celui declare ».
        Retenir ce numero-la ferait pre-remplir la vente suivante avec
        celui du proche, et les francs partiraient chez lui.

        RETENU DES QU'IL EST COMPLET, et seulement alors. Garder une
        saisie en cours — « 70 12 » — le pre-remplirait a moitie la fois
        suivante, ce qui est pire que vide : on corrige un debut de numero
        au lieu d'en taper un.
        */
        val etat = _state.value
        /*
        PRET, ET NON VALIDE. Le garder des huit chiffres rendrait la
        confirmation inutile : la saisie fautive serait memorisee, et la
        vente suivante la pre-remplirait sans plus rien demander.
        */
        if (etat.sens == SensChange.VENTE && etat.telephonePret) {
            secureStorage.saveNumeroChange(v)
        }
        sauverTrace()
        relancerVerificationAchat()
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    ON ATTEND LA FIN DE LA FRAPPE
    ═══════════════════════════════════════════════════════════════════════

    « MP251008123456 » fait quatorze caractères. Relancer à chaque frappe
    enverrait quatorze requêtes pour une seule référence, dont treize sur
    des références incomplètes qui répondraient toutes « absent » — et
    c'est ce dernier point qui compte : l'écran clignoterait en rouge
    pendant qu'on écrit, sur un champ correctement rempli.

    Une seconde et deux dixièmes après la dernière touche, on cherche.
    ═══════════════════════════════════════════════════════════════════════
    */
    private fun relancerVerificationAchat() {
        val s = _state.value
        if (s.sens != SensChange.ACHAT || s.etape != EtapeChange.PAIEMENT) return

        /*
        RIEN À CHERCHER : on efface le verdict précédent plutôt que de le
        laisser à l'écran. Un ❌ qui survit à l'effacement du champ qui
        l'a causé accuse un formulaire vide.
        */
        if (s.referencePaiementUtile.isBlank() && !s.telephoneValide) {
            arreterVerification()
            _state.update {
                it.copy(
                    verification = null,
                    rechercheEnCours = false,
                    essais = 0,
                    // On ne cherche plus rien : l'horloge de la grace
                    // n'a plus d'objet. Voir [ChangeState.rechercheDepuis].
                    rechercheDepuis = 0L,
                )
            }
            return
        }

        /*
        L'HORLOGE DE LA GRACE REPART ICI, a chaque modification du numero.

        C'est le seul instant ou l'on sait que l'utilisateur vient de
        declarer son paiement — et c'est de LA que le SMS de l'operateur
        a besoin de quelques dizaines de secondes pour remonter. Voir
        [ChangeState.rechercheDepuis] pour le deroule complet.
        */
        _state.update {
            it.copy(
                verification = null,
                essais = 0,
                rechercheDepuis = System.currentTimeMillis(),
            )
        }
        demarrerVerification(ATTENTE_FRAPPE)
    }

    /**
     * Passe à l'étape du paiement, en FIGEANT le prix.
     *
     * ═══════════════════════════════════════════════════════════════════
     * CE QUI EST AFFICHÉ EST CE QUI ENGAGE
     * ═══════════════════════════════════════════════════════════════════
     *
     * La marge est réglable à distance — c'est tout l'intérêt. Elle peut
     * donc changer entre le moment où l'utilisateur lit un montant et celui
     * où il paie.
     *
     * À partir d'ici, plus rien ne recalcule. Le prix, le montant et la
     * référence sont ceux qui partiront sur Telegram, même si le réglage
     * bouge dans la seconde qui suit.
     *
     * C'est le même garde-fou que sur l'échange sur place : « le chiffre
     * signé est celui qu'on a montré ». Ici, le chiffre affiché est celui
     * qui engage.
     * ═══════════════════════════════════════════════════════════════════
     */
    /*
    ═══════════════════════════════════════════════════════════════════════
    ON DEMANDE LA CONSIGNE PENDANT QU'IL REGARDE, PAS QUAND IL APPUIE
    ═══════════════════════════════════════════════════════════════════════

    Mesure a l'usage : sur une vente, « Continuer » prenait trois a cinq
    secondes avant de changer d'ecran. Le bouton tournait, donc l'ecran
    ne paraissait pas casse — mais c'est trois a cinq secondes passees a
    attendre, a chaque vente, sur un reseau mobile.

    Ce que cet aller-retour rapporte ne peut pas etre supprime : le
    montant marque vient d'un secret du serveur, et il faut le connaitre
    AVANT que quelqu'un parte envoyer sa crypto.

    Mais il n'a pas a etre demande au dernier moment. Il ne depend que de
    la reference et de la partie entiere du montant, toutes deux connues
    des que la frappe s'arrete. On le demande donc la, pendant que
    l'utilisateur relit ses chiffres — et au moment ou il appuie, la
    reponse est deja posee.

    ─── CE QU'ON NE PREPARE PAS ────────────────────────────────────────

    Rien n'est engage : aucune demande ne part chez le changeur, aucun
    fonds ne bouge, et le solde n'est verifie qu'a la confirmation. Une
    preparation abandonnee ne laisse qu'une reference nee pour rien.

    ─── ON NE PREPARE QUE CE QUI PEUT ABOUTIR ──────────────────────────

    Seulement une VENTE, seulement a l'etape du calcul, et seulement
    quand rien ne bloque. Preparer sur un montant hors bornes ou sans
    cours ferait naitre des references pour des ventes impossibles.
    ═══════════════════════════════════════════════════════════════════════
    */
    private var preparationJob: kotlinx.coroutines.Job? = null

    private fun preparerConsigne() {
        preparationJob?.cancel()
        val depart = _state.value
        if (depart.sens != SensChange.VENTE || depart.etape != EtapeChange.CALCUL) return
        if (depart.blocage() != null) return
        val socle = depart.socleVente ?: return

        // Deja prete pour ce socle et cette monnaie : rien a redemander.
        val prete = depart.consignePrete
        if (prete != null && prete.monnaie == depart.monnaie && prete.socle == socle &&
            System.currentTimeMillis() - prete.quand < VALIDITE_PREPARATION
        ) return

        preparationJob = viewModelScope.launch {
            kotlinx.coroutines.delay(ATTENTE_PREPARATION)
            // L'etat a pu bouger pendant l'attente : on ne prepare que ce
            // qui est encore a l'ecran.
            val avant = _state.value
            if (avant.sens != SensChange.VENTE || avant.etape != EtapeChange.CALCUL) return@launch
            if (avant.blocage() != null || avant.socleVente != socle) return@launch
            if (avant.monnaie != depart.monnaie) return@launch

            val reference = OrdreChange.nouvelleReference()
            val exact = withContext(Dispatchers.IO) {
                service.consigne(avant.monnaie, avant.saisie, reference)
            } ?: return@launch

            /*
            ON NE POSE QUE SI RIEN N'A BOUGE. Entre la requete et sa
            reponse, l'utilisateur a pu changer de montant ou de monnaie.
            Poser quand meme donnerait une consigne qui ne decrit plus ce
            qu'il voit — et `confirmer` l'ecarterait, donc l'attente
            reviendrait sans qu'on sache pourquoi.
            */
            _state.update {
                if (it.sens != SensChange.VENTE || it.etape != EtapeChange.CALCUL ||
                    it.monnaie != avant.monnaie || it.socleVente != socle
                ) it
                else it.copy(
                    consignePrete = ConsignePreparee(
                        reference = reference,
                        monnaie = avant.monnaie,
                        socle = socle,
                        exact = exact,
                        quand = System.currentTimeMillis()
                    )
                )
            }
        }
    }

    fun confirmer() {
        val s = _state.value
        if (s.blocage() != null) return
        val prix = s.prix ?: return
        if (s.envoiEnCours) return
        val reference = OrdreChange.nouvelleReference()

        /*
        ═══════════════════════════════════════════════════════════════════
        ON DEMANDE LA CONSIGNE AVANT D'ENVOYER QUELQU'UN TRANSFERER
        ═══════════════════════════════════════════════════════════════════

        Sur une vente, le relais impose un montant EXACT, derive de cette
        reference par un secret que lui seul detient : 2,004731 plutot que
        2. C'est ce qui empeche quelqu'un de surveiller l'adresse publique
        du changeur, de voir arriver un versement, et de deposer une
        demande pour le reclamer.

        Il faut donc le connaitre AVANT. Avancer d'abord et corriger le
        chiffre ensuite serait pire que tout : l'utilisateur aurait le
        temps de lire « 2 », de partir envoyer 2, et son versement ne
        serait jamais reconnu — irreversiblement.

        ─── UN ECHEC ARRETE L'OPERATION ─────────────────────────────────

        Si le relais ne repond pas, on NE PASSE PAS a l'etape de paiement.
        L'alternative serait de laisser partir avec un montant rond que le
        relais ne reconnaitra pas. Mieux vaut un ecran qui refuse d'avancer
        qu'un envoi irreversible vers un chiffre faux.
        ═══════════════════════════════════════════════════════════════════
        */
        if (s.sens != SensChange.VENTE) {
            poserEtapePaiement(s, prix, reference, s.saisie)
            return
        }

        /*
        ═══════════════════════════════════════════════════════════════════
        LA CONSIGNE EST PEUT-ETRE DEJA LA
        ═══════════════════════════════════════════════════════════════════

        `preparerConsigne` l'a demandee une seconde apres la fin de la
        frappe, pendant que l'utilisateur relisait son ecran. Quand elle
        correspond encore — meme monnaie, meme partie entiere, moins de
        deux minutes — l'ecran change immediatement.

        ON REPREND SA REFERENCE, et c'est obligatoire : le montant marque
        derive d'ELLE. Confirmer avec une reference neuve rendrait le
        chiffre prepare faux, et l'utilisateur enverrait un montant que le
        relais ne rattacherait a rien.

        Elle est consommee au passage. Deux demandes qui partageraient une
        reference seraient refusees par le dedoublonnage du relais, et la
        seconde le serait sans qu'on comprenne pourquoi.
        ═══════════════════════════════════════════════════════════════════
        */
        val prete = s.consignePrete?.takeIf {
            it.monnaie == s.monnaie &&
                it.socle == s.socleVente &&
                System.currentTimeMillis() - it.quand < VALIDITE_PREPARATION
        }
        if (prete != null) {
            _state.update { it.copy(consignePrete = null, erreur = null) }
            if (soldeSuffitApresMarquage(prete.exact, s)) {
                poserEtapePaiement(_state.value, prix, prete.reference, prete.exact)
                demarrerVerification()
            }
            return
        }

        _state.update { it.copy(envoiEnCours = true, erreur = null) }
        viewModelScope.launch {
            val exact = withContext(Dispatchers.IO) {
                service.consigne(s.monnaie, s.saisie, reference)
            }
            if (exact == null) {
                _state.update {
                    it.copy(
                        envoiEnCours = false,
                        erreur = "Le relais n'a pas pu fixer le montant exact à envoyer. " +
                            "Vérifiez votre connexion et réessayez — n'envoyez rien avant."
                    )
                }
                return@launch
            }
            // Le meme controle que sur la voie rapide, ecrit une fois.
            if (!soldeSuffitApresMarquage(exact, s)) {
                _state.update { it.copy(envoiEnCours = false) }
                return@launch
            }

            /*
            LA SAISIE DEVIENT LE MONTANT EXACT, et tout le reste suit.

            montantFcfa et montantCrypto se calculent depuis `saisie` : en
            la remplacant, l'utilisateur recoit des francs pour ce qu'il
            envoie REELLEMENT, y compris la fraction du marquage. Corriger
            l'un sans l'autre lui ferait cadeau de cette fraction.
            */
            _state.update { it.copy(envoiEnCours = false) }
            poserEtapePaiement(_state.value, prix, reference, exact)
            demarrerVerification()
        }
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    LE MONTANT MARQUE PEUT DEPASSER LE SOLDE
    ═══════════════════════════════════════════════════════════════════════

    Le marquage s'AJOUTE : il occupe les trois decimales au-dessus de la
    partie entiere, donc le montant a envoyer est toujours superieur a
    celui qui a ete tape, d'au plus 0,999.

    Quelqu'un qui detient 17,4 USDT et tape 17 se verrait demander 17,472
    — qu'il ne peut pas envoyer. Et il ne l'apprendrait qu'au moment de
    l'envoi, apres avoir quitte cette application, sur un ecran qui ne
    sait rien de cette demande.

    C'est ICI qu'il faut le dire, parce que c'est ici qu'on connait le
    solde : le relais, lui, ne le connait pas.

    ─── ON PROPOSE LE MONTANT QUI MARCHE ────────────────────────────────

    Un refus sec laisserait chercher combien retirer. Le message donne le
    chiffre, et c'est exactement celui qu'ecrit le bouton « Tout » : une
    seule definition, `plusGrandMontantVendable`, sinon l'ecran proposerait
    un montant que son propre bouton refuse d'inscrire.

    ─── POURQUOI C'EST UNE FONCTION ─────────────────────────────────────

    Depuis que la consigne peut arriver d'avance, deux chemins menent ici
    — celui qui attend le reseau et celui qui trouve la reponse deja
    prete. Le controle ecrit deux fois aurait fini par ne valoir que sur
    un seul, et ce serait le rapide, donc le plus frequent, qui l'aurait
    perdu.
    ═══════════════════════════════════════════════════════════════════════
    */
    private fun soldeSuffitApresMarquage(exact: String, s: ChangeState): Boolean {
        val exactNombre = exact.replace(',', '.').toDoubleOrNull() ?: return true
        val soldeConnu = _state.value.solde ?: return true
        if (exactNombre <= soldeConnu) return true

        val propose = _state.value.plusGrandMontantVendable(soldeConnu).toInt()
        _state.update {
            it.copy(
                erreur = if (propose >= 1) {
                    "Avec sa marque, le montant à envoyer serait de " +
                        "$exact ${s.monnaie}, or vous n'en détenez que " +
                        "${decimal(soldeConnu, s.monnaie)}. Réessayez avec " +
                        "$propose ou moins."
                } else {
                    "Avec sa marque, le montant à envoyer serait de " +
                        "$exact ${s.monnaie}, or vous n'en détenez que " +
                        "${decimal(soldeConnu, s.monnaie)}. Ce solde ne " +
                        "suffit pas pour une vente."
                }
            )
        }
        return false
    }

    /** Fige le prix, ecrit la trace, et passe a l'etape de paiement. */
    private fun poserEtapePaiement(
        s: ChangeState,
        prix: PrixFcfa,
        reference: String,
        saisie: String
    ) {
        /*
        UN SEUL INSTANT POUR LES DEUX. `System.currentTimeMillis()` etait
        appele deux fois, une fois pour la trace et une fois pour l'etat :
        le compte a rebours de l'ecran et celui que la reprise restaure ne
        partaient donc pas du meme point. L'ecart est de quelques
        millisecondes, et c'est sans consequence — mais deux horodatages
        pour un seul evenement est le genre d'ecart qui grandit.
        */
        val maintenant = System.currentTimeMillis()
        /*
        LA REFERENCE DE PAIEMENT NE SE REPORTE PAS D'UNE OPERATION A
        L'AUTRE, mais le numero, si.

        La reference est celle que l'operateur a ecrite dans UN SMS, pour
        UN encaissement. La garder ferait chercher le paiement precedent
        avec le montant du nouveau : le relais repondrait « absent », et
        l'utilisateur lirait un refus sur un paiement qu'il n'a pas encore
        fait.

        Le numero, lui, est le sien. Le reclamer a chaque operation serait
        huit chiffres a retaper pour rien.
        */
        val neuf = s.copy(referencePaiement = "")

        // ECRITE AVANT, jamais apres : le moment dangereux est precisement
        // celui ou l'utilisateur quitte l'application pour aller payer.
        secureStorage.saveChangeEnCours(
            gson.toJson(traceDe(neuf, reference, prix, saisie, maintenant))
        )
        _state.update {
            it.copy(
                etape = EtapeChange.PAIEMENT,
                reference = reference,
                saisie = saisie,
                confirmeA = maintenant,
                referencePaiement = "",
                /*
                ═══════════════════════════════════════════════════════
                LE NUMERO NE SE PRE-REMPLIT PLUS
                ═══════════════════════════════════════════════════════

                Il reprenait celui de la derniere vente. L'intention etait
                d'epargner huit chiffres a quelqu'un qui vend chaque
                semaine au meme numero — et elle se retourne contre lui.

                Parce que ce champ a un champ de CONFIRMATION en dessous,
                et que la confirmation ne vaut que si elle confirme une
                saisie. Pre-remplir le premier revient a faire recopier un
                chiffre qu'on n'a pas choisi : on relit ce que l'ecran
                propose au lieu de verifier ce qu'on a tape, et c'est
                exactement le controle qu'on croyait avoir.

                Pire, le numero memorise peut etre celui d'il y a un mois,
                d'une autre puce, ou d'un depannage pour un tiers. Il
                s'affiche alors comme une evidence, et il faut le remarquer
                pour le corriger.

                Huit chiffres tapes deux fois coutent vingt secondes. Un
                paiement envoye au mauvais numero ne revient pas.

                `telephoneMemorise` reste dans l'etat : c'est lui qui
                servait a cet affichage, et plus rien ne le lit — mais il
                reste la memoire du numero, que l'ecran d'envoi utilise
                encore pour son propre champ.
                ═══════════════════════════════════════════════════════
                */
                telephone = s.telephone,
                // Une nouvelle operation ne garde rien de la precedente :
                // ni son verdict, ni son hash, ni la permission de passer
                // outre. Reconduire « forcer » ferait sauter le garde-fou
                // sans que personne ne le redemande.
                verification = null,
                essais = 0,
                txidSaisi = "",
                forcer = false
            )
        }
    }

    /**
     * Pose un message d'erreur sous le bouton, depuis l'ecran.
     *
     * UN ECRAN QUI N'ARRIVE PAS A OUVRIR LE SUIVANT DOIT LE DIRE. Sans
     * ca, une navigation qui echoue laisse l'application se fermer, et il
     * ne reste rien a lire — ni a l'utilisateur, ni a qui cherche la
     * cause.
     */
    fun signalerErreur(texte: String) {
        _state.update { it.copy(erreur = texte) }
    }

    fun retourAuCalcul() {
        secureStorage.saveChangeEnCours(null)
        arreterVerification()
        _state.update {
            it.copy(
                etape = EtapeChange.CALCUL,
                /*
                ═══════════════════════════════════════════════════════
                ON REND LE MONTANT TAPE, PAS LE MONTANT MARQUE
                ═══════════════════════════════════════════════════════

                `saisie` a ete REMPLACEE a la confirmation par le montant
                exact — « 2,004731 » — pour que les francs annonces
                correspondent a ce qui part vraiment.

                En revenant au calcul, ce chiffre se retrouvait dans un
                champ qui n'accepte que des entiers a la vente. Il
                fonctionne — le marquage repart de la partie entiere, donc
                un nouveau Continuer redonne le bon resultat — mais il
                s'affiche comme une saisie impossible, sur l'ecran meme ou
                l'on vient corriger quelque chose.

                On rend donc le nombre que la personne avait tape. C'est
                ce qu'elle reconnait, et c'est ce qu'elle va retaper si on
                ne le lui rend pas.

                A L'ACHAT, RIEN A FAIRE : la saisie y est en francs et
                n'est jamais marquee.
                ═══════════════════════════════════════════════════════
                */
                saisie = if (it.sens == SensChange.VENTE) {
                    it.socleVente?.toString() ?: it.saisie
                } else it.saisie,
                reference = "",
                erreur = null,
                verification = null,
                rechercheEnCours = false,
                essais = 0,
                forcer = false
            )
        }
    }

    /*
    ═══════════════════════════════════════════════════════════════════════
    LA RECHERCHE DU VERSEMENT SUR LA CHAINE
    ═══════════════════════════════════════════════════════════════════════

    L'utilisateur vient d'envoyer de la crypto a une adresse. C'est
    irreversible, et il attend sans rien savoir. Cette boucle demande au
    relais, toutes les quinze secondes, s'il voit le versement.

    ─── QUINZE SECONDES, ET DIX MINUTES EN TOUT ─────────────────────────

    Un bloc Tron sort toutes les trois secondes, un bloc BNB Chain toutes
    les trois aussi, un bloc Bitcoin toutes les dix minutes. Quinze
    secondes ne manquent donc rien, et c'est assez lent pour ne pas
    maltraiter TronGrid depuis des centaines de telephones.

    Dix minutes d'insistance, puis on s'arrete. Au-dela, ce n'est plus un
    retard de reseau : soit le retrait est en file chez une plateforme
    d'echange — ca peut prendre une heure, et aucun sondage n'y changera
    rien — soit rien n'a ete envoye. Dans les deux cas, continuer a
    interroger ne ferait que vider la batterie en affichant la meme chose.

    ─── ON NE RECOMMENCE PAS CE QUI EST FINI ────────────────────────────

    La boucle s'arrete des que c'est CONFIRME : le verdict ne changera
    plus. Elle s'arrete aussi sur INDISPONIBLE et DEJA_SERVI, qui ne
    deviendront pas verts en insistant. Seul ABSENT merite d'etre
    reessaye — c'est le cas du versement qui n'est pas encore arrive.
    ═══════════════════════════════════════════════════════════════════════
    */
    private var rechercheJob: kotlinx.coroutines.Job? = null

    /*
    ═══════════════════════════════════════════════════════════════════════
    UN NUMÉRO DE TOUR, POUR QUE L'ANCIENNE BOUCLE N'ÉTEIGNE PAS LA NOUVELLE
    ═══════════════════════════════════════════════════════════════════════

    `cancel()` ne tue pas sur place : la coroutine reprend plus tard pour
    exécuter son `finally`. Depuis que la frappe relance la recherche, deux
    boucles se succèdent en quelques millisecondes — et le `finally` de
    l'ancienne arrivait APRÈS que la nouvelle ait allumé l'indicateur, donc
    l'éteignait aussitôt.

    L'écran serait resté sans indicateur devant une recherche en cours, ce
    qui est exactement le défaut que ce `finally` existe pour éviter, à
    l'envers.

    Chaque boucle garde son numéro et ne touche l'état que si elle est
    encore la dernière.
    ═══════════════════════════════════════════════════════════════════════
    */
    private var tourRecherche = 0

    private fun arreterVerification() {
        rechercheJob?.cancel()
        rechercheJob = null
    }

    fun demarrerVerification(attente: Long = 0L) {
        arreterVerification()
        val mien = ++tourRecherche
        rechercheJob = viewModelScope.launch {
            try {
                if (attente > 0L) {
                    /*
                    L'INDICATEUR S'ALLUME AVANT L'ATTENTE, pas après. Il
                    dit « on va chercher », ce qui est vrai, et il ferme
                    la seconde où le bouton principal serait passé pour
                    allumé faute de verdict.
                    */
                    _state.update { it.copy(rechercheEnCours = true) }
                    kotlinx.coroutines.delay(attente)
                }
                boucleVerification()
            } finally {
                /*
                L'INDICATEUR S'ETEINT MEME SI LA BOUCLE EST ANNULEE.

                Sans ce `finally`, une annulation en plein sondage —
                l'utilisateur revient au calcul, ou transmet — laissait
                `rechercheEnCours` a vrai pour toujours. L'ecran gardait un
                indicateur qui tourne devant une boucle morte, et un ecran
                qui tourne sans fin se lit comme un ecran bloque.

                `update` n'est pas une fonction suspendue : elle marche dans
                un contexte deja annule, ce qui est exactement le cas ici.

                MAIS SEULEMENT SI PERSONNE N'A PRIS LA RELEVE — voir le
                numero de tour ci-dessus. Et on ne sort PAS d'ici par
                `return` : un `return` depuis un `finally` avalerait
                l'annulation, et la coroutine passerait pour terminee
                normalement.
                */
                if (tourRecherche == mien) {
                    _state.update { it.copy(rechercheEnCours = false) }
                }
            }
        }
    }

    private suspend fun boucleVerification() {
        repeat(ESSAIS_MAX) { tour ->
            val s = _state.value
            /*
            ON RELIT L'ETAT A CHAQUE TOUR, et pas une seule fois au
            depart. Entre deux sondages, l'utilisateur a pu coller un
            hash, revenir au calcul, ou changer de monnaie. Travailler
            sur une copie figee interrogerait la chaine pour une
            operation qui n'existe plus.
            */
            if (s.etape != EtapeChange.PAIEMENT) return

            /*
            ═══════════════════════════════════════════════════════════════
            DEUX SENS, DEUX RÉSEAUX, UNE SEULE BOUCLE
            ═══════════════════════════════════════════════════════════════

            Une vente se lit sur une chaîne publique. Un achat se lit dans
            le SMS que l'opérateur a envoyé au changeur, et que son robot a
            transmis au relais.

            Mais la CADENCE est la même, les verdicts sont les mêmes, et
            les conditions d'arrêt sont les mêmes. Écrire une seconde
            boucle pour l'achat aurait doublé tout ça — y compris le
            `finally` qui éteint l'indicateur, la relecture de l'état à
            chaque tour, et la règle « on n'insiste pas sur un verdict
            définitif ». C'est exactement là qu'on finit par corriger un
            sens en oubliant l'autre.
            ═══════════════════════════════════════════════════════════════
            */
            val achat = s.sens == SensChange.ACHAT

            /*
            SUR UN ACHAT, SANS CRITÈRE IL N'Y A RIEN À CHERCHER.

            Ni référence recopiée ni numéro complet : le relais ne saurait
            pas quel encaissement rapprocher, et répondrait « absent » sur
            un paiement parfaitement réel. Mieux vaut ne pas demander que
            de collecter un faux non.
            */
            if (achat && s.referencePaiementUtile.isBlank() && !s.telephoneValide) return

            // Des FRANCS pour un achat — c'est ce que dit le SMS de
            // l'opérateur. De la crypto pour une vente.
            val montant = (if (achat) s.montantFcfa else s.montantCrypto) ?: return

            _state.update { it.copy(rechercheEnCours = true, essais = tour + 1) }
            val v = withContext(Dispatchers.IO) {
                if (achat) {
                    service.verifierAchat(
                        montantCanonique(montant),
                        s.telephone,
                        s.referencePaiementUtile
                    )
                } else {
                    service.verifier(
                        s.monnaie,
                        /*
                        ═══════════════════════════════════════════════════════
                        UN POINT SUR LE RESEAU, UNE VIRGULE A L'ECRAN
                        ═══════════════════════════════════════════════════════

                        C'etait `montantTexte`, et ca a casse la verification
                        de TOUTES les ventes — « montant illisible », sur un
                        vrai ecran de paiement, pendant un vrai essai.

                        En ecrivant le pave numerique, j'ai fait rendre une
                        VIRGULE a `montantTexte` pour que la saisie affichee
                        soit francaise. Mais la meme fonction bâtissait le
                        parametre envoye au relais, qui le lit avec `Number()`
                        — et `Number("6,894")` vaut NaN.

                        Une fonction qui sert a la fois l'oeil et le reseau
                        finit toujours par trahir l'un des deux. Les deux usages
                        sont separes : virgule pour l'ecran, point pour le fil.
                        ═══════════════════════════════════════════════════════
                        */
                        montantCanonique(montant),
                        s.txidSaisi.trim(),
                        // Sans elle, le relais ne saurait pas quel montant
                        // marqué chercher — et répondrait « absent » sur une
                        // vente parfaitement valide.
                        s.reference
                    )
                }
            }
            _state.update { it.copy(verification = v, rechercheEnCours = false) }

            /*
            ═══════════════════════════════════════════════════════════════
            LA VENTE PARTIE DE VAULTEX SE DEPOSE TOUTE SEULE, ICI
            ═══════════════════════════════════════════════════════════════

            C'est le seul endroit du fichier ou l'on tient un verdict frais
            sur un versement dont on sait qu'il a ete diffuse. Le depot
            devait donc se brancher la, et pas a l'ouverture de l'ecran.

            TROIS SORTIES, ET AUCUNE NE LAISSE TOMBER LA DEMANDE :

            — vert : la chaine confirme, le message portera un ✅ et la
              consigne « ENVOYER tant de FCFA ». C'est le cas normal, et
              il arrive en general au premier ou au deuxieme tour.

            — sans espoir : le relais ne peut pas lire cette chaine, ou le
              transfert a deja servi. Insister ne changera rien, et le
              changeur doit le savoir maintenant.

            — compteur a zero : la chaine ne dit toujours rien. On depose
              quand meme, avec le verdict reel. Attendre plus longtemps
              ferait courir le risque inverse — l'utilisateur ferme
              l'application, et sa crypto est partie sans que personne ne
              soit prevenu.

            `transmettre` annule cette boucle en partant ; le `return` qui
            suit n'est donc pas une precaution, c'est la sortie.
            ═══════════════════════════════════════════════════════════════
            */
            if (_state.value.depotAutoRestant > 0) {
                val reste = _state.value.depotAutoRestant - 1
                _state.update { it.copy(depotAutoRestant = reste) }
                if (v.estVert || v.sansEspoir || reste == 0) {
                    transmettre()
                    return
                }
            }

            if (v.estVert || v.sansEspoir) return
            kotlinx.coroutines.delay(INTERVALLE_VERIFICATION)
        }
    }

    /** L'utilisateur colle un hash : la recherche redemarre aussitot. */
    fun onTxid(valeur: String) {
        _state.update { it.copy(txidSaisi = valeur, erreur = null) }
        /*
        UN HASH COMPLET RELANCE TOUT DE SUITE. Sans ca, quelqu'un qui colle
        son hash attendrait jusqu'a quinze secondes devant un ecran qui dit
        toujours « introuvable » — et conclurait que le collage n'a servi a
        rien.

        Soixante-quatre caracteres : la longueur d'un hash sur les trois
        chaines traitees, avec ou sans le « 0x » des chaines EVM. En dessous,
        c'est une saisie en cours, et relancer a chaque frappe enverrait
        soixante requetes.
        */
        val nu = valeur.trim().removePrefix("0x").removePrefix("0X")
        if (nu.length == 64 && nu.all { c -> c.isDigit() || c in 'a'..'f' || c in 'A'..'F' }) {
            // Un hash complet s'ecrit aussi sur le disque : c'est la seule
            // piece qui rattache la crypto partie a la demande, et la
            // perdre a la fermeture de l'application la perd pour de bon.
            sauverTrace()
            demarrerVerification()
        }
    }

    /**
     * Transmettre sans attendre la chaine.
     *
     * C'EST UN CHOIX, PAS UN CONTOURNEMENT. Ses fonds sont partis. Si son
     * retrait traine chez une plateforme d'echange, ou si le relais
     * n'arrive pas a lire la chaine, l'empecher de deposer sa demande le
     * laisserait avec de la crypto envoyee et rien chez le changeur.
     *
     * Le relais refera la verification de son cote, et le message portera
     * son resultat reel. Forcer ici ne rend donc rien « verifie » — ca
     * permet seulement de deposer.
     */
    fun forcerTransmission() {
        arreterVerification()
        _state.update { it.copy(forcer = true, rechercheEnCours = false) }
    }

    /**
     * Déclare le paiement et transmet la demande au changeur.
     *
     * LA DEMANDE NE PART QU'ICI, et pas à l'étape précédente. Si elle
     * partait dès la confirmation, le canal du changeur se remplirait de
     * demandes dont la plupart ne seront jamais payées — quelqu'un regarde
     * un prix, change d'avis, ferme l'écran. Chaque message doit vouloir
     * dire « quelqu'un affirme avoir payé, va vérifier ».
     */
    fun transmettre() {
        val s = _state.value
        if (s.envoiEnCours || s.reference.isBlank()) return
        val p = s.parametres ?: return
        val fcfa = s.montantFcfa ?: return
        val crypto = s.montantCrypto ?: return
        val prix = s.prix ?: return
        val taux = s.fcfaParDollar ?: return

        _state.update { it.copy(envoiEnCours = true, erreur = null) }
        // La demande part : plus rien a chercher, et un sondage qui
        // continuerait ecraserait le verdict rendu par le depot lui-meme.
        arreterVerification()
        val departTransmission = System.currentTimeMillis()
        viewModelScope.launch {
            val adresse = if (s.sens == SensChange.ACHAT) adresseDeReception(s.monnaie) else ""
            val pourcent = TauxFcfa.margeEnPourcent(p.margeFcfaParDollar, taux)
            val ordre = OrdreChange(
                reference = s.reference,
                sens = if (s.sens == SensChange.ACHAT) "achat" else "vente",
                monnaie = s.monnaie,
                montantFcfa = entier(fcfa),
                montantCrypto = decimal(crypto, s.monnaie),
                taux = "${entier(if (s.sens == SensChange.ACHAT) prix.achatFcfa else prix.venteFcfa)} FCFA",
                marge = "${entier(p.margeFcfaParDollar)} FCFA/$ " +
                    (pourcent?.let { "(%.2f %%)".format(it) } ?: ""),
                adresse = adresse,
                telephone = s.telephone.trim(),
                referencePaiement = s.referencePaiementUtile,
                /*
                LE HASH TROUVE PAR LE RELAIS PASSE DEVANT CELUI QU'ON A
                SAISI, et c'est l'ordre qui compte.

                Si la recherche a abouti, le relais a deja identifie LA
                transaction : la renvoyer lui evite de chercher a nouveau,
                et surtout elle est forcement juste. Le hash tape a la main
                ne sert que quand la recherche n'a rien trouve — un
                versement natif, ou un sondage trop tot.
                */
                txid = s.verification?.txid?.takeIf { t -> t.isNotBlank() }
                    ?: s.txidSaisi.trim()
            )
            val res = withContext(Dispatchers.IO) { service.transmettre(ordre) }
            when (res) {
                is ResultatOrdre.Transmis -> {
                    /*
                    ═══════════════════════════════════════════════════════
                    LES ÉCRITURES SONT DEHORS, PAS DANS `update`
                    ═══════════════════════════════════════════════════════

                    `MutableStateFlow.update` boucle sur un
                    compare-and-set : son bloc PEUT ÊTRE REJOUÉ si l'état
                    change entre la lecture et l'écriture. Tout effet de
                    bord qu'on y place s'exécute alors deux fois.

                    Ici elles sont idempotentes — effacer une trace déjà
                    effacée ne fait rien, et `ajouter` dédoublonne sur la
                    référence — donc rien ne casserait. Mais compter sur
                    cette chance à chaque ajout futur est exactement le
                    genre de pari qu'on perd une fois.
                    ═══════════════════════════════════════════════════════
                    */
                    // La demande est chez le changeur : la trace a fait son
                    // travail et ne doit plus ramener personne ici.
                    secureStorage.saveChangeEnCours(null)
                    /*
                    ON N'INSCRIT QUE CE QUI EST PARTI. Une demande refusée
                    par le relais n'existe pour personne : le changeur ne
                    l'a jamais vue, et la faire figurer dans l'historique
                    donnerait à l'utilisateur une référence à réclamer qui
                    ne correspond à rien.

                    On reprend les champs de l'ordre tel qu'il a été
                    transmis, et non l'état de l'écran : ce sont ces
                    chaînes-là, mises en forme, que le changeur a lues.
                    */
                    val demande = DemandeChange(
                        reference = res.reference,
                        sens = ordre.sens,
                        monnaie = ordre.monnaie,
                        montantFcfa = ordre.montantFcfa,
                        montantCrypto = ordre.montantCrypto,
                        taux = ordre.taux,
                        horodatage = System.currentTimeMillis()
                    )
                    /*
                    ON RELIT LE DISQUE plutôt que de recalculer en mémoire.

                    `ajouter` écrit, puis l'écran affiche. S'il affichait
                    une liste construite à côté, l'utilisateur pourrait voir
                    une demande qui n'a pas été enregistrée — le cas d'un
                    stockage plein, que `ajouter` avale volontairement pour
                    ne pas faire échouer une opération réussie. Ce qui est
                    montré est donc ce qui a été gardé.
                    */
                    val liste = withContext(Dispatchers.IO) {
                        historique.ajouter(demande)
                        historique.lire()
                    }
                    attendreLeTemps(departTransmission)
                    _state.update {
                        it.copy(
                            envoiEnCours = false,
                            etape = EtapeChange.TRANSMIS,
                            historique = liste,
                            /*
                            LE VERDICT DU DEPOT REMPLACE CELUI DU SONDAGE.

                            Ce sont deux verifications distinctes, faites a
                            deux instants, et c'est la SECONDE qui est
                            partie dans le message du changeur. Garder
                            l'ancienne pourrait annoncer « verifie » a
                            l'utilisateur alors que le changeur a recu un
                            message marque « deja servi » — par exemple si
                            quelqu'un a depose le meme transfert entre les
                            deux.

                            On n'ecrase que si le depot a dit quelque
                            chose : un vieux relais qui ne renvoie pas ce
                            champ laisserait sinon l'ecran sans verdict.
                            */
                            verification = if (res.verification == EtatVerification.INCONNUE) {
                                it.verification
                            } else {
                                Verification(etat = res.verification, txid = res.txid)
                            }
                        )
                    }
                }
                is ResultatOrdre.Echec -> _state.update {
                    /*
                    ═══════════════════════════════════════════════════════
                    L'ECHEC REND LA MAIN, ET IL DOIT ETEINDRE LE COMPTEUR
                    ═══════════════════════════════════════════════════════

                    `depotAutoRestant` peut valoir encore trois ou deux : le
                    depot a ete declenche par un verdict vert avant la fin
                    des quatre tours. Laisse a cette valeur, il garde l'ecran
                    sur l'attente « On prévient VaultEx… » — un rond qui
                    tourne devant une boucle morte, pour toujours, avec un
                    message d'erreur invisible dessous.

                    A zero, l'etape de paiement reapparait : le hash y est,
                    le bouton de rattrapage s'allume, et l'erreur s'affiche
                    la ou on peut agir dessus. C'est le seul cas de ce
                    parcours ou quelqu'un a de nouveau quelque chose a
                    faire, et il doit le voir.
                    ═══════════════════════════════════════════════════════
                    */
                    it.copy(
                        envoiEnCours = false,
                        depotAutoRestant = 0,
                        erreur = res.raison
                    )
                }
            }
        }
    }

    /**
     * Repart d'un écran vierge, en gardant les réglages déjà lus.
     *
     * On ne les redemande pas : ils viennent d'être obtenus, et une attente
     * réseau juste après une opération réussie donnerait l'impression que
     * quelque chose s'est bloqué.
     */
    fun recommencer() {
        secureStorage.saveChangeEnCours(null)
        arreterVerification()
        _state.update {
            ChangeState(
                parametres = it.parametres,
                chargement = false,
                monnaie = it.monnaie,
                // L'historique n'appartient pas a l'operation qu'on vient de
                // finir : c'est justement maintenant qu'il sert.
                historique = it.historique
            )
        }
        recalculer()
    }

    /*
    LA DERIVATION EST FAITE UNE FOIS, PAS A CHAQUE MONNAIE.

    `deriveAddresses` rend TOUTES les adresses d'un coup, pour le prix d'un
    seul PBKDF2. Les recalculer a chaque changement de monnaie paierait ce
    prix a chaque fois, pour un resultat identique.

    Le cache vit aussi longtemps que le ViewModel, c'est-a-dire l'ecran. Il
    ne survit pas a un changement de portefeuille, puisqu'on en sort.
    */
    @Volatile private var adressesDerivees:
        com.vaultex.core.crypto.WalletManager.WalletAddresses? = null

    /**
     * Les adresses derivees : le cache s'il est chaud, le calcul sinon.
     *
     * JAMAIS SUR LE FIL PRINCIPAL au premier appel — c'est du PBKDF2 sur
     * deux mille tours. Les deux appelants le savent et s'en ecartent.
     */
    private fun adressesDeriveesOuNull():
        com.vaultex.core.crypto.WalletManager.WalletAddresses? = try {
        val m = secureStorage.getMnemonic() ?: ""
        if (m.isBlank()) null else adressesDerivees
            ?: com.vaultex.core.crypto.WalletManager
                .deriveAddresses(m, secureStorage.getPassphrase())
                .also { adressesDerivees = it }
    } catch (_: Exception) { null }

    /** Adresse du portefeuille où le changeur enverra la crypto achetée. */
    private fun adresseDeReception(monnaie: String): String = try {
        val a = adressesDeriveesOuNull()
        if (a == null) "" else {
            when (monnaie.uppercase()) {
                "BTC" -> a.btc
                "ETH", "USDT-ETH" -> a.eth
                "BNB", "USDT-BNB" -> a.bnb
                "USDT-SOL" -> a.sol
                "SOL" -> a.sol
                "TRX", "USDT" -> a.trx
                "PI" -> a.pi
                else -> ""
            }
        }
    } catch (_: Exception) { "" }

    /*
    ═══════════════════════════════════════════════════════════════════════
    UN ECRAN QUI PARAIT UNE SECONDE N'A PAS PARU
    ═══════════════════════════════════════════════════════════════════════

    SIGNALE A L'USAGE. « On transmet votre demande » durait le temps de
    l'aller-retour au relais — souvent moins d'une seconde. L'oeil voit
    quelque chose clignoter entre le bouton et le recu, sans avoir le temps
    de lire un mot.

    Le resultat est l'inverse de ce que cet ecran existe pour faire : au
    lieu de rassurer pendant l'attente, il donne l'impression d'un
    scintillement, d'un ecran qui a rate son affichage.

    ─── ON N'ALLONGE PAS, ON POSE UN PLANCHER ──────────────────────────

    Cinq secondes au MINIMUM, pas cinq secondes de plus. Quand le relais
    met six secondes a repondre, on n'attend pas : il a deja tenu l'ecran
    tout seul. Le plancher ne se voit que lorsque la reponse est trop
    rapide pour etre lue — c'est-a-dire exactement quand il sert.

    ET ON ATTEND APRES LE TRAVAIL, pas avant. La demande est partie,
    l'historique est ecrit ; ce qu'on retarde, c'est le CHANGEMENT
    D'ECRAN, jamais l'operation. Un plancher pose avant retarderait
    l'argent de quelqu'un pour une question de confort.

    MEME CHIFFRE QUE L'ECRAN D'ENVOI, ou `DUREE_MIN_DIFFUSION_MS` existe
    pour la meme raison. Deux attentes du meme parcours qui se
    comporteraient differemment se liraient comme deux applications.
    ═══════════════════════════════════════════════════════════════════════
    */
    private suspend fun attendreLeTemps(departMs: Long) {
        val ecoule = System.currentTimeMillis() - departMs
        val reste = DUREE_MIN_TRANSMISSION_MS - ecoule
        if (reste > 0) kotlinx.coroutines.delay(reste)
    }

    private fun entier(v: Double): String =
        java.text.NumberFormat.getIntegerInstance(java.util.Locale.FRANCE).format(v)

    /**
     * Un montant de crypto pour le message du changeur.
     *
     * AVEC LES DECIMALES QUE LA MONNAIE POSSEDE. Huit pour tout le monde
     * ecrivait « Crypto : 8,19672131 USDT » dans le message Telegram — un
     * montant que le changeur ne peut PAS envoyer, l'USDT en ayant six. Il
     * enverrait 8,196721, et l'ecart entre ce qui est ecrit et ce qui est
     * envoye serait a son nom.
     */
    private fun decimal(v: Double, monnaie: String): String =
        java.text.NumberFormat.getNumberInstance(java.util.Locale.FRANCE).apply {
            maximumFractionDigits = TauxFcfa.decimalesAffichage(monnaie)
            minimumFractionDigits = 0
        }.format(TauxFcfa.plancher(v, monnaie))

    private companion object {
        /**
         * Le temps minimum pendant lequel « on transmet votre demande »
         * reste a l'ecran.
         *
         * Cinq secondes : assez pour lire la phrase et comprendre qu'on
         * travaille, assez court pour qu'on ne se demande pas si c'est
         * bloque. L'ecran d'envoi tient trois secondes pour une diffusion
         * qui en prend deja plusieurs ; ici le relais repond en une, et
         * c'est tout l'ecart qu'il faut combler.
         */
        const val DUREE_MIN_TRANSMISSION_MS = 5_000L

        /**
         * Un jour. Au-dela, une trace ramenerait quelqu'un sur un prix
         * d'hier : il paierait un montant qui n'a plus cours, et le
         * changeur recevrait une somme ne correspondant a rien.
         */
        const val VALIDITE_TRACE = 24 * 60 * 60 * 1000L

        /**
         * Quinze secondes entre deux sondages.
         *
         * Un bloc sort toutes les trois secondes sur Tron comme sur BNB
         * Chain : quinze secondes ne manquent rien. Et c'est assez lent
         * pour que des centaines de telephones n'epuisent pas le quota
         * public de TronGrid.
         */
        const val INTERVALLE_VERIFICATION = 15_000L

        /**
         * Quarante essais, soit dix minutes.
         *
         * Au-dela, ce n'est plus un retard de reseau : soit le retrait est
         * en file chez une plateforme d'echange — ca prend parfois une
         * heure, et aucun sondage n'y changera rien — soit rien n'a ete
         * envoye. Continuer ne ferait que vider la batterie en affichant la
         * meme chose.
         */
        const val ESSAIS_MAX = 40

        /**
         * Combien de sondages avant qu'une vente partie de VaultEx se
         * depose sans attendre davantage.
         *
         * QUATRE, soit zero, quinze, trente et quarante-cinq secondes : le
         * premier part des l'arrivee sur l'ecran, les autres a l'intervalle
         * habituel.
         *
         * C'EST UN ARBITRAGE ENTRE DEUX RISQUES, et les deux sont reels.
         *
         * Deposer trop tot fait dire au changeur « aucun versement trouve,
         * n'envoie rien » sur une vente parfaitement valide — et rien ne
         * revient corriger ce verdict.
         *
         * Attendre trop longtemps laisse l'utilisateur devant un ecran qui
         * cherche, avec sa crypto deja partie. S'il ferme l'application,
         * personne n'est prevenu. Il lui reste la trace et le bouton de
         * rattrapage, mais compter sur un rattrapage est deja une defaite.
         *
         * Quarante-cinq secondes suffisent largement a BNB, TRON et Solana,
         * dont les blocs tombent en quelques secondes. Elles ne suffisent
         * pas a Bitcoin — rien ne suffit a Bitcoin — et dans ce cas la
         * demande part avec le verdict honnete, qui dit au changeur de
         * regarder dans un quart d'heure.
         */
        const val DEPOT_AUTO_ESSAIS = 4

        /**
         * Le temps qu'on laisse a la frappe avant de chercher.
         *
         * « MP251008123456 » fait quatorze caracteres. Sans cette attente,
         * c'est quatorze requetes pour une reference, dont treize sur des
         * references incompletes qui repondent « absent » — donc un ecran
         * qui clignote en rouge pendant qu'on ecrit correctement.
         */
        const val ATTENTE_FRAPPE = 1_200L

        /**
         * Le temps de silence avant de preparer la consigne d'une vente.
         *
         * Plus court que l'attente de la verification : ici une requete
         * de trop ne fait clignoter aucun verdict, elle coute seulement
         * un aller-retour. Mais preparer a chaque frappe de « 1500 »
         * poserait quatre references pour une seule vente.
         */
        const val ATTENTE_PREPARATION = 900L

        /**
         * Au-dela, la consigne preparee est jetee et redemandee.
         *
         * La preparation fait naitre la demande cote relais, et cette
         * naissance sert a l'anteriorite : un versement arrive avant elle
         * ne compte pas. Preparer tot la recule, donc elargit la fenetre
         * d'autant. Deux minutes est l'elargissement qu'on accepte ; au
         * dela on redemande, et la naissance redevient celle du moment ou
         * l'on confirme.
         */
        const val VALIDITE_PREPARATION = 2 * 60 * 1000L
    }

    /**
     * Le montant pour la requete : des chiffres et un point, rien d'autre.
     *
     * PAS LE FORMAT FRANCAIS, et c'est volontaire. Les montants du message
     * Telegram sont mis en forme pour un humain — « 8,33 » — mais celui-ci
     * part dans une URL et sera relu par une machine. Une virgule et une
     * espace insecable dans un parametre de requete sont deux occasions de
     * se tromper pour rien.
     */
    /*
    ═══════════════════════════════════════════════════════════════════════
    LE SÉPARATEUR EST LA VIRGULE, COMME SUR LE PAVÉ
    ═══════════════════════════════════════════════════════════════════════

    `toPlainString` rend « 12.345678 », avec un point. Tant que le clavier
    du système servait de saisie, ça ne gênait personne : il accepte les
    deux, et `montantFcfa` remplace la virgule par un point avant de lire.

    Depuis que le pavé est le seul clavier, le point devient un corps
    étranger. Deux conséquences, toutes deux silencieuses :

    — ON VERRAIT « 12.345678 » dans un champ dont toutes les touches
      écrivent des virgules ;
    — ET SURTOUT, `SaisieMontant` cherche la virgule pour savoir s'il est
      dans la partie décimale. Sur « 12.345678 » il n'en trouve pas, croit
      être dans la partie entière, et le chiffre suivant s'ajoute à la fin
      SANS compter comme une décimale — donc sans la limite de six.

    Un appui sur « Tout » suivi d'un chiffre suffisait à produire ça.
    ═══════════════════════════════════════════════════════════════════════
    */
    /**
     * Le montant tel qu'il part sur le reseau : un point, jamais de virgule.
     *
     * Separe de `montantTexte` a dessein. Celui-ci s'adresse a une machine
     * qui lit `Number()` ; l'autre s'adresse a quelqu'un qui tape sur un
     * pave francais. Les confondre a deja coute une vente.
     */
    private fun montantCanonique(v: Double): String =
        java.math.BigDecimal(v).setScale(8, java.math.RoundingMode.DOWN)
            .stripTrailingZeros().toPlainString()

    private fun montantTexte(v: Double): String =
        java.math.BigDecimal(v).setScale(8, java.math.RoundingMode.DOWN)
            .stripTrailingZeros().toPlainString()
            .replace('.', SaisieMontant.VIRGULE)

    private data class SnapLiteChange(val tokens: List<TokenLiteChange>?)
    private data class TokenLiteChange(
        val symbol: String = "",
        val priceUsd: Double = 0.0,
        val priceXof: Double = 0.0,
        /**
         * Solde exact, non arrondi.
         *
         * Il ne sert qu'a la VENTE, et il y sert vraiment : quelqu'un qui
         * ignore combien il detient tape un montant au hasard, se fait
         * refuser, et recommence. Le lui montrer sur la carte qu'il
         * remplit supprime ce tatonnement.
         *
         * A l'achat, il n'y a pas de solde a montrer — on ne detient pas
         * de francs dans l'application.
         */
        val amountRaw: Double = 0.0
    )
}

/*
═══════════════════════════════════════════════════════════════════════════
L'ÉCRAN S'OUVRE SUR LE RÉSEAU LE MOINS CHER, PAS SUR LE PREMIER
═══════════════════════════════════════════════════════════════════════════

C'ÉTAIT `p.monnaies.firstOrNull()` — le premier de la liste du relais,
c'est-à-dire l'ordre des clés dans `CHANGE_ADRESSES`. Aucun rapport avec
le prix, et ça tombait sur l'USDT TRON.

CE QUE ÇA COÛTAIT, mesuré au cours du 25 novembre 2026, sur un achat de
dix dollars :

    TRC20    2,00 $   1 195 FCFA    18 % de la commande
    ERC20    0,60 $     358 FCFA     5 %
    BEP20    0,01 $       6 FCFA   0,1 %

Deux cents fois l'écart entre le premier et le dernier, pour le même USDT
reçu. Quelqu'un qui ouvrait l'écran, tapait son montant et validait payait
1 195 francs de frais là où 6 suffisaient — sans jamais savoir qu'un autre
réseau l'attendait dans la liste déroulante.

─── POURQUOI « LE MOINS CHER » ET NON « BEP20 » ÉCRIT EN DUR ─────────────

Parce qu'un nom en dur se périme. Les tarifs viennent de
`CHANGE_FRAIS_USD_PAR_MONNAIE`, qui se règle sur le relais sans
reconstruire l'application : le jour où BNB Chain devient cher, ou qu'un
réseau moins cher s'ajoute, ce choix suit tout seul. Un nom en dur, lui,
aurait demandé un nouvel APK et une redistribution.

`minByOrNull` rend le PREMIER minimum, donc une égalité garde l'ordre du
relais. Pour un relais qui ne tarifie rien par monnaie, tous les frais
valent `fraisUsdAchat` et le résultat est le premier de la liste : le
comportement d'avant, au nom près.

CETTE FONCTION EST HORS DE LA CLASSE pour qu'un test puisse l'atteindre,
comme `seuilAffiche` ailleurs dans cet écran. Un choix qui décide de ce
qu'un client paie ne doit pas vivre là où rien ne peut le lire.
═══════════════════════════════════════════════════════════════════════════
*/
internal fun monnaieParDefaut(p: ParametresChange): String? =
    p.monnaies.minByOrNull { p.fraisUsdAchatPour(it) }
