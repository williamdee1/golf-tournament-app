// Golf scoring rules shared by every screen, so scorecards and leaderboards always agree.
// The server has the same rules in backend/src/services/scoring.js (used for the results email):
// keep the two in step.

export type Hole = { number?: number | null; par?: number | null; handicap?: number | null; [key: string]: any };
export type HoleScores = { [holeNumber: string]: number | null | undefined };

// How a tournament is ranked: each round scored as Stableford points, net strokes or gross strokes,
// and either every round counting (total) or each player's best N rounds (average).
export type ScoringMethod = 'stableford' | 'net' | 'gross';
export type TournamentFormat = { scoring: ScoringMethod; bestOf: number | null };

// Tournaments from before formats existed rank on the average of the best 3 Stableford rounds
export const DEFAULT_FORMAT: TournamentFormat = { scoring: 'stableford', bestOf: 3 };

export const formatOf = (tournament: any): TournamentFormat => ({ ...DEFAULT_FORMAT, ...(tournament?.format || {}) });

export const SCORING_METHODS: { key: ScoringMethod; name: string; short: string; description: string }[] = [
  { key: 'stableford', name: 'Stableford', short: 'Stableford', description: 'Points on every hole after handicap strokes. Most points wins, and one bad hole costs no more than a pick-up.' },
  { key: 'net', name: 'Net strokeplay', short: 'Net', description: 'Every stroke counts, minus handicap strokes. Lowest score wins.' },
  { key: 'gross', name: 'Gross strokeplay', short: 'Gross', description: 'Every stroke counts, no handicaps. Lowest score wins.' },
];

export const holeNumberOf = (hole: Hole, index: number): number => hole.number || index + 1;

export const isScored = (score: unknown): score is number => typeof score === 'number' && score > 0;

// Handicap strokes on a hole. Without a valid stroke index (SI) only the strokes that
// every hole gets apply, rather than guessing which holes get the extra ones.
export const strokesReceived = (handicap: number | null | undefined, strokeIndex: number | null | undefined): number => {
  const h = Math.max(0, Math.round(Number(handicap) || 0));
  const si = Number(strokeIndex);
  const extra = Number.isInteger(si) && si >= 1 && si <= h % 18 ? 1 : 0;
  return Math.floor(h / 18) + extra;
};

// 2 points for a net par, one more per stroke better (up to 6), one fewer per stroke worse
export const stablefordPoints = (
  score: number | null | undefined,
  par: number | null | undefined,
  strokeIndex: number | null | undefined,
  handicap: number | null | undefined,
): number => {
  if (!isScored(score) || !par) return 0;
  return Math.max(0, Math.min(6, 2 + par + strokesReceived(handicap, strokeIndex) - score));
};

// The lowest score worth 0 points (net double bogey), entered when a player picks up
export const pickupScore = (par: number, strokeIndex: number | null | undefined, handicap: number | null | undefined): number =>
  Math.min(20, par + strokesReceived(handicap, strokeIndex) + 2);

export type RoundStats = {
  holesPlayed: number;
  holesTotal: number;
  complete: boolean;
  gross: number;
  par: number;
  toPar: number;
  netToPar: number;
  points: number;
  birdies: number;
  eagles: number;
};

// Totals for one player's round on a course. Only holes with a score count.
export const roundStats = (holes: Hole[], scores: HoleScores | undefined, handicap: number | null | undefined): RoundStats => {
  const stats: RoundStats = { holesPlayed: 0, holesTotal: holes.length, complete: false, gross: 0, par: 0, toPar: 0, netToPar: 0, points: 0, birdies: 0, eagles: 0 };
  holes.forEach((hole, index) => {
    const score = scores?.[holeNumberOf(hole, index)];
    if (!isScored(score)) return;
    stats.holesPlayed += 1;
    stats.gross += score;
    stats.par += hole.par || 0;
    stats.netToPar += score - (hole.par || 0) - strokesReceived(handicap, hole.handicap);
    stats.points += stablefordPoints(score, hole.par, hole.handicap, handicap);
    if (hole.par && score < hole.par) stats.birdies += 1;
    if (hole.par && score <= hole.par - 2) stats.eagles += 1;
  });
  stats.toPar = stats.gross - stats.par;
  stats.complete = stats.holesTotal > 0 && stats.holesPlayed === stats.holesTotal;
  return stats;
};

