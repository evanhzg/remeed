import { SELLER } from './seller';

// The legal page. In French only: the language of the sale. A draft until the
// owner is registered and someone qualified has read it (docs/REMEED-DESIGN.md).
// Written for remeed wherever it runs, web or phone app: name no browser here.

export type Section = { title: string; lines: string[] };
export type LegalPart = 'vente' | 'mentions' | 'donnees';

const or = (v: string, what: string) => v.trim() || `[${what} : à compléter]`;

export function legal(s: typeof SELLER = SELLER): Record<LegalPart, Section[]> {
  const who = `${or(s.name, 'nom et prénom')}, entrepreneur individuel (EI)`;
  const where = or(s.address, 'adresse');
  const mail = or(s.email, 'adresse e-mail');
  return {
    vente: [
      { title: '1. Le vendeur', lines: [`${who}, ${where}. SIRET : ${or(s.siret, 'numéro')}. E-mail : ${mail}. Téléphone : ${or(s.phone, 'numéro')}.`] },
      {
        title: '2. Ce qui est vendu',
        lines: [
          "remeed design, une option de l'application remeed, sur tous les supports où elle est proposée : le choix des couleurs, des titres, des angles et du fond ; l'ordre des blocs de la page Aujourd'hui et leur affichage en tuiles ; un cercle de plusieurs personnes.",
          "Tout le reste de remeed est gratuit et le reste : ce qui touche à la santé et à la sécurité, les rappels, les capteurs, le widget, l'export et la suppression des données, et les personnes déjà dans un cercle.",
          "Il faut un compte remeed, une connexion internet et un téléphone, une tablette ou un ordinateur dont le système est à jour. L'option est liée au compte : elle suit d'un appareil à l'autre.",
        ],
      },
      { title: '3. Le prix', lines: ["4,99 € toutes taxes comprises pour un an, en un seul paiement. TVA non applicable, article 293 B du CGI.", "Le prix dû est celui affiché au moment de la commande."] },
      {
        title: '4. La commande',
        lines: [
          "Sur la page remeed design, l'offre, son prix et ces conditions sont affichés avant le bouton « Commander avec obligation de paiement ». Ce bouton mène à la page de paiement de Stripe, où la commande peut encore être abandonnée. Elle est conclue quand le paiement est accepté.",
          "Si l'option est achetée dans une boutique d'applications (App Store ou Google Play), c'est la boutique qui affiche le prix, encaisse et rembourse, selon ses propres conditions. Le reste de ces conditions s'applique de la même façon.",
          "remeed ne voit jamais le numéro de carte. L'option s'ouvre dès que le paiement est confirmé, en général en quelques secondes et au plus tard sous 24 heures.",
        ],
      },
      {
        title: '5. La durée',
        lines: [
          "Un an à partir du paiement, ajouté à la fin d'une année déjà en cours. Il n'y a aucun renouvellement automatique et rien n'est prélevé ensuite.",
          "À la fin, remeed reprend son allure habituelle. Les choix faits sont gardés et reviennent avec une nouvelle année. Les personnes déjà dans le cercle y restent.",
        ],
      },
      {
        title: "6. Changer d'avis (droit de rétractation)",
        lines: [
          "La loi donne 14 jours à partir de la commande pour renoncer, sans raison à donner. Ici, vous en avez 20, même si vous avez déjà utilisé l'option.",
          `Sur la page remeed design, touchez « Renoncer au contrat ici », puis « Confirmer la rétractation ». Vous pouvez aussi écrire à ${mail}, par exemple : « Je renonce à ma commande de remeed design du (date). Nom, e-mail du compte, date. »`,
          "Vous êtes remboursé en entier, par le moyen de paiement utilisé. L'ordre de remboursement part aussitôt ; la banque met en général quelques jours à l'afficher. L'année commandée est retirée.",
        ],
      },
      {
        title: '7. Les garanties légales',
        lines: [
          "L'option doit être conforme à ce qui est décrit ici pendant toute l'année payée (garantie légale de conformité des contenus et services numériques, articles L. 224-25-12 et suivants du code de la consommation). Sinon, vous pouvez demander qu'elle soit mise en conformité sans frais et, si ce n'est pas fait, une baisse du prix ou la fin du contrat avec remboursement.",
          'La garantie des vices cachés (articles 1641 à 1649 du code civil) vous protège aussi.',
        ],
      },
      { title: '8. Ce que remeed n’est pas', lines: ["remeed est un carnet personnel, pas un dispositif médical. Il ne remplace ni un avis médical, ni les alarmes d'une pompe ou d'un capteur. En cas d'urgence, appelez le 15 ou le 112."] },
      {
        title: '9. En cas de problème',
        lines: [`Écrivez d'abord à ${mail}. Sans solution, vous pouvez saisir gratuitement le médiateur de la consommation : ${or(s.mediator, 'nom, adresse et site')}.`, 'Ces conditions suivent le droit français. Vous pouvez aussi saisir le tribunal compétent, dont celui de votre domicile.'],
      },
    ],
    mentions: [
      { title: 'Éditeur', lines: [`${who}, ${where}. SIRET : ${or(s.siret, 'numéro')}. E-mail : ${mail}. Téléphone : ${or(s.phone, 'numéro')}. Directeur de la publication : ${or(s.name, 'nom et prénom')}.`] },
      { title: "Hébergement du site et de l'application web", lines: ['Hostinger International Ltd., 61 Lordou Vironos Street, 6023 Larnaca, Chypre. hostinger.com'] },
      { title: 'Hébergement des comptes et des données', lines: ['Supabase, Inc., sur des serveurs situés à Francfort (Allemagne). supabase.com'] },
    ],
    donnees: [
      { title: 'Qui est responsable', lines: [`${or(s.name, 'nom et prénom')}, joignable à ${mail}.`] },
      {
        title: 'Sans compte',
        lines: ["Ce que vous notez reste sur votre appareil. Rien n'est envoyé."],
      },
      {
        title: 'Avec un compte',
        lines: [
          "Votre e-mail et ce que vous notez (stock, rappels, mesures, ressentis, objectifs, listes, messages, frais de santé) sont enregistrés pour se retrouver sur vos appareils. Beaucoup sont des données de santé : elles ne sont enregistrées que parce que vous choisissez de créer un compte et de les y mettre. Vous pouvez revenir sur ce choix en supprimant le compte.",
          "Personne d'autre ne les lit dans l'app, sauf les personnes que vous invitez dans votre cercle, pour ce que vous cochez. Le suivi du quotidien, les questionnaires et le plan de soutien ne se partagent jamais. Il n'y a pas de chiffrement de bout en bout : la personne qui gère le service peut techniquement accéder à la base.",
          "Quand vous ouvrez l'espace d'une personne qui partage avec vous, elle voit la date et l'heure de votre dernière visite pour chaque rubrique partagée ; aucun historique n'est gardé.",
          "Elles ne sont ni vendues, ni utilisées pour de la publicité. L'app n'a pas d'outil de mesure d'audience.",
        ],
      },
      {
        title: 'Les services qui interviennent',
        lines: [
          'Supabase (comptes et données, Francfort). Hostinger (le site). Apple, Google ou Mozilla (acheminement des notifications). Dexcom, Abbott ou Medtronic, seulement si vous reliez un capteur ou une pompe. Open Food Facts ou openFDA, seulement si vous scannez un code-barres : ils reçoivent le code, et comme tout site votre adresse IP, jamais votre compte. Le code d’un médicament français ne leur est pas envoyé.',
          "Google ou Facebook (Meta), seulement si vous vous connectez avec : ils confirment à remeed votre e-mail et votre nom, et apprennent que vous utilisez remeed, rien de ce que vous y notez. Une clé d'accès (Face ID, clé de sécurité) reste sur votre appareil : remeed n'en garde que la partie publique.",
          "Stripe (paiement de remeed design ; dans une boutique d'applications, c'est Apple ou Google) : Stripe reçoit votre e-mail et votre carte, et un identifiant de compte sans nom. remeed garde la date, le montant et le numéro du paiement, sans nom, e-mail ni carte.",
        ],
      },
      { title: 'Combien de temps', lines: ["Tant que le compte existe. « Supprimer mon compte », dans Réglages, efface vos données. Le montant et la date d'un paiement restent, sans lien avec vous, pour la comptabilité."] },
      {
        title: 'Vos droits',
        lines: [`Vous pouvez lire, corriger, exporter et effacer vos données dans l'app, ou le demander à ${mail}, comme la limitation de leur usage. Vous pouvez aussi adresser une réclamation à la CNIL (cnil.fr).`],
      },
      { title: 'Cookies et traceurs', lines: ["Aucun cookie publicitaire ou de suivi. L'app garde vos données et vos réglages sur votre appareil, ce qui est nécessaire pour qu'elle marche."] },
    ],
  };
}
