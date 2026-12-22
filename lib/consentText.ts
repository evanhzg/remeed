// The words of the consent to online storage: the screen (app/consent.tsx), Réglages → Compte, and the
// quiet lines where a feature needs it. `terms` is what the person agrees to: another meaning needs
// another CONSENT_VERSION (lib/consent.ts), which asks again. It must say the same as "Vos données"
// in lib/legalText.ts.
import { dateLocale, isFr } from './i18n';

const day = (iso: string) => new Date(iso).toLocaleDateString(dateLocale, { day: 'numeric', month: 'long', year: 'numeric' });

export const consentFr = {
  terms: {
    title: 'Enregistrer vos données en ligne ?',
    intro: "Vous avez un compte. Pour l'instant, ce que vous notez reste sur cet appareil. Voulez-vous aussi l'enregistrer en ligne ? remeed marche dans les deux cas.",
    introStored: "Jusqu'ici, ce que vous notiez était enregistré en ligne avec votre compte. Nous vous demandons maintenant votre accord. En attendant votre réponse, plus rien n'est envoyé et rien n'est effacé.",
    sections: [
      {
        title: 'Ce qui serait enregistré',
        lines: [
          "Santé : mesures et ressentis, glycémies, insuline, repas, questionnaires et plan de soutien, rappels et prises, ordonnances, rendez-vous, carte d'urgence, frais de santé, et les lectures d'un capteur si vous en reliez un.",
          'Quotidien : stock, listes, objectifs, réglages, et les messages et photos de vos discussions.',
          "Les photos d'ordonnances restent sur l'appareil.",
        ],
      },
      {
        title: 'Pourquoi',
        lines: ['Les retrouver sur vos autres appareils, faire sonner vos rappels, relier un capteur ou le widget, et partager avec votre cercle. Rien d’autre : ni publicité, ni vente.'],
      },
      { title: 'Où', lines: ['Chez Supabase, sur des serveurs à Francfort, en Allemagne.', "Cet hébergeur n'est pas certifié pour les données de santé en France (certification HDS)."] },
      {
        title: 'Qui peut les lire',
        lines: [
          'Vous, et les personnes de votre cercle, seulement pour ce que vous cochez.',
          "Il n'y a pas de chiffrement de bout en bout : la personne qui gère remeed peut techniquement y accéder.",
        ],
      },
      { title: 'Combien de temps', lines: ['Tant que vous êtes d’accord et que votre compte existe.'] },
      {
        title: "Changer d'avis",
        lines: [
          "Quand vous voulez : Réglages → Compte → « Ne plus stocker en ligne ». Tout est d'abord copié sur votre appareil, puis effacé en ligne. Votre compte reste.",
          "Avant 15 ans, il faut aussi l'accord d'un parent.",
        ],
      },
    ],
    box: "J'accepte que mes données de santé soient enregistrées en ligne par remeed, comme décrit ici.",
  },
  accept: 'Accepter et synchroniser',
  keep: 'Garder sur cet appareil',
  needBox: 'Pour accepter, cochez d’abord la case. Sinon, choisissez « Garder sur cet appareil ».',
  keepHint: 'Sans enregistrement en ligne, vos rappels ne sonnent pas en notification, et le capteur, le widget et le partage attendent. Le reste marche. Vous pourrez changer d’avis dans Réglages → Compte.',
  more: 'Lire « Vos données » en entier',
  failed: "Votre réponse n'a pas pu être enregistrée. Vérifiez la connexion et réessayez. En attendant, rien n'est envoyé.",
  oldText: "Ce texte a changé : fermez puis rouvrez l'app pour lire le nouveau.",
  given: (iso: string) => `Vous avez accepté le ${day(iso)}.`,

  card: 'Enregistrement en ligne',
  yes: 'Vos données sont aussi enregistrées en ligne.',
  no: "Vos données restent sur cet appareil. Rien n'est enregistré en ligne.",
  ask: "Vous n'avez pas encore répondu. En attendant, plus rien n'est envoyé, et rien n'est effacé.",
  open: 'Voir et choisir',
  read: "Relire ce que j'ai accepté",
  onlyHere: 'Pensez à garder une copie : Réglages → Mes données → Exporter.',

  stop: 'Ne plus stocker en ligne',
  stopTitle: 'Ne plus stocker en ligne ?',
  stopLines: [
    'Vos données sont copiées sur cet appareil, puis effacées en ligne. Votre compte reste.',
    "S'arrêtent : la synchronisation, vos rappels en notification, le capteur, le widget et le partage avec votre cercle.",
    'Ne sont pas copiés sur cet appareil : les messages et leurs photos, et les lectures du capteur de plus de 30 jours. Pour les garder, préparez un fichier avant.',
  ],
  stopConfirm: 'Copier ici, puis effacer en ligne',
  cancel: 'Annuler',
  copying: 'Copie sur cet appareil…',
  erasing: 'Effacement en ligne…',
  stopped: "C'est fait : vos données sont sur cet appareil, et plus rien n'est en ligne.",
  notCopied: "Tout n'a pas pu être copié sur cet appareil : rien n'a été effacé en ligne. Vérifiez la connexion et la place libre, puis réessayez.",
  notErased: "Vos données sont copiées ici, mais l'effacement en ligne n'a pas été confirmé. Vérifiez la connexion et réessayez.",
  otherAccount: "Cet appareil contient les données d'un autre compte : réglez ce point d'abord dans Réglages → Compte.",

  copyTitle: 'Tout ce qui est en ligne',
  copyHint: 'Un fichier avec tout ce que remeed garde en ligne sur vous, messages et photos compris. Il n’est pas protégé : gardez-le en lieu sûr.',
  copyPrepare: 'Préparer le fichier',
  copyBusy: (n: number) => (n ? `Préparation… ${n}` : 'Préparation…'),
  copySave: 'Enregistrer le fichier',
  copyFailed: "Le fichier n'a pas pu être préparé en entier. Vérifiez la connexion et réessayez.",

  needPush: "Pour que vos rappels sonnent ici, ils doivent être enregistrés en ligne : c'est de là que partent les notifications.",
  pushOthers: 'Les notifications des personnes qui partagent avec vous marchent sans cela.',
  needSensor: "Les lectures d'un capteur passent par votre compte : il faut accepter l'enregistrement en ligne.",
  needWidget: "Le widget lit vos données en ligne : il faut accepter leur enregistrement.",
  needShare: "Pour partager avec vos proches, vos données doivent être enregistrées en ligne. Voir l'espace de quelqu'un d'autre ne le demande pas.",
  needThread: 'Vos discussions sont enregistrées en ligne : il faut l’accepter pour écrire ici.',
};

