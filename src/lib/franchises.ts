// Basketball-Reference team codes → today's 30 franchises, following the
// NBA's official franchise histories (moves, renames, ABA teams that joined).
// Codes not listed belong to defunct teams.

export interface Franchise {
  id: string;
  name: string;
  /** ESPN team id, for logos and links. */
  espnId: string;
  codes: string[];
  /** Primary team colour, for the stripe that marks the team in score rows and boards. */
  color?: string;
}

export const FRANCHISES: Franchise[] = [
  { id: 'ATL', name: 'Atlanta Hawks', espnId: '1', codes: ['TRI', 'MLH', 'STL', 'ATL'] , color: '#e03a3e' },
  { id: 'BOS', name: 'Boston Celtics', espnId: '2', codes: ['BOS'] , color: '#007a33' },
  { id: 'BKN', name: 'Brooklyn Nets', espnId: '17', codes: ['NJA', 'NYA', 'NYN', 'NJN', 'BRK'] , color: '#2a2a2a' },
  { id: 'CHA', name: 'Charlotte Hornets', espnId: '30', codes: ['CHH', 'CHA', 'CHO'] , color: '#1d1160' },
  { id: 'CHI', name: 'Chicago Bulls', espnId: '4', codes: ['CHI'] , color: '#ce1141' },
  { id: 'CLE', name: 'Cleveland Cavaliers', espnId: '5', codes: ['CLE'] , color: '#860038' },
  { id: 'DAL', name: 'Dallas Mavericks', espnId: '6', codes: ['DAL'] , color: '#00538c' },
  { id: 'DEN', name: 'Denver Nuggets', espnId: '7', codes: ['DNR', 'DNA', 'DEN'] , color: '#0e2240' },
  { id: 'DET', name: 'Detroit Pistons', espnId: '8', codes: ['FTW', 'DET'] , color: '#c8102e' },
  { id: 'GSW', name: 'Golden State Warriors', espnId: '9', codes: ['PHW', 'SFW', 'GSW'] , color: '#1d428a' },
  { id: 'HOU', name: 'Houston Rockets', espnId: '10', codes: ['SDR', 'HOU'] , color: '#ce1141' },
  { id: 'IND', name: 'Indiana Pacers', espnId: '11', codes: ['INA', 'IND'] , color: '#002d62' },
  { id: 'LAC', name: 'LA Clippers', espnId: '12', codes: ['BUF', 'SDC', 'LAC'] , color: '#1d428a' },
  { id: 'LAL', name: 'Los Angeles Lakers', espnId: '13', codes: ['MNL', 'LAL'] , color: '#552583' },
  { id: 'MEM', name: 'Memphis Grizzlies', espnId: '29', codes: ['VAN', 'MEM'] , color: '#5d76a9' },
  { id: 'MIA', name: 'Miami Heat', espnId: '14', codes: ['MIA'] , color: '#98002e' },
  { id: 'MIL', name: 'Milwaukee Bucks', espnId: '15', codes: ['MIL'] , color: '#00471b' },
  { id: 'MIN', name: 'Minnesota Timberwolves', espnId: '16', codes: ['MIN'] , color: '#236192' },
  { id: 'NOP', name: 'New Orleans Pelicans', espnId: '3', codes: ['NOH', 'NOK', 'NOP'] , color: '#0c2340' },
  { id: 'NYK', name: 'New York Knicks', espnId: '18', codes: ['NYK'] , color: '#f58426' },
  { id: 'OKC', name: 'Oklahoma City Thunder', espnId: '25', codes: ['SEA', 'OKC'] , color: '#007ac1' },
  { id: 'ORL', name: 'Orlando Magic', espnId: '19', codes: ['ORL'] , color: '#0077c0' },
  { id: 'PHI', name: 'Philadelphia 76ers', espnId: '20', codes: ['SYR', 'PHI'] , color: '#006bb6' },
  { id: 'PHX', name: 'Phoenix Suns', espnId: '21', codes: ['PHO'] , color: '#e56020' },
  { id: 'POR', name: 'Portland Trail Blazers', espnId: '22', codes: ['POR'] , color: '#e03a3e' },
  { id: 'SAC', name: 'Sacramento Kings', espnId: '23', codes: ['ROC', 'CIN', 'KCO', 'KCK', 'SAC'] , color: '#5a2d81' },
  { id: 'SAS', name: 'San Antonio Spurs', espnId: '24', codes: ['DLC', 'TEX', 'SAA', 'SAS'] , color: '#8a8d8f' },
  { id: 'TOR', name: 'Toronto Raptors', espnId: '28', codes: ['TOR'] , color: '#ce1141' },
  { id: 'UTA', name: 'Utah Jazz', espnId: '26', codes: ['NOJ', 'UTA'] , color: '#3e2680' },
  { id: 'WAS', name: 'Washington Wizards', espnId: '27', codes: ['CHP', 'CHZ', 'BAL', 'CAP', 'WSB', 'WAS'] , color: '#002b5c' },
];

// BLB (1948-55) is the original, defunct Baltimore Bullets; BAL is today's Wizards.
const byCode = new Map(FRANCHISES.flatMap((f) => f.codes.map((c) => [c, f] as const)));

// ESPN's codes, where they differ from Basketball-Reference's.
const ESPN_CODES: Record<string, string> = { BKN: 'BRK', PHX: 'PHO', GS: 'GSW', NO: 'NOP', NY: 'NYK', SA: 'SAS', UTAH: 'UTA', WSH: 'WAS' };

/** Today's franchise for a team code, or undefined for a defunct team. */
export function franchiseOf(code: string): Franchise | undefined {
  return byCode.get(code) ?? byCode.get(ESPN_CODES[code]);
}

export function franchiseById(id: string): Franchise | undefined {
  return FRANCHISES.find((f) => f.id === id);
}

export function espnLogo(f: Franchise): string {
  const slug: Record<string, string> = { BKN: 'bkn', GSW: 'gs', NOP: 'no', NYK: 'ny', PHX: 'phx', SAS: 'sa', UTA: 'utah', WAS: 'wsh' };
  return `https://a.espncdn.com/i/teamlogos/nba/500/${slug[f.id] ?? f.id.toLowerCase()}.png`;
}

/** A team's colour: ESPN's when the live data has it, else the franchise's own. */
export function teamColor(team: { id?: string; abbr?: string; color?: string }): string {
  if (team.color) return team.color.startsWith('#') ? team.color : `#${team.color}`;
  const f = FRANCHISES.find((x) => x.espnId === team.id) ?? (team.abbr ? franchiseOf(team.abbr) ?? FRANCHISES.find((x) => x.id === team.abbr) : undefined);
  return f?.color ?? '#7c8494';
}
