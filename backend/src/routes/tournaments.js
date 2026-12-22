const express = require('express');
const crypto = require('crypto');
const authRouter = require('./auth');
const persistence = require('../services/persistence');
const emailService = require('../services/emailService');
const scoring = require('../services/scoring');
const { playerStats } = require('../services/playerStats');

const router = express.Router();

// Initialised empty; populated async by initTournaments() at server startup
let tournaments = [];
// Deleted tournaments are kept for a while so their creator can bring them back: { tournament, deletedAt }
let deletedTournaments = [];
const KEEP_DELETED_MS = 30 * 24 * 60 * 60 * 1000;

const saveTournaments = () => persistence.save('tournaments', tournaments);
const saveDeletedTournaments = () => persistence.save('deleted_tournaments', deletedTournaments);

const initTournaments = async () => {
  tournaments = await persistence.load('tournaments', []);
  // One that's in both lists was caught between the two saves of a delete or a restore: it's still live
  deletedTournaments = (await persistence.load('deleted_tournaments', []))
    .filter(d => !tournaments.some(t => t.id === d.tournament.id))
    .filter(d => Date.now() - Date.parse(d.deletedAt) < KEEP_DELETED_MS);
  // Players in old tournaments carry a copy of their email address, which everyone in the tournament
  // was sent. Nothing uses it (the address itself stays on their account).
  [...tournaments, ...deletedTournaments.map(d => d.tournament)].forEach(t => (t.players || []).forEach(p => { delete p.email; }));
  console.log(`🏆 ${tournaments.length} tournaments loaded (${deletedTournaments.length} recently deleted)`);
};

router.initTournaments = initTournaments;

// Helper function to generate tournament ID
const generateTournamentId = () => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

const toIntOrNull = (value) => {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
};

const sanitizeHoles = (holes) => (Array.isArray(holes) ? holes : [])
  .filter(hole => hole && typeof hole === 'object')
  .map((hole, index) => ({
    ...hole,
    number: toIntOrNull(hole.number) || index + 1,
    par: toIntOrNull(hole.par),
    handicap: toIntOrNull(hole.handicap)
  }));

// Courses arrive from the app, so keep only known fields with sane types.
// The server assigns the id because course ids end up as object keys in scores.
const sanitizeCourse = (course) => {
  const holes = sanitizeHoles(course.holes);
  return {
    id: crypto.randomBytes(8).toString('hex'),
    name: String(course.name || 'Unnamed course').slice(0, 120),
    location: String(course.location || '').slice(0, 120),
    totalPar: holes.reduce((sum, hole) => sum + (hole.par || 0), 0),
    holes,
    tees: Array.isArray(course.tees) ? course.tees : [],
    url: String(course.url || '').slice(0, 500)
  };
};

// Ids and hole numbers from requests are used as object keys, so they must match
// something that already exists in the tournament.
const findCourse = (tournament, courseId) => (tournament.courses || []).find(c => c.id === courseId);

const isCourseHole = (course, holeNumber) =>
  (course.holes || []).some((hole, index) => String(hole.number || index + 1) === String(holeNumber));

const isValidScore = (score) => Number.isInteger(score) && score >= 1 && score <= 20;

// Entering someone else's scores is allowed for the creator, or a player sharing a scorecard on that course
const canScoreFor = (tournament, user, targetPlayerId, courseId) =>
  targetPlayerId === user.id ||
  tournament.createdBy === user.id ||
  (tournament.scorecards || []).some(sc =>
    sc.courseId === courseId && sc.playerIds.includes(user.id) && sc.playerIds.includes(targetPlayerId));

// A submitted scorecard locks its players' scores on that course until it's re-opened. Someone who is
// also on another scorecard there that's still open can carry on.
const isCardSubmitted = (tournament, playerId, courseId) => {
  const cards = (tournament.scorecards || []).filter(sc => sc.courseId === courseId && sc.playerIds.includes(playerId));
  return cards.length > 0 && cards.every(sc => sc.submitted);
};
const submittedError = (what) => ({ error: `${what} wasn't changed because the scorecard has been submitted. Re-open it to make changes.` });

// Once a tournament has ended only its creator can still change it (e.g. to fix a mistake)
const isLockedFor = (tournament, user) => tournament.status === 'completed' && tournament.createdBy !== user.id;
const LOCKED_ERROR = { error: 'This tournament has ended' };

// A player's handicap index (from their profile) becomes their course handicap on a course that has
// none yet, when they're put on a scorecard or first score there. Rounds already played keep theirs.
const applyDefaultHandicap = (tournament, playerId, courseId) => {
  if (tournament.handicaps?.[playerId]?.[courseId] !== undefined) return;
  const user = authRouter.users.find(u => u.id === playerId);
  const index = Number(user?.handicapIndex);
  if (user?.handicapIndex === null || user?.handicapIndex === undefined || !Number.isFinite(index)) return;
  if (!tournament.handicaps) tournament.handicaps = {};
  if (!tournament.handicaps[playerId]) tournament.handicaps[playerId] = {};
  tournament.handicaps[playerId][courseId] = Math.min(54, Math.max(0, Math.round(index)));
};

const GUEST_ID = /^guest_[a-z0-9]{1,16}$/;

// Guest ids are made by the app ("guest_" + random) and become keys in guestScores
const sanitizeGuests = (guestPlayers) => (Array.isArray(guestPlayers) ? guestPlayers : [])
  .filter(g => g && GUEST_ID.test(g.id) && typeof g.name === 'string' && g.name.trim())
  .map(g => ({ id: g.id, name: g.name.trim().slice(0, 40) }))
  .filter((g, i, all) => all.findIndex(o => o.id === g.id) === i);

// Side game: the best X Stableford scores per hole added up, or two teams' totals per hole.
// It's worked out from the scores, so one added part-way through a round covers the holes already played.
const sanitizeSideGame = (sideGame, playerIds) => {
  if (!sideGame || typeof sideGame !== 'object') return null;
  if (sideGame.type === 'topX') {
    return { type: 'topX', x: [1, 2, 3].includes(sideGame.x) ? sideGame.x : 1 };
  }
  // Teams add up Stableford points per hole; match play is side A against side B, hole by hole
  if (sideGame.type === 'team' || sideGame.type === 'match') {
    const teamAssignments = {};
    for (const playerId of playerIds) {
      const team = sideGame.teamAssignments?.[playerId];
      if (team === 0 || team === 1) teamAssignments[playerId] = team;
    }
    if (sideGame.type === 'match') {
      // Handicap allowance for the match, as a percentage (100 = full handicaps)
      const allowance = [100, 90, 85, 75].includes(sideGame.allowance) ? sideGame.allowance : 100;
      return { type: 'match', teamAssignments, allowance };
    }
    return { type: sideGame.type, teamAssignments };
  }
  return null;
};

// Sets who's on a scorecard (registered players first, then guests)
const setScorecardPlayers = (tournament, scorecard, players, guests) => {
  scorecard.playerIds = [...players.map(p => p.id), ...guests.map(g => g.id)];
  scorecard.playerNames = {
    ...Object.fromEntries(players.map(p => [p.id, p.username])),
    ...Object.fromEntries(guests.map(g => [g.id, g.name])),
  };
  scorecard.guestPlayers = guests;
  players.forEach(p => applyDefaultHandicap(tournament, p.id, scorecard.courseId));
};

// Keeps the copies of a player's name and handicap index stored in tournaments up to date
const updateUserInTournaments = async (user) => {
  for (const tournament of [...tournaments, ...deletedTournaments.map(d => d.tournament)]) {
    for (const player of tournament.players || []) {
      if (player.id === user.id) {
        player.username = user.username;
        player.handicapIndex = user.handicapIndex;
      }
    }
    if (tournament.createdBy === user.id) tournament.createdByName = user.username;
    for (const scorecard of tournament.scorecards || []) {
      if (scorecard.createdBy === user.id) scorecard.createdByName = user.username;
      if (scorecard.playerNames && Object.hasOwn(scorecard.playerNames, user.id)) scorecard.playerNames[user.id] = user.username;
    }
  }
  if (deletedTournaments.length > 0) await saveDeletedTournaments();
  return saveTournaments();
};

