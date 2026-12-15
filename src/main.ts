// Zimno-gorąco ("cold-hot") in first person: walk a messy child's room in 3D and find the lost thing.
// The public, a row of family members at the bottom, shouts how warm you are.
import * as THREE from 'three';
import './style.css';

type Target = { emoji: string; pl: string; en: string };
type Level = { max: number; pl: string; en: string; color: string };
type Rect = { x0: number; x1: number; z0: number; z1: number };
type Clutter = {
  obj: THREE.Object3D;
  x: number;
  z: number;
  y0: number;
  r: number;
  from?: THREE.Vector2;
  to?: THREE.Vector2;
  t?: number;
};

const TARGETS: Target[] = [
  { emoji: '🔑', pl: 'klucze mamy', en: "Mum's keys" },
  { emoji: '🐹', pl: 'chomika Pana Pączka', en: 'Mr Donut the hamster' },
  { emoji: '💍', pl: 'pierścionek babci', en: "Grandma's ring" },
  { emoji: '📱', pl: 'telefon taty', en: "Dad's phone" },
  { emoji: '🍪', pl: 'ostatnie ciastko', en: 'the last cookie' },
  { emoji: '🐢', pl: 'żółwia Franka', en: 'Frank the turtle' },
  { emoji: '🪙', pl: 'złotą monetę', en: 'the gold coin' },
  { emoji: '🎧', pl: 'słuchawki siostry', en: "sister's headphones" },
  { emoji: '🦷', pl: 'mleczny ząb', en: 'the milk tooth' },
  { emoji: '🔋', pl: 'baterię do pilota', en: 'the remote battery' },
];

const FLAT = '👕 👖 🧦 🩳 👗 🧣 🧤 📕 📗 📘 🧩 🎨 🍕 🪁 🎀 🧻'.split(' ');
const STANDING = '🧸 🦖 🦕 🤖 🦄 🐙 🦆 🐻 🚂 🚒 🚜 🛼 👟 🎒 🥁 🧺 🪆 🎁 🏀 ⚽ 🪀 🎺'.split(' ');

// Distance from the player to the lost thing, in metres.
const LEVELS: Level[] = [
  { max: 0.7, pl: 'PARZY!', en: 'burning!', color: '#ff1f1f' },
  { max: 1.3, pl: 'Gorąco!', en: 'hot', color: '#ff5a1f' },
  { max: 2.0, pl: 'Ciepło', en: 'warm', color: '#ff9a1f' },
  { max: 2.9, pl: 'Letnio', en: 'lukewarm', color: '#e8c33a' },
  { max: 3.9, pl: 'Chłodno', en: 'cool', color: '#7ec7e0' },
  { max: 5.2, pl: 'Zimno', en: 'cold', color: '#3e8ee8' },
  { max: Infinity, pl: 'Lodowato!', en: 'freezing!', color: '#2a4fd6' },
];

const PUBLIC = ['👵', '👴', '👩', '👨', '👧', '🐶', '🐈'];
const SEARCHES = 12;
const DIG_RADIUS = 0.5;
const FIND_RADIUS = 0.4;
const REACH = 3.2;
const EYE = 1.05; // a child's eye height
const SPEED = 2.2;
const RW = 8;
const RD = 6;
const RH = 2.7;
const HX = RW / 2;
const HZ = RD / 2;
const START = new THREE.Vector2(0, 2.2);

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)]!;
const touch = matchMedia('(pointer: coarse)').matches;

// --- DOM -------------------------------------------------------------------
const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

