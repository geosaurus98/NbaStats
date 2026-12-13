// Close-game alerts: spot a live game within five points in the last five
// minutes of the fourth quarter or overtime, and send one browser
// notification per game (only while this site is open).

export interface ClockState {
  /** 1-4, then 5 for OT, 6 for 2OT… */
  period?: number;
  secondsLeft?: number;
}

/** Reads ESPN's status text: "3:12 - 4th", "4:12 - 3rd Quarter", "Q4 3:12", "1:05 - OT", "0:45 - 2OT", "End of 4th", "Halftime". */
export function parseStatus(detail: string): ClockState {
  const t = detail.trim();
  let period: number | undefined;
  const ot = /(\d)?\s*OT\b/i.exec(t);
  if (ot) period = 4 + Number(ot[1] ?? 1);
  else {
    const q = /\bQ(\d)\b|(\d)(?:st|nd|rd|th)/i.exec(t);
    if (q) period = Number(q[1] ?? q[2]);
  }
  if (/halftime/i.test(t)) return { period: 2, secondsLeft: 0 };
  if (/^end of/i.test(t)) return { period, secondsLeft: 0 };
  const clock = /(\d{1,2}):(\d{2}(?:\.\d)?)/.exec(t) ?? /(^|\s)(\d{1,2}\.\d)(\s|$)/.exec(t);
  let secondsLeft: number | undefined;
  if (clock && clock[0].includes(':')) secondsLeft = Number(clock[1]) * 60 + Number(clock[2]);
  else if (clock) secondsLeft = Number(clock[2]);
  return { period, secondsLeft };
}

export const CLOSE_MARGIN = 5;
export const CLOSE_SECONDS = 300;

/** Within five points with five minutes or less left in the fourth quarter or overtime. */
export function isClose(g: { live: boolean; status: string; away: { score?: number }; home: { score?: number } }): boolean {
  if (!g.live || g.away.score == null || g.home.score == null) return false;
  const { period, secondsLeft } = parseStatus(g.status);
  if (period == null || period < 4 || secondsLeft == null || secondsLeft > CLOSE_SECONDS) return false;
  return Math.abs(g.away.score - g.home.score) <= CLOSE_MARGIN;
}

const SETTING = 'nba-close-alerts';
const SENT = 'nba-close-alerts-sent';

export function alertsOn(): boolean {
  try {
    return localStorage.getItem(SETTING) === '1' && typeof Notification !== 'undefined' && Notification.permission === 'granted';
  } catch {
    return false;
  }
}

/** Turns alerts on (asking for notification permission) or off. Resolves to whether they're on. */
export async function setAlerts(on: boolean): Promise<boolean> {
  try {
    if (!on) {
      localStorage.setItem(SETTING, '0');
      return false;
    }
    if (typeof Notification === 'undefined') return false;
    const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    localStorage.setItem(SETTING, p === 'granted' ? '1' : '0');
    return p === 'granted';
  } catch {
    return false;
  }
}

/** Notifies once per game (per browser session) when a game turns close. Returns the ids it alerted. */
export function notifyClose(games: { id: string; live: boolean; status: string; away: { abbr: string; score?: number }; home: { abbr: string; score?: number } }[]): string[] {
  if (!alertsOn()) return [];
  let sent: string[] = [];
  try {
    sent = JSON.parse(sessionStorage.getItem(SENT) ?? '[]') as string[];
  } catch {
    sent = [];
  }
  const fresh = games.filter((g) => isClose(g) && !sent.includes(g.id));
  for (const g of fresh) {
    try {
      new Notification(`${g.away.abbr} ${g.away.score}–${g.home.score} ${g.home.abbr}: it's close`, { body: `${g.status}. Within ${CLOSE_MARGIN} points late.`, tag: `close-${g.id}` });
    } catch {
      // Some browsers (Android Chrome) only allow notifications from a service worker; skip quietly.
    }
  }
  try {
    sessionStorage.setItem(SENT, JSON.stringify([...sent, ...fresh.map((g) => g.id)]));
  } catch {
    /* storage unavailable */
  }
  return fresh.map((g) => g.id);
}
