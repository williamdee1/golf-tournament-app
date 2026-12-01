const express = require('express');
const crypto = require('crypto');
const { promisify } = require('util');
const { createRemoteJWKSet, jwtVerify } = require('jose');
const persistence = require('../services/persistence');

const router = express.Router();

// Initialised empty; populated async by initUsers() at server startup
let users = [];
// Logins, keyed by a hash of the session token so the stored copy can't be used to sign in.
// No prototype, so a key like "constructor" can never match an inherited property.
let sessions = Object.create(null);

// Logins are saved, so a server restart or deploy doesn't sign everyone out, and expire after this long
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000;

const saveUsers = () => persistence.save('users', users);
const saveSessions = () => persistence.save('sessions', sessions);

const isSessionExpired = (session) => !(Date.now() - Date.parse(session.createdAt) < SESSION_TTL_MS);

const initUsers = async () => {
  const loaded = await persistence.load('users', []);
  // Modify in-place so external references (authRouter.users in tournaments.js) stay valid
  users.length = 0;
  users.push(...loaded);
  initializeTestUsers();

  // Accounts from before passwords were hashed still hold the password itself: hash it now
  let rehashed = 0;
  for (const user of users) {
    if (typeof user.password === 'string') {
      user.passwordHash = await hashPassword(user.password);
      delete user.password;
      rehashed++;
    }
  }
  if (rehashed > 0) {
    if (!(await saveUsers())) throw new Error('Could not save hashed passwords');
    console.log(`🔒 Hashed ${rehashed} stored passwords`);
  }
  console.log(`👤 ${users.length} users loaded`);

  const loadedSessions = await persistence.load('sessions', {});
  for (const [key, session] of Object.entries(loadedSessions)) {
    if (session && typeof session.userId === 'string' && !isSessionExpired(session)) sessions[key] = session;
  }
  console.log(`🔑 ${Object.keys(sessions).length} logins restored`);
};

// Initialize with test users for demo purposes (local dev only: they have a known password)
const initializeTestUsers = () => {
  if (users.length === 0 && !persistence.usesDatabase) {
    users.push({
      id: 'test-user-1',
      username: 'TestPlayer1',
      password: 'password123', // hashed by initUsers
      handicapIndex: 15.2,
      createdAt: new Date().toISOString(),
      tournaments: []
    });

    users.push({
      id: 'test-user-2',
      username: 'TestPlayer2',
      password: 'password123',
      handicapIndex: 8.5,
      createdAt: new Date().toISOString(),
      tournaments: []
    });

    saveUsers();
    console.log('✅ Test users initialized');
  }
};

// Helper function to generate user ID
const generateUserId = () => crypto.randomBytes(16).toString('hex');

// Helper function to generate session token
const generateSessionToken = () => crypto.randomBytes(32).toString('hex');

const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// Starts a login for the user and returns its token (only the token's hash is stored)
const createSession = (userId) => {
  const sessionToken = generateSessionToken();
  sessions[hashToken(sessionToken)] = { userId, createdAt: new Date().toISOString() };
  saveSessions();
  return sessionToken;
};

const getSession = (sessionToken) => {
  if (!sessionToken) return null;
  const key = hashToken(sessionToken);
  const session = sessions[key];
  if (!session) return null;
  if (isSessionExpired(session)) {
    delete sessions[key];
    saveSessions();
    return null;
  }
  return session;
};

const tokenFrom = (req) => req.headers.authorization?.replace('Bearer ', '');

// Passwords are stored as "scrypt$<salt>$<hash>", never as the password itself
const scrypt = promisify(crypto.scrypt);
const PASSWORD_KEY_LENGTH = 64;

const hashPassword = async (password) => {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(String(password), salt, PASSWORD_KEY_LENGTH);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
};

const checkPassword = async (user, password) => {
  if (!user || typeof password !== 'string' || typeof user.passwordHash !== 'string') return false;
  const [scheme, saltHex, hashHex] = user.passwordHash.split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
};

// Slows down password guessing and mass sign-ups: each IP gets a limited number of
// wrong passwords (and new accounts) per window
const attemptLog = new Map();
const LIMITS = {
  password: { max: 10, windowMs: 15 * 60 * 1000 },
  signup: { max: 10, windowMs: 60 * 60 * 1000 },
};
const TOO_MANY_ATTEMPTS = { error: 'Too many attempts. Please wait a few minutes and try again.' };