app.innerHTML = `
  <div class="room" id="room">
    <div class="crosshair"></div>
    <div class="hud">
      <div class="task" id="task"></div>
      <div class="meta"><span id="left"></span> · <span id="score"></span></div>
      <div class="thermo"><div class="mercury" id="mercury"></div></div>
      <div class="word" id="word"></div>
      <div class="help">${touch ? 'Stick: walk. Drag: look. DIG: dig at the cross.' : 'WASD: walk. Mouse: look. Click: dig. Esc: pause.'}</div>
    </div>
    <div class="overlay" id="start">
      <div class="card">
        <div class="big">Zimno-gorąco</div>
        <p>Something is lost in this messy room. Walk around. The family shouts how warm you are.</p>
        <p class="keys">${touch ? 'Left stick: walk · drag: look · DIG button: dig' : 'WASD or arrows: walk · mouse: look · click or Space: dig'}</p>
        <button id="go">Play ▶</button>
      </div>
    </div>
    <div class="overlay hidden" id="banner">
      <div class="card"><div id="bannerText"></div><button id="next">Next lost thing ▶</button></div>
    </div>
    <div class="touch ${touch ? '' : 'hidden'}">
      <div class="stick" id="stick"><div class="knob" id="knob"></div></div>
      <button class="digbtn" id="digbtn">DIG</button>
    </div>
  </div>
  <div class="public" id="public"></div>
`;

const room = document.querySelector<HTMLDivElement>('#room')!;
const $ = (id: string) => document.querySelector<HTMLElement>('#' + id)!;
const members = PUBLIC.map((face) => {
  const m = document.createElement('div');
  m.className = 'member';
  m.innerHTML = `<div class="bubble"></div><div class="face">${face}</div>`;
  $('public').append(m);
  return m;
});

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
let lastShout = 0;
function shout(text: string, count: number) {
  lastShout = performance.now();
  const chosen = [...members].sort(() => Math.random() - 0.5).slice(0, count);
  for (const m of chosen) {
    m.querySelector<HTMLElement>('.bubble')!.innerHTML = text;
    m.classList.remove('talk');
    void m.offsetWidth;
    m.classList.add('talk');
  }
}

// --- three.js setup --------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
room.prepend(renderer.domElement);
const canvas = renderer.domElement;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1a2e);
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 30);
camera.rotation.order = 'YXZ';

function resize() {
  const r = room.getBoundingClientRect();
  renderer.setSize(r.width, r.height);
  camera.aspect = r.width / r.height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(room);
resize();

function canvasTex(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const emojiCache = new Map<string, THREE.CanvasTexture>();
function emojiTex(e: string) {
  let t = emojiCache.get(e);
  if (!t) {
    t = canvasTex(128, (c, s) => {
      c.font = `${s * 0.8}px ${EMOJI_FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(e, s / 2, s / 2 + s * 0.06);
    });
    emojiCache.set(e, t);
  }
  return t;
}

// --- the room --------------------------------------------------------------
const floorTex = canvasTex(512, (c, s) => {
  const rows = 8;
  const h = s / rows;
  for (let r = 0; r < rows; r++) {
    let x = r % 2 ? -s / 4 : 0;
    while (x < s) {
      const w = s / 2;
      c.fillStyle = `hsl(28 48% ${rand(46, 56)}%)`;
      c.fillRect(x, r * h, w, h);
      c.strokeStyle = '#5c3a1e';
      c.lineWidth = 2;
      c.strokeRect(x, r * h, w, h);
      c.strokeStyle = '#0000001a';
      for (let g = 0; g < 4; g++) {
        const y = r * h + rand(6, h - 6);
        c.beginPath();
        c.moveTo(x + 4, y);
        c.bezierCurveTo(x + w / 3, y + rand(-4, 4), x + (2 * w) / 3, y + rand(-4, 4), x + w - 4, y);
        c.stroke();
      }
      x += w;
    }
  }
});
floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
floorTex.repeat.set(RW / 2, RD / 2);

function wallTex(width: number) {
  const t = canvasTex(256, (c, s) => {
    c.fillStyle = '#9fd3ee';
    c.fillRect(0, 0, s, s);
    c.fillStyle = '#ffffff88';
    c.beginPath();
    c.arc(s / 4, s / 4, 10, 0, Math.PI * 2);
    c.fill();
    c.font = `40px ${EMOJI_FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('⭐', (3 * s) / 4, (3 * s) / 4);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(width * 1.5, RH * 1.5);
  return t;
}

const mat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

const floor = new THREE.Mesh(new THREE.PlaneGeometry(RW, RD), mat(0xffffff, { map: floorTex }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

function wall(w: number, x: number, z: number, rotY: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, RH), mat(0xffffff, { map: wallTex(w) }));
  m.position.set(x, RH / 2, z);
  m.rotation.y = rotY;
  m.receiveShadow = true;
  scene.add(m);
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.02), mat(0xffffff));
  base.position.set(x, 0.05, z);
  base.rotation.y = rotY;
  scene.add(base);
}
wall(RW, 0, -HZ, 0);
wall(RW, 0, HZ, Math.PI);
wall(RD, -HX, 0, Math.PI / 2);
wall(RD, HX, 0, -Math.PI / 2);
const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(RW, RD), mat(0xfdfaf2));
ceiling.rotation.x = Math.PI / 2;
ceiling.position.y = RH;
scene.add(ceiling);

scene.add(new THREE.HemisphereLight(0xfff1dd, 0x7a5a3a, 1.6));
const sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
sun.position.set(1.5, 6, 2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 12 });
sun.shadow.bias = -0.0005;
scene.add(sun);
const lamp = new THREE.PointLight(0xffd9a0, 6, 0, 1.5);
lamp.position.set(0, 2.3, 0);
scene.add(lamp);
const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), mat(0xfff3c4, { emissive: 0xffe9a0 }));
bulb.position.set(0, RH - 0.15, 0);
scene.add(bulb);

