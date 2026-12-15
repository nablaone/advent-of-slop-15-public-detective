// Zimno-gorąco ("cold-hot"): find a lost thing in a messy child's room.
// The public, a row of family members at the bottom, shouts how warm you are.
import './style.css';

type Target = { emoji: string; pl: string; en: string };
type Clutter = { el: HTMLSpanElement; x: number; y: number; size: number };
type Level = { max: number; pl: string; en: string; color: string };

const TARGETS: Target[] = [
  { emoji: '🔑', pl: 'klucze mamy', en: "Mum's keys" },
  { emoji: '🐹', pl: 'chomika Pana Pączka', en: 'Mr Donut the hamster' },
  { emoji: '💍', pl: 'pierścionek babci', en: "Grandma's ring" },
  { emoji: '📱', pl: 'telefon taty', en: "Dad's phone" },
  { emoji: '🍪', pl: 'ostatnie ciastko', en: 'the last cookie' },
  { emoji: '🐢', pl: 'żółwia Franka', en: 'Frank the turtle' },
  { emoji: '🪙', pl: 'złotą monetę', en: 'the gold coin' },
  { emoji: '🎧', pl: 'słuchawki siostry', en: "sister's headphones" },
  { emoji: '🦷', pl: 'mleczny ząb', en: 'the milk tooth (for the tooth fairy)' },
  { emoji: '🔋', pl: 'baterię do pilota', en: 'the remote battery' },
];

const CLUTTER =
  '🧸 🧦 👕 👖 🧩 🎲 🪀 🪁 ⚽ 🏀 🧃 📚 📕 📗 📘 ✏️ 🖍️ 🎨 🚗 🚂 🚀 🦕 🦖 🐻 🧱 🎈 🥤 🍌 🍎 🧢 👟 🩳 🎒 🪃 🎮 🕹️ 🎺 🥁 🛼 🪆 🤖 👾 📦 🧺 🩴 🎁 🍕 🧁 🪥 🦄 🐙 🦆 🪅 🧤 🧣 👗 🩱 🏈 🎾 🛹 🪇 🚒 🚜 ✂️ 📏 🖌️ 🎀 🪐 🌂 🧽 🛝 🎹 🪕 🧻 🍬 🍭 🥨'.split(' ');

// Distance as a share of the room's shorter side.
const LEVELS: Level[] = [
  { max: 0.045, pl: 'PARZY!', en: 'burning!', color: '#ff1f1f' },
  { max: 0.09, pl: 'Gorąco!', en: 'hot', color: '#ff5a1f' },
  { max: 0.16, pl: 'Ciepło', en: 'warm', color: '#ff9a1f' },
  { max: 0.25, pl: 'Letnio', en: 'lukewarm', color: '#e8c33a' },
  { max: 0.37, pl: 'Chłodno', en: 'cool', color: '#7ec7e0' },
  { max: 0.55, pl: 'Zimno', en: 'cold', color: '#3e8ee8' },
  { max: Infinity, pl: 'Lodowato!', en: 'freezing!', color: '#2a4fd6' },
];

const PUBLIC = ['👵', '👴', '👩', '👨', '👧', '🐶', '🐈'];
const SEARCHES = 12;
const SEARCH_RADIUS = 60;
const FIND_RADIUS = 42;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)]!;

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

app.innerHTML = `
  <div class="room" id="room">
    <div class="wall"><div class="window"></div><div class="poster">🦖</div><div class="shelf"></div></div>
    <div class="floor"></div>
    <div class="rug"></div>
    <div class="bed">🛏️</div>
    <div class="hud">
      <div class="task" id="task"></div>
      <div class="meta"><span id="left"></span> · <span id="score"></span></div>
      <div class="thermo"><div class="mercury" id="mercury"></div></div>
      <div class="word" id="word">Move around…</div>
      <div class="help" id="help"></div>
    </div>
    <div class="banner hidden" id="banner"><div id="bannerText"></div><button id="next">Next lost thing ▶</button></div>
  </div>
  <div class="public" id="public"></div>
`;

const room = document.querySelector<HTMLDivElement>('#room')!;
const publicRow = document.querySelector<HTMLDivElement>('#public')!;
const $ = (id: string) => document.querySelector<HTMLElement>('#' + id)!;

const members = PUBLIC.map((face) => {
  const m = document.createElement('div');
  m.className = 'member';
  m.innerHTML = `<div class="bubble"></div><div class="face">${face}</div>`;
  publicRow.append(m);
  return m;
});

