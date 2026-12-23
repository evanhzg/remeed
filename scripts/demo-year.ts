// A made-up person and the year they noted, for the test account of dev.remeed.fr
// (npm run dev:db -- demo). Nothing here is anyone's: names, figures and visits are invented by
// the random numbers below, always the same ones for the same day. Not part of the app.
// Types only are imported: node runs this file as it is.
import type { Check, TestResult } from '../lib/care.ts';
import type { Cost } from '../lib/costs.ts';
import type { Entry } from '../lib/diabetes.ts';
import type { Goal, Step } from '../lib/goals.ts';
import type { List, ListItem } from '../lib/lists.ts';
import type { Food, Meal } from '../lib/meals.ts';
import type { Item } from '../lib/predict.ts';
import type { Rx } from '../lib/prescriptions.ts';
import type { Reminder } from '../lib/reminders.ts';
import type { Move } from '../lib/store.ts';
import type { Visit } from '../lib/visits.ts';
import type { Exercise } from '../lib/workout.ts';

export type Row = { store: string; id: string; data: unknown };
export type Message = { thread: string; mine: boolean; body: string; at: string };

export const DAYS = 365;
/** Sensor readings: what a phone keeps, and a few days more. */
const SENSOR_DAYS = 35;
const DAY = 86_400_000;
const MIN = 60_000;

