// Builds src/data/season-<year>.json for completed seasons. Run in GitHub
// Actions (ESPN isn't reachable from every environment):
//   npx tsx scripts/snapshot.ts 2026 2025
import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { seasonYearFor } from '../src/lib/seasons';
import * as live from '../src/api/live';
import { aggregateAssists } from '../src/api/normalize';
import { carriedElo, compactGame, SNAPSHOT_PARTS, splitSnapshot, type SeasonSnapshot } from '../src/api/snapshot';
import type { AssistEvent, RosterContract } from '../src/api/types';
import { parseBrefContracts, type PayrollPlayer } from '../src/lib/brefContracts';
import { FRANCHISES } from '../src/lib/franchises';
import { BoxAccumulator, lineValues, nameKey, type GameLines, type SeasonLines } from '../src/lib/boxTotals';
import { ClutchAccumulator } from '../src/lib/clutch';
import { ShotSplitAccumulator } from '../src/lib/shotTypes';
import { GarbageAccumulator } from '../src/lib/garbageTime';
import { QuarterAccumulator } from '../src/lib/quarters';
import { RunAccumulator } from '../src/lib/runs';
import { TimeoutAccumulator } from '../src/lib/timeouts';
import { gameClutchShots, type ClutchShot } from '../src/lib/clutchShots';
import { HotHandAccumulator } from '../src/lib/hotHand';
import { SituationAccumulator } from '../src/lib/situations';
import { WpaAccumulator } from '../src/lib/wpa';
import { nightlyBest } from '../src/lib/gameLines';
import { availability } from '../src/lib/availability';
import { countsInStandings } from '../src/lib/league';
import { gameLineups, LineupAccumulator, type GameInput } from '../src/lib/lineups';
import { keepGood, warn } from './keepGood';
import { BinCounter, gameDrama, type DramaRow, type ShotBins } from '../src/lib/pbpStats';

const TEAM_BIN_FT = 2;
const PLAYER_BIN_FT = 3;
const SHOT_MAP_PLAYERS = 75;
/** Share of games whose box score may be missing (ESPN never published it) before the job stops. */
const MISSING_GAMES = 0.005;

