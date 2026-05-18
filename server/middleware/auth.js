import jwt from 'jsonwebtoken';
import { userDb, appConfigDb } from '../modules/database/index.js';
import { IS_PLATFORM } from '../constants/config.js';

// Use env var if set, otherwise auto-generate a unique secret per installation
const JWT_SECRET = process.env.JWT_SECRET || appConfigDb.getOrCreateJwtSecret();

// Optional API key middleware
const validateApiKey = (req, res, next) => {
  // Skip API key validation if not configured
  if (!process.env.API_KEY) {
    return next();
  }
  
  const apiKey = req.headers['x-api-key'];
  if (apiKey !== process.env.API_KEY) {
    return res.status(401).json({ error: 'Invalid API key' });
  }
  next();
};

// Resolve the single local user without requiring a token. Used by both the
// IS_PLATFORM hosted mode and the local "auth disabled" path below.
const resolveLocalUser = (req, res) => {
  try {
    const user = userDb.getFirstUser();
    if (!user) {
      res.status(500).json({ error: 'Local mode: No user found in database' });
      return null;
    }
    return user;
  } catch (error) {
    console.error('Local mode user lookup error:', error);
    res.status(500).json({ error: 'Local mode: Failed to fetch user' });
    return null;
  }
};

// Authentication middleware.
//
// Login / registration are disabled for the local single-user install. Every
// request (with or without a token) is resolved to the first user in the
// database. The `IS_PLATFORM` branch is kept intact so the hosted build
// behaves exactly as before.
const authenticateToken = async (req, res, next) => {
  if (IS_PLATFORM) {
    const user = resolveLocalUser(req, res);
    if (!user) return; // response already sent
    req.user = user;
    return next();
  }

  const user = resolveLocalUser(req, res);
  if (!user) return;
  req.user = user;
  return next();
};

// Generate JWT token
const generateToken = (user) => {
  return jwt.sign(
    {
      userId: user.id,
      username: user.username
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
};

// WebSocket authentication. Mirrors `authenticateToken`: register / login
// disabled in the OSS single-user install, so every connection resolves to
// the first user regardless of the supplied token.
const authenticateWebSocket = (_token) => {
  try {
    const user = userDb.getFirstUser();
    if (!user) return null;
    return { id: user.id, userId: user.id, username: user.username };
  } catch (error) {
    console.error('Local mode WebSocket error:', error);
    return null;
  }
};

export {
  validateApiKey,
  authenticateToken,
  generateToken,
  authenticateWebSocket,
  JWT_SECRET
};
