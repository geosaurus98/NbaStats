import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { App } from './App';
import { FavouriteProvider } from './FavouriteContext';
import { SeasonProvider } from './SeasonContext';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './styles.css';
import { applyTheme, storedTheme } from './components/ThemeToggle';
import { preloadCurrentPage } from './lib/preload';

applyTheme(storedTheme());
preloadCurrentPage();

// Tables that scroll sideways need to take keyboard focus so they can be
// scrolled without a mouse. Checked whenever the page changes.
let tableCheck = 0;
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
new MutationObserver(() => {
  cancelAnimationFrame(tableCheck);
  tableCheck = requestAnimationFrame(() => {
    const used = new Map<string, number>();
    for (const el of document.querySelectorAll<HTMLElement>('.table-wrap')) {
      const scrolls = el.scrollWidth > el.clientWidth + 1;
      if (scrolls && !el.hasAttribute('tabindex')) {
        el.tabIndex = 0;
        el.setAttribute('role', 'region');
        // Name it after its caption or the nearest heading before it; regions need different names.
        const base = `${tableName(el)} (scrolls sideways)`;
        const n = (used.get(base) ?? 0) + 1;
        used.set(base, n);
        el.setAttribute('aria-label', n > 1 ? `${base}, ${n}` : base);
      } else if (scrolls) {
        const label = el.getAttribute('aria-label');
        if (label) used.set(label.replace(/, \d+$/, ''), (used.get(label.replace(/, \d+$/, '')) ?? 0) + 1);
      } else if (!scrolls && el.getAttribute('role') === 'region' && el.tabIndex === 0) {
        el.removeAttribute('tabindex');
        el.removeAttribute('role');
        el.removeAttribute('aria-label');
      }
    }
  });
}).observe(document.documentElement, { childList: true, subtree: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <SeasonProvider>
        <FavouriteProvider>
          <App />
        </FavouriteProvider>
      </SeasonProvider>
    </HashRouter>
  </StrictMode>,
);

// Installable/offline support when hosted (service workers need https; the
// double-click standalone file runs from file:// and skips this).
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => undefined));
}