const recentAttempts = (kind, req) => {
  const key = `${kind}|${req.ip}`;
  const cutoff = Date.now() - LIMITS[kind].windowMs;
  const times = (attemptLog.get(key) || []).filter(t => t > cutoff);
  if (times.length > 0) attemptLog.set(key, times);
  else attemptLog.delete(key);
  return times;
};
const isRateLimited = (kind, req) => recentAttempts(kind, req).length >= LIMITS[kind].max;
const recordAttempt = (kind, req) => attemptLog.set(`${kind}|${req.ip}`, [...recentAttempts(kind, req), Date.now()]);

const publicUser = (user) => ({ id: user.id, username: user.username, handicapIndex: user.handicapIndex });

// Sign in with Google / Apple: the app sends the provider's ID token, which is verified
// against the provider's published keys. Accounts are matched on the token's stable `sub`.
const socialProviders = {
  google: {
    label: 'Google',
    clientId: () => process.env.GOOGLE_CLIENT_ID,
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    jwks: createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs')),
  },
  apple: {
    label: 'Apple',
    clientId: () => process.env.APPLE_CLIENT_ID, // the web Services ID
    issuer: 'https://appleid.apple.com',
    jwks: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
  },
};

const isUsernameTaken = (username) =>
  users.some(u => u.username.toLowerCase() === username.trim().toLowerCase());

const suggestUsername = (name) => {
  const base = (name || '').replace(/\s+/g, ' ').trim().slice(0, 24) || 'Golfer';
  let candidate = base;
  for (let n = 2; isUsernameTaken(candidate); n++) {
    candidate = `${base} ${n}`;
  }
  return candidate;
};

// Register new user
router.post('/register', async (req, res) => {
  try {
    const { username, password, handicapIndex } = req.body;

    if (isRateLimited('signup', req)) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }

    if (!username || !password) {
      return res.status(400).json({
        error: 'Username and password are required'
      });
    }

    // Check if username is taken
    const existingUser = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());
    if (existingUser) {
      return res.status(409).json({
        error: 'Username already taken'
      });
    }

    const newUser = {
      id: generateUserId(),
      username: username.trim(),
      passwordHash: await hashPassword(password),
      handicapIndex: parseFloat(handicapIndex) || null,
      createdAt: new Date().toISOString(),
      tournaments: []
    };

    users.push(newUser);
    saveUsers();
    recordAttempt('signup', req);

    console.log(`✅ User registered: ${newUser.username}`);

    res.json({
      success: true,
      user: publicUser(newUser),
      sessionToken: createSession(newUser.id)
    });

  } catch (error) {
    console.error('❌ Registration error:', error);
    res.status(500).json({
      error: 'Registration failed',
      message: error.message
    });
  }
});

// Login user
router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        error: 'Username and password are required'
      });
    }

    if (isRateLimited('password', req)) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }

    const user = users.find(u => u.username.toLowerCase() === String(username).trim().toLowerCase());
    if (!(await checkPassword(user, password))) {
      recordAttempt('password', req);
      return res.status(401).json({
        error: 'Invalid username or password'
      });
    }

    console.log(`✅ User logged in: ${user.username}`);

    res.json({
      success: true,
      user: publicUser(user),
      sessionToken: createSession(user.id)
    });

  } catch (error) {
    console.error('❌ Login error:', error);
    res.status(500).json({
      error: 'Login failed',
      message: error.message
    });
  }
});

// Which social sign-in providers are configured (the app hides buttons for the rest)
router.get('/providers', (req, res) => {
  res.json({
    success: true,
    google: process.env.GOOGLE_CLIENT_ID ? { clientId: process.env.GOOGLE_CLIENT_ID } : null,
    apple: process.env.APPLE_CLIENT_ID
      ? { clientId: process.env.APPLE_CLIENT_ID, redirectURI: process.env.APPLE_REDIRECT_URI || null }
      : null
  });
});