// Final standings and stats for the end-of-tournament email, ranked the same way as the app's leaderboards
const buildTournamentSummary = (tournament) => {
  const courses = tournament.courses || [];

  const format = scoring.formatOf(tournament);
  const standings = scoring.playerStandings(tournament).map(s => ({
    username: s.player.username,
    position: scoring.positionText(s),
    isWinner: s.position === 1,
    rounds: s.rounds,
    value: s.value,
    roundsCounted: s.roundsCounted,
    totalPoints: s.totalPoints,
    birdies: s.birdies,
    eagles: s.eagles,
    toPar: s.toPar
  }));

  // Only finished rounds compete for best round
  const allRounds = standings.flatMap(s => s.rounds.filter(r => r && r.complete).map(r => ({ ...r, username: s.username })));
  const roundResult = (r) => scoring.roundValue(r, format.scoring);
  const isBetter = (a, b) => (format.scoring === 'stableford' ? roundResult(a) > roundResult(b) : roundResult(a) < roundResult(b));
  const bestRound = allRounds.reduce((best, r) => (!best || isBetter(r, best) ? r : best), null);
  const mostBirdies = standings.reduce((best, s) => (!best || s.birdies > best.birdies ? s : best), null);

  return {
    courses: courses.map(course => ({
      name: course.name,
      totalPar: course.totalPar,
      teeName: tournament.courseSettings?.[course.id]?.selectedTee?.name || course.tees?.[0]?.name || null
    })),
    standings,
    format,
    bestRound,
    mostBirdies: mostBirdies && mostBirdies.birdies > 0 ? mostBirdies : null,
    totalEagles: standings.reduce((s, p) => s + p.eagles, 0)
  };
};

const newPlayerEntry = (user, isCreator) => ({
  id: user.id,
  username: user.username,
  handicapIndex: user.handicapIndex,
  joinedAt: new Date().toISOString(),
  isCreator
});

// A new tournament with its creator as the only player
const buildTournament = (user, name, fields = {}) => ({
  id: generateTournamentId(),
  name,
  courses: [],
  createdBy: user.id,
  createdByName: user.username,
  createdAt: new Date().toISOString(),
  status: 'active',
  players: [newPlayerEntry(user, true)],
  scores: {},
  handicaps: {}, // Store course handicaps per player per course
  courseSettings: {}, // Store tee selections per course
  scorecards: [], // Group scorecards for on-course scoring
  ...fields
});

const addToUserTournaments = (userId, tournamentId, role) => {
  const user = authRouter.users.find(u => u.id === userId);
  if (user) {
    user.tournaments.push({ id: tournamentId, role, joinedAt: new Date().toISOString() });
  }
};

// Seasons of the same tournament share a seriesId (the first season's id), set when it's renewed
const seriesKeyOf = (tournament) => tournament.seriesId || tournament.id;

const getSeasons = (tournament) => {
  const key = seriesKeyOf(tournament);
  return tournaments
    .filter(t => seriesKeyOf(t) === key)
    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
};

const getOtherSeasons = (tournament) => getSeasons(tournament).filter(t => t.id !== tournament.id);

// The competition's own name (e.g. "LIT" for seasons "LIT 2026", "LIT 2027"). Set by renaming it;
// until then it's the first season's name without its year.
const seriesNameOf = (tournament) => {
  const seasons = getSeasons(tournament);
  const named = seasons.find(t => t.seriesName);
  if (named) return named.seriesName;
  const first = seasons[0]?.name || tournament.name;
  return first.replace(/\b(19|20)\d{2}\b/g, '').replace(/\s+/g, ' ').trim() || first;
};

// "Rob" / "Rob & Tim" for everyone sharing a position
const joinNames = (standings) => standings.map(st => st.player.username).join(' & ');

// Results across every season of a competition: each season's winner, every player's totals, and overall counts
const seriesStats = (tournament) => {
  const seasons = getSeasons(tournament);
  const players = new Map();
  const totals = { seasons: seasons.length, rounds: 0, birdies: 0, eagles: 0 };

  const seasonRows = seasons.map(season => {
    const format = scoring.formatOf(season);
    const standings = scoring.playerStandings(season);
    const leaders = scoring.leadersOf(standings);
    const finished = season.status === 'completed';

    standings.forEach(st => {
      const entry = players.get(st.player.id) || {
        id: st.player.id, username: st.player.username, seasons: 0, rounds: 0, points: 0, birdies: 0, eagles: 0, wins: 0, bestRound: null
      };
      entry.seasons += 1;
      entry.username = st.player.username;
      entry.birdies += st.birdies;
      entry.eagles += st.eagles;
      st.rounds.filter(round => round && round.complete).forEach(round => {
        entry.rounds += 1;
        entry.points += round.points;
        if (entry.bestRound === null || round.points > entry.bestRound) entry.bestRound = round.points;
      });
      if (finished && st.position === 1) entry.wins += 1;
      players.set(st.player.id, entry);
      totals.birdies += st.birdies;
      totals.eagles += st.eagles;
      totals.rounds += st.rounds.filter(round => round && round.complete).length;
    });

    return {
      id: season.id,
      name: season.name,
      status: season.status,
      createdAt: season.createdAt,
      players: (season.players || []).length,
      courses: (season.courses || []).length,
      format: scoring.describeFormat(format),
      leader: leaders.length > 0 ? { username: joinNames(leaders), value: scoring.formatValue(leaders[0].value, format) } : null
    };
  });

  const playerRows = [...players.values()]
    .map(entry => ({
      id: entry.id,
      username: entry.username,
      seasons: entry.seasons,
      rounds: entry.rounds,
      avgPoints: entry.rounds > 0 ? Math.round((entry.points / entry.rounds) * 10) / 10 : null,
      birdies: entry.birdies,
      eagles: entry.eagles,
      wins: entry.wins,
      bestRound: entry.bestRound
    }))
    .sort((a, b) => (b.avgPoints ?? -1) - (a.avgPoints ?? -1) || b.rounds - a.rounds);

  return { seasons: seasonRows, players: playerRows, totals };
};

// Players from the tournament's other seasons who aren't in it yet (only accounts that still exist)
const getPastPlayers = (tournament) => {
  const currentIds = new Set(tournament.players.map(p => p.id));
  const pastIds = new Set(getOtherSeasons(tournament).flatMap(t => t.players.map(p => p.id)));
  return authRouter.users
    .filter(u => pastIds.has(u.id) && !currentIds.has(u.id))
    .sort((a, b) => a.username.localeCompare(b.username));
};

// Courses from the tournament's other seasons that it doesn't have yet. A course played in
// several seasons is listed once, from its latest season (which has any par/SI corrections).
const getPastCourses = (tournament) => {
  const courseKey = (course) => `${course.name}|${course.location}`.toLowerCase();
  const seen = new Set((tournament.courses || []).map(courseKey));
  return getOtherSeasons(tournament)
    .reverse()
    .flatMap(season => (season.courses || []).map(course => ({ season, course })))
    .filter(({ course }) => {
      if (seen.has(courseKey(course))) return false;
      seen.add(courseKey(course));
      return true;
    });
};

const isPlayerIn = (tournament, userId) => tournament.players.some(p => p.id === userId);

// A tournament where both accounts have scores on the same course, so merging them would lose a round
const findScoreConflict = (fromId, toId) => tournaments.find(t =>
  t.scores?.[fromId] && t.scores?.[toId] &&
  Object.keys(t.scores[fromId]).some(courseId => t.scores[toId][courseId]));

// Hands everything one account has in tournaments (places, scores, handicaps, scorecards and
// ownership) to another. Used when a new Google/Apple login is merged into someone's old account.
// Where both accounts are in a tournament, the old account's handicaps win; callers check
// findScoreConflict first so no scores are lost.
const transferTournaments = (from, to) => {
  const deleted = deletedTournaments.map(d => d.tournament);
  [...tournaments, ...deleted].filter(t => isPlayerIn(t, from.id)).forEach(t => {
    if (isPlayerIn(t, to.id)) {
      t.players = t.players.filter(p => p.id !== from.id);
    } else {
      const entry = t.players.find(p => p.id === from.id);
      entry.id = to.id;
      entry.username = to.username;
      if (!deleted.includes(t)) addToUserTournaments(to.id, t.id, t.createdBy === from.id ? 'creator' : 'player');
    }

    if (t.createdBy === from.id) {
      t.createdBy = to.id;
      t.createdByName = to.username;
      t.players.forEach(p => { if (p.id === to.id) p.isCreator = true; });
    }

    for (const key of ['scores', 'handicaps']) {
      if (!t[key]?.[from.id]) continue;
      t[key][to.id] = { ...t[key][from.id], ...t[key][to.id] };
      delete t[key][from.id];
    }

    (t.scorecards || []).forEach(sc => {
      if (sc.playerIds.includes(from.id)) {
        sc.playerIds = [...new Set(sc.playerIds.map(id => (id === from.id ? to.id : id)))];
        delete sc.playerNames[from.id];
        sc.playerNames[to.id] = to.username;
      }
      if (sc.createdBy === from.id) {
        sc.createdBy = to.id;
        sc.createdByName = to.username;
      }
    });
  });
  saveTournaments();
  if (deleted.length > 0) saveDeletedTournaments();
};