// A round's result under a scoring method: points (more is better) or strokes to par (fewer is better)
export const roundValue = (round: RoundStats, scoring: ScoringMethod): number =>
  scoring === 'stableford' ? round.points : scoring === 'net' ? round.netToPar : round.toPar;

export const higherIsBetter = (scoring: ScoringMethod) => scoring === 'stableford';

// A player's tournament result from their finished rounds (one in progress doesn't count yet):
// the average of their best N, or the total of all of them
export const tournamentValue = (rounds: (RoundStats | null)[], format: TournamentFormat): { value: number | null; counted: number } => {
  const values = rounds
    .filter((round): round is RoundStats => !!round && round.complete)
    .map(round => roundValue(round, format.scoring));
  if (format.bestOf) {
    const best = values.sort((a, b) => (higherIsBetter(format.scoring) ? b - a : a - b)).slice(0, format.bestOf);
    return { value: best.length > 0 ? best.reduce((sum, v) => sum + v, 0) / best.length : null, counted: best.length };
  }
  return { value: values.length > 0 ? values.reduce((sum, v) => sum + v, 0) : null, counted: values.length };
};

export type PlayerStanding = {
  player: any;
  position: number | null; // shared by players who are level; null until a round is finished
  tied: boolean;
  rounds: (RoundStats | null)[]; // one per course, null where the player hasn't scored
  value: number | null; // the tournament result under the format (null until a round is finished)
  roundsCounted: number;
  totalPoints: number;
  birdies: number;
  eagles: number;
  toPar: number | null;
};

// Averages closer than this are the same result (they only differ by rounding in the arithmetic)
const SAME_VALUE = 1e-9;

// Best first; players without a finished round go last. When every round counts, more finished
// rounds rank first (a missed round can't help a stroke total).
const compareStandings = (format: TournamentFormat) => (a: PlayerStanding, b: PlayerStanding) => {
  if (a.value === null || b.value === null) return Number(a.value === null) - Number(b.value === null);
  if (!format.bestOf && a.roundsCounted !== b.roundsCounted) return b.roundsCounted - a.roundsCounted;
  const diff = higherIsBetter(format.scoring) ? b.value - a.value : a.value - b.value;
  return (Math.abs(diff) > SAME_VALUE ? diff : 0) || b.roundsCounted - a.roundsCounted || b.totalPoints - a.totalPoints;
};

// Adds each player's position (null until they've finished a round). The same result from the same
// number of rounds shares a position, and the next player's position allows for it: 1, T2, T2, 4.
const addPositions = (standings: PlayerStanding[]): PlayerStanding[] => {
  standings.forEach((standing, index) => {
    const above = standings[index - 1];
    const level = !!above && above.value !== null && standing.value !== null
      && Math.abs(above.value - standing.value) <= SAME_VALUE && above.roundsCounted === standing.roundsCounted;
    standing.position = standing.value === null ? null : level ? above.position : index + 1;
    standing.tied = level;
    if (level) above.tied = true;
  });
  return standings;
};

export const positionText = (standing: { position: number | null; tied: boolean }): string =>
  standing.position === null ? '–' : `${standing.tied ? 'T' : ''}${standing.position}`;

// Everyone in first place: more than one if they're level
export const leadersOf = (standings: PlayerStanding[]) => standings.filter(standing => standing.position === 1);

