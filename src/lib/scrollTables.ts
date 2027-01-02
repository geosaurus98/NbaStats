// Tables wider than the screen: keep the name column in place, fade the edge
// while there is more to see, and let keyboard users focus and scroll them.
// Home's scoreboard strip and the tab rows get the same fade.
// State goes in data attributes, which React leaves alone; styles.css does the rest.

/** Most of a table's width the pinned columns may take before only the first is kept in place. */
export const MAX_PINNED = 0.6;

/** How many leading columns to pin: the name, plus a rank number before it. */
export function pinnedColumns(first: { left: boolean; width: number }, second: { left: boolean; width: number } | undefined, room: number): 0 | 1 | 2 {
  if (!first.left && second?.left && first.width + second.width <= room * MAX_PINNED) return 2;
  return first.width <= room * MAX_PINNED ? 1 : 0;
}

/** Rows that scroll sideways but whose links and buttons already take the keyboard there. */
const STRIPS = '.tonight-games, .tabs';

function tableName(el: HTMLElement): string {
  const own = el.querySelector('caption, h2, h3')?.textContent?.trim();
  if (own) return own;
  for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
    for (let prev = node.previousElementSibling; prev; prev = prev.previousElementSibling) {
      const h = prev.matches('h1, h2, h3, h4') ? prev : prev.querySelector('h1, h2, h3, h4');
      if (h?.textContent?.trim()) return h.textContent.trim();
    }
  }
  return 'Table';
}

function markEnd(el: HTMLElement) {
  el.toggleAttribute('data-more', el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  el.toggleAttribute('data-moved', el.scrollLeft > 2);
}

function pin(el: HTMLElement) {
  const cells = el.querySelector('tbody tr')?.children;
  if (!cells?.length) return;
  const size = (c: Element | undefined) => c && { left: c.classList.contains('left'), width: c.getBoundingClientRect().width };
  const first = size(cells[0])!;
  el.dataset.pin = String(pinnedColumns(first, size(cells[1]), el.clientWidth));
  el.style.setProperty('--c1', `${Math.floor(first.width)}px`);
}

function check() {
  for (const el of document.querySelectorAll<HTMLElement>(STRIPS)) markEnd(el);
  const used = new Map<string, number>();
  for (const el of document.querySelectorAll<HTMLElement>('.table-wrap')) {
    const scrolls = el.scrollWidth > el.clientWidth + 1;
    if (scrolls) {
      pin(el);
      markEnd(el);
    } else {
      delete el.dataset.pin;
      el.removeAttribute('data-more');
      el.removeAttribute('data-moved');
    }
    if (scrolls && !el.hasAttribute('tabindex')) {
      el.tabIndex = 0;
      el.setAttribute('role', 'region');
      // Name it after its caption or the nearest heading before it; regions need different names.
      const base = `${tableName(el)} (scrolls sideways)`;
      const n = (used.get(base) ?? 0) + 1;
      used.set(base, n);
      el.setAttribute('aria-label', n > 1 ? `${base}, ${n}` : base);
    } else if (scrolls) {
      const label = el.getAttribute('aria-label')?.replace(/, \d+$/, '');
      if (label) used.set(label, (used.get(label) ?? 0) + 1);
    } else if (el.getAttribute('role') === 'region' && el.tabIndex === 0) {
      el.removeAttribute('tabindex');
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
    }
  }
}

/** Check every table now and whenever the page, the window or the fonts change. */
export function watchTables() {
  let frame = 0;
  const later = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(check);
  };
  new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', later);
  document.fonts?.ready.then(later);
  // Scrolling doesn't bubble, so listen on the way down.
  document.addEventListener('scroll', (e) => {
    if (e.target instanceof HTMLElement && e.target.matches(`.table-wrap, ${STRIPS}`)) markEnd(e.target);
  }, { capture: true, passive: true });
}