/** One pass over every game's play-by-play: assists, drama and shot bins. */
async function playByPlay(gameIds: string[], notCounted = new Set<string>()) {
  const events: AssistEvent[] = [];
  const names: Record<string, string> = {};
  const fullNames: Record<string, string> = {};
  const drama: DramaRow[] = [];
  const league = new BinCounter(TEAM_BIN_FT);
  const teams = new Map<string, BinCounter>();
  const players = new Map<string, { team: string; bins: BinCounter }>();
  const lineups = new LineupAccumulator();
  const box = new BoxAccumulator();
  const clutch = new ClutchAccumulator();
  const shotSplits = new ShotSplitAccumulator();
  const garbage = new GarbageAccumulator();
  const quarters = new QuarterAccumulator();
  const wpa = new WpaAccumulator();
  const runs = new RunAccumulator();
  const timeouts = new TimeoutAccumulator();
  const clutchShots: ClutchShot[] = [];
  const officials: Record<string, string[]> = {};
  const timeoutTexts = new Map<string, number>();
  const hotHand = new HotHandAccumulator();
  const situations = new SituationAccumulator();
  const teamStatSums = new Map<string, { gp: number; sums: Record<string, number> }>();
  const lines = new Map<string, { home: boolean; starter: boolean; id: string; v: number[] }[]>();
  let failed: string[] = [];
  const take = async (id: string) => {
    const s = await live.fetchSummary(id, false, false).catch(() => undefined);
    // An answer without any players is as good as no answer.
    if (!s || !s.teams.some((t) => t.players.length)) {
      failed.push(id);
      return;
    }
    Object.assign(names, s.pbp.names);
    if (!notCounted.has(id)) box.add(s.teams); // the NBA Cup final isn't a regular-season game
    lines.set(
      id,
      s.teams.flatMap((t) =>
        t.players.flatMap((p) => {
          const v = !p.dnp && p.id ? lineValues(t.labels, p.stats) : undefined;
          return v ? [{ id: p.id, home: t.team.id === s.game.home.team.id, starter: p.starter, v }] : [];
        }),
      ),
    );
    clutch.add({
      feed: s.pbp.feed,
      homeId: s.game.home.team.id,
      awayId: s.game.away.team.id,
      teamOf: Object.fromEntries(s.teams.flatMap((t) => t.players.map((p) => [p.id, t.team.id]))),
      homeScore: s.game.home.score ?? 0,
      awayScore: s.game.away.score ?? 0,
    });
    for (const t of s.teams) for (const p of t.players) if (p.id && p.name) fullNames[p.id] = p.name;
    quarters.add(s.game.home.team.id, s.game.home.linescores, s.game.away.linescores);
    runs.add(id, s.game.home.team.id, s.game.away.team.id, s.pbp.feed);
    timeouts.add(s.pbp.feed, s.game.home.team.id, s.game.away.team.id);
    clutchShots.push(
      ...gameClutchShots(id, s.pbp.feed, s.game.home.team.id, Object.fromEntries(s.teams.flatMap((t) => t.players.map((p) => [p.id, t.team.id]))), (s.game.home.score ?? 0) > (s.game.away.score ?? 0)),
    );
    for (const f of s.pbp.feed) {
      if (!/time ?out/i.test(f.text)) continue;
      const k = `${f.teamId ? 'team' : 'none'}: ${f.text.replace(/^.*?(?=(full |20 sec\. |official |)time ?out)/i, '<X> ')}`;
      timeoutTexts.set(k, (timeoutTexts.get(k) ?? 0) + 1);
    }
    if (s.officials?.length) officials[id] = s.officials;
    wpa.add(id, s.pbp.feed, s.game.home.team.id, Object.fromEntries(s.teams.flatMap((t) => t.players.map((p) => [p.id, t.team.id]))));
    quarters.add(s.game.away.team.id, s.game.away.linescores, s.game.home.linescores);
    // Team box-score extras ESPN reports per game (points in the paint, fast break points…): sum the plain numbers.
    for (const t of s.teams) {
      const row = teamStatSums.get(t.team.id) ?? { gp: 0, sums: {} };
      row.gp++;
      for (const { label, value } of t.teamStats) if (/^-?\d+(\.\d+)?$/.test(value)) row.sums[label] = (row.sums[label] ?? 0) + Number(value);
      teamStatSums.set(t.team.id, row);
    }
    const input: GameInput = {
      starters: Object.fromEntries(s.teams.map((t) => [t.team.id, t.players.filter((p) => p.starter).map((p) => p.id)])),
      teamOf: Object.fromEntries(s.teams.flatMap((t) => t.players.map((p) => [p.id, t.team.id]))),
      homeId: s.game.home.team.id,
      awayId: s.game.away.team.id,
      feed: s.pbp.feed,
      shots: s.pbp.shots,
    };
    situations.add(s.pbp.feed, s.game.home.team.id, input.teamOf);
    if (Object.values(input.starters).every((ids) => ids.length === 5)) {
      const r = gameLineups(input);
      lineups.add(input, r);
      garbage.add(input.feed, input.teamOf, r);
    }
    events.push(...s.pbp.assists);
    const d = gameDrama(id, s.pbp);
    if (d) drama.push(d);
    hotHand.add(s.pbp.shots);
    for (const shot of s.pbp.shots) {
      league.add(shot);
      shotSplits.add(shot);
      if (!teams.has(shot.teamId)) teams.set(shot.teamId, new BinCounter(TEAM_BIN_FT));
      teams.get(shot.teamId)!.add(shot);
      if (!shot.athleteId) continue;
      const p = players.get(shot.athleteId) ?? { team: shot.teamId, bins: new BinCounter(PLAYER_BIN_FT) };
      p.team = shot.teamId; // latest team for traded players
      p.bins.add(shot);
      players.set(shot.athleteId, p);
    }
  };
  await live.mapLimit(gameIds, 8, take);
  // Try the games that didn't come through again, then don't go on without them.
  const allowed = Math.floor(gameIds.length * MISSING_GAMES);
  for (let pass = 0; pass < 2 && failed.length && failed.length <= gameIds.length / 4; pass++) {
    const again = failed;
    failed = [];
    console.log(`  trying ${again.length} games again`);
    await new Promise((r) => setTimeout(r, 65_000));
    await live.mapLimit(again, 4, take);
  }
  if (failed.length > allowed) throw new Error(`${failed.length} of ${gameIds.length} games have no box score; not saving partial totals`);
  if (failed.length) warn(`No box score for ${failed.length} games: ${failed.join(', ')}`);
  const top = [...players.entries()].sort((a, b) => b[1].bins.attempts - a[1].bins.attempts).slice(0, SHOT_MAP_PLAYERS);
  const shots: ShotBins = {
    teamSize: TEAM_BIN_FT,
    playerSize: PLAYER_BIN_FT,
    league: league.rows(),
    teams: Object.fromEntries([...teams].map(([id, b]) => [id, b.rows()])),
    players: Object.fromEntries(top.map(([id, p]) => [id, { name: names[id] ?? id, team: p.team, attempts: p.bins.attempts, bins: p.bins.rows() }])),
  };
  console.log(`  timeout texts: ${JSON.stringify([...timeoutTexts].sort((a, b) => b[1] - a[1]).slice(0, 12))}`);
  console.log(`  play-by-play: ${gameIds.length - failed.length}/${gameIds.length} games, ${league.attempts} shots, ${drama.length} drama rows`);
  return { assists: aggregateAssists(events, names), drama, shots, fullNames, lineups: lineups.result(), box: box.result(), clutch: clutch.result(), lines, shotSplits: shotSplits.result(), teamStatSums: Object.fromEntries(teamStatSums), garbage: garbage.result(), quarters: quarters.result(), wpa: wpa.result(), runs: runs.result(), timeouts: timeouts.result(), officials, clutchShots, hotHand: hotHand.result(), situations: situations.result() };
}

