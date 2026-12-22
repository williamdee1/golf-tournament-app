// A player's record across tournaments, for the stats page
const scoring = require('./scoring');

const average = (values) => (values.length > 0 ? values.reduce((sum, v) => sum + v, 0) / values.length : null);
const oneDecimal = (value) => (value === null ? null : Math.round(value * 10) / 10);

const HOLES_LISTED = 5;

const playerStats = (tournaments, playerId) => {
  const rounds = [];
  const holesByCourse = new Map(); // the same hole over several rounds and seasons
  const byPar = { 3: [], 4: [], 5: [] };
  let wins = 0;
  let birdies = 0;
  let eagles = 0;

  [...tournaments].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).forEach(tournament => {
    const standing = scoring.playerStandings(tournament).find(st => st.player.id === playerId);
    if (tournament.status === 'completed' && standing?.position === 1) wins += 1;

    (tournament.courses || []).forEach(course => {
      const scores = tournament.scores?.[playerId]?.[course.id];
      const round = scoring.roundStats(course.holes || [], scores, tournament.handicaps?.[playerId]?.[course.id]);
      if (round.holesPlayed === 0) return;
      birdies += round.birdies;
      eagles += round.eagles;
      if (round.complete) {
        rounds.push({
          tournamentId: tournament.id,
          tournamentName: tournament.name,
          courseName: course.name,
          holes: round.holesTotal,
          gross: round.gross,
          toPar: round.toPar,
          points: round.points
        });
      }
      course.holes.forEach((hole, index) => {
        const number = scoring.holeNumberOf(hole, index);
        const score = scores?.[number];
        if (!scoring.isScored(score) || !hole.par) return;
        if (byPar[hole.par]) byPar[hole.par].push(score);
        const key = `${course.name}|${course.location}|${number}`.toLowerCase();
        const entry = holesByCourse.get(key) || { courseName: course.name, number, par: hole.par, toPar: [] };
        entry.par = hole.par;
        entry.toPar.push(score - hole.par);
        holesByCourse.set(key, entry);
      });
    });
  });

  // Nine-hole rounds would skew the averages, so they only count for someone with nothing longer
  const longRounds = rounds.filter(round => round.holes >= 18);
  const compared = longRounds.length > 0 ? longRounds : rounds;
  const best = (isBetter) => compared.reduce((top, round) => (!top || isBetter(round, top) ? round : top), null);

  // Holes played more than once say more, so use only those when there are enough of them
  const allHoles = [...holesByCourse.values()].map(({ toPar, ...hole }) => ({ ...hole, plays: toPar.length, average: average(toPar) }));
  const repeated = allHoles.filter(hole => hole.plays > 1);
  const ranked = (repeated.length >= HOLES_LISTED * 2 ? repeated : allHoles)
    .sort((a, b) => b.average - a.average || b.plays - a.plays || a.number - b.number);
  const listed = Math.min(HOLES_LISTED, Math.floor(ranked.length / 2));
  const rounded = (hole) => ({ ...hole, average: Math.round(hole.average * 100) / 100 });

  return {
    tournaments: tournaments.length,
    wins,
    birdies,
    eagles,
    roundsPlayed: rounds.length,
    onlyFullRounds: longRounds.length > 0 && longRounds.length < rounds.length,
    averages: {
      points: oneDecimal(average(compared.map(r => r.points))),
      toPar: oneDecimal(average(compared.map(r => r.toPar))),
      gross: oneDecimal(average(compared.map(r => r.gross)))
    },
    bestPoints: best((a, b) => a.points > b.points),
    bestGross: best((a, b) => a.toPar < b.toPar),
    byPar: [3, 4, 5].map(par => ({ par, holes: byPar[par].length, average: byPar[par].length > 0 ? Math.round(average(byPar[par]) * 100) / 100 : null })),
    hardest: ranked.slice(0, listed).map(rounded),
    easiest: ranked.slice(ranked.length - listed).reverse().map(rounded),
    rounds: rounds.reverse()
  };
};

module.exports = { playerStats };
