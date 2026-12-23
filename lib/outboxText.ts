// Words of messages that haven't left yet (lib/outbox.ts).
import { isFr } from './i18n';
import type { Why } from './outbox';

const en = {
  sending: 'Sending…',
  waiting: 'Sending. It will leave by itself when the connection is back.',
  notSent: 'Not sent',
  retry: 'Try again',
  remove: 'Delete',
  why: {
    access: 'This discussion is no longer shared with you.',
    consent: 'Online storage is off for this space.',
    long: 'This message can’t be sent as it is: too long, or its reminder is too far away.',
    photos: 'This space has too many photos: delete older ones first.',
    lost: 'Its photo is no longer on this device.',
    other: 'The server refused it.',
  } satisfies Record<Why, string> as Record<Why, string>,
  notice: (n: number): string => (n > 1 ? `${n} messages were not sent` : 'A message was not sent'),
  see: 'See',
};
const fr: typeof en = {
  sending: 'En cours d’envoi',
  waiting: 'En cours d’envoi. Il partira tout seul au retour de la connexion.',
  notSent: 'Pas envoyé',
  retry: 'Réessayer',
  remove: 'Supprimer',
  why: {
    access: 'Cette discussion n’est plus partagée avec vous.',
    consent: 'L’enregistrement en ligne est coupé pour cet espace.',
    long: 'Ce message ne peut pas partir tel quel : trop long, ou son rappel est trop loin.',
    photos: 'Cet espace a trop de photos : supprimez-en d’anciennes d’abord.',
    lost: 'Sa photo n’est plus sur cet appareil.',
    other: 'Le serveur l’a refusé.',
  },
  notice: (n) => (n > 1 ? `${n} messages ne sont pas partis` : 'Un message n’est pas parti'),
  see: 'Voir',
};
export const tob = isFr ? fr : en;
