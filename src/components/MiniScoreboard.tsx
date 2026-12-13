// "Mini scoreboard" button: opens a small always-on-top window that stays
// over other apps and keeps updating. It uses the best the browser offers:
//   1. Document Picture-in-Picture (Chrome and Edge on desktop): a real mini web page.
//   2. Video picture-in-picture (Safari, Firefox, Android, iPhone): the scoreboard
//      drawn on a canvas and played as a live video.
//   3. A small pop-up window, where neither is available.
import { useEffect, useRef, useState } from 'react';
import { alertsOn, notifyClose, setAlerts } from '../lib/closeGame';
import { drawMini, MINI_CSS, miniHtml, type MiniData } from '../lib/miniBoard';

type Mode = 'document' | 'video' | 'popup';

interface DocumentPiP {
  requestWindow(opts: { width: number; height: number }): Promise<Window>;
}

const docPiP = () => (window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;
const canVideoPiP = () => !!document.pictureInPictureEnabled && 'captureStream' in HTMLCanvasElement.prototype;

/** Which kind of mini window this browser will give. */
export function miniMode(): Mode {
  return docPiP() ? 'document' : canVideoPiP() ? 'video' : 'popup';
}

export function MiniScoreboardButton({ load, games = 1, label = 'Mini scoreboard', live = true }: { load: () => Promise<MiniData>; games?: number; label?: string; live?: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const stop = useRef<() => void>(() => {});
  useEffect(() => () => stop.current(), []);

  const start = async () => {
    setError('');
    stop.current();
    const mode = miniMode();
    const height = games === 1 ? 190 : Math.min(420, 60 + games * 72);
    let render: (d: MiniData) => void;
    let closeWindow: () => void;
    let onClosed: (cb: () => void) => void;
    try {
      if (mode === 'document') {
        const w = await docPiP()!.requestWindow({ width: 320, height });
        const style = w.document.createElement('style');
        style.textContent = MINI_CSS;
        w.document.head.append(style);
        w.document.title = 'NBA Stats Hub';
        w.document.body.innerHTML = '<div class="wrap"><div class="title">Loading…</div></div>';
        render = (d) => (w.document.body.innerHTML = miniHtml(d));
        closeWindow = () => w.close();
        onClosed = (cb) => w.addEventListener('pagehide', cb, { once: true });
      } else if (mode === 'video') {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = games === 1 ? 360 : 400;
        const ctx = canvas.getContext('2d')!;
        drawMini(ctx, { title: 'Loading…', games: [], updated: new Date() });
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.setAttribute('aria-hidden', 'true');
        Object.assign(video.style, { position: 'fixed', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none', bottom: '0', left: '0' });
        document.body.append(video);
        video.srcObject = (canvas as HTMLCanvasElement & { captureStream(fps?: number): MediaStream }).captureStream(2);
        await video.play();
        await video.requestPictureInPicture();
        let last: MiniData | undefined;
        render = (d) => {
          last = d;
          drawMini(ctx, d);
        };
        // A canvas stream only sends frames when it's drawn on: redraw now and then so the video stays live.
        const keepAlive = window.setInterval(() => last && drawMini(ctx, last), 1000);
        closeWindow = () => {
          window.clearInterval(keepAlive);
          if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(() => {});
          video.remove();
        };
        onClosed = (cb) => video.addEventListener('leavepictureinpicture', cb, { once: true });
      } else {
        const w = window.open('', 'nba-mini-scoreboard', `popup,width=340,height=${height}`);
        if (!w) throw new Error('The browser blocked the pop-up window.');
        w.document.title = 'NBA Stats Hub';
        w.document.head.innerHTML = `<meta charset="utf-8"><style>${MINI_CSS}</style>`;
        w.document.body.innerHTML = '<div class="wrap"><div class="title">Loading…</div></div>';
        render = (d) => (w.document.body.innerHTML = miniHtml(d));
        closeWindow = () => w.close();
        onClosed = (cb) => {
          const t = window.setInterval(() => {
            if (w.closed) {
              window.clearInterval(t);
              cb();
            }
          }, 1000);
        };
      }
    } catch (e) {
      setError((e as Error).message || 'Couldn’t open the mini scoreboard.');
      return;
    }

    let timer = 0;
    let stopped = false;
    const tick = async () => {
      try {
        const d = await load();
        if (stopped) return;
        render(d);
        notifyClose(d.games);
        timer = window.setTimeout(tick, d.games.some((g) => g.live) || live ? 15_000 : 60_000);
      } catch {
        if (!stopped) timer = window.setTimeout(tick, 30_000);
      }
    };
    const finish = () => {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(timer);
      setOpen(false);
    };
    stop.current = () => {
      finish();
      closeWindow();
    };
    onClosed(finish);
    setOpen(true);
    tick();
  };

  return (
    <span className="mini-button">
      <button className="chip" onClick={() => (open ? stop.current() : start())} aria-pressed={open} title="A small scoreboard that floats over your other apps and keeps updating">
        {open ? '✕ Close mini scoreboard' : `⧉ ${label}`}
      </button>
      {error && <span className="loss small"> {error}</span>}
    </span>
  );
}

/** "Alert me when it's close": a browser notification when a live game is within five points in the last five minutes. */
export function CloseAlertToggle() {
  const [on, setOn] = useState(() => alertsOn());
  const [note, setNote] = useState('');
  const supported = typeof Notification !== 'undefined';
  if (!supported) return null;
  return (
    <span className="mini-button">
      <button
        className={`chip${on ? ' active' : ''}`}
        aria-pressed={on}
        title="A notification when a live game is within 5 points in the last 5 minutes (while this site is open)"
        onClick={async () => {
          const now = await setAlerts(!on);
          setOn(now);
          setNote(!on && !now ? 'Notifications are blocked for this site in your browser settings.' : '');
        }}
      >
        🔔 {on ? 'Close-game alerts on' : 'Alert me when it’s close'}
      </button>
      {note && <span className="muted small"> {note}</span>}
    </span>
  );
}

/** Checks games for close finishes whenever a page's data refreshes. */
export function useCloseAlerts(games: Parameters<typeof notifyClose>[0] | undefined) {
  useEffect(() => {
    if (games?.length) notifyClose(games);
  }, [games]);
}