const removeFromUserTournaments = (userId, tournamentId) => {
  const user = authRouter.users.find(u => u.id === userId);
  if (user) user.tournaments = (user.tournaments || []).filter(t => t.id !== tournamentId);
};

router.findScoreConflict = findScoreConflict;
router.updateUserInTournaments = updateUserInTournaments;
router.transferTournaments = transferTournaments;

// Create new tournament
router.post('/', authRouter.authenticateUser, (req, res) => {
  try {
    const { name, courses, format } = req.body;
    const user = req.user;

    if (!name || !name.trim()) {
      return res.status(400).json({
        error: 'Tournament name is required'
      });
    }

    const newTournament = buildTournament(user, name.trim(), {
      format: scoring.sanitizeFormat(format),
      courses: Array.isArray(courses) ? courses.filter(c => c && typeof c === 'object').map(sanitizeCourse) : []
    });
    const tournamentId = newTournament.id;

    tournaments.push(newTournament);
    addToUserTournaments(user.id, tournamentId, 'creator');

    saveTournaments();
    authRouter.saveUsers();

    console.log(`✅ Tournament created: ${name} (ID: ${tournamentId}) by ${user.username}`);

    res.json({
      success: true,
      tournament: {
        id: tournamentId,
        name: newTournament.name,
        courses: newTournament.courses,
        createdBy: newTournament.createdBy,
        createdByName: newTournament.createdByName,
        createdAt: newTournament.createdAt,
        status: newTournament.status,
        players: newTournament.players
      }
    });

  } catch (error) {
    console.error('❌ Tournament creation error:', error);
    res.status(500).json({
      error: 'Tournament creation failed',
      message: error.message
    });
  }
});

// Everything the home screen shows, in one request: the user's tournaments with where they stand in
// each, the rounds they have open, and any tournaments of theirs that can still be restored
router.get('/mine', authRouter.authenticateUser, (req, res) => {
  try {
    const user = req.user;
    const mine = tournaments.filter(t => isPlayerIn(t, user.id) || t.createdBy === user.id);

    const rows = mine.map(t => {
      const format = scoring.formatOf(t);
      const standings = scoring.playerStandings(t);
      const leaders = scoring.leadersOf(standings);
      const me = standings.find(st => st.player.id === user.id);
      return {
        id: t.id,
        name: t.name,
        status: t.status,
        createdAt: t.createdAt,
        isCreator: t.createdBy === user.id,
        coursesCount: t.courses.length,
        playersCount: t.players.length,
        leader: leaders.length > 0
          ? { names: joinNames(leaders), value: scoring.formatValue(leaders[0].value, format), isMe: leaders.includes(me) }
          : null,
        me: me && me.position !== null ? { position: scoring.positionText(me), value: scoring.formatValue(me.value, format) } : null
      };
    });

    const openRounds = mine.filter(t => t.status !== 'completed').flatMap(t =>
      (t.scorecards || [])
        .filter(sc => !sc.submitted && sc.playerIds.includes(user.id) && findCourse(t, sc.courseId))
        .map(sc => {
          const holes = findCourse(t, sc.courseId).holes || [];
          const scoreOf = (id, number) => (GUEST_ID.test(id) ? sc.guestScores?.[id] : t.scores?.[id]?.[sc.courseId])?.[number];
          return {
            tournamentId: t.id,
            tournamentName: t.name,
            scorecardId: sc.id,
            courseName: sc.courseName,
            players: Object.values(sc.playerNames),
            holesPlayed: holes.filter((hole, i) => sc.playerIds.every(id => scoring.isScored(scoreOf(id, scoring.holeNumberOf(hole, i))))).length,
            holesTotal: holes.length,
            createdAt: sc.createdAt
          };
        }));

    const newestFirst = (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
    res.json({
      success: true,
      tournaments: rows.sort(newestFirst),
      openRounds: openRounds.sort(newestFirst),
      deleted: deletedTournaments
        .filter(d => d.tournament.createdBy === user.id && Date.now() - Date.parse(d.deletedAt) < KEEP_DELETED_MS)
        .map(d => ({
          id: d.tournament.id,
          name: d.tournament.name,
          deletedAt: d.deletedAt,
          daysLeft: Math.max(1, Math.ceil((KEEP_DELETED_MS - (Date.now() - Date.parse(d.deletedAt))) / (24 * 60 * 60 * 1000)))
        }))
    });
  } catch (error) {
    console.error('❌ Get my tournaments error:', error);
    res.status(500).json({ error: 'Failed to load your tournaments', message: error.message });
  }
});

// A player's record over every tournament they've shared with whoever is asking (all of them for yourself)
router.get('/players/:playerId/stats', authRouter.authenticateUser, (req, res) => {
  try {
    const { playerId } = req.params;
    const shared = tournaments.filter(t => isPlayerIn(t, playerId) && isPlayerIn(t, req.user.id));
    const player = authRouter.users.find(u => u.id === playerId);
    if (!player || (shared.length === 0 && playerId !== req.user.id)) {
      return res.status(404).json({ error: 'Player not found' });
    }
    res.json({ success: true, player: { id: player.id, username: player.username }, ...playerStats(shared, playerId) });
  } catch (error) {
    console.error('❌ Get player stats error:', error);
    res.status(500).json({ error: 'Failed to load the stats', message: error.message });
  }
});

// Get user's created tournaments
router.get('/created', authRouter.authenticateUser, (req, res) => {
  try {
    const user = req.user;

    const userTournaments = tournaments.filter(t => t.createdBy === user.id);

    res.json({
      success: true,
      tournaments: userTournaments.map(t => ({
        id: t.id,
        name: t.name,
        coursesCount: t.courses.length,
        playersCount: t.players.length,
        createdAt: t.createdAt,
        status: t.status
      }))
    });

  } catch (error) {
    console.error('❌ Get created tournaments error:', error);
    res.status(500).json({
      error: 'Failed to get created tournaments',
      message: error.message
    });
  }
});

// Get user's joined tournaments
router.get('/joined', authRouter.authenticateUser, (req, res) => {
  try {
    const user = req.user;

    const joinedTournaments = tournaments.filter(t =>
      t.players.some(p => p.id === user.id) && t.createdBy !== user.id
    );

    res.json({
      success: true,
      tournaments: joinedTournaments.map(t => ({
        id: t.id,
        name: t.name,
        coursesCount: t.courses.length,
        playersCount: t.players.length,
        createdBy: t.createdByName,
        createdAt: t.createdAt,
        status: t.status
      }))
    });

  } catch (error) {
    console.error('❌ Get joined tournaments error:', error);
    res.status(500).json({
      error: 'Failed to get joined tournaments',
      message: error.message
    });
  }
});

// Get tournament details
router.get('/:id', authRouter.authenticateUser, (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;

    const tournament = tournaments.find(t => t.id === id);
    if (!tournament) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    // Check if user is part of this tournament
    const isPlayer = tournament.players.some(p => p.id === user.id);
    if (!isPlayer) {
      return res.status(403).json({
        error: 'You are not part of this tournament'
      });
    }

    res.json({
      success: true,
      tournament: tournament
    });

  } catch (error) {
    console.error('❌ Get tournament error:', error);
    res.status(500).json({
      error: 'Failed to get tournament',
      message: error.message
    });
  }
});

// Join tournament by ID
router.post('/:id/join', authRouter.authenticateUser, (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    const tournament = tournaments[tournamentIndex];

    // Check if user is already part of this tournament
    const alreadyJoined = tournament.players.some(p => p.id === user.id);
    if (alreadyJoined) {
      return res.status(409).json({
        error: 'You are already part of this tournament'
      });
    }

    if (tournament.status === 'completed') {
      return res.status(403).json({ error: 'This tournament has finished, so new players can\'t join it' });
    }

    tournaments[tournamentIndex].players.push(newPlayerEntry(user, false));
    addToUserTournaments(user.id, tournament.id, 'player');

    saveTournaments();
    authRouter.saveUsers();

    console.log(`✅ User ${user.username} joined tournament: ${tournament.name} (ID: ${id})`);

    res.json({
      success: true,
      message: `Successfully joined ${tournament.name}`,
      tournament: {
        id: tournament.id,
        name: tournament.name,
        coursesCount: tournament.courses.length,
        playersCount: tournament.players.length
      }
    });

  } catch (error) {
    console.error('❌ Join tournament error:', error);
    res.status(500).json({
      error: 'Failed to join tournament',
      message: error.message
    });
  }
});

