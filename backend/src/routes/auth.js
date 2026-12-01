const express = require('express');
const crypto = require('crypto');
const { createRemoteJWKSet, jwtVerify } = require('jose');
const persistence = require('../services/persistence');

const router = express.Router();

// Initialised empty; populated async by initUsers() at server startup
let users = [];
// No prototype, so a token like "constructor" can never match an inherited property
let sessions = Object.create(null);

const saveUsers = () => persistence.save('users', users);

const initUsers = async () => {
  const loaded = await persistence.load('users', []);
  // Modify in-place so external references (authRouter.users in tournaments.js) stay valid
  users.length = 0;
  users.push(...loaded);
  initializeTestUsers();
  console.log(`👤 ${users.length} users loaded`);
};

// Initialize with test users for demo purposes (local dev only: they have a known password)
const initializeTestUsers = () => {
  if (users.length === 0 && !persistence.usesDatabase) {
    users.push({
      id: 'test-user-1',
      username: 'TestPlayer1',
      password: 'password123',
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
router.post('/register', (req, res) => {
  try {
    const { username, password, handicapIndex } = req.body;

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

    const userId = generateUserId();
    const newUser = {
      id: userId,
      username: username.trim(),
      password: password,
      handicapIndex: parseFloat(handicapIndex) || null,
      createdAt: new Date().toISOString(),
      tournaments: []
    };

    users.push(newUser);
    saveUsers();

    const sessionToken = generateSessionToken();
    sessions[sessionToken] = {
      userId: userId,
      createdAt: new Date().toISOString()
    };

    console.log(`✅ User registered: ${username}`);

    res.json({
      success: true,
      user: {
        id: userId,
        username: newUser.username,
        handicapIndex: newUser.handicapIndex
      },
      sessionToken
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
router.post('/login', (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        error: 'Username and password are required'
      });
    }

    const user = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());
    if (!user || user.password !== password) {
      return res.status(401).json({
        error: 'Invalid username or password'
      });
    }

    const sessionToken = generateSessionToken();
    sessions[sessionToken] = {
      userId: user.id,
      createdAt: new Date().toISOString()
    };

    console.log(`✅ User logged in: ${user.username}`);

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        handicapIndex: user.handicapIndex
      },
      sessionToken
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
      const existing = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());
      if (!existing || existing.password !== password) {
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

    const sessionToken = generateSessionToken();
    sessions[sessionToken] = {
      userId: user.id,
      createdAt: new Date().toISOString()
    };

    console.log(`✅ User logged in via ${config.label}: ${user.username}`);

    res.json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        handicapIndex: user.handicapIndex
      },
      sessionToken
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
    const sessionToken = req.headers.authorization?.replace('Bearer ', '');

    if (!sessionToken || !sessions[sessionToken]) {
      return res.status(401).json({
        error: 'Invalid or expired session'
      });
    }

    const session = sessions[sessionToken];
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
    const sessionToken = req.headers.authorization?.replace('Bearer ', '');

    if (sessionToken && sessions[sessionToken]) {
      delete sessions[sessionToken];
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
  const sessionToken = req.headers.authorization?.replace('Bearer ', '');

  if (!sessionToken || !sessions[sessionToken]) {
    return res.status(401).json({
      error: 'Authentication required'
    });
  }

  const session = sessions[sessionToken];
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

// For someone who signed in with Google/Apple and created a new account instead of linking their
// old one: moves this sign-in, and everything the new account has in tournaments, onto their old
// username/password account, deletes the new account and switches the session over.
router.post('/link-existing', authenticateUser, (req, res) => {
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
    const target = users.find(u => u.username.toLowerCase() === username.trim().toLowerCase());
    if (!target || target.password !== password) {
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
    for (const token of Object.keys(sessions)) {
      if (sessions[token].userId === current.id) delete sessions[token];
    }
    saveUsers();

    const sessionToken = generateSessionToken();
    sessions[sessionToken] = {
      userId: target.id,
      createdAt: new Date().toISOString()
    };

    console.log(`🔗 ${providers.join(', ')} sign-in and tournaments moved from ${current.username} to ${target.username}; ${current.username} removed`);

    res.json({
      success: true,
      user: {
        id: target.id,
        username: target.username,
        handicapIndex: target.handicapIndex
      },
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
