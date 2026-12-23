// Words of "Tout va bien ?" and of phones gone silent (app/allwell.tsx, components/Checkin.tsx).
import { dateLocale, isFr } from './i18n';

const clock = (iso: string) => {
  const d = new Date(iso);
  const time = d.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString(dateLocale, { weekday: 'long' })} ${time}`;
};

/** "à 14:10", "lundi à 14:10": after a verb. */
const when = (iso: string) => {
  const d = new Date(iso);
  const time = `${isFr ? 'à' : 'at'} ${d.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' })}`;
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString(dateLocale, { weekday: 'long' })} ${time}`;
};

const en = {
  title: 'Are you OK?',
  signIn: 'Sign in first: the question goes through your account.',
  failed: 'That didn’t go through. Check the connection, then try again.',
  // To me
  asksYou: (name: string): string => `${name} asks if you’re OK`,
  at: (iso: string): string => clock(iso),
  yes: 'Yes, I’m OK',
  help: 'I need help',
  note: 'A word with it (optional)',
  notSent: 'Your answer may not have left. Answer here.',
  consent: 'Your answer would be kept online for 7 days, and you haven’t agreed to online storage. You can agree, or call instead.',
  gone: 'This question is no longer there.',
  callFirst: 'If it can’t wait, call now',
  sending: 'Your call for help is on its way…',
  unsure: 'We don’t know whether your call for help left. Call, or send it again from here.',
  helpSent: (names: string): string => `Your call for help was sent to ${names}. That doesn’t mean it has been seen.`,
  unreached: (names: string): string => `No notification can reach ${names} at the moment: call.`,
  better: 'I’m better: say so',
  // Emergencies
  emergency: 'remeed doesn’t replace the emergency services. In danger, call.',
  call15: 'Call 15',
  call112: 'Call 112',
  // About someone
  needsHelp: (name: string): string => `${name} needs help`,
  call: 'Call',
  callName: (name: string): string => `Call ${name}`,
  number: (name: string): string => `${name}’s number`,
  numberHint: 'Kept on this device only.',
  addNumber: 'Add their number',
  save: 'Save',
  ask: 'Ask',
  askName: (name: string): string => `Ask ${name}: are you OK?`,
  askAgain: 'Ask again',
  sent: (iso: string): string => `Sent ${when(iso)}`,
  arrived: (iso: string): string => `Arrived on their phone ${when(iso)}`,
  late: 'No answer yet. Their phone may be far away, or silent.',
  ok: (iso: string): string => `“I’m OK”, ${clock(iso)}`,
  helpAt: (iso: string): string => `“I need help”, ${clock(iso)}`,
  tooMany: 'That’s 6 in an hour. If you’re worried, call.',
  // Sections
  askTitle: 'Ask someone',
  askHint: 'During their quiet hours, the question waits until they end. They may also have turned these notifications off. An answer is kept for 7 days, only between the two of you.',
  tellTitle: 'Say that I’m OK',
  tellHint: 'Without being asked: “All is well”, to the people you choose.',
  tell: 'Say it',
  told: 'Sent.',
  helpTitle: 'If I need help',
  helpHint: 'When you answer “I need help”, whoever asked is told. Choose who else is, among the people you share with.',
  helpersTold: (names: string): string => `Also told: ${names}.`,
  mute: (name: string): string => `Notify me when ${name} asks, or says they’re OK`,
  muteHint: 'A call for help always notifies you.',
  nobody: 'Nobody yet: this works between two people when one shares something with the other.',
  circle: 'My circle',
  someone: 'Someone',
  and: ' and ',
  // Silent phones
  silentMe: 'Your reminders can’t ring',
  silentMeBody: 'None of your devices can receive notifications at the moment. If it lasts 2 hours, the people who count on your reminders will see it, so that they can check on you.',
  silentFix: 'Notification settings',
  silent: (name: string): string => `None of ${name}’s devices can receive notifications at the moment. Their reminders may not ring: a message or a call can help.`,
};

const fr: typeof en = {
  title: 'Tout va bien ?',
  signIn: 'Connectez-vous d’abord : la question passe par votre compte.',
  failed: 'Ce n’est pas parti. Vérifiez la connexion, puis réessayez.',
  asksYou: (name) => `${name} demande si tout va bien`,
  at: (iso) => clock(iso),
  yes: 'Oui, tout va bien',
  help: 'J’ai besoin d’aide',
  note: 'Un mot avec (facultatif)',
  notSent: 'Votre réponse n’est peut-être pas partie. Répondez ici.',
  consent: 'Votre réponse serait gardée en ligne 7 jours, et vous n’avez pas accepté l’enregistrement en ligne. Vous pouvez l’accepter, ou plutôt appeler.',
  gone: 'Cette question n’est plus là.',
  callFirst: 'Si ça ne peut pas attendre, appelez',
  sending: 'Votre appel à l’aide est en train de partir…',
  unsure: 'Nous ne savons pas si votre appel à l’aide est parti. Appelez, ou renvoyez-le d’ici.',
  helpSent: (names) => `Votre appel à l’aide a été envoyé à ${names}. Cela ne veut pas dire qu’on l’a vu.`,
  unreached: (names) => `Aucune notification ne peut arriver chez ${names} en ce moment : appelez.`,
  better: 'Ça va mieux : le dire',
  emergency: 'remeed ne remplace pas les secours. En cas de danger, appelez.',
  call15: 'Appeler le 15',
  call112: 'Appeler le 112',
  needsHelp: (name) => `${name} a besoin d’aide`,
  call: 'Appeler',
  callName: (name) => `Appeler ${name}`,
  number: (name) => `Numéro de ${name}`,
  numberHint: 'Gardé sur cet appareil seulement.',
  addNumber: 'Ajouter son numéro',
  save: 'Enregistrer',
  ask: 'Demander',
  askName: (name) => `Demander à ${name} : tout va bien ?`,
  askAgain: 'Redemander',
  sent: (iso) => `Envoyée ${when(iso)}`,
  arrived: (iso) => `Arrivée sur son téléphone ${when(iso)}`,
  late: 'Pas encore de réponse. Son téléphone est peut-être loin, ou silencieux.',
  ok: (iso) => `« Tout va bien », ${clock(iso)}`,
  helpAt: (iso) => `« J’ai besoin d’aide », ${clock(iso)}`,
  tooMany: 'C’est la limite : 6 par heure. En cas d’inquiétude, appelez.',
  askTitle: 'Demander à quelqu’un',
  askHint: 'Pendant ses heures calmes, la question attend leur fin. La personne a aussi pu couper ces notifications. Une réponse est gardée 7 jours, entre vous deux seulement.',
  tellTitle: 'Dire que tout va bien',
  tellHint: 'Sans qu’on vous le demande : « Tout va bien », aux personnes de votre choix.',
  tell: 'Le dire',
  told: 'C’est envoyé.',
  helpTitle: 'Si j’ai besoin d’aide',
  helpHint: 'Quand vous répondez « J’ai besoin d’aide », la personne qui a demandé est prévenue. Choisissez qui d’autre l’est, parmi les personnes avec qui vous partagez.',
  helpersTold: (names) => `Aussi prévenu·es : ${names}.`,
  mute: (name) => `Me notifier quand ${name} demande, ou dit que tout va bien`,
  muteHint: 'Un appel à l’aide vous est toujours notifié.',
  nobody: 'Personne pour l’instant : cela marche entre deux personnes quand l’une partage quelque chose avec l’autre.',
  circle: 'Mon cercle',
  someone: 'Quelqu’un',
  and: ' et ',
  silentMe: 'Vos rappels ne peuvent pas sonner',
  silentMeBody: 'Aucun de vos appareils ne peut recevoir de notifications en ce moment. Si cela dure 2 heures, les personnes qui comptent sur vos rappels le verront, pour pouvoir prendre de vos nouvelles.',
  silentFix: 'Réglages des notifications',
  silent: (name) => `Aucun appareil de ${name} ne peut recevoir de notifications en ce moment. Ses rappels ne sonnent peut-être pas : un message ou un appel peut aider.`,
};

export const tok = isFr ? fr : en;
export const listed = (names: string[]) => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + tok.and + names[names.length - 1]);
