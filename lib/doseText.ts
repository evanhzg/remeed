// Words for doses that don't vanish: a ring caught up later, a flight, a last visit, reminders that
// follow the medicine. They record what was done; they never say what to take.
import { dateLocale, isFr } from './i18n';

const day = (ms: number) => new Date(ms).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short' });

const en = {
  missed: (when: string) => `Not ticked · ${when}`,
  yesterday: (time: string) => `yesterday ${time}`,
  takenLate: 'Taken late',
  doneLate: 'Done late',
  skippedDose: 'Skipped',
  skippedOther: 'Skipped',
  skipped: (title: string, _medicine: boolean) => `${title}: skipped`,
  done: (title: string) => `${title}: done`,
  doneOn: (ms: number) => `Done ${day(ms)}`,
  doneGroup: 'Done',
  zone: (hours: number | null) => `Time zone changed since this was last ticked${hours === null ? '' : ` (${hours < 1 ? 'less than 1' : hours} h ago)`}.`,
  nothing: 'Nothing is waiting for an answer on this reminder.',
  notThisTime: 'Set aside for this time. Nothing more to do.',
  lastVisit: 'Date of your last visit',
  nextVisit: 'Date of the next appointment',
  future: '“Done on” can’t be a date to come.',
  updated: (times: string) => (times ? `Reminders updated: ${times}` : 'Intake reminders removed'),
  see: 'See',
};

const fr: typeof en = {
  missed: (when) => `Non coché · ${when}`,
  yesterday: (time) => `hier ${time}`,
  takenLate: 'Pris en retard',
  doneLate: 'Fait en retard',
  skippedDose: 'Non pris',
  skippedOther: 'Pas fait',
  skipped: (title, medicine) => `${title} : ${medicine ? 'non pris' : 'pas fait'}`,
  done: (title) => `${title} : fait`,
  doneOn: (ms) => `Fait le ${day(ms)}`,
  doneGroup: 'Faits',
  zone: (hours) => `Fuseau horaire changé depuis la dernière fois${hours === null ? '' : ` (il y a ${hours < 1 ? 'moins d’1' : hours} h)`}.`,
  nothing: 'Aucune réponse n’est attendue pour ce rappel.',
  notThisTime: 'Mis de côté pour cette fois. Rien de plus à faire.',
  lastVisit: 'Date de votre dernière visite',
  nextVisit: 'Date du prochain rendez-vous',
  future: '« Fait le » ne peut pas être une date à venir.',
  updated: (times) => (times ? `Rappels mis à jour : ${times}` : 'Rappels de prise supprimés'),
  see: 'Voir',
};

export const tdose = isFr ? fr : en;