const colliders: Rect[] = [];
const blockers: THREE.Object3D[] = [];
function box(w: number, h: number, d: number, x: number, y: number, z: number, color: number) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  blockers.push(m);
  return m;
}
function sprite(e: string, size: number, x: number, y: number, z: number) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTex(e) }));
  s.scale.set(size, size, 1);
  s.position.set(x, y, z);
  scene.add(s);
  return s;
}

const WOOD = 0x9a6a3c;
// Bed in the back right corner.
box(1.0, 0.35, 2.1, 3.45, 0.175, -1.95, WOOD);
box(0.94, 0.2, 2.0, 3.45, 0.45, -1.95, 0x6fa8dc);
box(0.98, 0.07, 1.3, 3.45, 0.58, -1.6, 0xe85d75);
box(0.6, 0.12, 0.35, 3.45, 0.62, -2.7, 0xffffff);
box(1.0, 0.95, 0.08, 3.45, 0.475, -2.96, WOOD);
sprite('🧸', 0.35, 3.3, 0.82, -2.55);
colliders.push({ x0: 2.95, x1: 4, z0: -3, z1: -0.9 });
// Wardrobe in the back left corner.
box(1.2, 2.0, 0.6, -3.35, 1.0, -2.65, 0xc98d5a);
box(0.02, 1.85, 0.01, -3.35, 1.0, -2.345, 0x7a4f2a);
sprite('🦄', 0.3, -3.5, 2.15, -2.65);
colliders.push({ x0: -4, x1: -2.75, z0: -3, z1: -2.35 });
// Desk.
box(1.2, 0.05, 0.6, -1.4, 0.7, -2.68, 0xf0e2c8);
for (const [dx, dz] of [[-0.55, -0.25], [0.55, -0.25], [-0.55, 0.25], [0.55, 0.25]] as const)
  box(0.05, 0.7, 0.05, -1.4 + dx, 0.35, -2.68 + dz, 0xf0e2c8);