// Every player's rounds and tournament result under the tournament's format, best first
export const playerStandings = (tournament: any, courses: any[]): PlayerStanding[] => {
  const format = formatOf(tournament);
  return addPositions((tournament?.players || []).map((player: any): PlayerStanding => {
    const rounds = courses.map(course => {
      const stats = roundStats(course.holes || [], tournament.scores?.[player.id]?.[course.id], tournament.handicaps?.[player.id]?.[course.id]);
      return stats.holesPlayed > 0 ? stats : null;
    });
    const played = rounds.filter((round): round is RoundStats => !!round);
    const sum = (key: 'points' | 'birdies' | 'eagles' | 'toPar') => played.reduce((total, round) => total + round[key], 0);
    const { value, counted } = tournamentValue(rounds, format);
    return {
      player,
      position: null,
      tied: false,
      rounds,
      value,
      roundsCounted: counted,
      totalPoints: sum('points'),
      birdies: sum('birdies'),
      eagles: sum('eagles'),
      toPar: played.length > 0 ? sum('toPar') : null,
    };
  }).sort(compareStandings(format)));
};

export const formatToPar = (toPar: number | null): string =>
  toPar === null ? '-' : toPar === 0 ? 'E' : toPar > 0 ? `+${toPar}` : `${toPar}`;

// A tournament result as shown: "33.0" or "66" points, or strokes to par such as "+4" or "+3.5"
export const formatValue = (value: number | null, format: TournamentFormat): string => {
  if (value === null || value === undefined) return '-';
  if (format.scoring === 'stableford') return format.bestOf ? value.toFixed(1) : String(value);
  const rounded = format.bestOf ? Math.round(value * 10) / 10 : value;
  if (rounded === 0) return 'E';
  const text = format.bestOf ? Math.abs(rounded).toFixed(1) : String(Math.abs(rounded));
  return `${rounded > 0 ? '+' : '-'}${text}`;
};

const scoringName = (scoring: ScoringMethod) => SCORING_METHODS.find(m => m.key === scoring)?.name || 'Stableford';
const roundsText = (n: number) => `${n} round${n === 1 ? '' : 's'}`;

// e.g. "Stableford, best 3 rounds" / "Net strokeplay, every round"
export const describeFormat = (format: TournamentFormat): string =>
  `${scoringName(format.scoring)}, ${format.bestOf ? `best ${roundsText(format.bestOf)}` : 'every round'}`;

// One line on how the leaderboard works
export const explainFormat = (format: TournamentFormat): string => {
  const measure = format.scoring === 'stableford' ? 'Stableford points' : format.scoring === 'net' ? 'net score to par' : 'gross score to par';
  const better = higherIsBetter(format.scoring) ? 'highest' : 'lowest';
  return format.bestOf
    ? `Ranked on the average ${measure} of each player's best ${roundsText(format.bestOf)}, ${better} first. A round counts once every hole has a score.`
    : `Ranked on total ${measure} over every finished round, ${better} first. Players with more finished rounds rank ahead.`;
};

// Column heading for the tournament result, e.g. "Best 3 avg" / "Net to par"
export const valueHeading = (format: TournamentFormat): string => {
  if (format.bestOf) return `Best ${format.bestOf} avg`;
  return format.scoring === 'stableford' ? 'Total pts' : format.scoring === 'net' ? 'Net to par' : 'To par';
};

// Under a result: how many rounds it's from, e.g. "2 of 3" / "2 rounds"
export const countedText = (counted: number, format: TournamentFormat): string =>
  format.bestOf ? `${counted} of ${format.bestOf}` : roundsText(counted);

// How a gross score is shown against par: the scorecard colours (eagle purple, birdie red, par plain,
// bogey blue, double bogey or worse dark blue), in the deeper Clubhouse shades
export type ScoreLook = { label: string; fill: string | null; text: string; color: string };

