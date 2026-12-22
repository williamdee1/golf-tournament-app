// The scoring rules exist twice: src/services/scoring.js here (results email, home screen, stats) and
// golf-tournament-app/src/utils/scoring.ts in the app. The first tests pin the rules down with
// hand-worked examples; the last one checks that both copies always give the same answer.
const fs = require('fs');
const path = require('path');
const server = require('../src/services/scoring');

const APP = path.join(__dirname, '../../golf-tournament-app');
const ts = require(path.join(APP, 'node_modules/typescript'));

const loadAppScoring = () => {
  const source = fs.readFileSync(path.join(APP, 'src/utils/scoring.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(module, module.exports, require);
  return module.exports;
};
const app = loadAppScoring();

const PARS = [4, 5, 3, 4, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5];
const SIS = [7, 3, 15, 1, 11, 5, 17, 9, 13, 8, 2, 16, 4, 12, 6, 18, 10, 14];
const holes = PARS.map((par, i) => ({ number: i + 1, par, handicap: SIS[i] }));
const scoresWith = (change) => Object.fromEntries(holes.map((hole, i) => [i + 1, hole.par + change(i)]));
const course = (id) => ({ id, name: id, holes });
const tournament = (format, courses, players) => ({
  format,
  courses,
  players: Object.keys(players).map(id => ({ id, username: id })),
  scores: Object.fromEntries(Object.entries(players).map(([id, p]) => [id, p.scores])),
  handicaps: Object.fromEntries(Object.entries(players).map(([id, p]) => [id, p.handicaps || {}])),
});

describe.each([['server', server], ['app', app]])('%s scoring', (name, scoring) => {
  const standingsOf = (t) => scoring.playerStandings(t, t.courses);

  test('handicap strokes go to the hardest holes first', () => {
    expect(scoring.strokesReceived(0, 1)).toBe(0);
    expect(scoring.strokesReceived(10, 10)).toBe(1);
    expect(scoring.strokesReceived(10, 11)).toBe(0);
    expect(scoring.strokesReceived(18, 18)).toBe(1);
    expect(scoring.strokesReceived(24, 6)).toBe(2);
    expect(scoring.strokesReceived(24, 7)).toBe(1);
    expect(scoring.strokesReceived(54, 9)).toBe(3);
  });

  test('without a stroke index only the every-hole strokes count', () => {
    expect(scoring.strokesReceived(17, null)).toBe(0);
    expect(scoring.strokesReceived(20, null)).toBe(1);
  });

  test('Stableford points: net par is 2, up to 6 and never below 0', () => {
    expect(scoring.stablefordPoints(4, 4, 18, 0)).toBe(2);
    expect(scoring.stablefordPoints(3, 4, 18, 0)).toBe(3);
    expect(scoring.stablefordPoints(5, 4, 1, 1)).toBe(2);
    expect(scoring.stablefordPoints(6, 4, 18, 0)).toBe(0);
    expect(scoring.stablefordPoints(9, 4, 18, 0)).toBe(0);
    expect(scoring.stablefordPoints(1, 5, 1, 18)).toBe(6);
    expect(scoring.stablefordPoints(null, 4, 1, 0)).toBe(0);
  });

  test('a round of net pars is 36 points and level net', () => {
    const round = scoring.roundStats(holes, scoresWith(() => 1), 18);
    expect(round).toMatchObject({ complete: true, points: 36, netToPar: 0, toPar: 18, gross: 90, birdies: 0 });
  });

  test('a round with a hole missing is not complete', () => {
    const scores = scoresWith(() => 0);
    delete scores[9];
    expect(scoring.roundStats(holes, scores, 0)).toMatchObject({ complete: false, holesPlayed: 17, points: 34 });
  });

  test('best of 2 averages the best two finished rounds', () => {
    const t = tournament({ scoring: 'stableford', bestOf: 2 }, ['a', 'b', 'c'].map(course), {
      Ann: { scores: { a: scoresWith(() => 0), b: scoresWith(i => (i < 4 ? 1 : 0)), c: scoresWith(() => 1) } },
    });
    expect(standingsOf(t)[0]).toMatchObject({ value: 34, roundsCounted: 2, position: 1 });
  });

  test('every round: more finished rounds rank ahead of a better total from fewer', () => {
    const t = tournament({ scoring: 'gross', bestOf: null }, ['a', 'b'].map(course), {
      One: { scores: { a: scoresWith(() => 0) } },
      Two: { scores: { a: scoresWith(() => 1), b: scoresWith(() => 1) } },
    });
    expect(standingsOf(t).map(s => s.player.id)).toEqual(['Two', 'One']);
  });

  test('level players share a position and the next one allows for it', () => {
    const t = tournament({ scoring: 'stableford', bestOf: 3 }, [course('a')], {
      Ann: { scores: { a: scoresWith(() => 0) } },
      Bob: { scores: { a: scoresWith(i => (i === 0 ? 1 : 0)) } },
      Cat: { scores: { a: scoresWith(i => (i === 5 ? 1 : 0)) } },
      Dan: { scores: { a: scoresWith(() => 1) } },
      Eve: { scores: {} },
    });
    expect(standingsOf(t).map(s => `${s.player.id} ${scoring.positionText(s)}`)).toEqual(['Ann 1', 'Bob T2', 'Cat T2', 'Dan 4', 'Eve –']);
  });

  test('level at the top means joint leaders', () => {
    const t = tournament({ scoring: 'net', bestOf: null }, [course('a')], {
      Ann: { scores: { a: scoresWith(() => 1) }, handicaps: { a: 18 } },
      Bob: { scores: { a: scoresWith(() => 0) }, handicaps: { a: 0 } },
    });
    const standings = standingsOf(t);
    expect(scoring.leadersOf(standings)).toHaveLength(2);
    expect(standings.map(scoring.positionText)).toEqual(['T1', 'T1']);
  });

  test('results are written the way golfers write them', () => {
    expect(scoring.formatToPar(0)).toBe('E');
    expect(scoring.formatToPar(3)).toBe('+3');
    expect(scoring.formatToPar(-2)).toBe('-2');
    expect(scoring.formatValue(33, { scoring: 'stableford', bestOf: 3 })).toBe('33.0');
    expect(scoring.formatValue(3.5, { scoring: 'net', bestOf: 2 })).toBe('+3.5');
  });
});

describe('app match play', () => {
  const play = (a, b, handicaps, allowance) => app.matchPlay(holes, ['a'], ['b'], { a, b }, handicaps, allowance);

  test('strokes are the difference from the lowest handicap', () => {
    const match = play(scoresWith(() => 0), scoresWith(() => 0), { a: 10, b: 12 });
    // b gets a shot on SI 1 and 2 and halves the rest, so is two up with one to play after the 17th
    expect(match.lead).toBe(-2);
    expect(app.describeMatch(match, 'A', 'B')).toBe('B win 2 & 1');
  });

  test('stops once it is won', () => {
    const match = play(scoresWith(() => -1), scoresWith(() => 0), { a: 0, b: 0 });
    expect(app.describeMatch(match, 'A', 'B')).toBe('A win 10 & 8');
  });

  test('an allowance scales the handicaps first', () => {
    const match = play(scoresWith(() => 0), scoresWith(() => 0), { a: 0, b: 4 }, 75);
    expect(match.lead).toBe(-3);
    expect(app.describeMatch(match, 'A', 'B')).toBe('B win 3 & 2');
  });
});

test('the app and server copies agree on 500 made-up tournaments', () => {
  let seed = 42;
  const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let i = 0; i < 500; i++) {
    const format = { scoring: ['stableford', 'net', 'gross'][random(3)], bestOf: [null, 1, 2, 3][random(4)] };
    const courses = Array.from({ length: 1 + random(4) }, (_, c) => ({
      id: `c${c}`,
      name: `Course ${c}`,
      holes: holes.slice(0, random(4) === 0 ? 9 : 18).map(h => ({ ...h, handicap: random(12) === 0 ? null : h.handicap })),
    }));
    const players = {};
    for (let p = 0; p < 2 + random(6); p++) {
      const scores = {};
      const handicaps = {};
      courses.forEach(c => {
        if (random(5) === 0) return;
        handicaps[c.id] = random(40);
        scores[c.id] = Object.fromEntries(c.holes.filter(() => random(60) !== 0).map(h => [h.number, Math.max(1, h.par - 1 + random(4))]));
      });
      players[`p${p}`] = { scores, handicaps };
    }
    const t = tournament(format, courses, players);
    const summary = (scoring) => scoring.playerStandings(t, courses).map(s => ({
      id: s.player.id, position: scoring.positionText(s), value: scoring.formatValue(s.value, format), counted: s.roundsCounted,
      points: s.totalPoints, birdies: s.birdies, eagles: s.eagles, toPar: s.toPar,
      rounds: s.rounds.map(r => r && [r.points, r.netToPar, r.toPar, r.holesPlayed, r.complete]),
    }));
    expect(summary(app)).toEqual(summary(server));
    expect(app.describeFormat(format)).toBe(server.describeFormat(format));
    expect(app.valueHeading(format)).toBe(server.valueHeading(format));
  }
});