let clutter: Clutter[] = [];
let targetEl: HTMLSpanElement | null = null;
let target: Target = TARGETS[0]!;
let tx = 0;
let ty = 0;
let left = SEARCHES;
let playing = false;
let lastLevel = -1;
let found = Number(localStorage.getItem('zg-found') ?? 0);
let rounds = Number(localStorage.getItem('zg-rounds') ?? 0);

// --- sound -----------------------------------------------------------------
let audio: AudioContext | null = null;
function beep(freq: number, dur = 0.08, type: OscillatorType = 'sine', vol = 0.05, delay = 0) {
  audio ??= new AudioContext();
  const t = audio.currentTime + delay;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.destination);
  o.start(t);
  o.stop(t + dur);
}

// --- the public ------------------------------------------------------------
function shout(text: string, count: number) {
  const chosen = [...members].sort(() => Math.random() - 0.5).slice(0, count);
  for (const m of chosen) {
    const b = m.querySelector<HTMLElement>('.bubble')!;
    b.innerHTML = text;
    m.classList.remove('talk');
    void m.offsetWidth;
    m.classList.add('talk');
  }
}

// --- room ------------------------------------------------------------------
function floorBox() {
  const r = room.getBoundingClientRect();
  return { w: r.width, h: r.height, top: r.height * 0.34 };
}

function addItem(emoji: string, x: number, y: number, size: number, z: number) {
  const el = document.createElement('span');
  el.className = 'item';
  el.textContent = emoji;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.fontSize = `${size}px`;
  el.style.zIndex = String(z);
  el.style.setProperty('--rot', `${rand(-70, 70)}deg`);
  room.append(el);
  return el;
}

function newRound() {
  for (const c of clutter) c.el.remove();
  targetEl?.remove();
  clutter = [];
  $('banner').classList.add('hidden');

  const { w, h, top } = floorBox();
  target = pick(TARGETS);
  tx = rand(50, w - 50);
  ty = rand(top + 60, h - 40);
  targetEl = addItem(target.emoji, tx, ty, 26, 5);
  targetEl.classList.add('target');

  const pool = CLUTTER.filter((e) => e !== target.emoji);
  const n = Math.round((w * (h - top)) / 1500);
  for (let i = 0; i < n; i++) {
    const x = rand(0, w);
    const y = rand(top + 10, h);
    const size = rand(26, 58);
    const el = addItem(pick(pool), x, y, size, Math.floor(rand(1, 40)));
    clutter.push({ el, x, y, size });
  }
  // Pile some mess right on top of the lost thing.
  for (let i = 0; i < 7; i++) {
    const x = tx + rand(-18, 18);
    const y = ty + rand(-18, 18);
    const size = rand(34, 56);
    const el = addItem(pick(pool), x, y, size, Math.floor(rand(10, 40)));
    clutter.push({ el, x, y, size });
  }

  left = SEARCHES;
  lastLevel = -1;
  playing = true;
  $('task').innerHTML = `Find <b>${target.pl}</b> <span class="en">(${target.en})</span>`;
  $('help').textContent = matchMedia('(pointer: coarse)').matches
    ? 'Drag to feel the temperature. Tap to dig.'
    : 'Move the mouse to feel the temperature. Click to dig.';
  setWord(null);
  updateMeta();
  shout('Gdzie to jest?!<small>Where is it?!</small>', 3);
}

function updateMeta() {
  $('left').textContent = `${left} digs left`;
  $('score').textContent = `found ${found} of ${rounds}`;
}

function levelAt(x: number, y: number) {
  const { w, h } = floorBox();
  const r = Math.hypot(x - tx, y - ty) / Math.min(w, h);
  return LEVELS.findIndex((l) => r < l.max);
}

function setWord(i: number | null) {
  const word = $('word');
  const mercury = $('mercury');
  if (i === null) {
    word.textContent = 'Move around…';
    word.style.color = '#555';
    mercury.style.height = '0%';
    return;
  }
  const l = LEVELS[i]!;
  word.innerHTML = `${l.pl} <span class="en">${l.en}</span>`;
  word.style.color = l.color;
  mercury.style.height = `${((LEVELS.length - i) / LEVELS.length) * 100}%`;
  mercury.style.background = l.color;
  room.style.setProperty('--heat', String((LEVELS.length - 1 - i) / (LEVELS.length - 1)));
}

