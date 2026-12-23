// Maps normal chars to Unicode lookalikes so copy-paste won't match the plain answer
const LOOKALIKES = {
  A: 'Α', // Greek Alpha
  B: 'Β', // Greek Beta
  C: 'С', // Cyrillic
  E: 'Ε', // Greek Epsilon
  H: 'Η', // Greek Eta
  I: 'Ι', // Greek Iota
  K: 'Κ', // Greek Kappa
  M: 'Μ', // Greek Mu
  N: 'Ν', // Greek Nu
  O: 'О', // Cyrillic O
  P: 'Р', // Cyrillic
  S: 'Ѕ', // Cyrillic Dze
  T: 'Τ', // Greek Tau
  X: 'Χ', // Greek Chi
  Y: 'Υ', // Greek Upsilon
  Z: 'Ζ', // Greek Zeta
  0: '𝟘', // Math double-struck
  1: '𝟙',
  2: '𝟚',
  3: '𝟛',
  4: '𝟜',
  5: '𝟝',
  6: '𝟞',
  7: '𝟟',
  8: '𝟠',
  9: '𝟡',
};

const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I/O/0/1 to avoid ambiguity

/**
 * Generates a random CAPTCHA code.
 * @param {number} length
 * @returns {{ code: string, display: string }}
 *   code    - the plain answer the user must type
 *   display - the obfuscated string shown in Discord
 */
function generateCaptcha(length = 6) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CHARS[Math.floor(Math.random() * CHARS.length)];
  }

  // Obfuscate: replace each char with its lookalike (if available),
  // then insert a zero-width space between every character
  const display = code
    .split('')
    .map(c => LOOKALIKES[c] ?? c)
    .join('\u200B'); // zero-width space — breaks clipboard paste

  return { code, display };
}

module.exports = { generateCaptcha };
