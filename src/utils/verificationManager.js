const { generateImageChallenge, generateButtonChallenge } = require('./captcha');

const MAX_ATTEMPTS = 3;
const SESSION_TTL_MS = 2 * 60 * 1000; // time allowed per challenge
const LOCKOUT_MS = 30 * 1000;         // cooldown after failing the image challenge

/**
 * In-memory sessions. Key: userId
 * Value: { mode, challenge, attempts, expiresAt, interaction }
 * interaction: the interaction that opened the private challenge message,
 *   used to edit it when the answer is typed as a channel message
 */
const sessions = new Map();
const lockouts = new Map(); // userId -> timestamp when lockout ends

async function buildChallenge(mode) {
  return mode === 'image' ? generateImageChallenge() : generateButtonChallenge();
}

/**
 * Starts a fresh session in the given mode ('buttons' | 'image').
 */
async function startSession(userId, mode) {
  const session = {
    mode,
    challenge: await buildChallenge(mode),
    attempts: 0,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(userId, session);
  return session;
}

/**
 * Returns the active session, or undefined if none / expired.
 */
function getSession(userId) {
  const session = sessions.get(userId);
  if (!session) return undefined;
  if (Date.now() > session.expiresAt) {
    sessions.delete(userId);
    return undefined;
  }
  return session;
}

/**
 * Generates a new challenge of the same mode (does not touch attempts).
 */
async function refreshChallenge(userId) {
  const session = getSession(userId);
  if (!session) return undefined;
  session.challenge = await buildChallenge(session.mode);
  session.expiresAt = Date.now() + SESSION_TTL_MS;
  return session;
}

function checkAnswer(session, answer) {
  if (session.challenge.kind === 'image') {
    return String(answer).trim().toUpperCase() === session.challenge.answer;
  }
  return Number(answer) === session.challenge.correctIndex;
}

/**
 * Records a wrong answer.
 * @returns {Promise<{ outcome: 'retry' | 'escalated' | 'locked', session?: object, attemptsLeft?: number, lockMs?: number }>}
 *   retry     - new challenge, same mode
 *   escalated - button mode exhausted, now an image challenge
 *   locked    - image mode exhausted, user must wait
 */
async function recordFailure(userId) {
  const session = sessions.get(userId);
  if (!session) return { outcome: 'locked', lockMs: 0 };

  session.attempts += 1;

  if (session.attempts >= MAX_ATTEMPTS) {
    if (session.mode === 'buttons') {
      const next = await startSession(userId, 'image');
      next.interaction = session.interaction;
      return { outcome: 'escalated', session: next, attemptsLeft: MAX_ATTEMPTS };
    }
    sessions.delete(userId);
    lockouts.set(userId, Date.now() + LOCKOUT_MS);
    return { outcome: 'locked', lockMs: LOCKOUT_MS };
  }

  session.challenge = await buildChallenge(session.mode);
  session.expiresAt = Date.now() + SESSION_TTL_MS;
  return { outcome: 'retry', session, attemptsLeft: MAX_ATTEMPTS - session.attempts };
}

/**
 * Milliseconds left on a user's lockout (0 if none).
 */
function getLockRemaining(userId) {
  const until = lockouts.get(userId);
  if (!until) return 0;
  const left = until - Date.now();
  if (left <= 0) {
    lockouts.delete(userId);
    return 0;
  }
  return left;
}

function clearSession(userId) {
  sessions.delete(userId);
}

// Periodically drop expired entries so memory doesn't grow
setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions) if (now > s.expiresAt) sessions.delete(id);
  for (const [id, t] of lockouts) if (now > t) lockouts.delete(id);
}, 60 * 1000).unref();

module.exports = {
  MAX_ATTEMPTS,
  startSession,
  getSession,
  refreshChallenge,
  checkAnswer,
  recordFailure,
  getLockRemaining,
  clearSession,
};