// Sign in with a Google/Apple ID token.
// An unknown account gets { needsAccount: true }; the app then calls again with
// action 'create' (new user) or 'link' (attach to an existing username/password account).
router.post('/social', async (req, res) => {
  try {
    const { provider, idToken, name, action, username, password, handicapIndex } = req.body;

    const config = Object.hasOwn(socialProviders, provider) ? socialProviders[provider] : null;
    if (!config || !config.clientId()) {
      return res.status(400).json({ error: 'This sign-in method is not available' });
    }
    if (!idToken) {
      return res.status(400).json({ error: 'Missing sign-in token' });
    }

    let claims;
    try {
      ({ payload: claims } = await jwtVerify(idToken, config.jwks, {
        issuer: config.issuer,
        audience: config.clientId()
      }));
    } catch (error) {
      console.error(`❌ ${config.label} token verification failed:`, error.message);
      return res.status(401).json({ error: `${config.label} sign-in could not be verified. Please try again.` });
    }

    let user = users.find(u => u.authProviders?.[provider] === claims.sub);

    if (!user && action === 'link') {
      if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required' });
      }
      if (isRateLimited('password', req)) {
        return res.status(429).json(TOO_MANY_ATTEMPTS);
      }
      const existing = users.find(u => u.username.toLowerCase() === String(username).trim().toLowerCase());
      if (!(await checkPassword(existing, password))) {
        recordAttempt('password', req);
        return res.status(401).json({ error: 'Invalid username or password' });
      }
      if (existing.authProviders?.[provider]) {
        return res.status(409).json({ error: `That account is already linked to a different ${config.label} account` });
      }
      existing.authProviders = { ...existing.authProviders, [provider]: claims.sub };
      saveUsers();
      user = existing;
      console.log(`🔗 ${config.label} account linked to ${user.username}`);
    } else if (!user && action === 'create') {
      if (!username || !username.trim()) {
        return res.status(400).json({ error: 'Username is required' });
      }
      if (isUsernameTaken(username)) {
        return res.status(409).json({ error: 'Username already taken' });
      }
      if (isRateLimited('signup', req)) {
        return res.status(429).json(TOO_MANY_ATTEMPTS);
      }
      recordAttempt('signup', req);
      user = {
        id: generateUserId(),
        username: username.trim(),
        handicapIndex: parseFloat(handicapIndex) || null,
        authProviders: { [provider]: claims.sub },
        createdAt: new Date().toISOString(),
        tournaments: []
      };
      users.push(user);
      saveUsers();
      console.log(`✅ User registered via ${config.label}: ${user.username}`);
    } else if (!user) {
      // Apple only sends the user's name to the app on first sign-in, so it comes in the body
      return res.json({
        success: false,
        needsAccount: true,
        suggestedUsername: suggestUsername(claims.name || name || (claims.email || '').split('@')[0])
      });
    }

    console.log(`✅ User logged in via ${config.label}: ${user.username}`);

    res.json({
      success: true,
      user: publicUser(user),
      sessionToken: createSession(user.id)
    });

  } catch (error) {
    console.error('❌ Social login error:', error);
    res.status(500).json({
      error: 'Sign-in failed',
      message: error.message
    });
  }
});

// Get current user info
router.get('/me', (req, res) => {
  try {
    const session = getSession(tokenFrom(req));

    if (!session) {
      return res.status(401).json({
        error: 'Invalid or expired session'
      });
    }

    const user = users.find(u => u.id === session.userId);

    if (!user) {
      return res.status(404).json({
        error: 'User not found'
      });
    }

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        handicapIndex: user.handicapIndex,
        linkedProviders: Object.keys(user.authProviders || {})
      }
    });

  } catch (error) {
    console.error('❌ Get user error:', error);
    res.status(500).json({
      error: 'Failed to get user info',
      message: error.message
    });
  }
});

// Logout user
router.post('/logout', (req, res) => {
  try {
    const sessionToken = tokenFrom(req);

    if (sessionToken && sessions[hashToken(sessionToken)]) {
      delete sessions[hashToken(sessionToken)];
      saveSessions();
      console.log('✅ User logged out');
    }

    res.json({
      success: true,
      message: 'Logged out successfully'
    });

  } catch (error) {
    console.error('❌ Logout error:', error);
    res.status(500).json({
      error: 'Logout failed',
      message: error.message
    });
  }
});

// Middleware to authenticate requests
const authenticateUser = (req, res, next) => {
  const sessionToken = tokenFrom(req);
  const session = getSession(sessionToken);

  if (!session) {
    return res.status(401).json({
      error: 'Authentication required'
    });
  }

  const user = users.find(u => u.id === session.userId);

  if (!user) {
    return res.status(404).json({
      error: 'User not found'
    });
  }

  req.user = user;
  req.sessionToken = sessionToken;
  next();
};