// Add course to existing tournament
router.post('/:id/courses', authRouter.authenticateUser, (req, res) => {
  try {
    const { id } = req.params;
    const { course } = req.body;
    const user = req.user;

    if (!course || typeof course !== 'object') {
      return res.status(400).json({
        error: 'Course data is required'
      });
    }

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    const tournament = tournaments[tournamentIndex];

    // Check if user is part of this tournament (for now, allow any participant to add courses)
    const isPlayer = tournament.players.some(p => p.id === user.id);
    if (!isPlayer) {
      return res.status(403).json({
        error: 'You are not part of this tournament'
      });
    }

    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);

    // Add course to tournament
    const newCourse = sanitizeCourse(course);
    tournaments[tournamentIndex].courses.push(newCourse);
    saveTournaments();

    console.log(`✅ Course "${newCourse.name}" added to tournament: ${tournament.name} (ID: ${id}) by ${user.username}`);

    res.json({
      success: true,
      message: `Course "${newCourse.name}" added to tournament`,
      tournament: tournaments[tournamentIndex]
    });

  } catch (error) {
    console.error('❌ Add course to tournament error:', error);
    res.status(500).json({
      error: 'Failed to add course to tournament',
      message: error.message
    });
  }
});

// Remove course from existing tournament (creator only). It's kept aside in removedCourses, and its
// scores and scorecards stay where they are, so it can be put back exactly as it was.
const MAX_REMOVED_COURSES = 10;
router.delete('/:id/courses/:courseId', authRouter.authenticateUser, (req, res) => {
  try {
    const { id, courseId } = req.params;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    const tournament = tournaments[tournamentIndex];

    if (tournament.createdBy !== user.id) {
      return res.status(403).json({
        error: 'Only the tournament creator can remove a course'
      });
    }

    // Remove course from tournament
    const courseIndex = tournaments[tournamentIndex].courses.findIndex(c => c.id === courseId);
    if (courseIndex === -1) {
      return res.status(404).json({
        error: 'Course not found in tournament'
      });
    }

    const removedCourse = tournaments[tournamentIndex].courses[courseIndex];
    tournaments[tournamentIndex].courses.splice(courseIndex, 1);
    tournament.removedCourses = [
      { course: removedCourse, index: courseIndex, removedAt: new Date().toISOString() },
      ...(tournament.removedCourses || [])
    ].slice(0, MAX_REMOVED_COURSES);
    saveTournaments();

    console.log(`✅ Course "${removedCourse.name}" removed from tournament: ${tournament.name} (ID: ${id}) by ${user.username}`);

    res.json({
      success: true,
      message: `Course "${removedCourse.name}" removed from tournament`,
      tournament: tournaments[tournamentIndex]
    });

  } catch (error) {
    console.error('❌ Remove course from tournament error:', error);
    res.status(500).json({
      error: 'Failed to remove course from tournament',
      message: error.message
    });
  }
});

// Put a removed course back where it was, with its scores and scorecards (creator only)
router.post('/:id/courses/:courseId/restore', authRouter.authenticateUser, async (req, res) => {
  try {
    const tournament = tournaments.find(t => t.id === req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    if (tournament.createdBy !== req.user.id) {
      return res.status(403).json({ error: 'Only the tournament creator can restore a course' });
    }
    const removed = (tournament.removedCourses || []).find(r => r.course.id === req.params.courseId);
    if (!removed) return res.status(404).json({ error: 'That course can no longer be restored' });

    tournament.removedCourses = tournament.removedCourses.filter(r => r !== removed);
    tournament.courses.splice(Math.min(removed.index, tournament.courses.length), 0, removed.course);
    if (!(await saveTournaments())) {
      return res.status(500).json({ error: 'Failed to restore the course' });
    }
    console.log(`✅ Course "${removed.course.name}" restored to ${tournament.name} (${tournament.id})`);
    res.json({ success: true, tournament });
  } catch (error) {
    console.error('❌ Restore course error:', error);
    res.status(500).json({ error: 'Failed to restore the course', message: error.message });
  }
});

// Update course hole data (par, SI) - any tournament player can edit
router.put('/:id/courses/:courseId', authRouter.authenticateUser, (req, res) => {
  try {
    const { id, courseId } = req.params;
    const { holes } = req.body;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) {
      return res.status(404).json({ error: 'Tournament not found' });
    }

    const tournament = tournaments[tournamentIndex];
    const isPlayer = tournament.players.some(p => p.id === user.id);
    if (!isPlayer) {
      return res.status(403).json({ error: 'You are not part of this tournament' });
    }

    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);

    const courseIndex = tournament.courses.findIndex(c => c.id === courseId);
    if (courseIndex === -1) {
      return res.status(404).json({ error: 'Course not found in tournament' });
    }

    if (Array.isArray(holes)) {
      const cleanHoles = sanitizeHoles(holes);
      tournaments[tournamentIndex].courses[courseIndex].holes = cleanHoles;
      const totalPar = cleanHoles.reduce((sum, hole) => sum + (hole.par || 0), 0);
      tournaments[tournamentIndex].courses[courseIndex].totalPar = totalPar;
      saveTournaments();
    }

    console.log(`✅ Course "${tournament.courses[courseIndex].name}" updated by ${user.username}`);

    res.json({
      success: true,
      message: 'Course updated successfully',
      tournament: tournaments[tournamentIndex]
    });
  } catch (error) {
    console.error('❌ Update course error:', error);
    res.status(500).json({ error: 'Failed to update course', message: error.message });
  }
});

