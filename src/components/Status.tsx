import type { ReactNode } from 'react';

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="status" role="status">{label}</div>;
}

type Kind = 'network' | 'timeout' | 'rate-limit' | 'server' | 'not-found';

/** What went wrong and what to do about it, by the kind of failure. */
const HELP: Record<Kind, [string, string]> = {
  network: ['ESPN couldn’t be reached.', 'Your network may block it. The standings, leaders, history and games still work from the data saved in the site.'],
  timeout: ['ESPN took too long to answer.', 'It’s usually a busy moment. Try again in a minute.'],
  'rate-limit': ['ESPN is limiting requests right now.', 'Wait a minute, then try again.'],
  server: ['ESPN sent back an error.', 'It’s usually brief. Try again in a minute.'],
  'not-found': ['ESPN has nothing for this yet.', 'Games and players appear once ESPN lists them. Check the address, or pick another season from the menu at the top.'],
};

export function ErrorBox({ error }: { error: Error }) {
  const kind = (error as Error & { kind?: Kind }).kind;
  const [what, next] = kind ? HELP[kind] : ['This part didn’t load.', `${error.message}.`];
  return (
    <div className="status error" role="alert">
      <p><b>{what}</b> {next}</p>
      <button className="chip retry" onClick={() => window.location.reload()}>Try again</button>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="status">{children}</div>;
}
