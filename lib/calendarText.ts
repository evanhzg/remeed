// Words of the calendar in Plan (calendar.ts).
import { isFr } from './i18n';

const en = {
  tab: 'Calendar',
  modes: { month: 'Month', week: 'Week', list: 'Upcoming' },
  prev: { month: 'Previous month', week: 'Previous week', list: '' },
  next: { month: 'Next month', week: 'Next week', list: '' },
  today: 'Today',
  allDay: 'All day',
  daily: 'Every day',
  late: 'Late',
  done: 'Done',
  proposed: 'Proposed date',
  runsOut: (name: string) => `${name} runs out`,
  target: 'Goal date',
  chapter: 'Chapter',
  nothing: 'Nothing on this day.',
  nothingAhead: 'Nothing planned in the next 3 months.',
  nothingWeek: 'Nothing else this week.',
  addReminder: 'Reminder',
  addAppointment: 'Appointment',
  dayLabel: (day: string, n: number) => `${day}, ${n === 0 ? 'nothing' : n === 1 ? '1 thing' : `${n} things`}`,
  hint: 'Reminders, appointments, stock changes and run-outs, and goal steps with a date. Tap one to open it.',
};

const fr: typeof en = {
  tab: 'Calendrier',
  modes: { month: 'Mois', week: 'Semaine', list: 'À venir' },
  prev: { month: 'Mois précédent', week: 'Semaine précédente', list: '' },
  next: { month: 'Mois suivant', week: 'Semaine suivante', list: '' },
  today: "Aujourd'hui",
  allDay: 'Journée',
  daily: 'Chaque jour',
  late: 'En retard',
  done: 'Fait',
  proposed: 'Date proposée',
  runsOut: (name) => `Fin du stock : ${name}`,
  target: "Date de l'objectif",
  chapter: 'Chapitre',
  nothing: 'Rien ce jour-là.',
  nothingAhead: 'Rien de prévu dans les 3 prochains mois.',
  nothingWeek: 'Rien d’autre cette semaine.',
  addReminder: 'Rappel',
  addAppointment: 'Rendez-vous',
  dayLabel: (day, n) => `${day}, ${n === 0 ? 'rien' : n === 1 ? '1 élément' : `${n} éléments`}`,
  hint: "Rappels, rendez-vous, changements et fins de stock, et étapes d'objectifs datées. Touchez-en un pour l'ouvrir.",
};

export const tcal = isFr ? fr : en;