export const consentEn: typeof consentFr = {
  terms: {
    title: 'Store your data online?',
    intro: 'You have an account. For now, what you note stays on this device. Do you also want it stored online? remeed works either way.',
    introStored: 'Until now, what you noted was stored online with your account. We now ask for your agreement. Until you answer, nothing more is sent and nothing is erased.',
    sections: [
      {
        title: 'What would be stored',
        lines: [
          'Health: measures and how you feel, glucose, insulin, meals, questionnaires and support plan, reminders and doses, prescriptions, appointments, emergency card, health costs, and the readings of a sensor if you link one.',
          'Everyday: stock, lists, goals, settings, and the messages and photos of your discussions.',
          'Photos of prescriptions stay on the device.',
        ],
      },
      { title: 'Why', lines: ['To find it on your other devices, ring your reminders, link a sensor or the widget, and share with your circle. Nothing else: no ads, nothing sold.'] },
      { title: 'Where', lines: ['With Supabase, on servers in Frankfurt, Germany.', 'This host is not certified for health data in France (HDS certification).'] },
      {
        title: 'Who can read it',
        lines: ['You, and the people in your circle, only for what you tick.', 'It is not end-to-end encrypted: the person who runs remeed can technically access it.'],
      },
      { title: 'How long', lines: ['As long as you agree and your account exists.'] },
      {
        title: 'Changing your mind',
        lines: [
          'Whenever you want: Settings → Account → “Stop storing online”. Everything is first copied to your device, then erased online. Your account stays.',
          "Under 15, a parent's agreement is needed too.",
        ],
      },
    ],
    box: 'I agree that remeed stores my health data online, as described here.',
  },
  accept: 'Agree and sync',
  keep: 'Keep on this device',
  needBox: 'To agree, tick the box first. Otherwise choose “Keep on this device”.',
  keepHint: 'Without online storage, your reminders do not ring as notifications, and the sensor, the widget and sharing wait. The rest works. You can change your mind in Settings → Account.',
  more: 'Read “Your data” in full (French)',
  failed: 'Your answer could not be saved. Check the connection and try again. Meanwhile nothing is sent.',
  oldText: 'This text has changed: close and reopen the app to read the new one.',
  given: (iso) => `You agreed on ${day(iso)}.`,

  card: 'Online storage',
  yes: 'Your data is also stored online.',
  no: 'Your data stays on this device. Nothing is stored online.',
  ask: 'You have not answered yet. Meanwhile nothing more is sent, and nothing is erased.',
  open: 'See and choose',
  read: 'Read again what I agreed to',
  onlyHere: 'Remember to keep a copy: Settings → My data → Export.',

  stop: 'Stop storing online',
  stopTitle: 'Stop storing online?',
  stopLines: [
    'Your data is copied to this device, then erased online. Your account stays.',
    'This stops: syncing, your reminders as notifications, the sensor, the widget and sharing with your circle.',
    'Not copied to this device: messages and their photos, and sensor readings older than 30 days. To keep them, prepare a file first.',
  ],
  stopConfirm: 'Copy here, then erase online',
  cancel: 'Cancel',
  copying: 'Copying to this device…',
  erasing: 'Erasing online…',
  stopped: 'Done: your data is on this device, and nothing is online any more.',
  notCopied: 'Not everything could be copied to this device, so nothing was erased online. Check the connection and the free space, then try again.',
  notErased: 'Your data is copied here, but erasing it online was not confirmed. Check the connection and try again.',
  otherAccount: "This device holds another account's data: sort that out first in Settings → Account.",

  copyTitle: 'Everything that is online',
  copyHint: 'A file with everything remeed holds online about you, messages and photos included. It is not protected: keep it somewhere safe.',
  copyPrepare: 'Prepare the file',
  copyBusy: (n) => (n ? `Preparing… ${n}` : 'Preparing…'),
  copySave: 'Save the file',
  copyFailed: 'The file could not be prepared in full. Check the connection and try again.',

  needPush: 'For your reminders to ring here, they have to be stored online: that is where notifications are sent from.',
  pushOthers: 'Notifications about people who share with you work without it.',
  needSensor: 'Sensor readings go through your account: you need to agree to online storage.',
  needWidget: 'The widget reads your data online: you need to agree to it being stored.',
  needShare: "To share with people close to you, your data has to be stored online. Seeing someone else's space does not need it.",
  needThread: 'Your discussions are stored online: you need to agree to write here.',
};

export const tco = isFr ? consentFr : consentEn;