// Rename a tournament (creator only)
router.put('/:id/name', authRouter.authenticateUser, async (req, res) => {
  try {
    const tournament = tournaments.find(t => t.id === req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    if (tournament.createdBy !== req.user.id) {
      return res.status(403).json({ error: 'Only the tournament creator can rename it' });
    }
    const name = String(req.body.name || '').replace(/\s+/g, ' ').trim();
    if (name.length < 1 || name.length > 80) {
      return res.status(400).json({ error: 'The name must be 1 to 80 characters' });
    }
    tournament.name = name;
    if (!(await saveTournaments())) return res.status(500).json({ error: 'Failed to save the name' });
    res.json({ success: true, tournament });
  } catch (error) {
    console.error('❌ Rename tournament error:', error);
    res.status(500).json({ error: 'Failed to rename the tournament', message: error.message });
  }
});

// Remove a player (creator), or leave (yourself). Their scores stay stored, so they come back if the
// player joins again. They come off the tournament's scorecards, and one with nobody left on it goes.
router.delete('/:id/players/:playerId', authRouter.authenticateUser, async (req, res) => {
  try {
    const { id, playerId } = req.params;
    const user = req.user;
    const tournament = tournaments.find(t => t.id === id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    if (tournament.createdBy !== user.id && playerId !== user.id) {
      return res.status(403).json({ error: 'Only the tournament creator can remove players' });
    }
    if (playerId === tournament.createdBy) {
      return res.status(400).json({ error: 'The creator can\'t leave their own tournament' });
    }
    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);
    const player = tournament.players.find(p => p.id === playerId);
    if (!player) return res.status(404).json({ error: 'Player not found in this tournament' });

    tournament.players = tournament.players.filter(p => p !== player);
    (tournament.scorecards || []).filter(sc => sc.playerIds.includes(playerId)).forEach(sc => {
      sc.playerIds = sc.playerIds.filter(pid => pid !== playerId);
      delete sc.playerNames[playerId];
      sc.sideGame = sanitizeSideGame(sc.sideGame, sc.playerIds);
    });
    tournament.scorecards = (tournament.scorecards || []).filter(sc => sc.playerIds.length > 0);
    removeFromUserTournaments(playerId, id);

    const saved = await saveTournaments();
    if (!(await authRouter.saveUsers()) || !saved) {
      return res.status(500).json({ error: 'Failed to save the change' });
    }
    console.log(`✅ ${player.username} ${playerId === user.id ? 'left' : 'was removed from'} ${tournament.name} (${id})`);
    res.json(playerId === user.id ? { success: true } : { success: true, tournament });
  } catch (error) {
    console.error('❌ Remove player error:', error);
    res.status(500).json({ error: 'Failed to remove the player', message: error.message });
  }
});

// Delete tournament (creator only). It can be restored for 30 days.
router.delete('/:id', authRouter.authenticateUser, async (req, res) => {
  try {
    const { id } = req.params;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    const tournament = tournaments[tournamentIndex];

    // Check if user is the creator of this tournament
    if (tournament.createdBy !== user.id) {
      return res.status(403).json({
        error: 'Only the tournament creator can delete this tournament'
      });
    }

    // The restorable copy has to be stored before the tournament goes
    const entry = { tournament, deletedAt: new Date().toISOString() };
    deletedTournaments = [entry, ...deletedTournaments.filter(d => d.tournament.id !== id && Date.now() - Date.parse(d.deletedAt) < KEEP_DELETED_MS)];
    if (!(await saveDeletedTournaments())) {
      deletedTournaments = deletedTournaments.filter(d => d !== entry);
      return res.status(500).json({ error: 'Failed to delete the tournament. Nothing was changed.' });
    }

    [user, ...tournament.players].forEach(player => removeFromUserTournaments(player.id, id));
    tournaments = tournaments.filter(t => t !== tournament);
    saveTournaments();
    authRouter.saveUsers();

    console.log(`🗑️ Tournament deleted: ${tournament.name} (ID: ${id}) by ${user.username}`);

    res.json({
      success: true,
      message: `Tournament "${tournament.name}" has been deleted`
    });

  } catch (error) {
    console.error('❌ Delete tournament error:', error);
    res.status(500).json({
      error: 'Failed to delete tournament',
      message: error.message
    });
  }
});

// Bring back a deleted tournament with everything in it (its creator only)
router.post('/:id/restore', authRouter.authenticateUser, async (req, res) => {
  try {
    const { id } = req.params;
    const entry = deletedTournaments.find(d => d.tournament.id === id && d.tournament.createdBy === req.user.id);
    if (!entry || tournaments.some(t => t.id === id)) {
      return res.status(404).json({ error: 'That tournament can no longer be restored' });
    }
    const { tournament } = entry;
    tournaments.push(tournament);
    if (!(await saveTournaments())) {
      tournaments = tournaments.filter(t => t !== tournament);
      return res.status(500).json({ error: 'Failed to restore the tournament' });
    }
    deletedTournaments = deletedTournaments.filter(d => d !== entry);
    tournament.players.forEach(p => addToUserTournaments(p.id, id, p.id === tournament.createdBy ? 'creator' : 'player'));
    saveDeletedTournaments();
    authRouter.saveUsers();
    console.log(`♻️ Tournament restored: ${tournament.name} (${id}) by ${req.user.username}`);
    res.json({ success: true, tournament: { id, name: tournament.name } });
  } catch (error) {
    console.error('❌ Restore tournament error:', error);
    res.status(500).json({ error: 'Failed to restore the tournament', message: error.message });
  }
});

// Caps result emails per user so the endpoint can't be used to send spam
const EMAILS_PER_USER_PER_HOUR = 5;
const recentEmailSends = new Map(); // userId -> send timestamps

// End tournament and email the final results (creator only).
// Calling it again on a completed tournament just resends the email.
router.post('/:id/end', authRouter.authenticateUser, async (req, res) => {
  try {
    const { id } = req.params;
    const { email } = req.body;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) {
      return res.status(404).json({ error: 'Tournament not found' });
    }

    const tournament = tournaments[tournamentIndex];

    if (tournament.createdBy !== user.id) {
      return res.status(403).json({ error: 'Only the tournament creator can end this tournament' });
    }

    const recipient = typeof email === 'string' ? email.trim() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }

    const now = Date.now();
    const sends = (recentEmailSends.get(user.id) || []).filter(sentAt => now - sentAt < 60 * 60 * 1000);
    if (sends.length >= EMAILS_PER_USER_PER_HOUR) {
      return res.status(429).json({ error: 'Too many emails sent recently. Please try again in an hour.' });
    }
    recentEmailSends.set(user.id, [...sends, now]);

    if (tournament.status !== 'completed') {
      tournaments[tournamentIndex].status = 'completed';
      tournaments[tournamentIndex].endedAt = new Date().toISOString();
      saveTournaments();
      console.log(`🏁 Tournament ended: ${tournament.name} (ID: ${id}) by ${user.username}`);
    }

    // Only the configured APP_URL is used, so nobody can put their own link in the email
    const baseUrl = (process.env.APP_URL || '').replace(/\/+$/, '');
    const tournamentUrl = baseUrl ? `${baseUrl}/?tournament=${tournament.id}` : null;

    const result = await emailService.sendTournamentSummaryEmail(
      recipient,
      tournaments[tournamentIndex],
      buildTournamentSummary(tournaments[tournamentIndex]),
      tournamentUrl
    );

    res.json({
      success: true,
      tournament: tournaments[tournamentIndex],
      emailSent: result.success,
      emailError: result.success ? undefined : result.error
    });

  } catch (error) {
    console.error('❌ End tournament error:', error);
    res.status(500).json({ error: 'Failed to end tournament', message: error.message });
  }
});

// All seasons of this tournament, plus the players and courses from its other seasons that can be re-added
router.get('/:id/series', authRouter.authenticateUser, (req, res) => {
  try {
    const tournament = tournaments.find(t => t.id === req.params.id);
    if (!tournament) {
      return res.status(404).json({ error: 'Tournament not found' });
    }
    if (!tournament.players.some(p => p.id === req.user.id)) {
      return res.status(403).json({ error: 'You are not part of this tournament' });
    }

    const stats = seriesStats(tournament);
    res.json({
      success: true,
      seriesName: seriesNameOf(tournament),
      canRename: getSeasons(tournament).some(t => t.createdBy === req.user.id),
      seasons: stats.seasons,
      players: stats.players,
      totals: stats.totals,
      pastPlayers: getPastPlayers(tournament).map(u => ({ id: u.id, username: u.username })),
      pastCourses: getPastCourses(tournament).map(({ season, course }) => ({
        tournamentId: season.id,
        tournamentName: season.name,
        courseId: course.id,
        name: course.name,
        location: course.location,
        totalPar: course.totalPar
      }))
    });

  } catch (error) {
    console.error('❌ Get series error:', error);
    res.status(500).json({ error: 'Failed to get seasons', message: error.message });
  }
});

// Rename the competition that a tournament's seasons belong to (the creator of any of its seasons)
router.put('/:id/series/name', authRouter.authenticateUser, async (req, res) => {
  try {
    const tournament = tournaments.find(t => t.id === req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    const seasons = getSeasons(tournament);
    if (!seasons.some(t => t.createdBy === req.user.id)) {
      return res.status(403).json({ error: 'Only the organiser can rename the competition' });
    }
    const name = String(req.body.name || '').replace(/\s+/g, ' ').trim();
    if (name.length < 1 || name.length > 60) {
      return res.status(400).json({ error: 'The name must be 1 to 60 characters' });
    }
    seasons.forEach(t => {
      t.seriesId = seriesKeyOf(t);
      t.seriesName = name;
    });
    if (!(await saveTournaments())) {
      return res.status(500).json({ error: 'Failed to save the name' });
    }
    console.log(`✅ Competition renamed to "${name}" by ${req.user.username}`);
    res.json({ success: true, seriesName: name });
  } catch (error) {
    console.error('❌ Rename series error:', error);
    res.status(500).json({ error: 'Failed to rename the competition', message: error.message });
  }
});

// Start the next season of a completed tournament (creator only). It starts with just the creator;
// players and courses from earlier seasons can then be re-added.
router.post('/:id/renew', authRouter.authenticateUser, (req, res) => {
  try {
    const { name } = req.body;
    const user = req.user;

    const tournament = tournaments.find(t => t.id === req.params.id);
    if (!tournament) {
      return res.status(404).json({ error: 'Tournament not found' });
    }
    if (tournament.createdBy !== user.id) {
      return res.status(403).json({ error: 'Only the tournament creator can renew this tournament' });
    }
    if (tournament.status !== 'completed') {
      return res.status(400).json({ error: 'End the tournament before renewing it' });
    }
    const seasons = getSeasons(tournament);
    if (seasons[seasons.length - 1].id !== tournament.id) {
      return res.status(409).json({ error: 'This tournament has already been renewed' });
    }
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Tournament name is required' });
    }

    tournament.seriesId = seriesKeyOf(tournament);
    const newTournament = buildTournament(user, name.trim(), {
      seriesId: tournament.seriesId,
      format: scoring.formatOf(tournament),
      ...(tournament.seriesName ? { seriesName: tournament.seriesName } : {})
    });

    tournaments.push(newTournament);
    addToUserTournaments(user.id, newTournament.id, 'creator');

    saveTournaments();
    authRouter.saveUsers();

    console.log(`🔁 Tournament renewed: ${tournament.name} (ID: ${tournament.id}) → ${newTournament.name} (ID: ${newTournament.id}) by ${user.username}`);

    res.json({ success: true, tournament: newTournament });

  } catch (error) {
    console.error('❌ Renew tournament error:', error);
    res.status(500).json({ error: 'Failed to renew tournament', message: error.message });
  }
});

