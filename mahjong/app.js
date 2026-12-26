import { Game, LEVELS, DIRS, currentLevel } from './core.js';
import { FACES, faceSVG } from './tiles.js';
import { Stats, compare, adjust, LADDER } from './stats.js';

const $ = (id) => document.getElementById(id);
const face = (kind) => `<span class="face">${faceSVG(kind)}</span>`;
const DIR_TEXT = { up: '上', down: '下', left: '左', right: '右' };
const SAVE = 'mahjong-slide-v1';

/* ---------- 記住設定與進度（存在這支手機裡） ---------- */
let opts = { level: 'auto', font: 'normal', sound: 'on', seenHelp: false, winDay: '', wins: 0, auto: { level: 'medium', streak: 0 } };
const playLevel = () => (opts.level === 'auto' ? opts.auto.level : opts.level);
let game;
let stats;
let records = []; // 最近 60 局的成績，只存在這支手機

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE)) || {};
    opts = { ...opts, ...d.opts };
    if (d.opts && !d.opts.auto) {
      // 舊版設定：從原本的難度開始自動調整
      opts.auto = { level: currentLevel(opts.level), streak: 0 };
      opts.level = 'auto';
    }
    if (!LADDER.includes(opts.auto?.level)) opts.auto = { level: 'medium', streak: 0 };
    if (opts.level !== 'auto') opts.level = currentLevel(opts.level);
    if (Array.isArray(d.records)) records = d.records;
    if (d.game) {
      game = Game.restore(d.game);
      // 舊版存檔沒有計時資料，已經消過牌的那一局就不評分
      stats = new Stats(d.stats, !d.stats && game.left.length < game.tiles.length);
    }
  } catch {
    game = null;
  }
}
function save() {
  try {
    localStorage.setItem(SAVE, JSON.stringify({ opts, game, stats, records }));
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
const sheets = [...document.querySelectorAll('.sheet')];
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
  stats.hint();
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
function clearPair(tile, partner, steps, grabbed) {
  const combo = stats.clear(grabbed, steps.reduce((n, s) => n + s.n, 0));
  game.remove(tile, partner, steps);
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
  say(combo > 1 ? `連消 ${combo} 次！` : '');
  status();
  if (!game.left.length) return win();
  if (!game.hint()) {
    game.reshuffle();
    const current = game;
    setTimeout(() => {
      if (game !== current) return;
      endDrag();
      render();
      stats.restart();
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
  stats.run(false);
  showResult();
  $('r-next').textContent = autoAdjust(true);
  game = new Game(playLevel());
  stats = new Stats();
  save();
  tone([523, 659, 784, 1047], 0.14);
  setTimeout(open, 500, 'win');
}

function newGame() {
  endDrag();
  clearHint();
  game = new Game(playLevel());
  stats = new Stats();
  syncClock();
  render();
  say('');
  save();
}

/* ---------- 計時與成績 ---------- */
// 只有真的看著牌桌時才計時
function syncClock() {
  stats.run(!document.hidden && sheets.every((s) => s.hidden));
}
document.addEventListener('visibilitychange', () => {
  syncClock();
  if (document.hidden) save();
});

const clockText = (secs) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;

function showResult() {
  const level = currentLevel(game.levelKey);
  const partial = stats.partial;
  const r = { day: Date.now(), level, ...stats.result(level) };
  const diff = compare(r, records);
  $('r-reaction').textContent = r.reaction ?? '－';
  $('r-agility').textContent = r.agility ?? '－';
  $('r-combo').textContent = `最高連消 ${r.combo} 次`;
  $('r-time').textContent = partial ? '' : `用時 ${clockText(r.secs)}`;
  $('r-note').textContent =
    r.reaction === null
      ? partial ? '這一局是中途才開始記錄，下一局就會有分數。' : '這一局多半靠提示，所以沒有算分數。'
      : diff === null ? '' : diff >= 5 ? '比您最近幾局更靈活！' : diff <= -5 ? '比最近幾局慢一點，慢慢玩也很好。' : '和您最近幾局差不多。';
  if (!partial) records = [...records, r].slice(-60);
}

// 只看在自動難度下、從頭開始記錄的局；回傳要告訴玩家的話
function autoAdjust(done) {
  if (opts.level !== 'auto' || stats.partial || game.levelKey !== opts.auto.level) return '';
  const old = opts.auto.level;
  opts.auto = adjust(opts.auto, { ...stats.pace(), pairs: game.tiles.length / 2, done });
  const now = opts.auto.level;
  if (now === old) return '';
  const harder = LADDER.indexOf(now) > LADDER.indexOf(old);
  return `下一局換成「${LEVELS[now].name}」，${harder ? '多一點挑戰。' : '輕鬆一點。'}`;
}

function paintAuto() {
  $('auto-now').textContent = opts.level === 'auto' ? `依通關時間調整，現在是「${LEVELS[opts.auto.level].name}」` : '固定難度，不會自動調整';
}

function showRecords() {
  const rows = records.slice(-7).reverse().map((r) => {
    const d = new Date(r.day);
    return [`${d.getMonth() + 1}/${d.getDate()}`, LEVELS[r.level]?.name ?? '', r.reaction ?? '－', r.agility ?? '－', r.combo, clockText(r.secs)];
  });
  const body = $('rec-body');
  body.textContent = '';
  for (const row of rows) {
    const tr = body.insertRow();
    for (const v of row) tr.insertCell().textContent = v;
  }
  $('rec-table').hidden = !rows.length;
  $('rec-empty').hidden = rows.length > 0;
  open('records');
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

const dirOf = (axis, v) => (axis === 'x' ? (v < 0 ? 'left' : 'right') : v < 0 ? 'up' : 'down');
const TURN = 0.6; // 側向滑超過這麼多格才算轉彎，稍微滑歪不會誤判

function aim(e) {
  const d = { x: (e.clientX - drag.x) / W, y: (e.clientY - drag.y) / H };
  // 滑超過 1/5 張牌才算滑動，手抖不會誤觸
  if (!drag.axis) {
    if (Math.max(Math.abs(d.x * W), Math.abs(d.y * H)) < Math.max(10, W * 0.2)) return;
    drag.axis = Math.abs(d.x * W) >= Math.abs(d.y * H) ? 'x' : 'y';
  }
  let side = drag.axis === 'x' ? 'y' : 'x';
  // 一開始滑錯方向，直接改滑另一邊就好
  if (Math.abs(d[drag.axis]) < 0.5 && Math.abs(d[side]) >= TURN) [drag.axis, side] = [side, drag.axis];

  const { tile } = drag;
  const main = { dir: dirOf(drag.axis, d[drag.axis]), n: Math.abs(d[drag.axis]) };
  const turn = { dir: dirOf(side, d[side]), n: Math.abs(d[side]) };
  const single = () => {
    const b = game.bestSlide(tile, main.dir, Math.min(main.n, game.push(tile, main.dir).max));
    return b && { partner: b.partner, steps: b.n ? [{ dir: main.dir, n: b.n }] : [] };
  };
  const bend = (slack) =>
    game.bestTurn(tile, main.dir, main.n, turn.dir, turn.n, slack) || game.bestTurn(tile, turn.dir, turn.n, main.dir, main.n, slack);

  let legs = [main];
  if (turn.n < TURN) {
    drag.best = single();
  } else {
    drag.best = bend(0) || (turn.n < 1 && single()) || bend(1);
    if (!drag.best || drag.best.steps.length === 2) {
      legs = [main, turn];
      // 先走哪一段：照對得上的那條路；都對不上就走推得動的
      const first = drag.best ? drag.best.steps[0].dir : game.push(tile, main.dir).max ? main.dir : turn.dir;
      if (first !== main.dir) legs.reverse();
    }
  }
  showDrag(legs);

  const mark = drag.best && els.get(drag.best.partner.id);
  boardEl.querySelectorAll('.match').forEach((el) => el !== mark && el.classList.remove('match'));
  mark?.classList.add('match');
}

// 牌跟著手指走：轉彎前那一段先對齊格子，最後一段平滑移動
function showDrag(legs) {
  const { tile } = drag;
  const offs = new Map();
  const steps = [];
  legs.forEach((leg, i) => {
    const last = i === legs.length - 1;
    const { group, max } = game.after(tile, steps, () => game.push(tile, leg.dir));
    const n = Math.min(last ? leg.n : Math.round(leg.n), max || (last ? 0.08 : 0));
    const [dr, dc] = DIRS[leg.dir];
    for (const t of group) {
      const o = offs.get(t) || [0, 0];
      offs.set(t, [o[0] + dc * n * W, o[1] + dr * n * H]);
    }
    if (!last) steps.push({ dir: leg.dir, n });
  });
  for (const t of drag.moved) if (!offs.has(t)) place(t);
  drag.moved = [...offs.keys()];
  for (const [t, [x, y]] of offs) {
    els.get(t.id).classList.add('drag');
    place(t, x, y);
  }
}

table.addEventListener('pointerdown', (e) => {
  if (drag) return; // 只認第一根手指
  const el = e.target.closest('.tile');
  if (!el || !els.has(+el.dataset.id)) return;
  clearHint();
  const tile = game.tiles[+el.dataset.id];
  drag = { tile, pointer: e.pointerId, x: e.clientX, y: e.clientY, axis: null, moved: [], best: null, grabbed: stats.time() };
  el.classList.add('held');
  try { table.setPointerCapture(e.pointerId); } catch { /* 部分舊機型不支援 */ }
});

table.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.pointer) aim(e);
});

table.addEventListener('pointerup', (e) => {
  if (!drag || e.pointerId !== drag.pointer) return;
  aim(e);
  const { tile, axis, best, grabbed } = drag;
  endDrag();
  if (axis) {
    if (best) clearPair(tile, best.partner, best.steps, grabbed);
    else {
      stats.miss();
      say('這樣還對不上，牌已放回原位');
    }
    return;
  }
  const partner = game.tapMatch(tile);
  if (partner) return clearPair(tile, partner, [], grabbed);
  stats.miss();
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
function open(id) {
  endDrag();
  clearHint();
  sheets.forEach((s) => (s.hidden = s.id !== id));
  syncClock();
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
  if (wasWin) {
    render();
    say('');
  }
  syncClock();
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
  stats.undo();
  render();
  say('已回到上一步');
  save();
});
$('btn-new').addEventListener('click', () => (game.history.length ? open('confirm') : newGame()));
$('btn-new-yes').addEventListener('click', () => {
  const note = autoAdjust(false);
  close();
  newGame();
  say(note);
});
$('btn-again').addEventListener('click', close);
$('btn-settings').addEventListener('click', () => {
  paintAuto();
  open('settings');
});
$('btn-records').addEventListener('click', showRecords);
$('btn-help').addEventListener('click', () => open('help'));

/* ---------- 開始 ---------- */
load();
applyFont();
if (!game || !game.left.length) {
  game = new Game(playLevel());
  stats = new Stats();
}
segment('set-level', 'level', [['auto', '自動'], ...Object.entries(LEVELS).filter(([, v]) => !v.autoOnly).map(([k, v]) => [k, v.name])], () => {
  paintAuto();
  newGame();
});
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
syncClock();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  try {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch { /* 不支援離線時照常可玩 */ }
}