const SORTS = [
  'offensive.avgPoints',
  'general.avgRebounds',
  'offensive.avgAssists',
  'defensive.avgSteals',
  'defensive.avgBlocks',
  'offensive.threePointFieldGoalPct',
];
const TYPES = [2, 3] as const;
const HIGH_POOL = 100;

async function build(year: number): Promise<{ snap: SeasonSnapshot; lines: SeasonLines }> {
  console.log(`\n== ${year} ==`);
  const standings = await live.fetchStandings(year);
  const teams = standings.flatMap((c) => c.rows.map((r) => r.team)).sort((a, b) => a.name.localeCompare(b.name));
  console.log(`teams: ${teams.length}`);

  const snap: SeasonSnapshot = { year, generatedAt: new Date().toISOString(), teams, standings, games: {}, leaders: {}, teamStats: {}, highs: {}, assists: {}, drama: {}, shots: {}, players: {}, lineups: {}, complete: true };
  const playerIndex = new Map<string, number>();
  const seasonLines: GameLines[] = [];
  for (const type of TYPES) {
    const { games } = await live.fetchLeagueGames(year, type);
    snap.games[type] = games.map(compactGame);
    console.log(`type ${type}: ${games.length} games`);
    for (const sort of SORTS) {
      snap.leaders[`${type}:${sort}`] = await live.fetchLeaders(year, type, sort).catch(() => ({ columns: [], rows: [] }));
    }
    snap.teamStats[type] = await live.fetchTeamStats(year, type).catch(() => null);
    snap.highs[type] = games.length ? await live.fetchSeasonHighs(year, type, HIGH_POOL).catch(() => null) : null;
    console.log(`type ${type}: highs pool ${snap.highs[type]?.poolSize ?? 0}`);
    const finals = games.filter((g) => g.state === 'post').map((g) => g.id);
    // An unplayed regular-season game means the season is still going.
    if (type === 2 && finals.length < games.length) snap.complete = false;
    const pbp = await playByPlay(finals, new Set(games.filter((g) => !countsInStandings(g)).map((g) => g.id)));
    snap.assists![type] = pbp.assists;
    snap.drama![type] = pbp.drama;
    snap.shots![type] = pbp.shots;
    snap.lineups![type] = pbp.lineups;
    Object.assign(snap.players!, pbp.fullNames);
    snap.clutch ??= {};
    snap.clutch[type] = pbp.clutch;
    snap.shotSplits ??= {};
    snap.shotSplits[type] = pbp.shotSplits;
    snap.teamStatSums ??= {};
    snap.teamStatSums[type] = pbp.teamStatSums;
    snap.garbage ??= {};
    snap.garbage[type] = pbp.garbage;
    snap.quarters ??= {};
    snap.quarters[type] = pbp.quarters;
    snap.wpa ??= {};
    snap.wpa[type] = pbp.wpa;
    snap.runs ??= {};
    snap.runs[type] = pbp.runs;
    snap.timeouts ??= {};
    snap.timeouts[type] = pbp.timeouts;
    snap.clutchShots ??= {};
    snap.clutchShots[type] = pbp.clutchShots;
    console.log(`  clutch shots: ${pbp.clutchShots.length} (${pbp.clutchShots.filter((x) => x[5]).length} made), e.g. ${JSON.stringify(pbp.clutchShots[0])}`);
    snap.officials = { ...snap.officials, ...pbp.officials };
    const tRows = Object.values(pbp.timeouts.teams);
    console.log(`  timeouts: ${tRows.reduce((a, r) => a + r[1], 0)} called in ${tRows.reduce((a, r) => a + r[0], 0) / 2} games, ${tRows.reduce((a, r) => a + r[2], 0)} during runs; officials for ${Object.keys(pbp.officials).length} games, e.g. ${JSON.stringify(Object.values(pbp.officials)[0])}`);
    snap.hotHand ??= {};
    snap.hotHand[type] = pbp.hotHand;
    snap.situations ??= {};
    snap.situations[type] = pbp.situations;
    const anyTeam = Object.values(pbp.lineups)[0];
    console.log(`  situations: ${Object.keys(pbp.situations.players).length} players; rotation rows ${anyTeam?.rotation?.length}, clutch lineups ${anyTeam?.clutchLineups?.length}, defense rows ${anyTeam?.defense?.length}`);
    console.log(`  hot hand: ${Object.keys(pbp.hotHand.players).length} players`);
    console.log(`  wpa: ${pbp.wpa.players.length} players, top game ${JSON.stringify(pbp.wpa.games[0])}; runs: ${pbp.runs.teams.length} teams, biggest ${JSON.stringify(pbp.runs.biggest[0])}`);
    console.log(`  garbage time: ${pbp.garbage.teams.length} teams, ${pbp.garbage.players.length} players; quarters: ${Object.keys(pbp.quarters).length} teams`);
    console.log(`  shot splits: ${Object.keys(pbp.shotSplits.players).length} players; team stat labels: ${Object.keys(Object.values(pbp.teamStatSums)[0]?.sums ?? {}).join(', ')}`);
    for (const g of games) {
      const ls = pbp.lines.get(g.id);
      if (!ls) continue;
      const line = (l: { id: string; home: boolean; starter: boolean; v: number[] }) => {
        let i = playerIndex.get(l.id);
        if (i == null) playerIndex.set(l.id, (i = playerIndex.size));
        return [i, l.home ? 1 : 0, l.starter ? 1 : 0, ...l.v.map((x) => Math.round(x))];
      };
      seasonLines.push([g.id, g.date, type, g.home.team.id, g.away.team.id, countsInStandings(g) ? 1 : 0, ls.map(line)]);
    }
    if (type === 2) {
      snap.box = { 2: { ...pbp.box, rookies: rookies(year, pbp.box.players.map((r) => r[0]), pbp.fullNames) } };
      snap.rookieDraft = await rookieDraft(snap.box[2].rookies ?? []);
    }
    const pairCount = Object.values(snap.assists![type]).reduce((n, t) => n + t.pairs.length, 0);
    console.log(`type ${type}: assist pairs ${pairCount} across ${Object.keys(snap.assists![type]).length} teams`);
  }
  const espnRosters: Record<string, RosterContract[]> = {};
  if (!snap.complete) {
    snap.injuries = await live.fetchInjuries().catch((e) => {
      console.log(`  injuries: failed (${e})`);
      return undefined;
    });
    console.log(`  injuries: ${snap.injuries?.length ?? 0} players`);
    // Salaries: full payrolls (this season and the next five) from Basketball-Reference,
    // matched to ESPN players; past salaries from ESPN's roster contracts.
    for (const t of snap.teams) {
      const roster = await live.fetchRosterContracts(t.id, year).catch(() => undefined);
      if (roster?.length) espnRosters[t.id] = roster;
    }
    snap.salaryHistory = Object.fromEntries(Object.values(espnRosters).flat().filter((r) => r.history.length).map((r) => [r.athleteId, r.history]));
    snap.payroll = await brefPayrolls(snap.teams.map((t) => t.id), espnRosters);
    const players = Object.values(snap.payroll ?? {}).flat();
    console.log(`  payroll: ${Object.keys(snap.payroll ?? {}).length} teams, ${players.length} contracts (${players.filter((p) => p.espn).length} matched to ESPN), ${Object.keys(snap.salaryHistory).length} salary histories`);
  }
  const out: SeasonLines = { year, ids: [...playerIndex.keys()], games: seasonLines };
  if (!snap.complete) {
    snap.availability = availability(out, Object.fromEntries(Object.entries(espnRosters).map(([id, r]) => [id, r.map((p) => p.athleteId)])));
    console.log(`  availability: ${Object.keys(snap.availability.usual).length} usual line-ups, ${snap.availability.gone.length} players out of their team's plans`);
  }
  // The last two weeks of nightly bests, small enough for the home page.
  snap.nightly = nightlyBest(out, 2, 3).slice(0, 14);
  console.log(`  lines: ${seasonLines.length} games, ${playerIndex.size} players`);
  return { snap, lines: out };
}

