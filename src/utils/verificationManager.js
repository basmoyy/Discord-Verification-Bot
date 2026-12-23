const { generateCaptcha } = require('./captcha');

const MAX_ATTEMPTS = 4;

/**
 * In-memory store of active verification sessions.
 * Key: userId, Value: { code, attempts, messageId }
 *
 * messageId: the ID of the bot's CAPTCHA message in #verify,
 * so we can delete it on success/reset.
 */
const sessions = new Map();

/**
 * Creates (or resets) a verification session for a user.
 * @param {string} userId
 * @returns {{ code: string, display: string }}
 */
function createSession(userId) {
  const captcha = generateCaptcha(6);
  sessions.set(userId, {
    code: captcha.code,
    attempts: 0,
    messageId: null,
  });
  return captcha;
}

/**
 * Stores the CAPTCHA message ID so it can be deleted later.
 * @param {string} userId
 * @param {string} messageId
 */
function setMessageId(userId, messageId) {
  const session = sessions.get(userId);
  if (session) session.messageId = messageId;
}

/**
 * Checks a user's answer.
 * @param {string} userId
 * @param {string} answer  - what the user typed (stripped/uppercased before calling)
 * @returns {{ result: 'correct' | 'wrong' | 'reset' | 'no_session', messageId: string|null }}
 *   result:
 *     'correct'    - answer matched, session cleared
 *     'wrong'      - wrong answer, attempts remaining
 *     'reset'      - 4th wrong answer, session reset with new CAPTCHA
 *     'no_session' - user has no active session
 */
function checkAnswer(userId, answer) {
  const session = sessions.get(userId);
  if (!session) return { result: 'no_session', messageId: null, attemptsLeft: 0, newCaptcha: null };

  const { messageId } = session;

  if (answer.toUpperCase() === session.code) {
    sessions.delete(userId);
    return { result: 'correct', messageId, attemptsLeft: 0, newCaptcha: null };
  }

  session.attempts += 1;

  if (session.attempts >= MAX_ATTEMPTS) {
    // Reset — give them a fresh CAPTCHA
    const newCaptcha = generateCaptcha(6);
    sessions.set(userId, { code: newCaptcha.code, attempts: 0, messageId: null });
    return { result: 'reset', messageId, attemptsLeft: MAX_ATTEMPTS, newCaptcha };
  }

  return {
    result: 'wrong',
    messageId,
    attemptsLeft: MAX_ATTEMPTS - session.attempts,
    newCaptcha: null,
  };
}

/**
 * Returns whether a user already has an active session.
 * @param {string} userId
 * @returns {boolean}
 */
function hasSession(userId) {
  return sessions.has(userId);
}

/**
 * Removes a session entirely (e.g. user already verified).
 * @param {string} userId
 */
function clearSession(userId) {
  sessions.delete(userId);
}

module.exports = { createSession, setMessageId, checkAnswer, hasSession, clearSession };