// Re-add players from the tournament's other seasons (creator only)
router.post('/:id/players', authRouter.authenticateUser, (req, res) => {
  try {
    const { playerIds } = req.body;

    const tournament = tournaments.find(t => t.id === req.params.id);
    if (!tournament) {
      return res.status(404).json({ error: 'Tournament not found' });
    }
    if (tournament.createdBy !== req.user.id) {
      return res.status(403).json({ error: 'Only the tournament creator can add players' });
    }

    const toAdd = Array.isArray(playerIds) ? getPastPlayers(tournament).filter(u => playerIds.includes(u.id)) : [];
    if (toAdd.length === 0) {
      return res.status(400).json({ error: 'Choose at least one player from a previous season' });
    }

    toAdd.forEach(player => {
      tournament.players.push(newPlayerEntry(player, false));
      addToUserTournaments(player.id, tournament.id, 'player');
    });

    saveTournaments();
    authRouter.saveUsers();

    console.log(`✅ ${toAdd.map(p => p.username).join(', ')} added to tournament: ${tournament.name} (ID: ${tournament.id}) by ${req.user.username}`);

    res.json({ success: true, tournament });

  } catch (error) {
    console.error('❌ Add players error:', error);
    res.status(500).json({ error: 'Failed to add players', message: error.message });
  }
});

// Add a course from another season of this tournament, keeping its par/SI and tee selection
router.post('/:id/courses/copy', authRouter.authenticateUser, (req, res) => {
  try {
    const { tournamentId: sourceTournamentId, courseId } = req.body;
    const user = req.user;

    const tournament = tournaments.find(t => t.id === req.params.id);
    if (!tournament) {
      return res.status(404).json({ error: 'Tournament not found' });
    }
    if (!tournament.players.some(p => p.id === user.id)) {
      return res.status(403).json({ error: 'You are not part of this tournament' });
    }
    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);

    const source = getOtherSeasons(tournament).find(t => t.id === sourceTournamentId);
    const sourceCourse = source && findCourse(source, courseId);
    if (!sourceCourse) {
      return res.status(404).json({ error: 'Course not found in a previous season' });
    }

    const newCourse = sanitizeCourse(sourceCourse);
    tournament.courses.push(newCourse);
    const sourceTee = source.courseSettings?.[sourceCourse.id];
    if (sourceTee) {
      if (!tournament.courseSettings) tournament.courseSettings = {};
      tournament.courseSettings[newCourse.id] = { ...sourceTee };
    }
    saveTournaments();

    console.log(`✅ Course "${newCourse.name}" copied from ${source.name} to tournament: ${tournament.name} (ID: ${tournament.id}) by ${user.username}`);

    res.json({ success: true, tournament });

  } catch (error) {
    console.error('❌ Copy course error:', error);
    res.status(500).json({ error: 'Failed to add course', message: error.message });
  }
});

// Set tee selection for a course (creator only)
router.put('/:id/courses/:courseId/tee', authRouter.authenticateUser, (req, res) => {
  try {
    const { id, courseId } = req.params;
    const { selectedTeeIndex } = req.body;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    const tournament = tournaments[tournamentIndex];

    // Check if user is the creator of this tournament
    if (tournament.createdBy !== user.id) {
      return res.status(403).json({
        error: 'Only the tournament creator can set tee selections'
      });
    }

    // Find the course
    const course = tournament.courses.find(c => c.id === courseId);
    if (!course) {
      return res.status(404).json({
        error: 'Course not found in tournament'
      });
    }

    // Validate tee index
    if (selectedTeeIndex < 0 || selectedTeeIndex >= course.tees.length) {
      return res.status(400).json({
        error: 'Invalid tee selection'
      });
    }

    // Initialize courseSettings if it doesn't exist
    if (!tournaments[tournamentIndex].courseSettings) {
      tournaments[tournamentIndex].courseSettings = {};
    }

    // Set the tee selection
    tournaments[tournamentIndex].courseSettings[courseId] = {
      selectedTeeIndex: selectedTeeIndex,
      selectedTee: course.tees[selectedTeeIndex]
    };
    saveTournaments();

    console.log(`✅ Tee selection set for course "${course.name}" in tournament: ${tournament.name} (ID: ${id}) by ${user.username}`);

    res.json({
      success: true,
      message: `Tee selection updated for ${course.name}`,
      tournament: tournaments[tournamentIndex]
    });

  } catch (error) {
    console.error('❌ Set tee selection error:', error);
    res.status(500).json({
      error: 'Failed to set tee selection',
      message: error.message
    });
  }
});

// Save course handicap for a player (yourself, or a player on your group scorecard; the creator can set anyone's)
router.put('/:id/handicap/:courseId', authRouter.authenticateUser, async (req, res) => {
  try {
    const { id, courseId } = req.params;
    const { courseHandicap, targetPlayerId } = req.body;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) {
      return res.status(404).json({ error: 'Tournament not found' });
    }

    const tournament = tournaments[tournamentIndex];

    // Check if user is part of this tournament
    const isPlayer = tournament.players.some(p => p.id === user.id);
    if (!isPlayer) {
      return res.status(403).json({ error: 'You are not part of this tournament' });
    }
    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);
    if (!findCourse(tournament, courseId)) {
      return res.status(404).json({ error: 'Course not found in tournament' });
    }

    // Determine which player's handicap to save
    let playerId = user.id;
    if (targetPlayerId && targetPlayerId !== user.id) {
      const targetPlayer = tournament.players.find(p => p.id === targetPlayerId);
      if (!targetPlayer) {
        return res.status(400).json({ error: 'Target player not in tournament' });
      }
      playerId = targetPlayerId;
    }
    if (!canScoreFor(tournament, user, playerId, courseId)) {
      return res.status(403).json({ error: 'You can only change handicaps for players in your group' });
    }

    // Validate handicap
    if (typeof courseHandicap !== 'number' || courseHandicap < 0 || courseHandicap > 54) {
      return res.status(400).json({ error: 'Invalid course handicap value' });
    }

    if (tournament.handicaps?.[playerId]?.[courseId] !== courseHandicap && isCardSubmitted(tournament, playerId, courseId)) {
      return res.status(403).json(submittedError('The handicap'));
    }

    // Initialize handicaps structure if it doesn't exist
    if (!tournaments[tournamentIndex].handicaps) tournaments[tournamentIndex].handicaps = {};
    if (!tournaments[tournamentIndex].handicaps[playerId]) tournaments[tournamentIndex].handicaps[playerId] = {};

    // Save the course handicap
    tournaments[tournamentIndex].handicaps[playerId][courseId] = courseHandicap;
    if (!(await saveTournaments())) {
      return res.status(500).json({ error: 'Failed to save course handicap' });
    }

    console.log(`✅ Course handicap saved: handicap ${courseHandicap} for player ${playerId} in tournament ${id}`);

    res.json({
      success: true,
      message: 'Course handicap saved successfully'
    });

  } catch (error) {
    console.error('❌ Save course handicap error:', error);
    res.status(500).json({ error: 'Failed to save course handicap', message: error.message });
  }
});

// Create a group scorecard for a course
router.post('/:id/scorecards', authRouter.authenticateUser, (req, res) => {
  try {
    const { id } = req.params;
    const { courseId, playerIds, guestPlayers, sideGame } = req.body;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) return res.status(404).json({ error: 'Tournament not found' });

    const tournament = tournaments[tournamentIndex];
    const isPlayer = tournament.players.some(p => p.id === user.id);
    if (!isPlayer) return res.status(403).json({ error: 'You are not part of this tournament' });

    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);

    const course = tournament.courses.find(c => c.id === courseId);
    if (!course) return res.status(404).json({ error: 'Course not found in tournament' });

    const validPlayers = Array.isArray(playerIds)
      ? [...new Set(playerIds)].map(pid => tournament.players.find(p => p.id === pid)).filter(Boolean)
      : [];
    const guests = sanitizeGuests(guestPlayers);

    if (validPlayers.length === 0 && guests.length === 0) {
      return res.status(400).json({ error: 'At least one player is required' });
    }

    const scorecardId = 'sc_' + Math.random().toString(36).substr(2, 8);
    const newScorecard = {
      id: scorecardId,
      courseId,
      courseName: course.name,
      createdBy: user.id,
      createdByName: user.username,
      guestScores: {},
      guestHandicaps: {},
      createdAt: new Date().toISOString()
    };
    setScorecardPlayers(tournament, newScorecard, validPlayers, guests);
    newScorecard.sideGame = sanitizeSideGame(sideGame, newScorecard.playerIds);

    if (!tournaments[tournamentIndex].scorecards) tournaments[tournamentIndex].scorecards = [];
    tournaments[tournamentIndex].scorecards.push(newScorecard);
    saveTournaments();

    console.log(`✅ Scorecard created for course "${course.name}" in tournament ${id} by ${user.username}`);

    res.json({ success: true, scorecard: newScorecard, tournament: tournaments[tournamentIndex] });

  } catch (error) {
    console.error('❌ Create scorecard error:', error);
    res.status(500).json({ error: 'Failed to create scorecard', message: error.message });
  }
});

