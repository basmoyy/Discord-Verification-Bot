const { createCanvas } = require('@napi-rs/canvas');

// 20 unambiguous characters: they double as the on-screen keypad (4 rows x 5 buttons)
const CHARS = '23456789ACEFHKMNPRTW';
const CODE_LENGTH = 6;

const rand = (min, max) => Math.random() * (max - min) + min;
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Image CAPTCHA ────────────────────────────────────────────────────────────

/**
 * Renders a distorted code onto a PNG.
 * @returns {Promise<{ kind: 'image', answer: string, image: Buffer }>}
 */
async function generateImageChallenge() {
  let answer = '';
  for (let i = 0; i < CODE_LENGTH; i++) answer += pick(CHARS);

  const width = 420;
  const height = 140;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#2b2d42');
  bg.addColorStop(1, '#3a3f66');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Background noise dots
  for (let i = 0; i < 350; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rand(0.05, 0.25)})`;
    ctx.beginPath();
    ctx.arc(rand(0, width), rand(0, height), rand(0.5, 2), 0, Math.PI * 2);
    ctx.fill();
  }

  // Characters: random rotation, size, offset and colour
  const colors = ['#ffd166', '#06d6a0', '#ef476f', '#8ecae6', '#f4a261', '#e9c46a'];
  const slot = width / (CODE_LENGTH + 1);
  for (let i = 0; i < CODE_LENGTH; i++) {
    ctx.save();
    ctx.translate(slot * (i + 1) + rand(-6, 6), height / 2 + rand(-12, 12));
    ctx.rotate(rand(-0.45, 0.45));
    ctx.font = `bold ${randInt(52, 66)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = pick(colors);
    ctx.fillText(answer[i], 0, 0);
    ctx.restore();
  }

  // Wavy strike-through lines drawn over the text
  for (let i = 0; i < 3; i++) {
    ctx.strokeStyle = `rgba(${randInt(150, 255)},${randInt(150, 255)},${randInt(150, 255)},0.75)`;
    ctx.lineWidth = rand(1.5, 3);
    ctx.beginPath();
    const startY = rand(20, height - 20);
    ctx.moveTo(0, startY);
    ctx.bezierCurveTo(
      width * 0.3, startY + rand(-50, 50),
      width * 0.6, startY + rand(-50, 50),
      width, rand(20, height - 20),
    );
    ctx.stroke();
  }

  const image = await canvas.encode('png');
  return { kind: 'image', answer, image };
}

// ── Button CAPTCHA ───────────────────────────────────────────────────────────

const EMOJIS = [
  { emoji: '🍎', name: 'apple' },
  { emoji: '🍌', name: 'banana' },
  { emoji: '🐶', name: 'dog' },
  { emoji: '🐱', name: 'cat' },
  { emoji: '🚗', name: 'car' },
  { emoji: '⭐', name: 'star' },
  { emoji: '🌙', name: 'moon' },
  { emoji: '🔥', name: 'fire' },
  { emoji: '🍕', name: 'pizza' },
  { emoji: '🎈', name: 'balloon' },
  { emoji: '🐟', name: 'fish' },
  { emoji: '🌲', name: 'tree' },
];

function emojiChallenge() {
  const options = shuffle(EMOJIS).slice(0, 5);
  const correctIndex = randInt(0, options.length - 1);
  return {
    kind: 'buttons',
    prompt: `Click the **${options[correctIndex].name}**.`,
    options: options.map(o => ({ emoji: o.emoji })),
    correctIndex,
  };
}

function mathChallenge() {
  const a = randInt(2, 12);
  const b = randInt(2, 12);
  const sum = a + b;
  const wrong = new Set();
  while (wrong.size < 4) {
    const candidate = sum + pick([-3, -2, -1, 1, 2, 3, 4, -4]);
    if (candidate !== sum && candidate > 0) wrong.add(candidate);
  }
  const values = shuffle([sum, ...wrong]);
  return {
    kind: 'buttons',
    prompt: `What is **${a} + ${b}**?`,
    options: values.map(v => ({ label: String(v) })),
    correctIndex: values.indexOf(sum),
  };
}

/**
 * Quick one-click challenge (emoji pick or simple sum).
 * @returns {{ kind: 'buttons', prompt: string, options: Array, correctIndex: number }}
 */
function generateButtonChallenge() {
  return Math.random() < 0.5 ? emojiChallenge() : mathChallenge();
}

module.exports = { generateImageChallenge, generateButtonChallenge, CODE_LENGTH, CHARS };