sprite('📚', 0.3, -1.75, 0.88, -2.8);
sprite('🖍️', 0.22, -1.2, 0.84, -2.6);
sprite('🪴', 0.3, -0.95, 0.88, -2.85);
colliders.push({ x0: -2.0, x1: -0.8, z0: -3, z1: -2.38 });
// Window with a winter night.
const sky = canvasTex(256, (c, s) => {
  const g = c.createLinearGradient(0, 0, 0, s);
  g.addColorStop(0, '#0d1b4a');
  g.addColorStop(1, '#3d5aa8');
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
  c.fillStyle = '#fff';
  for (let i = 0; i < 60; i++) c.fillRect(rand(0, s), rand(0, s), 2, 2);
  c.font = `48px ${EMOJI_FONT}`;
  c.fillText('🌙', s * 0.62, s * 0.32);
  c.fillStyle = '#eef4ff';
  c.fillRect(0, s * 0.85, s, s * 0.15);
});
const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.0), new THREE.MeshBasicMaterial({ map: sky }));
glass.position.set(1.0, 1.55, -HZ + 0.01);
scene.add(glass);
box(1.42, 0.07, 0.06, 1.0, 2.08, -HZ + 0.03, 0xffffff);
box(1.42, 0.07, 0.12, 1.0, 1.02, -HZ + 0.06, 0xffffff);
box(0.07, 1.0, 0.06, 0.32, 1.55, -HZ + 0.03, 0xffffff);
box(0.07, 1.0, 0.06, 1.68, 1.55, -HZ + 0.03, 0xffffff);
box(0.04, 1.0, 0.04, 1.0, 1.55, -HZ + 0.03, 0xffffff);
// Toy chest.
box(0.9, 0.5, 0.5, -3.5, 0.25, 2.65, 0xd94a4a);
box(0.94, 0.06, 0.54, -3.5, 0.53, 2.65, 0xf7c948);
sprite('🤖', 0.3, -3.6, 0.7, 2.65);
colliders.push({ x0: -4, x1: -3.0, z0: 2.35, z1: 3 });
// Bookshelf.
box(0.35, 1.4, 1.0, 3.82, 0.7, 1.6, WOOD);
for (const [i, e] of ['📚', '🏆', '🎲', '🚀'].entries())
  sprite(e, 0.25, 3.55, 0.45 + (i % 2) * 0.5, 1.35 + Math.floor(i / 2) * 0.5);