// Change a scorecard after it's been created: who's on it (players and guests) and its side game.
// Fields left out of the request stay as they are. A removed guest's scores are kept, just not shown.
router.put('/:id/scorecards/:scorecardId', authRouter.authenticateUser, async (req, res) => {
  try {
    const { id, scorecardId } = req.params;
    const { playerIds, guestPlayers, sideGame } = req.body;
    const user = req.user;

    const tournament = tournaments.find(t => t.id === id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    const scorecard = (tournament.scorecards || []).find(sc => sc.id === scorecardId);
    if (!scorecard) return res.status(404).json({ error: 'Scorecard not found' });

    const canEdit = scorecard.playerIds.includes(user.id) || scorecard.createdBy === user.id || tournament.createdBy === user.id;
    if (!canEdit) return res.status(403).json({ error: 'Only players on this scorecard can change it' });
    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);

    const currentGuests = scorecard.guestPlayers || [];
    const players = Array.isArray(playerIds)
      ? [...new Set(playerIds)].map(pid => tournament.players.find(p => p.id === pid)).filter(Boolean)
      : scorecard.playerIds.filter(pid => !GUEST_ID.test(pid)).map(pid => tournament.players.find(p => p.id === pid)).filter(Boolean);
    const guests = guestPlayers !== undefined ? sanitizeGuests(guestPlayers) : currentGuests;
    if (players.length === 0 && guests.length === 0) {
      return res.status(400).json({ error: 'A scorecard needs at least one player' });
    }

    setScorecardPlayers(tournament, scorecard, players, guests);
    scorecard.sideGame = sanitizeSideGame(sideGame !== undefined ? sideGame : scorecard.sideGame, scorecard.playerIds);

    if (!(await saveTournaments())) {
      return res.status(500).json({ error: 'Failed to save the scorecard' });
    }
    console.log(`✅ Scorecard ${scorecardId} updated by ${user.username} (${scorecard.playerIds.length} players, side game: ${scorecard.sideGame?.type || 'none'})`);
    res.json({ success: true, scorecard, tournament });
  } catch (error) {
    console.error('❌ Update scorecard error:', error);
    res.status(500).json({ error: 'Failed to update scorecard', message: error.message });
  }
});

// Finds a scorecard and checks the user may edit its guests (scorecard players or the creator).
// Sends the error response and returns null if not.
const findEditableGuestScorecard = (req, res) => {
  const { id, scorecardId } = req.params;
  const { guestId } = req.body;
  const user = req.user;
  const fail = (status, body) => {
    res.status(status).json(body);
    return null;
  };

  const tournament = tournaments.find(t => t.id === id);
  if (!tournament) return fail(404, { error: 'Tournament not found' });

  const isPlayer = tournament.players.some(p => p.id === user.id);
  if (!isPlayer) return fail(403, { error: 'You are not part of this tournament' });
  if (isLockedFor(tournament, user)) return fail(403, LOCKED_ERROR);

  const sc = (tournament.scorecards || []).find(s => s.id === scorecardId);
  if (!sc) return fail(404, { error: 'Scorecard not found' });
  if (!sc.playerIds.includes(user.id) && tournament.createdBy !== user.id) {
    return fail(403, { error: 'Only players on this scorecard can edit it' });
  }
  if (!(sc.guestPlayers || []).some(g => g.id === guestId)) {
    return fail(400, { error: 'Guest player not on this scorecard' });
  }
  return { tournament, sc };
};

// Save a guest player's score on a hole
router.put('/:id/scorecards/:scorecardId/guest-score/:holeNumber', authRouter.authenticateUser, async (req, res) => {
  try {
    const { holeNumber } = req.params;
    const { guestId, score } = req.body;

    const found = findEditableGuestScorecard(req, res);
    if (!found) return;
    const { tournament, sc } = found;

    const course = findCourse(tournament, sc.courseId);
    if (!course || !isCourseHole(course, holeNumber)) {
      return res.status(400).json({ error: 'Invalid hole' });
    }
    // A null score clears the hole
    if (score !== null && !isValidScore(score)) {
      return res.status(400).json({ error: 'Invalid score value' });
    }

    if (sc.submitted && score !== (sc.guestScores?.[guestId]?.[holeNumber] ?? null)) {
      return res.status(403).json(submittedError(`Hole ${holeNumber} for ${sc.playerNames[guestId]}`));
    }

    if (!sc.guestScores) sc.guestScores = {};
    if (!sc.guestScores[guestId]) sc.guestScores[guestId] = {};
    if (score === null) {
      delete sc.guestScores[guestId][holeNumber];
    } else {
      sc.guestScores[guestId][holeNumber] = score;
    }
    if (!(await saveTournaments())) {
      return res.status(500).json({ error: 'Failed to save guest score' });
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save guest score', message: error.message });
  }
});

// Save a guest player's course handicap
router.put('/:id/scorecards/:scorecardId/guest-handicap', authRouter.authenticateUser, async (req, res) => {
  try {
    const { guestId, courseHandicap } = req.body;

    const found = findEditableGuestScorecard(req, res);
    if (!found) return;
    const { sc } = found;

    if (typeof courseHandicap !== 'number' || courseHandicap < 0 || courseHandicap > 54) {
      return res.status(400).json({ error: 'Invalid course handicap value' });
    }

    if (sc.submitted && sc.guestHandicaps?.[guestId] !== courseHandicap) {
      return res.status(403).json(submittedError('The handicap'));
    }

    if (!sc.guestHandicaps) sc.guestHandicaps = {};
    sc.guestHandicaps[guestId] = courseHandicap;
    if (!(await saveTournaments())) {
      return res.status(500).json({ error: 'Failed to save guest handicap' });
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to save guest handicap', message: error.message });
  }
});

// Delete a group scorecard
router.delete('/:id/scorecards/:scorecardId', authRouter.authenticateUser, (req, res) => {
  try {
    const { id, scorecardId } = req.params;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) return res.status(404).json({ error: 'Tournament not found' });

    const tournament = tournaments[tournamentIndex];
    const isPlayer = tournament.players.some(p => p.id === user.id);
    if (!isPlayer) return res.status(403).json({ error: 'You are not part of this tournament' });

    const scorecards = tournament.scorecards || [];
    const scorecardIndex = scorecards.findIndex(s => s.id === scorecardId);
    if (scorecardIndex === -1) return res.status(404).json({ error: 'Scorecard not found' });

    const scorecard = scorecards[scorecardIndex];
    if (scorecard.createdBy !== user.id && tournament.createdBy !== user.id) {
      return res.status(403).json({ error: 'Only the scorecard creator can delete it' });
    }
    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);

    tournaments[tournamentIndex].scorecards.splice(scorecardIndex, 1);
    saveTournaments();

    res.json({ success: true, message: 'Scorecard deleted', tournament: tournaments[tournamentIndex] });

  } catch (error) {
    console.error('❌ Delete scorecard error:', error);
    res.status(500).json({ error: 'Failed to delete scorecard', message: error.message });
  }
});

// Submit a group scorecard (mark as completed)
router.patch('/:id/scorecards/:scorecardId/submit', authRouter.authenticateUser, async (req, res) => {
  try {
    const { id, scorecardId } = req.params;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) return res.status(404).json({ error: 'Tournament not found' });

    const tournament = tournaments[tournamentIndex];
    const isPlayer = tournament.players.some(p => p.id === user.id);
    if (!isPlayer) return res.status(403).json({ error: 'You are not part of this tournament' });

    const scorecards = tournament.scorecards || [];
    const scorecardIndex = scorecards.findIndex(s => s.id === scorecardId);
    if (scorecardIndex === -1) return res.status(404).json({ error: 'Scorecard not found' });

    const scorecard = scorecards[scorecardIndex];
    const isInScorecard = scorecard.playerIds.includes(user.id);
    if (!isInScorecard && scorecard.createdBy !== user.id && tournament.createdBy !== user.id) {
      return res.status(403).json({ error: 'Only scorecard players can submit it' });
    }
    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);

    tournaments[tournamentIndex].scorecards[scorecardIndex].submitted = true;
    if (!(await saveTournaments())) return res.status(500).json({ error: 'Failed to save. Please try again.' });

    console.log(`✅ Scorecard ${scorecardId} submitted in tournament ${id} by ${user.username}`);
    res.json({ success: true, tournament: tournaments[tournamentIndex] });

  } catch (error) {
    console.error('❌ Submit scorecard error:', error);
    res.status(500).json({ error: 'Failed to submit scorecard', message: error.message });
  }
});

