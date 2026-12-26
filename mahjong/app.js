import { Game, LEVELS, DIRS } from './core.js';
import { FACES, faceSVG } from './tiles.js';

const $ = (id) => document.getElementById(id);
const face = (kind) => `<span class="face">${faceSVG(kind)}</span>`;
const DIR_TEXT = { up: '上', down: '下', left: '左', right: '右' };
const SAVE = 'mahjong-slide-v1';

/* ---------- 記住設定與進度（存在這支手機裡） ---------- */
let opts = { level: 'normal', font: 'normal', sound: 'on', seenHelp: false, winDay: '', wins: 0 };
let game;

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE)) || {};
    opts = { ...opts, ...d.opts };
    if (!LEVELS[opts.level]) opts.level = 'normal';
    if (d.game) game = Game.restore(d.game);
  } catch {
    game = null;
  }
}
function save() {
  try {
    localStorage.setItem(SAVE, JSON.stringify({ opts, game }));
  } catch { /* 無痕模式等情況存不了，照常可玩 */ }
}

/* ---------- 聲音 ---------- */
let audio;
function tone(freqs, gap = 0.09) {
  if (opts.sound !== 'on') return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume();
    freqs.forEach((f, i) => {
      const t = audio.currentTime + i * gap;
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'triangle';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + 0.3);
    });
  } catch { /* 沒聲音也能玩 */ }
}

/* ---------- 畫面 ---------- */
const table = $('table');
const boardEl = $('board');
let els = new Map();
let W = 60;
let H = 75;

function layout() {
  const w = table.clientWidth - 12;
  const h = table.clientHeight - 12;
  W = Math.floor(Math.min(w / game.cols, h / game.rows / 1.1, 96));
  // 高度有剩就讓牌接近真實比例
  H = Math.floor(Math.min(W * 1.28, h / game.rows));
  boardEl.style.setProperty('--w', W + 'px');
  boardEl.style.setProperty('--h', H + 'px');
  boardEl.style.left = (table.clientWidth - W * game.cols) / 2 + 'px';
  boardEl.style.top = (table.clientHeight - H * game.rows) / 2 + 'px';
  // 排版時直接就位，不播放滑動動畫
  boardEl.classList.add('still');
  for (const t of game.tiles) place(t);
  void boardEl.offsetWidth;
  boardEl.classList.remove('still');
}

function place(t, dx = 0, dy = 0) {
  const el = els.get(t.id);
  if (el) el.style.transform = `translate(${t.c * W + dx}px, ${t.r * H + dy}px)`;
}

function render() {
  boardEl.textContent = '';
  els = new Map();
  for (const t of game.left) {
    const el = document.createElement('div');
    el.className = 'tile';
    el.dataset.id = t.id;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', FACES[t.kind].name);
    el.innerHTML = face(t.kind);
    boardEl.append(el);
    els.set(t.id, el);
  }
  layout();
  status();
}

function status() {
  $('left').textContent = game.left.length;
  $('btn-undo').disabled = !game.history.length;
}

const say = (text) => ($('msg').textContent = text);

/* ---------- 提示 ---------- */
let hintTimers = [];
function clearHint() {
  hintTimers.forEach(clearTimeout);
  hintTimers = [];
  if (!boardEl.querySelector('.hint')) return;
  boardEl.querySelectorAll('.hint').forEach((e) => e.classList.remove('hint'));
  for (const t of game.left) place(t);
}

function showHint() {
  endDrag();
  clearHint();
  const h = game.hint();
  if (!h) return;
  els.get(h.tile.id).classList.add('hint');
  els.get(h.partner.id).classList.add('hint');
  const name = FACES[h.tile.kind].name;
  if (!h.dir) {
    say(`點一下「${name}」就能消掉`);
    return;
  }
  say(`把「${name}」往${DIR_TEXT[h.dir]}滑`);
  // 示範兩次：滑過去、再回來
  const { group } = game.push(h.tile, h.dir);
  const [dr, dc] = DIRS[h.dir];
  const go = (n) => group.forEach((t) => place(t, dc * n * W, dr * n * H));
  [[400, h.n], [1300, 0], [2000, h.n], [2900, 0]].forEach(([ms, n]) => hintTimers.push(setTimeout(go, ms, n)));
}

/* ---------- 消牌 ---------- */
function clearPair(tile, partner, dir, n) {
  game.remove(tile, partner, dir, n);
  for (const t of game.left) place(t);
  for (const t of [tile, partner]) {
    place(t);
    const el = els.get(t.id);
    els.delete(t.id);
    el.classList.remove('match', 'held');
    el.classList.add('bye');
    setTimeout(() => el.remove(), 450);
  }
  tone([660, 880]);
  say('');
  status();
  if (!game.left.length) return win();
  if (!game.hint()) {
    game.reshuffle();
    const current = game;
    setTimeout(() => {
      if (game !== current) return;
      endDrag();
      render();
      say('沒有牌可以消了，已經幫您重新洗牌');
    }, 460);
  }
  save();
}

function win() {
  const today = new Date().toDateString();
  opts.wins = opts.winDay === today ? opts.wins + 1 : 1;
  opts.winDay = today;
  $('wins').textContent = opts.wins;
  game = new Game(opts.level);
  save();
  tone([523, 659, 784, 1047], 0.14);
  setTimeout(open, 500, 'win');
}

function newGame() {
  endDrag();
  clearHint();
  game = new Game(opts.level);
  render();
  say('');
  save();
}