colliders.push({ x0: 3.6, x1: 4, z0: 1.05, z1: 2.15 });
// Poster.
const posterTex = canvasTex(256, (c, s) => {
  c.fillStyle = '#fff3c4';
  c.fillRect(0, 0, s, s);
  c.font = `${s * 0.7}px ${EMOJI_FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('🦖', s / 2, s / 2 + 10);
});
const poster = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), mat(0xffffff, { map: posterTex }));
poster.position.set(-HX + 0.01, 1.6, 0.2);
poster.rotation.set(0, Math.PI / 2, -0.08);
scene.add(poster);
// Rug.
const rugTex = canvasTex(256, (c, s) => {
  const colors = ['#e85d75', '#f7c948', '#5bc0be'];
  for (let r = s / 2, i = 0; r > 0; r -= 12, i++) {
    c.fillStyle = colors[i % 3]!;
    c.beginPath();
    c.arc(s / 2, s / 2, r, 0, Math.PI * 2);
    c.fill();
  }
});
const rug = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48), mat(0xffffff, { map: rugTex }));
rug.rotation.x = -Math.PI / 2;
rug.position.set(0, 0.003, 0.2);
rug.receiveShadow = true;
scene.add(rug);

function blocked(x: number, z: number, margin: number) {
  if (Math.abs(x) > HX - margin || Math.abs(z) > HZ - margin) return true;
  return colliders.some((c) => x > c.x0 - margin && x < c.x1 + margin && z > c.z0 - margin && z < c.z1 + margin);
}
function freeSpot(margin: number) {
  for (;;) {
    const x = rand(-HX, HX);
    const z = rand(-HZ, HZ);
    if (!blocked(x, z, margin)) return new THREE.Vector2(x, z);
  }
}

// --- clutter ---------------------------------------------------------------
let clutter: Clutter[] = [];
let flatCount = 0;
const bright = () => new THREE.Color().setHSL(Math.random(), 0.75, 0.55).getHex();

function flatEmoji(e: string, size: number, x: number, z: number) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ map: emojiTex(e), transparent: true, alphaTest: 0.3, roughness: 0.9 }),
  );
  m.rotation.set(-Math.PI / 2, 0, rand(0, Math.PI * 2));
  m.position.set(x, 0.006 + (flatCount++ % 40) * 0.0012, z);
  m.receiveShadow = true;
  return m;
}

function makeToy(x: number, z: number): { obj: THREE.Object3D; r: number } {
  const kind = Math.random();
  if (kind < 0.3) {
    const s = rand(0.3, 0.45);
    return { obj: flatEmoji(pick(FLAT), s, x, z), r: s / 2 };
  }
  if (kind < 0.5) {
    const s = rand(0.22, 0.36);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTex(pick(STANDING)) }));
    sp.scale.set(s, s, 1);
    sp.position.set(x, s * 0.45, z);
    return { obj: sp, r: s / 2 };
  }
  let m: THREE.Object3D;
  let r: number;
  if (kind < 0.68) {
    const s = rand(0.1, 0.18);
    m = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), mat(bright()));
    m.position.y = s / 2;
    r = s * 0.7;
  } else if (kind < 0.8) {
    const s = rand(0.06, 0.13);
    m = new THREE.Mesh(new THREE.SphereGeometry(s, 20, 14), mat(bright(), { roughness: 0.4 }));
    m.position.y = s;
    r = s;
  } else if (kind < 0.9) {
    m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.035, 0.28), mat(bright()));
    m.position.y = 0.018;
    r = 0.17;
  } else {
    const car = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.12), mat(bright()));
    body.position.y = 0.07;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.1), mat(0xdff3ff));
    cabin.position.set(-0.02, 0.13, 0);
    car.add(body, cabin);
    for (const [wx, wz] of [[-0.08, -0.06], [0.08, -0.06], [-0.08, 0.06], [0.08, 0.06]] as const) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 12), mat(0x222222));
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, 0.035, wz);
      car.add(w);
    }
    m = car;
    r = 0.14;
  }
  m.position.x = x;
  m.position.z = z;
  m.rotation.y = rand(0, Math.PI * 2);
  m.traverse((o) => (o.castShadow = o.receiveShadow = true));
  return { obj: m, r };
}

function addClutter(x: number, z: number, toy = makeToy(x, z)) {
  scene.add(toy.obj);
  clutter.push({ obj: toy.obj, x, z, y0: toy.obj.position.y, r: toy.r });
}

// --- game state ------------------------------------------------------------
let target = TARGETS[0]!;
let targetMesh: THREE.Mesh | null = null;
const tpos = new THREE.Vector2();
let left = SEARCHES;
let playing = false;
let started = false;
let lastLevel = -1;
let endT = -1;
let found = Number(localStorage.getItem('zg-found') ?? 0);
let rounds = Number(localStorage.getItem('zg-rounds') ?? 0);
const player = START.clone();
let yaw = 0;
let pitch = -0.15;
let walkT = 0;

function newRound() {
  for (const c of clutter) scene.remove(c.obj);
  if (targetMesh) scene.remove(targetMesh);
  clutter = [];
  flatCount = 0;
  $('banner').classList.add('hidden');

  target = pick(TARGETS);
  let p: THREE.Vector2;
  do p = freeSpot(0.3);
  while (p.distanceTo(START) < 3);
  tpos.copy(p);
  targetMesh = flatEmoji(target.emoji, 0.2, p.x, p.y);
  targetMesh.position.y = 0.004;
  scene.add(targetMesh);

  for (let i = 0; i < 80; i++) {
    const q = freeSpot(0.1);
    addClutter(q.x, q.y);
  }
  // A heap of clothes right on top of the lost thing.
  for (let i = 0; i < 3; i++) {
    const x = p.x + rand(-0.05, 0.05);
    const z = p.y + rand(-0.05, 0.05);
    addClutter(x, z, { obj: flatEmoji(pick(FLAT), rand(0.42, 0.5), x, z), r: 0.22 });
  }

  player.copy(START);
  yaw = 0;
  pitch = -0.15;
  left = SEARCHES;
  lastLevel = -1;
  endT = -1;
  playing = true;
  $('task').innerHTML = `Find <b>${target.pl}</b> <span class="en">(${target.en})</span>`;
  setWord(null);
  updateMeta();
}

function updateMeta() {
  $('left').textContent = `${left} digs left`;
  $('score').textContent = `found ${found} of ${rounds}`;
}

function setWord(i: number | null) {
  const word = $('word');
  const mercury = $('mercury');
  if (i === null) {
    word.textContent = 'Walk around…';
    word.style.color = '#555';
    mercury.style.height = '0%';
    room.style.setProperty('--heat', '0');
    return;
  }
  const l = LEVELS[i]!;
  word.innerHTML = `${l.pl} <span class="en">${l.en}</span>`;
  word.style.color = l.color;
  mercury.style.height = `${((LEVELS.length - i) / LEVELS.length) * 100}%`;
  mercury.style.background = l.color;
  room.style.setProperty('--heat', String((LEVELS.length - 1 - i) / (LEVELS.length - 1)));
}

function feel() {
  if (!playing || !started) return;
  const i = LEVELS.findIndex((l) => player.distanceTo(tpos) < l.max);
  if (i === lastLevel) return;
  setWord(i);
  if (performance.now() - lastShout > 350) {
    const l = LEVELS[i]!;
    const warmer = lastLevel !== -1 && i < lastLevel;
    const trend = lastLevel === -1 ? ['', ''] : warmer ? ['Cieplej! ', 'warmer! '] : ['Zimniej! ', 'colder! '];
    shout(`${trend[0]}${l.pl}<small>${trend[1]}${l.en}</small>`, i <= 1 ? 5 : 2);
    beep(220 + (LEVELS.length - i) * 90, 0.09, 'triangle');
  }
  lastLevel = i;
}

// --- digging ---------------------------------------------------------------
const raycaster = new THREE.Raycaster();
const rings: { m: THREE.Mesh; t: number }[] = [];
const confetti: { s: THREE.Sprite; v: THREE.Vector3; t: number }[] = [];

function dig() {
  if (!playing || !started) return;
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const objs: THREE.Object3D[] = [floor, rug, ...blockers, ...clutter.map((c) => c.obj)];
  if (targetMesh) objs.push(targetMesh);
  const hit = raycaster.intersectObjects(objs, true)[0];
  if (!hit || hit.distance > REACH) {
    shout('Za daleko!<small>too far, look at the floor</small>', 2);
    return;
  }
  if (blockers.includes(hit.object)) {
    shout('Tam nie!<small>not in there, the floor!</small>', 2);
    return;
  }
  const p = new THREE.Vector2(hit.point.x, hit.point.z);
  left--;
  beep(120, 0.12, 'square', 0.03);

  for (const c of clutter) {
    const d = Math.hypot(c.x - p.x, c.z - p.y);
    if (d > DIG_RADIUS + c.r) continue;
    const a = d < 0.01 ? rand(0, Math.PI * 2) : Math.atan2(c.z - p.y, c.x - p.x);
    const push = rand(0.55, 0.95);
    const nx = THREE.MathUtils.clamp(c.x + Math.cos(a) * push, -HX + 0.15, HX - 0.15);
    const nz = THREE.MathUtils.clamp(c.z + Math.sin(a) * push, -HZ + 0.15, HZ - 0.15);
    c.from = new THREE.Vector2(c.obj.position.x, c.obj.position.z);
    c.to = new THREE.Vector2(nx, nz);
    c.t = 0;
    c.x = nx;
    c.z = nz;
  }

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.15, 0.2, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(p.x, 0.06, p.y);
  scene.add(ring);
  rings.push({ m: ring, t: 0 });

  if (p.distanceTo(tpos) < FIND_RADIUS) return endRound(true);
  updateMeta();
  if (left <= 0) endRound(false);
}

function endRound(won: boolean) {
  playing = false;
  rounds++;
  if (won) found++;
  localStorage.setItem('zg-found', String(found));
  localStorage.setItem('zg-rounds', String(rounds));
  updateMeta();
  endT = 0;
  if (document.pointerLockElement) document.exitPointerLock();
  const used = SEARCHES - left;
  if (won) {
    $('bannerText').innerHTML = `<div class="big">${target.emoji} Znalezione!</div>Found ${target.en} in ${used} ${used === 1 ? 'dig' : 'digs'}.`;
    shout('BRAWO! 🎉<small>bravo!</small>', members.length);
    [523, 659, 784, 1046].forEach((f, k) => beep(f, 0.18, 'triangle', 0.06, k * 0.12));
    for (let k = 0; k < 30; k++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTex(pick(['🎉', '✨', '⭐', '🎊'])) }));
      s.scale.setScalar(0.15);
      s.position.set(tpos.x, 0.3, tpos.y);
      scene.add(s);
      confetti.push({ s, v: new THREE.Vector3(rand(-1.5, 1.5), rand(2, 4), rand(-1.5, 1.5)), t: 0 });
    }
  } else {
    $('bannerText').innerHTML = `<div class="big">Ojej…</div>No digs left. ${target.emoji} ${target.en} was there, look!`;
    setWord(null);
    shout('Ojej… 😩<small>oh no…</small>', members.length);
    [392, 330, 262].forEach((f, k) => beep(f, 0.25, 'sawtooth', 0.03, k * 0.18));
  }
  setTimeout(() => $('banner').classList.remove('hidden'), won ? 900 : 1500);
}

// --- input -----------------------------------------------------------------
const keys = new Set<string>();
const stick = new THREE.Vector2();

function lockPointer() {
  if (!touch) void canvas.requestPointerLock?.()?.catch?.(() => {});
}

function play() {
  started = true;
  $('start').classList.add('hidden');
  lockPointer();
}

$('go').addEventListener('click', () => {
  beep(440, 0.05);
  play();
  shout('Gdzie to jest?!<small>Where is it?!</small>', 3);
});
$('next').addEventListener('click', () => {
  newRound();
  play();
  shout('Gdzie to jest?!<small>Where is it?!</small>', 3);
});
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement === canvas || !playing || !started) return;
  started = false;
  keys.clear();
  $('start').querySelector('.big')!.textContent = 'Pauza';
  $('go').textContent = 'Back to the mess ▶';
  $('start').classList.remove('hidden');
});
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  yaw -= e.movementX * 0.0022;
  pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.0022, -1.45, 1.2);
});
canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || !started) return;
  if (document.pointerLockElement === canvas) dig();
  else lockPointer();
});
addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'KeyE') {
    e.preventDefault();
    if (!e.repeat) dig();
  }
  if (e.code === 'Enter' && !$('banner').classList.contains('hidden')) $('next').click();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// Touch: a stick on the left to walk, drag anywhere else to look.
const stickEl = $('stick');
let stickId: number | null = null;
function moveStick(e: PointerEvent) {
  const r = stickEl.getBoundingClientRect();
  const v = new THREE.Vector2(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
  const max = r.width / 2;
  if (v.length() > max) v.setLength(max);
  $('knob').style.transform = `translate(${v.x}px, ${v.y}px)`;
  stick.copy(v.divideScalar(max));
}
stickEl.addEventListener('pointerdown', (e) => {
  stickId = e.pointerId;
  stickEl.setPointerCapture(e.pointerId);
  moveStick(e);
});
stickEl.addEventListener('pointermove', (e) => {
  if (e.pointerId === stickId) moveStick(e);
});
const endStick = (e: PointerEvent) => {
  if (e.pointerId !== stickId) return;
  stickId = null;
  stick.set(0, 0);
  $('knob').style.transform = '';
};
stickEl.addEventListener('pointerup', endStick);
stickEl.addEventListener('pointercancel', endStick);
let lookId: number | null = null;
const lookLast = new THREE.Vector2();
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  lookId = e.pointerId;
  lookLast.set(e.clientX, e.clientY);
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== lookId) return;
  yaw -= (e.clientX - lookLast.x) * 0.006;
  pitch = THREE.MathUtils.clamp(pitch - (e.clientY - lookLast.y) * 0.006, -1.45, 1.2);
  lookLast.set(e.clientX, e.clientY);
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId === lookId) lookId = null;
});
$('digbtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  dig();
});

// --- loop ------------------------------------------------------------------
function move(dt: number) {
  let f = 0;
  let s = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) s += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) s -= 1;
  f -= stick.y;
  s += stick.x;
  const len = Math.hypot(f, s);
  if (len < 0.05 || !started) return false;
  if (len > 1) {
    f /= len;
    s /= len;
  }
  const dx = (-Math.sin(yaw) * f + Math.cos(yaw) * s) * SPEED * dt;
  const dz = (-Math.cos(yaw) * f - Math.sin(yaw) * s) * SPEED * dt;
  // Slide along walls and furniture: try each axis on its own.
  if (!blocked(player.x + dx, player.y, 0.25)) player.x += dx;
  if (!blocked(player.x, player.y + dz, 0.25)) player.y += dz;
  return true;
}

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const moving = move(dt);
  if (moving) walkT += dt;
  camera.position.set(player.x, EYE + (moving ? Math.sin(walkT * 10) * 0.025 : 0), player.y);
  camera.rotation.set(pitch, yaw, 0);
  feel();

  for (const c of clutter) {
    if (c.t === undefined || !c.from || !c.to) continue;
    c.t = Math.min(1, c.t + dt * 2.5);
    const k = 1 - (1 - c.t) ** 2;
    c.obj.position.x = THREE.MathUtils.lerp(c.from.x, c.to.x, k);
    c.obj.position.z = THREE.MathUtils.lerp(c.from.y, c.to.y, k);
    c.obj.position.y = c.y0 + Math.sin(Math.PI * c.t) * 0.35;
    if (!(c.obj instanceof THREE.Sprite)) c.obj.rotation.y += dt * 8 * (1 - c.t);
    if (c.t >= 1) c.t = undefined;
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]!;
    r.t += dt * 2;
    r.m.scale.setScalar(1 + r.t * 3);
    (r.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - r.t);
    if (r.t >= 1) {
      scene.remove(r.m);
      rings.splice(i, 1);
    }
  }
  for (let i = confetti.length - 1; i >= 0; i--) {
    const c = confetti[i]!;
    c.t += dt;
    c.v.y -= 6 * dt;
    c.s.position.addScaledVector(c.v, dt);
    if (c.t > 1.6) {
      scene.remove(c.s);
      confetti.splice(i, 1);
    }
  }
  if (endT >= 0 && targetMesh) {
    endT = Math.min(1, endT + dt * 1.2);
    targetMesh.position.y = 0.004 + endT * 0.7;
    targetMesh.rotation.order = 'YXZ';
    targetMesh.rotation.set((-Math.PI / 2) * (1 - endT), yaw, 0);
    targetMesh.scale.setScalar(1 + endT * 1.8);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

newRound();
frame();

if (import.meta.env.DEV) {
  // Test hook for the dev server only: stand next to a spot and look at it.
  Object.assign(window, {
    __zg: {
      target: () => ({ x: tpos.x, z: tpos.y }),
      lookAt(x: number, z: number, dist: number) {
        const dir = new THREE.Vector2(player.x - x, player.y - z).normalize();
        player.set(x + dir.x * dist, z + dir.y * dist);
        yaw = Math.atan2(-(x - player.x), -(z - player.y));
        pitch = -Math.atan(EYE / dist);
      },
    },
  });
}