// Change your display name and/or handicap index. The index becomes your course handicap on courses
// you haven't got one for yet. Renaming also updates your name in every tournament.
router.put('/me', authenticateUser, async (req, res) => {
  try {
    const { username, handicapIndex } = req.body;
    const user = req.user;

    let newName = user.username;
    if (username !== undefined) {
      newName = String(username).replace(/\s+/g, ' ').trim();
      if (newName.length < 2 || newName.length > 24) {
        return res.status(400).json({ error: 'Your name must be 2 to 24 characters' });
      }
      if (users.some(u => u.id !== user.id && u.username.toLowerCase() === newName.toLowerCase())) {
        return res.status(409).json({ error: 'That name is already taken' });
      }
    }

    let newIndex = user.handicapIndex ?? null;
    if (handicapIndex !== undefined) {
      if (handicapIndex === null || handicapIndex === '') {
        newIndex = null;
      } else {
        const value = Number(handicapIndex);
        if (!Number.isFinite(value) || value < -10 || value > 54) {
          return res.status(400).json({ error: 'Handicap index must be between -10 and 54' });
        }
        newIndex = Math.round(value * 10) / 10;
      }
    }

    user.username = newName;
    user.handicapIndex = newIndex;
    // Required here rather than at the top because tournaments.js requires this file
    const savedTournaments = await require('./tournaments').updateUserInTournaments(user);
    if (!(await saveUsers()) || !savedTournaments) {
      return res.status(500).json({ error: 'Failed to save your profile' });
    }

    console.log(`✅ Profile updated: ${user.username} (index ${user.handicapIndex ?? 'not set'})`);
    res.json({ success: true, user: publicUser(user) });
  } catch (error) {
    console.error('❌ Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile', message: error.message });
  }
});

// For someone who signed in with Google/Apple and created a new account instead of linking their
// old one: moves this sign-in, and everything the new account has in tournaments, onto their old
// username/password account, deletes the new account and switches the session over.
router.post('/link-existing', authenticateUser, async (req, res) => {
  try {
    const { username, password } = req.body;
    const current = req.user;

    const providers = Object.keys(current.authProviders || {});
    if (providers.length === 0) {
      return res.status(400).json({ error: 'Sign in with Google or Apple first, then link your old account' });
    }
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }
    if (isRateLimited('password', req)) {
      return res.status(429).json(TOO_MANY_ATTEMPTS);
    }
    const target = users.find(u => u.username.toLowerCase() === String(username).trim().toLowerCase());
    if (!(await checkPassword(target, password))) {
      recordAttempt('password', req);
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    if (target.id === current.id) {
      return res.status(400).json({ error: 'You are already signed in to that account' });
    }
    const clash = providers.find(provider => target.authProviders?.[provider]);
    if (clash) {
      return res.status(409).json({ error: `That account is already linked to a different ${socialProviders[clash].label} account` });
    }

    // Required here rather than at the top because tournaments.js requires this file
    const tournamentRoutes = require('./tournaments');
    const conflict = tournamentRoutes.findScoreConflict(current.id, target.id);
    if (conflict) {
      return res.status(409).json({
        error: `Both accounts have scores for the same course in ${conflict.name}, so they can't be merged automatically`
      });
    }

    tournamentRoutes.transferTournaments(current, target);
    target.authProviders = { ...target.authProviders, ...current.authProviders };
    users.splice(users.indexOf(current), 1);
    for (const key of Object.keys(sessions)) {
      if (sessions[key].userId === current.id) delete sessions[key];
    }
    saveUsers();
    const sessionToken = createSession(target.id);

    console.log(`🔗 ${providers.join(', ')} sign-in and tournaments moved from ${current.username} to ${target.username}; ${current.username} removed`);

    res.json({
      success: true,
      user: publicUser(target),
      sessionToken
    });

  } catch (error) {
    console.error('❌ Link existing account error:', error);
    res.status(500).json({
      error: 'Failed to link account',
      message: error.message
    });
  }
});

// Export for use in other routes
router.authenticateUser = authenticateUser;
router.users = users;
router.sessions = sessions;
router.saveUsers = saveUsers;
router.initUsers = initUsers;

module.exports = router;