/* ---------- 手指操作 ---------- */
let drag = null;

function endDrag() {
  if (!drag) return;
  for (const t of drag.moved) {
    els.get(t.id)?.classList.remove('drag');
    place(t);
  }
  els.get(drag.tile.id)?.classList.remove('held', 'drag');
  boardEl.querySelectorAll('.match').forEach((e) => e.classList.remove('match'));
  drag = null;
}

function aim(e) {
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  // 先決定橫向或直向；滑超過 1/5 張牌才算滑動，手抖不會誤觸
  if (!drag.axis) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < Math.max(10, W * 0.2)) return;
    drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
  }
  const horizontal = drag.axis === 'x';
  const v = horizontal ? dx : dy;
  const size = horizontal ? W : H;
  const dir = horizontal ? (v < 0 ? 'left' : 'right') : v < 0 ? 'up' : 'down';
  const { group, max } = game.push(drag.tile, dir);
  const cells = Math.min(Math.abs(v) / size, max);

  for (const t of drag.moved) if (!group.includes(t)) place(t);
  drag.moved = group;
  const off = Math.sign(v) * (max ? cells * size : Math.min(Math.abs(v), size * 0.08));
  for (const t of group) {
    els.get(t.id).classList.add('drag');
    place(t, horizontal ? off : 0, horizontal ? 0 : off);
  }

  drag.dir = dir;
  drag.best = game.bestSlide(drag.tile, dir, cells);
  const mark = drag.best && els.get(drag.best.partner.id);
  boardEl.querySelectorAll('.match').forEach((el) => el !== mark && el.classList.remove('match'));
  mark?.classList.add('match');
}

table.addEventListener('pointerdown', (e) => {
  if (drag) return; // 只認第一根手指
  const el = e.target.closest('.tile');
  if (!el || !els.has(+el.dataset.id)) return;
  clearHint();
  const tile = game.tiles[+el.dataset.id];
  drag = { tile, pointer: e.pointerId, x: e.clientX, y: e.clientY, axis: null, moved: [], best: null, dir: null };
  el.classList.add('held');
  try { table.setPointerCapture(e.pointerId); } catch { /* 部分舊機型不支援 */ }
});

table.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.pointer) aim(e);
});

table.addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  aim(e);
  const { tile, axis, best, dir } = drag;
  endDrag();
  if (axis) {
    if (best) clearPair(tile, best.partner, dir, best.n);
    else say('這樣還對不上，牌已放回原位');
    return;
  }
  const partner = game.tapMatch(tile);
  if (partner) return clearPair(tile, partner, null, 0);
  const el = els.get(tile.id);
  el.classList.add('no');
  setTimeout(() => el.classList.remove('no'), 320);
  say('這張要滑動才能對上，或按「提示」');
});

table.addEventListener('pointercancel', (e) => {
  if (drag && e.pointerId === drag.pointer) endDrag();
});
// 避免 Safari 捲動、左緣返回與雙指縮放打斷遊戲
table.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('contextmenu', (e) => e.preventDefault());

/* ---------- 對話框與按鈕 ---------- */
const sheets = [...document.querySelectorAll('.sheet')];
function open(id) {
  endDrag();
  clearHint();
  sheets.forEach((s) => (s.hidden = s.id !== id));
  $(id).querySelector('button.main').focus({ preventScroll: true });
}
function close() {
  const wasWin = !$('win').hidden;
  sheets.forEach((s) => (s.hidden = true));
  if (!opts.seenHelp) {
    opts.seenHelp = true;
    say('先按「提示」看看也可以');
    save();
  }
  if (wasWin) render();
}
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
document.addEventListener('keydown', (e) => e.key === 'Escape' && close());

function segment(id, key, items, after) {
  const box = $(id);
  box.innerHTML = items.map(([v, label]) => `<button data-v="${v}">${label}</button>`).join('');
  const paint = () => box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === opts[key]));
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.dataset.v === opts[key]) return;
    opts[key] = b.dataset.v;
    paint();
    after();
    save();
  });
  paint();
}

const applyFont = () => {
  document.documentElement.dataset.font = opts.font;
};

$('btn-hint').addEventListener('click', showHint);
$('btn-undo').addEventListener('click', () => {
  endDrag();
  clearHint();
  if (!game.undo()) return;
  render();
  say('已回到上一步');
  save();
});
$('btn-new').addEventListener('click', () => (game.history.length ? open('confirm') : newGame()));
$('btn-new-yes').addEventListener('click', () => {
  close();
  newGame();
});
$('btn-again').addEventListener('click', close);
$('btn-settings').addEventListener('click', () => open('settings'));
$('btn-help').addEventListener('click', () => open('help'));

/* ---------- 開始 ---------- */
load();
applyFont();
if (!game || !game.left.length) game = new Game(opts.level);
segment('set-level', 'level', Object.entries(LEVELS).map(([k, v]) => [k, v.name]), newGame);
segment('set-font', 'font', [['normal', '一般'], ['large', '大']], applyFont);
segment('set-sound', 'sound', [['on', '開'], ['off', '關']], () => tone([660]));
$('demo-tap').innerHTML = face(0) + face(0);
$('demo-slide').innerHTML = face(2) + '<i></i>' + face(2);
$('demo-win').innerHTML = face(0) + face(1) + face(6);
render();
new ResizeObserver(() => {
  endDrag();
  clearHint();
  layout();
}).observe(table);
if (!opts.seenHelp) open('help');

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  try {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch { /* 不支援離線時照常可玩 */ }
}
