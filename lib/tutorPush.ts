// Notifications about a Meedling (a minor's account) and its tutors, for the push function: who hears what,
// in plain words. Nothing about health, and no detail on a lock screen beyond first names. Pure and unit-tested.
import type { Push } from './pushPlan';

export type NewsKind = 'joined' | 'left' | 'opened' | 'code' | 'code_all' | 'consent_yes' | 'consent_no' | 'delete_asked' | 'delete_cancelled' | 'deleted';
/** `mine`: told to the Meedling themselves; otherwise to one of the tutors. (public.tutor_news_due) */
export type TutorNews = { id: number; user_id: string; mine: boolean; kind: NewsKind; minor: string; actor: string };

type Words = Record<NewsKind, { mine: (who: string) => string; other: (who: string, minor: string) => string }>;

const fr: Words = {
  joined: { mine: (w) => `${w} est maintenant ton Meed Tutor.`, other: (w, m) => `${w} est maintenant Meed Tutor de ${m}.` },
  left: { mine: (w) => `${w} n'est plus ton Meed Tutor.`, other: (w, m) => `${w} n'est plus Meed Tutor de ${m}.` },
  opened: { mine: () => 'Un téléphone vient d’être relié à ton compte.', other: (_, m) => `Un téléphone vient d'être relié au compte de ${m}.` },
  code: { mine: (w) => `${w} a créé un code pour relier un téléphone à ton compte.`, other: (w, m) => `${w} a créé un code pour relier un téléphone au compte de ${m}.` },
  code_all: { mine: (w) => `${w} a déconnecté tes appareils et créé un nouveau code.`, other: (w, m) => `${w} a déconnecté les appareils de ${m} et créé un nouveau code.` },
  consent_yes: { mine: (w) => `${w} a accepté l'enregistrement en ligne de tes données.`, other: (w, m) => `${w} a accepté l'enregistrement en ligne des données de ${m}.` },
  consent_no: { mine: (w) => `${w} a arrêté l'enregistrement en ligne de tes données.`, other: (w, m) => `${w} a arrêté l'enregistrement en ligne des données de ${m}.` },
  delete_asked: { mine: (w) => `${w} a demandé la suppression de ton compte.`, other: (w, m) => `${w} a demandé la suppression du compte de ${m}. Vous pouvez l'arrêter.` },
  delete_cancelled: { mine: (w) => `${w} a annulé la suppression de ton compte.`, other: (w, m) => `${w} a annulé la suppression du compte de ${m}.` },
  deleted: { mine: () => 'Ton compte a été supprimé.', other: (_, m) => `Le compte de ${m} a été supprimé.` },
};

const en: Words = {
  joined: { mine: (w) => `${w} is now your Meed Tutor.`, other: (w, m) => `${w} is now a Meed Tutor of ${m}.` },
  left: { mine: (w) => `${w} is no longer your Meed Tutor.`, other: (w, m) => `${w} is no longer a Meed Tutor of ${m}.` },
  opened: { mine: () => 'A phone was just linked to your account.', other: (_, m) => `A phone was just linked to ${m}'s account.` },
  code: { mine: (w) => `${w} made a code to link a phone to your account.`, other: (w, m) => `${w} made a code to link a phone to ${m}'s account.` },
  code_all: { mine: (w) => `${w} signed your devices out and made a new code.`, other: (w, m) => `${w} signed ${m}'s devices out and made a new code.` },
  consent_yes: { mine: (w) => `${w} agreed to your data being stored online.`, other: (w, m) => `${w} agreed to ${m}'s data being stored online.` },
  consent_no: { mine: (w) => `${w} stopped the online storage of your data.`, other: (w, m) => `${w} stopped the online storage of ${m}'s data.` },
  delete_asked: { mine: (w) => `${w} asked for your account to be deleted.`, other: (w, m) => `${w} asked for ${m}'s account to be deleted. You can stop it.` },
  delete_cancelled: { mine: (w) => `${w} cancelled the deletion of your account.`, other: (w, m) => `${w} cancelled the deletion of ${m}'s account.` },
  deleted: { mine: () => 'Your account was deleted.', other: (_, m) => `${m}'s account was deleted.` },
};

/** One line of what happened. In the app the reader may be the one who did it (`me`). */
export function newsLine(n: Pick<TutorNews, 'mine' | 'kind' | 'minor' | 'actor'>, lang: 'fr' | 'en'): string {
  const someone = lang === 'fr' ? "Quelqu'un" : 'Someone';
  const w = (lang === 'fr' ? fr : en)[n.kind];
  return n.mine ? w.mine(n.actor || someone) : w.other(n.actor || someone, n.minor || (lang === 'fr' ? 'votre enfant' : 'your child'));
}

export const tutorPush = (n: TutorNews, lang: 'fr' | 'en'): Push => ({ key: `tutor:${n.id}`, title: 'remeed', body: newsLine(n, lang), url: '/tutors' });

/** `shares` without the ones that are over. */
export function openShares<T extends { owner_id: string; member_id: string }>(shares: T[], ended: { owner_id: string; member_id: string }[]): T[] {
  if (!ended.length) return shares;
  const over = new Set(ended.map((e) => `${e.owner_id}|${e.member_id}`));
  return shares.filter((s) => !over.has(`${s.owner_id}|${s.member_id}`));
}