/**
 * First-year players: their Basketball-Reference debut is this season, or
 * they aren't in that data yet (current season) and didn't play last season.
 */
function rookies(year: number, ids: string[], names: Record<string, string>): string[] {
  const debuts = new Map<string, number[]>();
  for (const [name, first] of JSON.parse(readFileSync('src/data/teammates.json', 'utf8')).players as [string, number][]) {
    const k = nameKey(name);
    debuts.set(k, [...(debuts.get(k) ?? []), first]);
  }
  const prevFile = `src/data/season-${year - 1}.json`;
  const previous = new Set(existsSync(prevFile) ? Object.keys(JSON.parse(readFileSync(prevFile, 'utf8')).players ?? {}) : []);
  const out = ids.filter((id) => {
    const firsts = debuts.get(nameKey(names[id] ?? ''));
    if (firsts?.includes(year)) return true;
    if (firsts?.some((f) => f < year)) return false;
    return !previous.has(id);
  });
  console.log(`  rookies: ${out.length}`);
  return out;
}

/** Where each rookie was drafted (ESPN athlete profiles); null = undrafted. */
async function rookieDraft(ids: string[]): Promise<Record<string, [number, number, number] | null>> {
  const out: Record<string, [number, number, number] | null> = {};
  let sample = '';
  let keys = '';
  await live.mapLimit(ids, 6, async (id) => {
    const a = await live.fetchAthleteDraft(id).catch(() => undefined);
    if (!a) return;
    out[id] = a.draft ? [a.draft.year, a.draft.round, a.draft.pick] : null;
    if (a.draft && !sample) sample = `${id} ${JSON.stringify(a.draft)}`;
    keys ||= a.keys.join(',');
  });
  if (!sample) console.log(`  rookie draft: no draft field; athlete keys: ${keys}`);
  console.log(`  rookie draft slots: ${Object.values(out).filter(Boolean).length}/${ids.length} drafted (e.g. ${sample})`);
  return out;
}

