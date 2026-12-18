// Made-up feeds for the preview and the tests.
export function samples(now = Date.now()) {
  const at = new Date(now).toISOString();
  // A gentle rise after a meal, one point every 5 minutes.
  const spark = Array.from({ length: 36 }, (_, i) => [175 - i * 5, Math.round(115 + 55 * Math.sin(i / 7) + (i > 26 ? (i - 26) * 3 : 0))]);
  const full = {
    v: 1,
    at,
    lang: 'fr',
    glucose: { text: '142', unit: 'mg/dL', arrow: '↗', range: 'in', minutes: 4, sensor: true },
    basal: { done: false, due: '21:00' },
    next: [
      { title: 'Psychiatre · Dr Martin', when: 'Demain 14:30', late: false },
      { title: 'Changer le cathéter', when: 'En retard', late: true },
      { title: 'Prise de sang', when: 'dans 3 j', late: false },
    ],
    stock: [
      { name: 'Aiguilles 4 mm', text: 'épuisé', now: true },
      { name: 'Bandelettes', text: '~5 j', now: false },
      { name: 'Capteurs Simplera', text: '~6 j', now: false },
    ],
    pump: { reservoir: 124, battery: 80, iob: 1.3, sensorHours: 52, stale: false },
    spark,
    target: [70, 180],
    tir: 78,
    steps: [
      { title: 'Courir 20 minutes', late: true },
      { title: "Appeler l'assurance", late: false },
      { title: 'Lire 10 pages', late: false },
    ],
  };
  return {
    full,
    // No diabetes: the check-in, what is next, the stock.
    plain: { ...full, glucose: null, basal: { done: false }, pump: null, spark: [], show: ['check', 'next', 'stock', 'steps'], check: { done: false } },
    // Sensor over, nothing planned, nothing to buy.
    empty: {
      ...full,
      glucose: null,
      basal: { done: true },
      next: [],
      stock: [],
      steps: [],
      spark: [],
      pump: { reservoir: 40, battery: 55, iob: 0, sensorHours: 0, stale: false },
    },
  };
}
