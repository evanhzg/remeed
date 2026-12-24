import { isFr } from './i18n';

// Said only in the iPhone and Android app, about what it leaves to the web app (docs/NATIVE.md).

const fr = {
  noRing: 'Vos rappels ne sonnent pas encore dans cette application. Ils sont bien affichés ici, mais pour les entendre, gardez remeed.fr installé avec ses notifications activées.',
  onWeb: 'Cette page est sur remeed.fr, dans votre navigateur.',
  files: 'L’export et l’import de fichiers se font sur remeed.fr.',
  photo: 'Pour ajouter une photo, ouvrez cette page sur remeed.fr.',
  design: 'remeed design ne se prend pas dans l’application.',
};
const en: typeof fr = {
  noRing: 'Your reminders don’t ring in this app yet. They are shown here, but to be alerted, keep remeed.fr installed with its notifications on.',
  onWeb: 'This page is on remeed.fr, in your browser.',
  files: 'Exporting and importing files is done on remeed.fr.',
  photo: 'To add a photo, open this page on remeed.fr.',
  design: 'remeed design can’t be taken out in the app.',
};
export const tna = isFr ? fr : en;
