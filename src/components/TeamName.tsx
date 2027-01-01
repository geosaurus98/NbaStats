import type { TeamRef } from '../api/types';

/** A team's full name, or just the nickname on a phone, where the city would push the numbers off screen. */
export function TeamName({ team }: { team: Pick<TeamRef, 'name' | 'shortName'> }) {
  const city = team.shortName && team.name.endsWith(` ${team.shortName}`) ? team.name.slice(0, -team.shortName.length) : '';
  return <span>{city && <span className="hide-sm">{city}</span>}{city ? team.shortName : team.name}</span>;
}
