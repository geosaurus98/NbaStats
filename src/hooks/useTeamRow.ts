// Props for a table row about one team: its colour as a stripe down the left,
// and a tint when it is the viewer's own team.
import type { CSSProperties } from 'react';
import { useFavourite } from '../FavouriteContext';
import { franchiseOf, teamColor } from '../lib/franchises';

export function useTeamRow() {
  const { favouriteId } = useFavourite();
  return (team: { id?: string; abbr?: string; color?: string }, extra?: string) => {
    const id = team.id ?? (team.abbr ? franchiseOf(team.abbr)?.espnId : undefined);
    const mine = !!id && id === favouriteId;
    return {
      className: `team-row${mine ? ' mine' : ''}${extra ? ` ${extra}` : ''}`,
      style: { '--team': teamColor(team) } as CSSProperties,
    };
  };
}
