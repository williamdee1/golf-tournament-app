// Golf scoring rules used by the server (the end-of-tournament email).
// The app has the same rules in golf-tournament-app/src/utils/scoring.ts: keep the two in step.

// The tournament ranking is the average Stableford score of each player's best rounds
const TOP_ROUNDS = 3;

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
  const stats = { holesPlayed: 0, holesTotal: holes.length, complete: false, gross: 0, par: 0, toPar: 0, points: 0, birdies: 0, eagles: 0 };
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
const bestRoundsAverage = (rounds) => {
  const best = rounds
    .filter(round => round && round.complete)
    .map(round => round.points)
    .sort((a, b) => b - a)
    .slice(0, TOP_ROUNDS);
  return {
    average: best.length > 0 ? best.reduce((sum, points) => sum + points, 0) / best.length : null,
    counted: best.length
  };
};

// Each player's rounds (null where they haven't scored on a course) and tournament totals, best first
const playerStandings = (tournament) => {
  const courses = tournament.courses || [];
  return (tournament.players || []).map(player => {
    const rounds = courses.map(course => {
      const scores = tournament.scores?.[player.id]?.[course.id];
      const handicap = tournament.handicaps?.[player.id]?.[course.id];
      const stats = roundStats(course.holes || [], scores, handicap);
      return stats.holesPlayed > 0 ? { ...stats, courseName: course.name, courseHandicap: handicap ?? 0 } : null;
    });
    const played = rounds.filter(Boolean);
    const sum = (key) => played.reduce((total, round) => total + round[key], 0);
    const { average, counted } = bestRoundsAverage(rounds);
    return {
      player,
      rounds,
      average,
      roundsCounted: counted,
      totalPoints: sum('points'),
      birdies: sum('birdies'),
      eagles: sum('eagles'),
      toPar: played.length > 0 ? sum('toPar') : null
    };
  }).sort(compareStandings);
};

// Best average first; players without a finished round go last
const compareStandings = (a, b) =>
  (b.average ?? -1) - (a.average ?? -1) ||
  b.roundsCounted - a.roundsCounted ||
  b.totalPoints - a.totalPoints;

module.exports = {
  TOP_ROUNDS,
  holeNumberOf,
  isScored,
  strokesReceived,
  stablefordPoints,
  roundStats,
  bestRoundsAverage,
  playerStandings
};
