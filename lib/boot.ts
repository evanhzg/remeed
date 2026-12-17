/** Fades out the loader of public/index.html. Safe to call more than once. */
export function dismissBoot() {
  const el = typeof document === 'undefined' ? null : document.getElementById('boot');
  if (!el || el.className === 'out') return;
  el.className = 'out';
  setTimeout(() => el.remove(), 400);
}