/**
 * Every team's payroll page on Basketball-Reference, fetched politely (one
 * request every few seconds, well inside their published bot limits).
 */
async function brefPayrolls(teamIds: string[], espnRosters: Record<string, RosterContract[]>): Promise<Record<string, PayrollPlayer[]> | undefined> {
  const graph = JSON.parse(readFileSync('src/data/teammates.json', 'utf8'));
  const brefToEspn = new Map<string, string>();
  for (const [espn, p] of Object.entries((graph.espn ?? {}) as Record<string, number>)) if (graph.ids?.[p]) brefToEspn.set(graph.ids[p], espn);
  const out: Record<string, PayrollPlayer[]> = {};
  for (const id of teamIds) {
    const f = FRANCHISES.find((x) => x.espnId === id);
    if (!f) continue;
    const code = f.codes[f.codes.length - 1];
    const res = await fetch(`https://www.basketball-reference.com/contracts/${code}.html`, { headers: { 'User-Agent': 'NbaStatsHub/1.0 (personal stats site; one payroll refresh a day)' } }).catch(() => undefined);
    if (res?.ok) {
      const byName = new Map((espnRosters[id] ?? []).map((r) => [nameKey(r.name), r.athleteId]));
      out[id] = parseBrefContracts(await res.text()).map((p) => ({ ...p, espn: brefToEspn.get(p.bref) ?? byName.get(nameKey(p.name)) }));
    } else console.log(`  payroll ${code}: ${res?.status ?? 'failed'}`);
    await new Promise((r) => setTimeout(r, 3500));
  }
  return Object.keys(out).length >= 28 ? out : undefined;
}

