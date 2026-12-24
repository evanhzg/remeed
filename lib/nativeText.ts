import { isFr } from './i18n';

// Said only in the iPhone and Android app, about what it leaves to the web app (docs/NATIVE.md).

const fr = {
  rings: 'Ce téléphone fait sonner vos rappels lui-même, app fermée et sans connexion : prises, glycémies, changements de capteur ou de cathéter, rendez-vous, stock bas, étapes de vos objectifs.',
  ringsAhead: 'Ils sont prêts pour deux semaines au plus. Ouvrez remeed de temps en temps pour la suite, et après un changement fait sur un autre appareil. Rappel, pas un avis médical.',
  ringsWeb: 'Les messages, les nouvelles de votre cercle et les minuteurs partagés n’arrivent que sur remeed.fr, installé avec ses notifications activées. Si vous gardez les deux sur ce téléphone, vos rappels sonnent deux fois.',
  circleWeb: 'Cette application ne reçoit pas encore les nouvelles de votre cercle. Pour les avoir, installez aussi remeed.fr et activez ses notifications.',
  blocked: 'Les notifications de remeed sont bloquées. Autorisez-les dans les réglages du téléphone, puis revenez ici.',
  openSettings: 'Ouvrir les réglages',
  late: 'Pour économiser la batterie, Android peut faire sonner vos rappels jusqu’à une heure en retard. Autorisez remeed à sonner à l’heure.',
  onTime: 'Sonner à l’heure exacte',
  channel: 'Rappels',
  tellSignIn: 'Ce téléphone vous relance. Connectez-vous pour prévenir aussi quelqu’un.',
  test: 'Vos rappels sonneront comme ceci.',
  testSent: 'Il arrive dans 3 secondes.',
  onWeb: 'Cette page est sur remeed.fr, dans votre navigateur.',
  files: 'L’export et l’import de fichiers se font sur remeed.fr.',
  photo: 'Pour ajouter une photo, ouvrez cette page sur remeed.fr.',
  design: 'remeed design ne se prend pas dans l’application.',
};
const en: typeof fr = {
  rings: 'This phone rings your reminders by itself, with the app closed and no connection: doses, glucose checks, sensor and pump-site changes, appointments, low stock, steps of your goals.',
  ringsAhead: 'They are set for two weeks at most. Open remeed now and then for the next ones, and after a change made on another device. Reminder, not medical advice.',
  ringsWeb: 'Messages, news from your circle and shared timers only arrive on remeed.fr, installed with its notifications on. If you keep both on this phone, your reminders ring twice.',
  circleWeb: 'This app doesn’t receive news from your circle yet. To get it, also install remeed.fr and turn its notifications on.',
  blocked: 'Notifications from remeed are blocked. Allow them in the phone’s settings, then come back here.',
  openSettings: 'Open settings',
  late: 'To save battery, Android may ring your reminders up to an hour late. Allow remeed to ring on time.',
  onTime: 'Ring at the exact time',
  channel: 'Reminders',
  tellSignIn: 'This phone reminds you again. Sign in to also tell someone.',
  test: 'Your reminders will ring like this.',
  testSent: 'It arrives in 3 seconds.',
  onWeb: 'This page is on remeed.fr, in your browser.',
  files: 'Exporting and importing files is done on remeed.fr.',
  photo: 'To add a photo, open this page on remeed.fr.',
  design: 'remeed design can’t be taken out in the app.',
};
export const tna = isFr ? fr : en;