function feel(x: number, y: number) {
  if (!playing) return;
  const i = levelAt(x, y);
  setWord(i);
  if (i === lastLevel) return;
  const l = LEVELS[i]!;
  const trend = lastLevel === -1 ? '' : i < lastLevel ? 'Cieplej! ' : 'Zimniej! ';
  const trendEn = lastLevel === -1 ? '' : i < lastLevel ? 'warmer! ' : 'colder! ';
  shout(`${trend}${l.pl}<small>${trendEn}${l.en}</small>`, i <= 1 ? 5 : 2);
  beep(220 + (LEVELS.length - i) * 90, 0.09, 'triangle');
  lastLevel = i;
}

function dig(x: number, y: number) {
  if (!playing) return;
  left--;
  beep(120, 0.12, 'square', 0.03);

  for (const c of clutter) {
    const dx = c.x - x;
    const dy = c.y - y;
    const d = Math.hypot(dx, dy);
    if (d > SEARCH_RADIUS + c.size / 3) continue;
    const a = d < 1 ? rand(0, Math.PI * 2) : Math.atan2(dy, dx);
    const push = rand(70, 140);
    c.x += Math.cos(a) * push;
    c.y += Math.sin(a) * push;
    c.el.style.left = `${c.x}px`;
    c.el.style.top = `${c.y}px`;
    c.el.style.setProperty('--rot', `${rand(-180, 180)}deg`);
  }

  const puff = document.createElement('div');
  puff.className = 'puff';
  puff.style.left = `${x}px`;
  puff.style.top = `${y}px`;
  room.append(puff);
  setTimeout(() => puff.remove(), 600);

  if (Math.hypot(x - tx, y - ty) < FIND_RADIUS) return win();
  updateMeta();
  if (left <= 0) return lose();
  feel(x, y);
}

function endRound(won: boolean) {
  playing = false;
  rounds++;
  if (won) found++;
  localStorage.setItem('zg-found', String(found));
  localStorage.setItem('zg-rounds', String(rounds));
  updateMeta();
  targetEl!.classList.add('revealed');
  targetEl!.style.zIndex = '100';
}

function win() {
  endRound(true);
  const used = SEARCHES - left;
  $('bannerText').innerHTML = `<div class="big">${target.emoji} Znalezione!</div>Found ${target.en} in ${used} ${used === 1 ? 'dig' : 'digs'}.`;
  $('banner').classList.remove('hidden');
  shout('BRAWO! 🎉<small>bravo!</small>', members.length);
  [523, 659, 784, 1046].forEach((f, k) => beep(f, 0.18, 'triangle', 0.06, k * 0.12));
  for (let k = 0; k < 24; k++) {
    const c = document.createElement('span');
    c.className = 'confetti';
    c.textContent = pick(['🎉', '✨', '⭐', '🎊']);
    c.style.left = `${tx}px`;
    c.style.top = `${ty}px`;
    c.style.setProperty('--dx', `${rand(-260, 260)}px`);
    c.style.setProperty('--dy', `${rand(-300, 60)}px`);
    room.append(c);
    setTimeout(() => c.remove(), 1300);
  }
}

function lose() {
  endRound(false);
  $('bannerText').innerHTML = `<div class="big">Ojej…</div>No digs left. ${target.emoji} ${target.en} was right there.`;
  $('banner').classList.remove('hidden');
  setWord(null);
  shout('Ojej… 😩<small>oh no…</small>', members.length);
  [392, 330, 262].forEach((f, k) => beep(f, 0.25, 'sawtooth', 0.03, k * 0.18));
}

// --- input -----------------------------------------------------------------
function local(e: PointerEvent) {
  const r = room.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

let downAt: { x: number; y: number } | null = null;
let dragged = false;

room.addEventListener('pointermove', (e) => {
  const p = local(e);
  if (downAt && Math.hypot(p.x - downAt.x, p.y - downAt.y) > 12) dragged = true;
  feel(p.x, p.y);
});
room.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLElement).closest('.banner, .hud')) return;
  downAt = local(e);
  dragged = false;
  if (e.pointerType !== 'mouse') {
    room.setPointerCapture(e.pointerId);
    feel(downAt.x, downAt.y);
  }
});
room.addEventListener('pointerup', (e) => {
  if (!downAt) return;
  const p = local(e);
  downAt = null;
  if (!dragged) dig(p.x, p.y);
});
$('next').addEventListener('click', newRound);

newRound();