/** The season's last saved snapshot, with the parts the guards compare. */
function savedSnapshot(year: number): SeasonSnapshot | undefined {
  const file = `src/data/season-${year}.json`;
  if (!existsSync(file)) return undefined;
  const snap = JSON.parse(readFileSync(file, 'utf8')) as SeasonSnapshot;
  for (const part of ['payroll', 'salaryHistory'] as const) {
    const partFile = `src/data/parts/season-${year}-${part}.json`;
    if (existsSync(partFile)) snap[part] = JSON.parse(readFileSync(partFile, 'utf8'));
  }
  return snap;
}

/** Writes the main file and one file for each big part (see SNAPSHOT_PARTS), clearing parts the snapshot no longer has. */
function writeSnapshot(snap: SeasonSnapshot): string {
  const { core, parts } = splitSnapshot(snap);
  mkdirSync('src/data/parts', { recursive: true });
  for (const part of SNAPSHOT_PARTS) {
    const file = `src/data/parts/season-${snap.year}-${part}.json`;
    if (parts[part] !== undefined) writeFileSync(file, JSON.stringify(parts[part]));
    else if (existsSync(file)) unlinkSync(file);
  }
  const json = JSON.stringify(core);
  writeFileSync(`src/data/season-${snap.year}.json`, json);
  return json;
}

// Seasons to build: given years, "current" (the season in progress), or by
// default the current season and the two before it. The season in progress is
// worked out from today's date, so a new season needs no code change.
const current = seasonYearFor(new Date().toISOString().slice(0, 10));
const args = process.argv.slice(2);
const years = args.length ? args.map((a: string) => (a === 'current' ? current : Number(a))).filter(Boolean) : [current, current - 1, current - 2];
mkdirSync('src/data', { recursive: true });
for (const year of years) {
  const { snap, lines } = await build(year);
  // Guards against writing a broken snapshot over a good one.
  if (snap.teams.length < 30 || (snap.games['2']?.length ?? 0) < 1000) throw new Error(`Snapshot ${year} looks incomplete`);
  if (snap.complete) {
    if (Object.keys(snap.assists?.['2'] ?? {}).length < 30) throw new Error(`Snapshot ${year} is missing assist data`);
    if ((snap.drama?.['2']?.length ?? 0) < 1000) throw new Error(`Snapshot ${year} is missing game drama data`);
  }
  const kept = keepGood(snap, savedSnapshot(year));
  if (kept.length) warn(`${year}: kept the last good ${kept.join(', ')}`);
  const prevFile = `src/data/season-${year - 1}.json`;
  if (existsSync(prevFile)) snap.startElo = carriedElo(JSON.parse(readFileSync(prevFile, 'utf8')));
  writeFileSync(`src/data/lines-${year}.json`, JSON.stringify(lines));
  const json = writeSnapshot(snap);
  console.log(`wrote src/data/season-${year}.json (${(json.length / 1024).toFixed(0)} KB, ${snap.complete ? 'complete' : 'in progress'}, ${Object.keys(snap.players!).length} players)`);
}

// Every player's name across all bundled seasons (newest name wins), so search and
// compare can list players without loading every season's data.
const directory: Record<string, string> = {};
for (const file of readdirSync('src/data').filter((f) => /^season-\d+\.json$/.test(f)).sort()) {
  Object.assign(directory, JSON.parse(readFileSync(`src/data/${file}`, 'utf8')).players ?? {});
}
writeFileSync('src/data/players.json', JSON.stringify(directory));
console.log(`wrote src/data/players.json (${Object.keys(directory).length} players)`);