/** Always the same numbers for the same seed. */
function dice(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const rows = (store: string, list: { id: string }[]): Row[] => list.map((data) => ({ store, id: data.id, data }));

/** `me`: the account's id, for what it ticked. The computer's time zone is the person's. */
export function demoYear(now: number, me: string): { records: Row[]; messages: Message[] } {
  const base = new Date(now);
  /** Noon-safe: `ago` calendar days before today, at h:m local. */
  const at = (ago: number, h = 12, m = 0) => new Date(base.getFullYear(), base.getMonth(), base.getDate() - ago, h, m).getTime();
  const day = (ago: number) => keyOf(new Date(at(ago)));
  const past = (t: number) => t <= now;
  const iso = (t: number) => new Date(t).toISOString();

  const entries: Entry[] = [];
  const moves: Move[] = [];
  const tracks: (Check | TestResult)[] = [];
  const closed: string[] = [];
  const doses: Record<string, { planned: number; taken: number; onTime: number }> = {};
  const lastDone: Record<string, number[]> = {};
  const kept: Record<string, string> = {};
  const did = (id: string, t: number) => (lastDone[id] ??= []).push(t);

  /* ---------- Food ---------- */
  const food = (id: string, name: string, carbs: number, portionLabel: string): Food => ({ id: `f-${id}`, name, carbs, portionLabel, uses: 0 });
  const foods = [
    food('pain', 'Pain complet', 24, 'tranche'), food('porridge', 'Porridge', 38, 'bol'), food('yaourt', 'Yaourt nature', 6, 'pot'), food('pomme', 'Pomme', 17, 'fruit'),
    food('banane', 'Banane', 23, 'fruit'), food('pates', 'Pâtes', 55, 'assiette'), food('riz', 'Riz basmati', 48, 'assiette'), food('lentilles', 'Lentilles', 32, 'assiette'),
    food('pizza', 'Pizza', 82, 'pizza'), food('soupe', 'Soupe de légumes', 14, 'bol'), food('choco', 'Chocolat noir', 9, '2 carrés'), food('crepe', 'Crêpe', 21, 'crêpe'),
    food('salade', 'Salade composée', 18, 'assiette'), food('jus', "Jus d'orange", 20, 'verre'),
  ];
  const menu: Record<'matin' | 'midi' | 'soir', [string, string[], number][]> = {
    matin: [['Porridge et banane', ['porridge', 'banane'], 5], ['Tartines', ['pain', 'pain'], 4], ['Yaourt et pomme', ['yaourt', 'pomme'], 2]],
    midi: [['Riz et légumes', ['riz'], 4], ['Salade composée', ['salade', 'pain'], 3], ['Pâtes', ['pates'], 3], ['Lentilles', ['lentilles', 'pain'], 2]],
    soir: [['Soupe et tartine', ['soupe', 'pain'], 4], ['Pâtes', ['pates'], 2], ['Pizza', ['pizza'], 1], ['Crêpes', ['crepe', 'crepe'], 1], ['Riz et légumes', ['riz', 'yaourt'], 3]],
  };
  const carbsOf = (ids: string[]) => ids.reduce((n, id) => n + foods.find((f) => f.id === `f-${id}`)!.carbs, 0);
  const meals: Meal[] = [['Porridge et banane', ['porridge', 'banane']], ['Riz et légumes', ['riz']], ['Soupe et tartine', ['soupe', 'pain']], ['Lentilles', ['lentilles', 'pain']], ['Pâtes', ['pates']]]
    .map(([name, ids], i) => ({ id: `m-${i}`, name: name as string, items: (ids as string[]).map((id) => ({ foodId: `f-${id}`, portions: 1 })), uses: 0 }));

  /* ---------- Stock ---------- */
  const item = (id: string, name: string, more: Partial<Item>): Item => ({ id: `i-${id}`, name, icon: 'cube', unit: 'pcs', qty: 0, minQty: 1, leadDays: 7, createdAt: at(DAYS, 9), ...more });
  const items = {
    rapid: item('rapide', 'Insuline rapide (démo)', { type: 'insulin', icon: 'eyedrop', unit: 'stylos', qty: 6, minQty: 2, leadDays: 10, usagePerDay: 0.08, expiresAt: at(-210), box: { size: 5 }, details: { kind: 'rapid', format: 'pen', unitsPerContainer: 300, openedAt: at(9, 8), openDays: 28 } }),
    basal: item('lente', 'Insuline lente (démo)', { type: 'insulin', icon: 'eyedrop', unit: 'stylos', qty: 4, minQty: 1, leadDays: 10, usagePerDay: 0.06, expiresAt: at(-300), box: { size: 5 }, details: { kind: 'basal', format: 'pen', unitsPerContainer: 300, openedAt: at(12, 21), openDays: 28 } }),
    needles: item('aiguilles', 'Aiguilles 4 mm', { type: 'supply', icon: 'remove', qty: 140, minQty: 20, usagePerDay: 4, box: { size: 100 } }),
    sensor: item('capteur', 'Capteur de glycémie', { type: 'sensor', icon: 'pulse', qty: 3, changeEveryDays: 14, lastChangedAt: at(5, 9), expiresAt: at(-120), box: { size: 1 }, details: { sites: ['armL', 'armR'] } }),
    strips: item('bandelettes', 'Bandelettes', { type: 'supply', icon: 'barcode', qty: 38, minQty: 25, usagePerDay: 2, expiresAt: at(-25), box: { size: 50 } }),
    vitamin: item('vitamine', 'Vitamine D', { type: 'medication', icon: 'medical', unit: 'gélules', qty: 0, minQty: 7, usagePerDay: 1, box: { size: 60 }, details: { times: ['08:15'] } }),
    magnesium: item('magnesium', 'Magnésium', { type: 'medication', icon: 'medical', unit: 'comprimés', qty: 0, minQty: 7, usagePerDay: 1, box: { size: 60 }, details: { times: ['21:30'] } }),
    sugar: item('sucre', 'Sucre à croquer', { type: 'other', qty: 2, minQty: 3, unit: 'boîtes', category: 'Voyage' }),
    sick: item('antidouleur', 'Contre la migraine (démo)', { type: 'medication', icon: 'medical', unit: 'comprimés', qty: 9, minQty: 4, private: true }),
  };
  const move = (id: string, i: Item, delta: number, reason: Move['reason'], t: number, more: Partial<Move> = {}) => moves.push({ id: `v-${id}`, itemId: i.id, delta, reason, at: t, ...more });

  /* ---------- Day by day ---------- */
  /** What each day was like, for what follows from it. */
  for (let ago = DAYS - 1; ago >= 0; ago--) {
    const d = new Date(at(ago));
    const k = keyOf(d);
    // One set of numbers per calendar day: running it again tomorrow doesn't rewrite the year.
    const r = dice([...k].reduce((n, c) => Math.imul(n, 31) + c.charCodeAt(0), 7));
    const between = (a: number, b: number) => a + r() * (b - a);
    const pick = <T>(list: [T, ...unknown[]][] | readonly T[]) => list[Math.floor(r() * list.length)];
    const weekend = d.getDay() % 6 === 0;
    const summer = d.getMonth() === 7 && d.getDate() >= 3 && d.getDate() <= 17;
    const flu = d.getMonth() === 1 && d.getDate() >= 9 && d.getDate() <= 13;
    // Better sleep makes a better day; the year slowly gets better too.
    const sleep = Math.round(clamp(between(5, 8.6) + (weekend ? 0.7 : 0) - (flu ? 1 : 0), 3.5, 10) * 2) / 2;
    const rested = (sleep - 7) / 2;
    const headache = r() < 0.07 + (sleep < 6 ? 0.2 : 0) ? Math.round(between(3, 8)) : 0;
    const progress = 1 - ago / DAYS;
    const mood = Math.round(clamp(3.1 + rested * 0.9 + progress * 0.6 - (headache ? 0.8 : 0) - (flu ? 1 : 0) + between(-0.8, 0.8), 1, 5));
    const level = 158 - progress * 14 - rested * 14 + (flu ? 45 : 0) + (summer ? -8 : 0);
    const enter = (id: string, h: number, m: number, e: Omit<Entry, 'id' | 'at'>, stray = 20) => {
      const t = at(ago, h, m) + Math.round(between(0, stray)) * MIN;
      if (past(t)) entries.push({ id: `e-${k}-${id}`, at: iso(t), ...e });
      return t;
    };
    const glucose = (id: string, h: number, m: number, shift: number, tag: Entry['tag']) => {
      let v = level + shift + between(-42, 42);
      if (r() < 0.05) v = between(52, 68);
      else if (r() < 0.05) v = between(255, 310);
      enter(id, h, m, { kind: 'glucose', value: Math.round(clamp(v, 48, 330)), tag });
    };

    // Three days a month hardly noted: life.
    const quiet = [6, 17, 25].includes(d.getDate());
    if (!quiet) {
      glucose('g1', 7, 30, -18, 'fasting');
      if (r() < 0.55) glucose('g2', 12, 0, 0, 'before_meal');
      if (r() < 0.5) glucose('g3', 14, 20, 26, 'after_meal');
      if (r() < 0.7) glucose('g4', 22, 20, 6, 'bedtime');
    }
    for (const [slot, h, m] of [['matin', weekend ? 9 : 7, 50], ['midi', 12, 30], ['soir', 19, 40]] as const) {
      if (r() < (quiet ? 0.7 : 0.06)) continue;
      let roll = r() * menu[slot].reduce((n, x) => n + x[2], 0);
      const [name, ids] = menu[slot].find((x) => (roll -= x[2]) < 0)!;
      const carbs = carbsOf(ids);
      const t = enter(`c-${slot}`, h, m, { kind: 'carbs', value: carbs, note: name });
      if (!past(t)) continue;
      entries.push({ id: `e-${k}-r-${slot}`, at: iso(t - 5 * MIN), kind: 'insulin', insulin: 'rapid', value: Math.max(1, Math.round((carbs / 11 + between(-0.6, 0.9)) * 2) / 2), tag: 'before_meal' });
      for (const id of ids) Object.assign(foods.find((f) => f.id === `f-${id}`)!, { lastUsed: iso(t) }).uses++;
      const saved = meals.find((x) => x.name === name);
      if (saved) Object.assign(saved, { lastUsed: iso(t) }).uses++;
    }
    const evening = r() < 0.96 ? enter('b', 20, 55, { kind: 'insulin', insulin: 'basal', value: 18, tag: 'bedtime' }, 25) : null;
    if (evening !== null && past(evening)) did('r-lente', evening);

    // Doses that come out of the stock, each on its reminder.
    let planned = 1;
    let taken = evening !== null && past(evening) ? 1 : 0;
    let onTime = taken;
    for (const [id, i, h, m, chance] of [['r-vitamine', items.vitamin, 8, 15, 0.93], ['r-magnesium', items.magnesium, 21, 30, 0.84]] as const) {
      if (past(at(ago, h, m))) planned++;
      if (r() > chance) continue;
      const late = r() < 0.1 ? 150 : 0;
      const t = at(ago, h, m) + Math.round(between(0, 40) + late) * MIN;
      if (!past(t)) continue;
      move(`${id}-${k}`, i, -1, 'use', t, { reminderId: id, occurrence: `${k} ${pad(h)}:${pad(m)}` });
      did(id, t);
      taken++;
      if (!late) onTime++;
    }
    if (ago < 60) doses[k] = { planned: Math.max(planned, taken), taken, onTime };

    // Walks, more often as the year goes.
    if (r() < 0.35 + progress * 0.35 && past(at(ago, 18, 50))) {
      const t = at(ago, 18, 10) + Math.round(between(0, 40)) * MIN;
      did('r-marche', t);
      // No stock behind it: remembered by meeds only (kept below).
      kept[`r:r-marche:${k}`] = k;
    }

    if (r() < (quiet ? 0.3 : 0.87) && past(at(ago, 20, 50))) {
      const values: Record<string, number> = {
        mood, energy: Math.round(clamp(5 + rested * 2 + (mood - 3) * 0.8 + between(-1.2, 1.2), 0, 10)), sleep,
        anxiety: Math.round(clamp(4.6 - progress * 1.4 - rested * 1.6 - (mood - 3) * 0.7 + between(-1.2, 1.2), 0, 10)), headache,
      };
      const notes = headache ? ['Mal de tête une bonne partie de la journée.', 'Migraine, écrans difficiles.'] : mood >= 4 ? ['Belle journée.', 'Marche au bord du canal.', 'Dîner avec des amis.'] : mood <= 2 ? ['Journée longue.', 'Fatigue, un peu de mal à me concentrer.'] : ['Rien de spécial.', 'Télétravail.'];
      const t = at(ago, 20, 32) + Math.round(between(0, 15)) * MIN;
      tracks.push({ id: `t-${k}`, kind: 'check', at: iso(t), values, ...(r() < 0.3 ? { note: pick(notes) as string } : {}) });
      did('r-point', t);
    }
    if (d.getDate() === 2 || d.getDate() === 16) {
      const mild = (max: number) => Math.round(clamp(max - progress * 0.8 - rested * 0.4 + between(-0.7, 0.6), 0, 3));
      const t = at(ago, 21, 5);
      if (past(t)) {
        // The ninth question of the PHQ-9 always at 0.
        tracks.push({ id: `p-${k}`, kind: 'phq9', at: iso(t), answers: [...Array.from({ length: 8 }, () => mild(1.4)), 0] });
        tracks.push({ id: `a-${k}`, kind: 'gad7', at: iso(t + 4 * MIN), answers: Array.from({ length: 7 }, () => mild(1.7)) });
      }
    }
    if (r() < (quiet ? 0.1 : 0.62) && past(at(ago, 22, 40))) closed.push(k);

    // Supplies.
    if (ago % 14 === 5 && past(at(ago, 9))) move(`capteur-${k}`, items.sensor, -1, 'change', at(ago, 9));
    if (ago % 28 === 11 && past(at(ago, 17, 30))) {
      const t = at(ago, 17, 30);
      move(`pharma1-${k}`, items.sensor, 2, 'restock', t, { boxes: 2 });
      move(`pharma2-${k}`, items.needles, 100, 'restock', t, { boxes: 1 });
      move(`pharma3-${k}`, items.strips, 50, 'restock', t, { boxes: 1 });
    }
    if (ago % 56 === 11 && past(at(ago, 17, 32))) {
      const t = at(ago, 17, 32);
      move(`pharma4-${k}`, items.rapid, 5, 'restock', t, { boxes: 1 });
      move(`pharma5-${k}`, items.vitamin, 60, 'restock', t, { boxes: 1 });
      move(`pharma6-${k}`, items.magnesium, 60, 'restock', t, { boxes: 1 });
    }
  }
  // What is left of the last boxes.
  for (const i of [items.vitamin, items.magnesium]) i.qty = Math.max(12, 60 + moves.filter((m) => m.itemId === i.id && m.reason === 'use' && m.at > at(11, 17, 32)).length * -1);

  /* ---------- Reminders and appointments ---------- */
  const routine = (id: string, kind: Reminder['kind'], title: string, time: string, more: Partial<Reminder> = {}): Reminder => {
    const done = lastDone[id] ?? [];
    return { id, kind, title, time, everyDays: 1, nextDue: day(DAYS - 1), enabled: true, ...(done.length ? { lastDone: iso(done.at(-1)!), doneLog: done.slice(-14).map(iso) } : {}), ...more };
  };
  const visit = (id: string, title: string, practitioner: string, ago: number, h: number, more: Partial<Reminder> = {}): Reminder => ({ id, kind: 'appointment', title, practitioner, at: iso(at(ago, h)), durationMin: 30, enabled: true, ...(ago > 0 ? { lastDone: iso(at(ago, h + 1)) } : {}), ...more });
  const reminders: Reminder[] = [
    routine('r-lente', 'basal', 'Insuline lente', '21:00', { preset: 'basal' }),
    routine('r-vitamine', 'custom', 'Vitamine D', '08:15', { itemId: items.vitamin.id, uses: 1 }),
    routine('r-magnesium', 'custom', 'Magnésium', '21:30', { itemId: items.magnesium.id, uses: 1, insist: true }),
    routine('r-point', 'custom', 'Faire le point', '20:30', { preset: 'check-in', link: '/check' }),
    routine('r-marche', 'custom', 'Marcher un peu', '18:00'),
    { id: 'r-capteur', kind: 'change', title: 'Changer le capteur', itemId: items.sensor.id, enabled: true },
    visit('r-endo', 'Diabétologue', 'Dr Exemple', -12, 10, { place: 'Cabinet de démonstration', everyWeeks: 13 }),
    visit('r-psy', 'Psychologue', 'Mme Modèle', -4, 17, { everyWeeks: 3 }),
    visit('r-yeux', 'Ophtalmologue', 'Dr Fictif', -47, 14),
    visit('r-dent', 'Dentiste', 'Dr Essai', 75, 9),
  ];
  const visits: Visit[] = [80, 171, 262, 344].map((ago, i) => ({
    id: `vi-${i}`, reminderId: 'r-endo', title: 'Diabétologue', who: 'Dr Exemple', at: iso(at(ago, 10)),
    ask: [{ id: `q-${i}-1`, text: 'Les nuits sont-elles assez stables ?', done: true }, { id: `q-${i}-2`, text: 'Quand refaire la prise de sang ?', ...(i % 2 === 0 ? { done: true } : {}) }],
    after: ['Bilan encourageant, on se revoit dans trois mois.', 'Prise de sang à refaire avant la prochaine fois.', 'Parler du sport en fin de journée.', 'Premier rendez-vous, dossier ouvert.'][i],
  }));
  visits.push({ id: 'vi-next', reminderId: 'r-endo', title: 'Diabétologue', who: 'Dr Exemple', at: iso(at(-12, 10)), ask: [{ id: 'q-n-1', text: 'Voyage en avril : quels papiers ?' }, { id: 'q-n-2', text: 'Migraines plus fréquentes quand je dors mal' }] });

  /* ---------- Goals ---------- */
  const goals: Goal[] = [];
  const steps: Step[] = [];
  const goal = (id: string, title: string, accent: Goal['accent'], from: number, more: Partial<Goal>, list: (Partial<Step> & { title: string; ago?: number })[]) => {
    goals.push({ id: `g-${id}`, title, accent, createdAt: at(from, 10), updatedAt: at(Math.min(from, 1), 10), order: goals.length, ...more });
    list.forEach(({ ago, ...s }, i) => {
      const done = ago !== undefined ? { doneAt: at(ago, 19), ...(s.kind ? {} : { done: true, doneBy: me }) } : {};
      steps.push({ id: `s-${id}-${i}`, goalId: `g-${id}`, kind: 'check', order: i, createdAt: at(from, 10), updatedAt: at(ago ?? 1, 19), ...done, ...s });
    });
  };
  goal('10km', 'Courir 10 km', 'sage', 300, { priority: 'high', target: day(-60), shared: true }, [
    { title: 'Acheter des chaussures', ago: 296, chapter: 'Préparer' }, { title: 'Plan de reprise avec mon médecin', ago: 280, chapter: 'Préparer' },
    { title: '2 km sans m’arrêter', ago: 231, chapter: 'Progresser' }, { title: '5 km', ago: 148, chapter: 'Progresser' }, { title: '7 km', ago: 63, chapter: 'Progresser' },
    { title: 'Sorties', kind: 'counter', value: 41, target: 60, chapter: 'Progresser' }, { title: '10 km', due: day(-55), chapter: 'Le grand jour' },
  ]);
  goal('lire', 'Lire douze livres', 'plum', 350, {}, [{ title: 'Livres lus', kind: 'counter', value: 12, target: 12, ago: 21 }]);
  goal('voyage', 'Partir au Portugal', 'teal', 120, { target: day(-105) }, [
    { title: 'Choisir les dates', ago: 101 }, { title: 'Réserver le train', ago: 40 }, { title: 'Ordonnance en anglais', due: day(-20), remind: true }, { title: 'Économies', kind: 'number', value: 620, target: 900, unit: '€' }, { title: 'Trousse de voyage', due: day(-95) },
  ]);
  goal('cuisine', 'Cuisiner plus', 'ochre', 210, {}, [{ title: 'Cinq recettes faciles', ago: 160 }, { title: 'Un marché par mois', kind: 'slider', stops: ['Jamais', 'Parfois', 'Souvent', 'Chaque mois'], stop: 2 }, { title: 'Pain maison', ago: 88 }]);
  goal('tabac', 'Ranger le bureau', 'clay', 330, { archived: true, archivedAt: at(250, 18) }, [{ title: 'Trier les papiers', ago: 290 }, { title: 'Étagères', ago: 262 }, { title: 'Donner les livres en double', ago: 251 }]);

  /* ---------- Lists ---------- */
  const list = (id: string, name: string, kind: List['kind'], order: number, more: Partial<List> = {}): List => ({ id: `l-${id}`, name, kind, order, createdAt: at(340, 9), updatedAt: at(1, 9), ...more });
  const lists = [list('courses', 'Courses', 'groceries', 0), list('pharmacie', 'Pharmacie', 'pharmacy', 1), list('maison', 'À la maison', 'todo', 2), list('sport', 'Renforcement', 'workout', 3, { days: [2, 6], chapters: [{ name: 'Échauffement' }, { name: 'Force' }] })];
  const listItems: ListItem[] = [];
  const line = (l: string, id: string, text: string, from: number, doneAgo?: number, more: Partial<ListItem> = {}) =>
    listItems.push({ id: `li-${l}-${id}`, listId: `l-${l}`, text, addedBy: me, done: doneAgo !== undefined, ...(doneAgo !== undefined ? { doneAt: at(doneAgo, 11) } : {}), createdAt: at(from, 9), updatedAt: at(doneAgo ?? from, 11), order: listItems.length, ...more });
  ['Lait', 'Œufs', 'Pommes', 'Riz basmati', 'Lentilles', 'Yaourts nature', 'Courgettes', 'Flocons d’avoine', 'Café', 'Pâtes', 'Bananes', 'Pain complet', 'Carottes', 'Tomates', 'Fromage'].forEach((x, i) => line('courses', `${i}`, x, 9 - (i % 5), i < 9 ? 2 + (i % 4) : undefined, i % 4 === 0 ? { qty: 2 } : {}));
  line('pharmacie', '0', 'Sucre à croquer', 3, undefined, { itemId: items.sugar.id });
  line('pharmacie', '1', 'Pansements', 15, 11);
  ['Réparer le vélo', 'Appeler la mutuelle', 'Arroser les plantes', 'Changer l’ampoule', 'Vider la cave', 'Photos de l’été', 'Vaccin contre la grippe', 'Déclaration de revenus'].forEach((x, i) => line('maison', `${i}`, x, 40 + i * 30, i < 2 ? undefined : 20 + i * 28));
  const exercise = (id: string, text: string, chapter: string, ex: Exercise) => line('sport', id, text, 330, undefined, { chapter, ex });
  exercise('0', 'Corde à sauter', 'Échauffement', { measure: 'time', sets: 1, sec: 180, rest: 30 });
  exercise('1', 'Squats', 'Force', { measure: 'reps', sets: 3, reps: 12, kg: 14, rest: 60 });
  exercise('2', 'Pompes', 'Force', { measure: 'reps', sets: 3, reps: 10, rest: 60 });
  exercise('3', 'Gainage', 'Force', { measure: 'time', sets: 3, sec: 45, rest: 45 });
  for (let ago = 330; ago > 0; ago--) {
    const d = new Date(at(ago));
    const r = dice(d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate());
    if (![2, 6].includes(d.getDay()) || r() > 0.72) continue;
    const start = at(ago, 18, 5 + Math.floor(r() * 30));
    const p = 1 - ago / 330;
    const reps = (n: number, kg?: number) => Array.from({ length: 3 }, () => ({ reps: n, ...(kg ? { kg } : {}) }));
    listItems.push({
      id: `li-seance-${day(ago)}`, listId: 'l-sport', text: 'Renforcement', done: true, doneAt: start, createdAt: start, updatedAt: start,
      session: {
        startedAt: start, endedAt: start + Math.round(24 + r() * 14) * MIN, planned: 10, feeling: 2 + Math.floor(r() * 3),
        exercises: [{ itemId: 'li-sport-0', name: 'Corde à sauter', sets: [{ sec: 180 }] }, { itemId: 'li-sport-1', name: 'Squats', sets: reps(12, 6 + 2 * Math.floor(p * 5)) }, { itemId: 'li-sport-2', name: 'Pompes', sets: reps(6 + Math.floor(p * 5)) }, { itemId: 'li-sport-3', name: 'Gainage', sets: Array.from({ length: 3 }, () => ({ sec: 25 + 5 * Math.floor(p * 5) })) }],
      },
    });
  }

  /* ---------- Papers ---------- */
  const rx: Rx[] = [
    { id: 'rx-diabete', name: 'Diabète', by: 'Dr Exemple', from: day(80), fills: 6, done: 3, last: day(11), every: 28, items: [items.rapid.id, items.basal.id, items.needles.id, items.sensor.id, items.strips.id] },
    { id: 'rx-vitamines', name: 'Vitamines', by: 'Dr Exemple', from: day(171), fills: 4, done: 3, last: day(11), every: 56, items: [items.vitamin.id, items.magnesium.id] },
  ];
  const costs: Cost[] = [];
  for (let ago = 350, i = 0; ago > 0; ago -= 9, i++) {
    const [what, kind, paid, secu, mut] = ([['Psychologue', 'visit', 6000, 0, 3000], ['Pharmacie', 'pharmacy', 1840, 1196, 644], ['Diabétologue', 'visit', 5700, 3850, 1650], ['Prise de sang', 'lab', 2740, 1644, 1096], ['Lunettes', 'device', 18900, 18, 12000]] as const)[i % 20 === 19 ? 4 : i % 4];
    const settled = ago > 24;
    // One refund that never came, to see the reminder about it.
    costs.push({ id: `co-${day(ago)}`, day: day(ago), what, kind, paid, ...(secu ? { secu, secuOk: settled } : {}), ...(mut ? { mut, mutOk: settled && i !== 30 } : {}) });
  }

  /* ---------- The sensor ---------- */
  const readings: { id: string; at: string; value: number }[] = [];
  const five = 5 * MIN;
  const carbsAt = entries.filter((e) => e.kind === 'carbs').map((e) => [Date.parse(e.at), e.value] as const).filter(([t]) => t > now - (SENSOR_DAYS + 1) * DAY);
  const r = dice(20260101);
  let drift = 0;
  for (let t = Math.ceil((now - SENSOR_DAYS * DAY) / five) * five; t <= now; t += five) {
    drift = drift * 0.985 + (r() - 0.5) * 5;
    // Rises for an hour after a meal, back in about four.
    const meal = carbsAt.reduce((n, [m, g]) => { const h = (t - m) / 3_600_000; return h > 0 && h < 5 ? n + g * 4.4 * h * Math.exp(-1.15 * h) : n; }, 0);
    const hour = new Date(t).getHours();
    const value = Math.round(clamp(106 + (hour >= 4 && hour < 9 ? 14 : 0) + meal + drift * 3.6, 48, 320));
    // A gap now and then, as real ones have; never in the last hours.
    if (now - t > 6 * 3_600_000 && Math.floor(t / (3 * 3_600_000)) % 37 === 0) continue;
    readings.push({ id: `cl-${t}`, at: iso(t), value });
  }

  const settings: Record<string, unknown> = {
    meeds: { spent: [], kept },
    diabetes: { unit: 'mg/dL', low: 70, high: 180, veryLow: 54, veryHigh: 250, rapidName: 'Rapide (démo)', basalName: 'Lente (démo)', therapy: 'pens' },
    care: {
      conditions: ['diabetes', 'anxiety', 'migraine'], measures: ['mood', 'energy', 'sleep', 'anxiety', 'headache'], custom: [],
      plan: { signs: 'Je dors mal plusieurs nuits de suite.', helps: 'Marcher, appeler Sam, couper les écrans.', people: [{ name: 'Sam (démo)' }] },
    },
    days: { closed, doses },
    prescriptions: { list: rx },
    visits: { visits },
    costs: { costs },
    emergency: { name: 'Camille Démo', birth: '1990-01-01', blood: 'O+', conditions: 'Compte de démonstration : aucune donnée réelle.', allergies: 'Aucune (démo)', meds: [items.rapid.id, items.basal.id], people: [{ name: 'Sam (démo)' }] },
    modes: { plan: 'Texte de démonstration : ce que mon équipe m’a dit de faire quand je suis malade.', trips: [{ id: 'tr-1', name: 'Bretagne', from: day(140), to: day(126), margin: 2 }, { id: 'tr-2', name: 'Lisbonne', from: day(-98), to: day(-105), tz: 'Europe/Lisbon', margin: 2 }] },
    packs: { list: [{ id: 'pk-1', name: 'Trousse de sortie', lines: [{ itemId: items.sugar.id, name: items.sugar.name, qty: 1, unit: 'unit' }, { itemId: items.needles.id, name: items.needles.name, qty: 1, unit: 'box' }] }] },
  };

  const messages: Message[] = [
    { thread: 'item:i-sucre', mine: true, body: 'Il ne reste presque plus de sucre, tu peux en prendre ?', at: iso(at(3, 18, 12)) },
    { thread: 'item:i-sucre', mine: false, body: 'Oui, je passe à la pharmacie demain.', at: iso(at(3, 18, 40)) },
    { thread: 'reminder:r-endo', mine: false, body: 'Je peux t’accompagner au rendez-vous si tu veux.', at: iso(at(6, 12, 5)) },
    { thread: 'reminder:r-endo', mine: true, body: 'Avec plaisir !', at: iso(at(6, 12, 30)) },
    { thread: 'list:l-courses', mine: true, body: 'On fait des crêpes dimanche ?', at: iso(at(1, 19, 3)) },
  ];

  return {
    records: [
      ...rows('entry', entries), ...rows('item', Object.values(items)), ...rows('move', moves), ...rows('reminder', reminders), ...rows('food', foods), ...rows('meal', meals),
      ...rows('list', lists), ...rows('listItem', listItems), ...rows('goal', goals), ...rows('step', steps), ...rows('track', tracks), ...rows('cgm', readings),
      ...Object.entries(settings).map(([id, data]) => ({ store: 'settings', id, data })),
    ],
    messages: messages.filter((m) => Date.parse(m.at) <= now),
  };
}

/** Sam, in Camille's circle: a small space of their own, shared back. */
export function demoFriend(now: number): Row[] {
  const from = now - 200 * DAY;
  const done = new Date(now - DAY).toISOString();
  const items: Item[] = [
    { id: 'i-spray', name: 'Spray nasal (démo)', icon: 'medical', type: 'medication', unit: 'flacons', qty: 2, minQty: 1, leadDays: 7, createdAt: from },
    { id: 'i-filtres', name: 'Filtres à café', icon: 'cube', type: 'other', unit: 'pcs', qty: 40, minQty: 10, usagePerDay: 1, leadDays: 3, createdAt: from },
  ];
  const reminders: Reminder[] = [
    { id: 'r-spray', kind: 'custom', title: 'Spray nasal', time: '07:45', everyDays: 1, enabled: true, lastDone: done, itemId: 'i-spray' },
    { id: 'r-poubelles', kind: 'custom', title: 'Sortir les poubelles', time: '20:00', everyDays: 7, nextDue: keyOf(new Date(from)), enabled: true },
  ];
  return [...rows('item', items), ...rows('reminder', reminders)];
}