export const scoreLook = (score: number, par: number): ScoreLook => {
  const diff = score - par;
  if (diff <= -2) return { label: diff === -2 ? 'Eagle' : 'Albatross', fill: '#5B3A8C', text: '#FFFFFF', color: '#5B3A8C' };
  if (diff === -1) return { label: 'Birdie', fill: '#A3322A', text: '#FFFFFF', color: '#A3322A' };
  if (diff === 0) return { label: 'Par', fill: null, text: '#1C211D', color: '#0F3B2C' };
  if (diff === 1) return { label: 'Bogey', fill: '#3E5F8A', text: '#FFFFFF', color: '#3E5F8A' };
  return { label: diff === 2 ? 'Double' : `+${diff}`, fill: '#1F3350', text: '#FFFFFF', color: '#1F3350' };
};

// ── Match play side game ─────────────────────────────────────────────────────
// Side A against side B, hole by hole: the lower net score wins the hole (with two or more on a side,
// each side's best net score counts). Handicaps play off the lowest in the match, as usual in match
// play: that player gets no strokes, everyone else gets the difference on the hardest holes.
// An allowance (e.g. 90%) scales every handicap first, rounded to the nearest whole stroke.
export const MATCH_ALLOWANCES = [100, 90, 85, 75];
export type MatchHole = {
  holeNumber: number;
  par: number | null | undefined;
  netA: number | null;
  netB: number | null;
  winner: 'A' | 'B' | 'halved' | null; // null until everyone in the match has a score
  lead: number; // after this hole: positive = side A up
};

export type MatchResult = {
  holes: MatchHole[];
  lead: number;
  played: number;
  remaining: number;
  finished: boolean; // won before the last hole, or every hole played
};

export const matchPlay = (
  holes: Hole[],
  sideA: string[],
  sideB: string[],
  scores: { [playerId: string]: HoleScores | undefined },
  handicaps: { [playerId: string]: number | undefined },
  allowance = 100,
): MatchResult => {
  const players = [...sideA, ...sideB];
  const playing = (id: string) => Math.round(((handicaps[id] ?? 0) * allowance) / 100);
  const lowest = players.length > 0 ? Math.min(...players.map(playing)) : 0;
  const bestNet = (side: string[], hole: Hole, number: number) => {
    const nets = side
      .filter(id => isScored(scores[id]?.[number]))
      .map(id => (scores[id]![number] as number) - strokesReceived(playing(id) - lowest, hole.handicap));
    return nets.length > 0 ? Math.min(...nets) : null;
  };

  let lead = 0;
  let played = 0;
  let decided = false;
  const rows = holes.map((hole, index) => {
    const number = holeNumberOf(hole, index);
    const netA = bestNet(sideA, hole, number);
    const netB = bestNet(sideB, hole, number);
    const everyoneScored = players.length > 0 && players.every(id => isScored(scores[id]?.[number]));
    if (decided || !everyoneScored || netA === null || netB === null) {
      return { holeNumber: number, par: hole.par, netA, netB, winner: null, lead };
    }
    played += 1;
    const winner: MatchHole['winner'] = netA < netB ? 'A' : netB < netA ? 'B' : 'halved';
    lead += winner === 'A' ? 1 : winner === 'B' ? -1 : 0;
    // Won once the lead is more than the holes left
    if (Math.abs(lead) > holes.length - played) decided = true;
    return { holeNumber: number, par: hole.par, netA, netB, winner, lead };
  });
  const remaining = holes.length - played;
  return { holes: rows, lead, played, remaining, finished: decided || remaining === 0 };
};

// The match in words, e.g. "Side A 2 up thru 7", "All square thru 4", "Side B win 3 & 2", "Match halved"
export const describeMatch = (match: MatchResult, nameA: string, nameB: string): string => {
  const { lead, played, remaining, finished } = match;
  const leader = lead > 0 ? nameA : nameB;
  const margin = Math.abs(lead);
  if (played === 0) return 'Not started';
  if (finished) {
    if (lead === 0) return 'Match halved';
    return remaining > 0 ? `${leader} win ${margin} & ${remaining}` : `${leader} win ${margin} up`;
  }
  if (lead === 0) return `All square thru ${played}`;
  return `${leader} ${margin} up thru ${played}${margin === remaining ? ' (dormie)' : ''}`;
};
