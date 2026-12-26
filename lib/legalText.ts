import { SELLER, sellerReady } from './seller';

// The legal page. In French only: the language of the sale. A draft until the
// owner is registered and someone qualified has read it (docs/REMEED-DESIGN.md).
// Written for remeed wherever it runs, web or phone app: name no browser here.

export type Section = { title: string; lines: string[]; link?: { label: string; url: string } };
export type LegalPart = 'vente' | 'mentions' | 'donnees';

const or = (v: string, what: string) => v.trim() || `[${what} : à compléter]`;

export function legal(s: typeof SELLER = SELLER): Record<LegalPart, Section[]> {
  const who = `${or(s.name, 'nom et prénom')}, entrepreneur individuel (EI)`;
  const where = or(s.address, 'adresse');
  const mail = or(s.email, 'adresse e-mail');
  return {
    vente: [
      { title: '1. Le vendeur', lines: [`${who}, ${where}. SIRET : ${or(s.siret, 'numéro')}. E-mail : ${mail}. Téléphone : ${or(s.phone, 'numéro')}.`] },
      {
        title: '2. Ce qui est vendu',
        lines: [
          "remeed design, une option de l’application remeed, sur tous les supports où elle est proposée : le choix des couleurs, des titres, des angles et du fond ; l’ordre des blocs de la page Aujourd’hui et leur affichage en tuiles ; les meeds et les décorations qu’elles ouvrent ; un cercle de plusieurs personnes.",
          "Tout le reste de remeed est gratuit et le reste : ce qui touche à la santé et à la sécurité, les rappels, les capteurs, le widget, l’export et la suppression des données, et les personnes déjà dans un cercle.",
          "Il faut un compte remeed, une connexion internet et un téléphone, une tablette ou un ordinateur dont le système est à jour. L’option est liée au compte : elle suit d’un appareil à l’autre.",
        ],
      },
      { title: '3. Le prix', lines: ["4,99 € toutes taxes comprises pour un an, en un seul paiement. TVA non applicable, article 293 B du CGI.", "Le prix dû est celui affiché au moment de la commande."] },
      {
        title: '4. La commande',
        lines: [
          "Sur la page remeed design, l’offre, son prix et ces conditions sont affichés avant le bouton « Commander avec obligation de paiement ». Ce bouton mène à la page de paiement de Stripe, où la commande peut encore être abandonnée. Elle est conclue quand le paiement est accepté.",
          "Si l’option est achetée dans une boutique d’applications (App Store ou Google Play), c’est la boutique qui affiche le prix, encaisse et rembourse, selon ses propres conditions. Le reste de ces conditions s’applique de la même façon.",
          "remeed ne voit jamais le numéro de carte. L’option s’ouvre dès que le paiement est confirmé, en général en quelques secondes et au plus tard sous 24 heures.",
        ],
      },
      {
        title: '5. La durée',
        lines: [
          "Un an à partir du paiement, ajouté à la fin d’une année déjà en cours. Il n’y a aucun renouvellement automatique et rien n’est prélevé ensuite.",
          "À la fin, remeed reprend son allure habituelle. Les choix faits sont gardés et reviennent avec une nouvelle année. Les personnes déjà dans le cercle y restent.",
        ],
      },
      {
        title: "6. Changer d’avis (droit de rétractation)",
        lines: [
          "La loi donne 14 jours à partir de la commande pour renoncer, sans raison à donner. Ici, vous en avez 20, même si vous avez déjà utilisé l’option.",
          `Sur la page remeed design, touchez « Renoncer au contrat ici », puis « Confirmer la rétractation ». Vous pouvez aussi écrire à ${mail}, par exemple : « Je renonce à ma commande de remeed design du (date). Nom, e-mail du compte, date. »`,
          "Vous êtes remboursé en entier, par le moyen de paiement utilisé. L’ordre de remboursement part aussitôt ; la banque met en général quelques jours à l’afficher. L’année commandée est retirée.",
        ],
      },
      {
        title: '7. Les garanties légales',
        lines: [
          "L’option doit être conforme à ce qui est décrit ici pendant toute l’année payée (garantie légale de conformité des contenus et services numériques, articles L. 224-25-12 et suivants du code de la consommation). Sinon, vous pouvez demander qu’elle soit mise en conformité sans frais et, si ce n’est pas fait, une baisse du prix ou la fin du contrat avec remboursement.",
          'La garantie des vices cachés (articles 1641 à 1649 du code civil) vous protège aussi.',
        ],
      },
      { title: '8. Ce que remeed n’est pas', lines: ["remeed est un carnet personnel, pas un dispositif médical. Il ne remplace ni un avis médical, ni les alarmes d’une pompe ou d’un capteur. En cas d’urgence, appelez le 15 ou le 112."] },
      {
        title: '9. En cas de problème',
        lines: [`Écrivez d’abord à ${mail}. Sans solution, vous pouvez saisir gratuitement le médiateur de la consommation : ${or(s.mediator, 'nom, adresse et site')}.`, 'Ces conditions suivent le droit français. Vous pouvez aussi saisir le tribunal compétent, dont celui de votre domicile.'],
      },
    ],
    mentions: [
      // Public before anything is sold: what is not known yet is left out, never shown as a blank.
      { title: 'Éditeur', lines: [sellerReady(s) ? `${who}, ${where}. SIRET : ${s.siret}. E-mail : ${mail}. Téléphone : ${s.phone}. Directeur de la publication : ${s.name}.` : `${or(s.name, 'nom et prénom')}. E-mail : ${mail}. Directeur de la publication : ${or(s.name, 'nom et prénom')}.`] },
      { title: "Hébergement du site et de l’application web", lines: ['Hostinger International Ltd., 61 Lordou Vironos Street, 6023 Larnaca, Chypre.'], link: { label: 'Contacter Hostinger', url: 'https://www.hostinger.com/contacts' } },
      { title: 'Hébergement des comptes et des données', lines: ['Supabase, Inc., sur des serveurs situés à Francfort (Allemagne). supabase.com'] },
    ],
    donnees: [
      { title: 'Qui est responsable', lines: [`${or(s.name, 'nom et prénom')}, joignable à ${mail}.`] },
      {
        title: 'Sans compte',
        lines: ["Ce que vous notez reste sur votre appareil. Rien n’est envoyé."],
      },
      {
        title: 'Avec un compte, avant votre accord',
        lines: [
          "Le compte garde votre e-mail, votre nom, votre couleur dans les cercles et, s’il y en a, vos paiements : c’est nécessaire pour vous fournir le service. Ce que vous notez reste sur votre appareil.",
          "Si vous activez les notifications, l’adresse technique de votre appareil, sa langue et son fuseau horaire sont enregistrés pour pouvoir les envoyer. Ce n’est pas une donnée de santé. Ils sont effacés quand vous coupez les notifications sur l’appareil ou supprimez le compte.",
          "Voir l’espace d’une personne qui partage avec vous ne demande rien de plus : ces données sont enregistrées avec son accord à elle. Les messages que vous écrivez chez elle y sont enregistrés aussi.",
          "Connexion directe : si vous choisissez un @tag, il est enregistré jusqu’à ce que vous le retiriez ou supprimiez le compte ; retiré ou changé, il est mis de côté 30 jours pour que personne d’autre ne le prenne. Quand vous vous rendez disponible, cela est enregistré 5 minutes au plus. Si vous touchez « Me laisser trouver autour de moi », votre position, arrondie à 100 m environ sur l’appareil, l’est avec, et s’efface en même temps, dans la minute qui suit la fin. Elle n’est montrée à personne, et n’est ni dans les journaux ni dans l’export. La position d’une personne qui cherche n’est pas gardée.",
          "Une demande de connexion est effacée environ 10 minutes après sa fin. Les personnes que vous bloquez restent dans une liste que vous seul·e voyez, avec le nom qu’elles portaient. Pour limiter les abus, remeed garde l’heure de vos recherches et de vos demandes un jour, celle de vos changements de @tag 30 jours ; jamais ce que vous avez cherché.",
          "Quand vous ouvrez l’espace d’une personne qui partage avec vous, elle voit la date et l’heure de votre dernière visite pour chaque rubrique partagée ; aucun historique n’est gardé.",
        ],
      },
      {
        title: 'Avec votre accord : vos données en ligne',
        lines: [
          "Si vous cochez la case et l’acceptez, ce que vous notez est enregistré en ligne : mesures, ressentis, glycémies, insuline, repas, questionnaires et plan de soutien, rappels et prises, ordonnances, rendez-vous, carte d’urgence, frais de santé, lectures d’un capteur relié, stock, listes, objectifs, meeds, réglages, messages et photos des discussions. Les photos d’ordonnances restent sur l’appareil.",
          "Beaucoup sont des données de santé. Elles ne sont enregistrées en ligne que sur la base de votre consentement explicite (articles 6 et 9 du RGPD), pour les retrouver sur vos appareils, faire sonner vos rappels, relier un capteur ou un widget, et partager avec votre cercle. Refuser ne vous prive de rien d’autre. Avant 15 ans, il faut aussi l’accord d’un parent.",
          "Personne d’autre ne les lit dans l’app, sauf les personnes que vous invitez dans votre cercle, pour ce que vous cochez. Le suivi du quotidien, les questionnaires et le plan de soutien ne se partagent jamais. Il n’y a pas de chiffrement de bout en bout : la personne qui gère le service peut techniquement accéder à la base.",
          "Elles sont hébergées par Supabase à Francfort, en Allemagne. Cet hébergeur n’est pas certifié « hébergeur de données de santé » (HDS).",
          "Elles ne sont ni vendues, ni utilisées pour de la publicité. L’app n’a pas d’outil de mesure d’audience.",
        ],
      },
      {
        title: "Changer d’avis",
        lines: [
          "Réglages → Compte → « Ne plus stocker en ligne ». Vos données sont d’abord copiées sur l’appareil, puis tout est effacé en ligne : ce que vous avez noté, les lectures et les accès au capteur, les widgets, les invitations, vos partages, vos discussions et leurs photos, et les messages que vous avez écrits chez d’autres. Votre compte reste, et rien n’est effacé sur vos appareils.",
          "L’adresse de vos appareils pour les notifications est effacée aussi, sauf si vous êtes dans le cercle de quelqu’un : elle sert alors à vous prévenir pour cette personne.",
          "Pour pouvoir prouver chaque accord et chaque retrait, remeed en garde la date et la version du texte, tant que le compte existe.",
        ],
      },
      {
        title: 'Les services qui interviennent',
        lines: [
          'Supabase (comptes et données, Francfort). Hostinger (le site). Apple, Google ou Mozilla (acheminement des notifications). Dexcom, Abbott ou Medtronic, seulement si vous reliez un capteur ou une pompe. Open Food Facts ou openFDA, seulement si vous scannez un code-barres : ils reçoivent le code, et comme tout site votre adresse IP, jamais votre compte. Le code d’un médicament français ne leur est pas envoyé.',
          "Google ou Facebook (Meta), seulement si vous vous connectez avec : ils confirment à remeed votre e-mail et votre nom, et apprennent que vous utilisez remeed, rien de ce que vous y notez. Une clé d’accès (Face ID, clé de sécurité) reste sur votre appareil : remeed n’en garde que la partie publique.",
          "Stripe (paiement de remeed design ; dans une boutique d’applications, c’est Apple ou Google) : Stripe reçoit votre e-mail et votre carte, et un identifiant de compte sans nom. remeed garde la date, le montant et le numéro du paiement, sans nom, e-mail ni carte.",
        ],
      },
      { title: 'Combien de temps', lines: ["Vos données en ligne : tant que vous êtes d’accord et que le compte existe. « Ne plus stocker en ligne » les efface ; « Supprimer mon compte », dans Réglages, efface aussi le compte et la trace de vos accords. Le montant et la date d’un paiement restent, sans lien avec vous, pour la comptabilité."] },
      {
        title: 'Vos droits',
        lines: [`Vous pouvez lire et corriger vos données dans l’app, en faire un fichier (Réglages → Mes données : ce que contient l’appareil, ou tout ce qui est en ligne), les effacer et retirer votre accord, ou le demander à ${mail}, comme la limitation de leur usage. Vous pouvez aussi adresser une réclamation à la CNIL (cnil.fr).`],
      },
      { title: 'Cookies et traceurs', lines: ["Aucun cookie publicitaire ou de suivi. L’app garde vos données et vos réglages sur votre appareil, ce qui est nécessaire pour qu’elle marche."] },
    ],
  };
}

/** For a reader of English: what the privacy text says, in short. The French one is the reference. */
export const PRIVACY_EN: Section = {
  title: 'Privacy, in short',
  lines: [
    'Without an account, what you note stays on your device.',
    'With an account, your health data is stored online only if you tick the box and accept. It is hosted by Supabase in Frankfurt, which is not a certified health data host (HDS), and it is not end-to-end encrypted.',
    'It is never sold or used for advertising, and there is no audience measurement.',
    'You can stop storing it online (Settings, Account), export it or delete your account at any time.',
  ],
};
