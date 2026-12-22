// Golf scoring rules used by the server (the end-of-tournament email).
// The app has the same rules in golf-tournament-app/src/utils/scoring.ts: keep the two in step.

// How a tournament is ranked: each round scored as Stableford points, net strokes or gross strokes,
// and either every round counting (total) or each player's best N rounds (average).
// Tournaments from before formats existed rank on the average of the best 3 Stableford rounds.
const DEFAULT_FORMAT = { scoring: 'stableford', bestOf: 3 };
const SCORING_METHODS = ['stableford', 'net', 'gross'];

const formatOf = (tournament) => ({ ...DEFAULT_FORMAT, ...(tournament?.format || {}) });

// Formats arrive from the app: keep the known fields with sane values
const sanitizeFormat = (format) => {
  const scoring = SCORING_METHODS.includes(format?.scoring) ? format.scoring : DEFAULT_FORMAT.scoring;
  const bestOf = format?.bestOf === null ? null
    : Number.isInteger(format?.bestOf) && format.bestOf >= 1 && format.bestOf <= 20 ? format.bestOf
    : DEFAULT_FORMAT.bestOf;
  return { scoring, bestOf };
};

const holeNumberOf = (hole, index) => hole.number || index + 1;

const isScored = (score) => typeof score === 'number' && score > 0;

// Handicap strokes on a hole. Without a valid stroke index (SI) only the strokes that
// every hole gets apply, rather than guessing which holes get the extra ones.
const strokesReceived = (handicap, strokeIndex) => {
  const h = Math.max(0, Math.round(Number(handicap) || 0));
  const si = Number(strokeIndex);
  const extra = Number.isInteger(si) && si >= 1 && si <= h % 18 ? 1 : 0;
  return Math.floor(h / 18) + extra;
};

// 2 points for a net par, one more per stroke better (up to 6), one fewer per stroke worse
const stablefordPoints = (score, par, strokeIndex, handicap) => {
  if (!isScored(score) || !par) return 0;
  return Math.max(0, Math.min(6, 2 + par + strokesReceived(handicap, strokeIndex) - score));
};

// Totals for one player's round on a course. Only holes with a score count.
const roundStats = (holes, scores, handicap) => {
  const stats = { holesPlayed: 0, holesTotal: holes.length, complete: false, gross: 0, par: 0, toPar: 0, netToPar: 0, points: 0, birdies: 0, eagles: 0 };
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

// A round's result under the format: points (more is better) or strokes to par (fewer is better)
const roundValue = (round, scoring) =>
  scoring === 'stableford' ? round.points : scoring === 'net' ? round.netToPar : round.toPar;

const higherIsBetter = (scoring) => scoring === 'stableford';

// A player's tournament result from their finished rounds (one in progress doesn't count yet):
// the average of their best N, or the total of all of them
const tournamentValue = (rounds, format) => {
  const values = rounds.filter(round => round && round.complete).map(round => roundValue(round, format.scoring));
  if (format.bestOf) {
    const best = values.sort((a, b) => (higherIsBetter(format.scoring) ? b - a : a - b)).slice(0, format.bestOf);
    return { value: best.length > 0 ? best.reduce((sum, v) => sum + v, 0) / best.length : null, counted: best.length };
  }
  return { value: values.length > 0 ? values.reduce((sum, v) => sum + v, 0) : null, counted: values.length };
};

// Averages closer than this are the same result (they only differ by rounding in the arithmetic)
const SAME_VALUE = 1e-9;

// Best first; players without a finished round go last. When every round counts, more finished
// rounds rank first (a missed round can't help a stroke total).
const compareStandings = (format) => (a, b) => {
  if (a.value === null || b.value === null) return (a.value === null) - (b.value === null);
  if (!format.bestOf && a.roundsCounted !== b.roundsCounted) return b.roundsCounted - a.roundsCounted;
  const diff = higherIsBetter(format.scoring) ? b.value - a.value : a.value - b.value;
  return (Math.abs(diff) > SAME_VALUE ? diff : 0) || b.roundsCounted - a.roundsCounted || b.totalPoints - a.totalPoints;
};

// Adds each player's position (null until they've finished a round). The same result from the same
// number of rounds shares a position, and the next player's position allows for it: 1, T2, T2, 4.
const addPositions = (standings) => {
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

const positionText = (standing) => (standing.position === null ? '–' : `${standing.tied ? 'T' : ''}${standing.position}`);

// Everyone in first place: more than one if they're level
const leadersOf = (standings) => standings.filter(standing => standing.position === 1);

// Each player's rounds (null where they haven't scored on a course) and tournament totals, best first
const playerStandings = (tournament) => {
  const format = formatOf(tournament);
  const courses = tournament.courses || [];
  return addPositions((tournament.players || []).map(player => {
    const rounds = courses.map(course => {
      const scores = tournament.scores?.[player.id]?.[course.id];
      const handicap = tournament.handicaps?.[player.id]?.[course.id];
      const stats = roundStats(course.holes || [], scores, handicap);
      return stats.holesPlayed > 0 ? { ...stats, courseName: course.name, courseHandicap: handicap ?? 0 } : null;
    });
    const played = rounds.filter(Boolean);
    const sum = (key) => played.reduce((total, round) => total + round[key], 0);
    const { value, counted } = tournamentValue(rounds, format);
    return {
      player,
      rounds,
      value,
      roundsCounted: counted,
      totalPoints: sum('points'),
      birdies: sum('birdies'),
      eagles: sum('eagles'),
      toPar: played.length > 0 ? sum('toPar') : null
    };
  }).sort(compareStandings(format)));
};

const formatToPar = (toPar) => (toPar === null ? '-' : toPar === 0 ? 'E' : toPar > 0 ? `+${toPar}` : `${toPar}`);

// A tournament result as shown: "33.0" points, or strokes to par such as "+4" or "+3.5"
const formatValue = (value, format) => {
  if (value === null || value === undefined) return '-';
  if (format.scoring === 'stableford') return format.bestOf ? value.toFixed(1) : String(value);
  const rounded = format.bestOf ? Math.round(value * 10) / 10 : value;
  if (rounded === 0) return 'E';
  const text = format.bestOf ? Math.abs(rounded).toFixed(1) : String(Math.abs(rounded));
  return `${rounded > 0 ? '+' : '-'}${text}`;
};

const SCORING_NAMES = { stableford: 'Stableford', net: 'Net strokeplay', gross: 'Gross strokeplay' };

// e.g. "Stableford, best 3 rounds" / "Net strokeplay, every round"
const describeFormat = (format) =>
  `${SCORING_NAMES[format.scoring]}, ${format.bestOf ? `best ${format.bestOf} round${format.bestOf === 1 ? '' : 's'}` : 'every round'}`;

// Column heading for the tournament result, e.g. "Best 3 avg" / "Net to par"
const valueHeading = (format) => {
  if (format.bestOf) return `Best ${format.bestOf} avg`;
  return format.scoring === 'stableford' ? 'Total pts' : format.scoring === 'net' ? 'Net to par' : 'To par';
};

module.exports = {
  DEFAULT_FORMAT,
  formatOf,
  sanitizeFormat,
  holeNumberOf,
  isScored,
  strokesReceived,
  stablefordPoints,
  roundStats,
  roundValue,
  tournamentValue,
  playerStandings,
  positionText,
  leadersOf,
  formatToPar,
  formatValue,
  describeFormat,
  valueHeading
};