// Unsubmit a group scorecard (re-open for editing)
router.patch('/:id/scorecards/:scorecardId/unsubmit', authRouter.authenticateUser, async (req, res) => {
  try {
    const { id, scorecardId } = req.params;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) return res.status(404).json({ error: 'Tournament not found' });

    const tournament = tournaments[tournamentIndex];
    const isPlayer = tournament.players.some(p => p.id === user.id);
    if (!isPlayer) return res.status(403).json({ error: 'You are not part of this tournament' });

    const scorecards = tournament.scorecards || [];
    const scorecardIndex = scorecards.findIndex(s => s.id === scorecardId);
    if (scorecardIndex === -1) return res.status(404).json({ error: 'Scorecard not found' });

    const scorecard = scorecards[scorecardIndex];
    const isInScorecard = scorecard.playerIds.includes(user.id);
    if (!isInScorecard && scorecard.createdBy !== user.id && tournament.createdBy !== user.id) {
      return res.status(403).json({ error: 'Only scorecard players can edit it' });
    }
    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);

    tournaments[tournamentIndex].scorecards[scorecardIndex].submitted = false;
    if (!(await saveTournaments())) return res.status(500).json({ error: 'Failed to save. Please try again.' });

    console.log(`✅ Scorecard ${scorecardId} re-opened in tournament ${id} by ${user.username}`);
    res.json({ success: true, tournament: tournaments[tournamentIndex] });

  } catch (error) {
    console.error('❌ Unsubmit scorecard error:', error);
    res.status(500).json({ error: 'Failed to re-open scorecard', message: error.message });
  }
});

// Save score for a hole (yourself, or a player on your group scorecard; the creator can score anyone).
// A null score clears the hole.
router.put('/:id/scores/:courseId/:holeNumber', authRouter.authenticateUser, async (req, res) => {
  try {
    const { id, courseId, holeNumber } = req.params;
    const { score, targetPlayerId } = req.body;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) {
      return res.status(404).json({ error: 'Tournament not found' });
    }

    const tournament = tournaments[tournamentIndex];

    // Check if user is part of this tournament
    const isPlayer = tournament.players.some(p => p.id === user.id);
    if (!isPlayer) {
      return res.status(403).json({ error: 'You are not part of this tournament' });
    }

    // Determine which player's score to save
    let playerId = user.id;
    let playerName = user.username;
    if (targetPlayerId && targetPlayerId !== user.id) {
      const targetPlayer = tournament.players.find(p => p.id === targetPlayerId);
      if (!targetPlayer) {
        return res.status(400).json({ error: 'Target player not in tournament' });
      }
      playerId = targetPlayerId;
      playerName = targetPlayer.username;
    }
    if (isLockedFor(tournament, user)) return res.status(403).json(LOCKED_ERROR);

    const course = findCourse(tournament, courseId);
    if (!course) {
      return res.status(404).json({ error: 'Course not found in tournament' });
    }
    if (!isCourseHole(course, holeNumber)) {
      return res.status(400).json({ error: 'Invalid hole' });
    }
    if (!canScoreFor(tournament, user, playerId, courseId)) {
      return res.status(403).json({ error: 'You can only enter scores for players in your group' });
    }

    // Validate score
    if (score !== null && !isValidScore(score)) {
      return res.status(400).json({ error: 'Invalid score value' });
    }

    // A repeat of what's already stored is fine (e.g. a retry after the first reply got lost)
    const stored = tournament.scores?.[playerId]?.[courseId]?.[holeNumber] ?? null;
    if (score !== stored && isCardSubmitted(tournament, playerId, courseId)) {
      return res.status(403).json(submittedError(`Hole ${holeNumber} for ${playerName}`));
    }

    // Initialize scores structure if it doesn't exist
    if (!tournaments[tournamentIndex].scores) tournaments[tournamentIndex].scores = {};
    if (!tournaments[tournamentIndex].scores[playerId]) tournaments[tournamentIndex].scores[playerId] = {};
    if (!tournaments[tournamentIndex].scores[playerId][courseId]) tournaments[tournamentIndex].scores[playerId][courseId] = {};

    // Save the score
    if (score === null) {
      delete tournaments[tournamentIndex].scores[playerId][courseId][holeNumber];
    } else {
      tournaments[tournamentIndex].scores[playerId][courseId][holeNumber] = score;
      applyDefaultHandicap(tournament, playerId, courseId);
    }
    if (!(await saveTournaments())) {
      return res.status(500).json({ error: 'Failed to save score' });
    }

    console.log(`✅ Score saved: ${playerName} scored ${score} on hole ${holeNumber} of course ${courseId} in tournament ${id}`);

    res.json({
      success: true,
      message: 'Score saved successfully'
    });

  } catch (error) {
    console.error('❌ Save score error:', error);
    res.status(500).json({ error: 'Failed to save score', message: error.message });
  }
});

// Get tournament info for joining (public endpoint for tournament ID lookup)
router.get('/:id/info', (req, res) => {
  try {
    const { id } = req.params;

    const tournament = tournaments.find(t => t.id === id);
    if (!tournament) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    // Return limited public info
    res.json({
      success: true,
      tournament: {
        id: tournament.id,
        name: tournament.name,
        coursesCount: tournament.courses.length,
        playersCount: tournament.players.length,
        createdBy: tournament.createdByName,
        createdAt: tournament.createdAt,
        status: tournament.status
      }
    });

  } catch (error) {
    console.error('❌ Get tournament info error:', error);
    res.status(500).json({
      error: 'Failed to get tournament info',
      message: error.message
    });
  }
});

// Change how the tournament is ranked (creator only). Only the leaderboards change; scores stay as they are.
router.put('/:id/format', authRouter.authenticateUser, async (req, res) => {
  try {
    const tournament = tournaments.find(t => t.id === req.params.id);
    if (!tournament) return res.status(404).json({ error: 'Tournament not found' });
    if (tournament.createdBy !== req.user.id) {
      return res.status(403).json({ error: 'Only the tournament creator can change the scoring' });
    }
    tournament.format = scoring.sanitizeFormat(req.body.format);
    if (!(await saveTournaments())) {
      return res.status(500).json({ error: 'Failed to save the scoring format' });
    }
    console.log(`✅ Scoring for ${tournament.name} (${tournament.id}) set to ${scoring.describeFormat(tournament.format)}`);
    res.json({ success: true, tournament });
  } catch (error) {
    console.error('❌ Set format error:', error);
    res.status(500).json({ error: 'Failed to change the scoring', message: error.message });
  }
});

// Reorder courses in tournament
router.put('/:id/reorder-courses', authRouter.authenticateUser, (req, res) => {
  try {
    const { id } = req.params;
    const { courseOrder } = req.body;
    const user = req.user;

    const tournamentIndex = tournaments.findIndex(t => t.id === id);
    if (tournamentIndex === -1) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    const tournament = tournaments[tournamentIndex];

    // Check if user is the creator
    if (tournament.createdBy !== user.id) {
      return res.status(403).json({
        error: 'Only the tournament creator can reorder courses'
      });
    }

    if (!courseOrder || !Array.isArray(courseOrder)) {
      return res.status(400).json({
        error: 'Course order array is required'
      });
    }

    // Reorder courses based on the provided order. Courses missing from the list (e.g. one added
    // from another device since the app loaded) keep their place at the end rather than being dropped.
    const reorderedCourses = [];
    courseOrder.forEach(courseId => {
      const course = tournament.courses.find(c => c.id === courseId);
      if (course && !reorderedCourses.includes(course)) {
        reorderedCourses.push(course);
      }
    });
    tournament.courses.forEach(course => {
      if (!reorderedCourses.includes(course)) reorderedCourses.push(course);
    });

    // Update the tournament with the new course order
    tournaments[tournamentIndex].courses = reorderedCourses;
    saveTournaments();

    console.log(`✅ Course order updated for tournament: ${tournament.name} (ID: ${tournament.id}) by ${user.username}`);

    res.json({
      success: true,
      tournament: tournaments[tournamentIndex],
      message: 'Course order updated successfully'
    });

  } catch (error) {
    console.error('❌ Reorder courses error:', error);
    res.status(500).json({
      error: 'Failed to reorder courses',
      message: error.message
    });
  }
});

module.exports = router;