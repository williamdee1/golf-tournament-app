// Downloads every tournament you're part of from the live server into backups/.
// Usage (from the backend folder): node backup-tournaments.js
// Asks for your Caddie username and password. Set API_URL to back up from a different server.
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const API_URL = (process.env.API_URL || 'https://golf-production-2296.up.railway.app').replace(/\/+$/, '');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
let muted = false;
// Hides the password while it's typed
rl._writeToOutput = (text) => { if (!muted) rl.output.write(text); };

// Lines that arrive before a question is asked (e.g. piped input) are kept for the next question
const earlyLines = [];
rl.on('line', line => earlyLines.push(line));

const ask = (prompt, hidden = false) => new Promise(resolve => {
  if (earlyLines.length > 0) {
    rl.output.write(`${prompt}\n`);
    return resolve(earlyLines.shift());
  }
  rl.question(prompt, answer => {
    if (hidden) {
      muted = false;
      rl.output.write('\n');
    }
    resolve(answer);
  });
  muted = hidden;
});

const api = async (method, route, token, body) => {
  const response = await fetch(`${API_URL}/api${route}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!data.success) throw new Error(`${route}: ${data.error || `HTTP ${response.status}`}`);
  return data;
};

const countScores = (tournament) => Object.values(tournament.scores || {}).reduce((total, byCourse) =>
  total + Object.values(byCourse).reduce((sum, holes) => sum + Object.keys(holes).length, 0), 0);

(async () => {
  const username = (await ask('Caddie username: ')).trim();
  const password = await ask('Password: ', true);
  rl.close();

  console.log(`\nConnecting to ${API_URL} (can take a few seconds if the server is asleep)...`);
  const { sessionToken } = await api('POST', '/auth/login', null, { username, password });

  const [created, joined] = await Promise.all([
    api('GET', '/tournaments/created', sessionToken),
    api('GET', '/tournaments/joined', sessionToken),
  ]);

  const tournaments = [];
  for (const { id } of [...created.tournaments, ...joined.tournaments]) {
    tournaments.push((await api('GET', `/tournaments/${id}`, sessionToken)).tournament);
  }
  await api('POST', '/auth/logout', sessionToken).catch(() => {});

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const outDir = path.join(__dirname, '..', 'backups', `${stamp}-production`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'tournaments.json'), JSON.stringify(tournaments, null, 2));

  for (const tournament of tournaments) {
    const safeName = tournament.name.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
    fs.writeFileSync(path.join(outDir, `${safeName}-${tournament.id}.json`), JSON.stringify(tournament, null, 2));
    console.log(`  ✓ ${tournament.name} (${tournament.id}): ${tournament.players.length} players, ` +
      `${tournament.courses.length} courses, ${countScores(tournament)} hole scores`);
  }
  console.log(`\nSaved ${tournaments.length} tournament(s) to ${outDir}`);
})().catch(error => {
  rl.close();
  console.error(`\n❌ Backup failed: ${error.message}`);
  process.exit(1);
});
