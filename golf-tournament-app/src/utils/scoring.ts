// Golf scoring rules shared by every screen, so scorecards and leaderboards always agree.
// The server has the same rules in backend/src/services/scoring.js (used for the results email):
// keep the two in step.

export type Hole = { number?: number | null; par?: number | null; handicap?: number | null; [key: string]: any };
export type HoleScores = { [holeNumber: string]: number | null | undefined };

// The tournament ranking is the average Stableford score of each player's best rounds
export const TOP_ROUNDS = 3;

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
  points: number;
  birdies: number;
  eagles: number;
};

// Totals for one player's round on a course. Only holes with a score count.
export const roundStats = (holes: Hole[], scores: HoleScores | undefined, handicap: number | null | undefined): RoundStats => {
  const stats: RoundStats = { holesPlayed: 0, holesTotal: holes.length, complete: false, gross: 0, par: 0, toPar: 0, points: 0, birdies: 0, eagles: 0 };
  holes.forEach((hole, index) => {
    const score = scores?.[holeNumberOf(hole, index)];
    if (!isScored(score)) return;
    stats.holesPlayed += 1;
    stats.gross += score;
    stats.par += hole.par || 0;
    stats.points += stablefordPoints(score, hole.par, hole.handicap, handicap);
    if (hole.par && score < hole.par) stats.birdies += 1;
    if (hole.par && score <= hole.par - 2) stats.eagles += 1;
  });
  stats.toPar = stats.gross - stats.par;
  stats.complete = stats.holesTotal > 0 && stats.holesPlayed === stats.holesTotal;
  return stats;
};

// Only finished rounds count, so a round in progress can't drag a player's average down
export const bestRoundsAverage = (rounds: (RoundStats | null)[]): { average: number | null; counted: number } => {
  const best = rounds
    .filter((round): round is RoundStats => !!round && round.complete)
    .map(round => round.points)
    .sort((a, b) => b - a)
    .slice(0, TOP_ROUNDS);
  return {
    average: best.length > 0 ? best.reduce((sum, points) => sum + points, 0) / best.length : null,
    counted: best.length,
  };
};

export type PlayerStanding = {
  player: any;
  rounds: (RoundStats | null)[]; // one per course, null where the player hasn't scored
  average: number | null;
  roundsCounted: number;
  totalPoints: number;
  birdies: number;
  eagles: number;
  toPar: number | null;
};

// Every player's rounds and tournament totals, best first
export const playerStandings = (tournament: any, courses: any[]): PlayerStanding[] =>
  (tournament?.players || []).map((player: any) => {
    const rounds = courses.map(course => {
      const stats = roundStats(course.holes || [], tournament.scores?.[player.id]?.[course.id], tournament.handicaps?.[player.id]?.[course.id]);
      return stats.holesPlayed > 0 ? stats : null;
    });
    const played = rounds.filter((round): round is RoundStats => !!round);
    const sum = (key: 'points' | 'birdies' | 'eagles' | 'toPar') => played.reduce((total, round) => total + round[key], 0);
    const { average, counted } = bestRoundsAverage(rounds);
    return {
      player,
      rounds,
      average,
      roundsCounted: counted,
      totalPoints: sum('points'),
      birdies: sum('birdies'),
      eagles: sum('eagles'),
      toPar: played.length > 0 ? sum('toPar') : null,
    };
  }).sort(compareStandings);

// Best average first; players without a finished round go last
const compareStandings = (a: PlayerStanding, b: PlayerStanding) =>
  (b.average ?? -1) - (a.average ?? -1) ||
  b.roundsCounted - a.roundsCounted ||
  b.totalPoints - a.totalPoints;

export const formatToPar = (toPar: number | null): string =>
  toPar === null ? '-' : toPar === 0 ? 'E' : toPar > 0 ? `+${toPar}` : `${toPar}`;

export const formatAverage = (average: number | null): string => (average === null ? '-' : average.toFixed(1));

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
