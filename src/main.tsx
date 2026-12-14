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

applyTheme(storedTheme());

// Tables that scroll sideways need to take keyboard focus so they can be
// scrolled without a mouse. Checked whenever the page changes.
let tableCheck = 0;
new MutationObserver(() => {
  cancelAnimationFrame(tableCheck);
  tableCheck = requestAnimationFrame(() => {
    for (const el of document.querySelectorAll<HTMLElement>('.table-wrap')) {
      const scrolls = el.scrollWidth > el.clientWidth + 1;
      if (scrolls && !el.hasAttribute('tabindex')) {
        el.tabIndex = 0;
        el.setAttribute('role', 'region');
        el.setAttribute('aria-label', el.querySelector('caption, h2, h3')?.textContent?.trim() || 'Table, scrolls sideways');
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
