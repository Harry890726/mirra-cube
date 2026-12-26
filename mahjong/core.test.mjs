// 執行：node mahjong/core.test.mjs
import assert from 'node:assert/strict';
import { Game, LEVELS, DIRS, currentLevel } from './core.js';

// 固定亂數，結果可重現
let s = 12345;
const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x80000000);

function board(rows) {
  const g = new Game('gentle', rnd);
  g.rows = rows.length;
  g.cols = rows[0].length;
  g.tiles = [];
  rows.forEach((row, r) =>
    [...row].forEach((k, c) => k !== '.' && g.tiles.push({ id: g.tiles.length, kind: k, r, c, gone: false })),
  );
  return g;
}
const at = (g, r, c) => g.grid()[r][c];

// 中間沒有阻擋才算一對
let g = board(['A..A', 'B.CB']);
assert.equal(g.tapMatch(at(g, 0, 0)), at(g, 0, 3));
assert.equal(g.tapMatch(at(g, 1, 0)), null);

// 前面的牌一起被推走，到邊界為止
g = board(['AB..', '...A']);
assert.deepEqual([g.push(at(g, 0, 0), 'right').group.length, g.push(at(g, 0, 0), 'right').max], [2, 2]);
assert.equal(g.slideMatch(at(g, 0, 0), 'right', 3), null);
assert.equal(g.push(at(g, 0, 0), 'left').max, 0);

// 滑動後對齊，被推的牌留在新位置；復原會全部回來
g = board(['AB..', '..A.']);
const move = g.bestSlide(at(g, 0, 0), 'right', 1.4);
assert.equal(move.n, 2);
g.remove(at(g, 0, 0), move.partner, [{ dir: 'right', n: move.n }]);
assert.equal(at(g, 0, 3).kind, 'B');
assert.equal(g.left.length, 1);
g.undo();
assert.equal(at(g, 0, 1).kind, 'B');
assert.equal(g.left.length, 3);

// 轉一個彎：先往右推開 B，再往下對上 A；差一格要有容許值才算
g = board(['AB..', '....', '...A']);
const start = JSON.stringify(g.tiles);
let turn = g.bestTurn(at(g, 0, 0), 'right', 1.1, 'down', 2.2, 0);
assert.deepEqual(turn.steps, [{ dir: 'right', n: 1 }, { dir: 'down', n: 2 }]);
assert.equal(JSON.stringify(g.tiles), start);
g.remove(at(g, 0, 0), turn.partner, turn.steps);
assert.equal(at(g, 0, 2).kind, 'B');
g.undo();
assert.equal(JSON.stringify(g.tiles), start);
assert.equal(g.bestTurn(at(g, 0, 0), 'right', 1, 'down', 1, 0), null);
assert.ok(g.bestTurn(at(g, 0, 0), 'right', 1, 'down', 1, 1));
assert.equal(g.bestTurn(at(g, 0, 0), 'left', 1, 'down', 2, 0), null);

// 往旁邊相同的牌滑：同方向才算
g = board(['AA', 'BC']);
assert.equal(g.bestSlide(at(g, 0, 0), 'right', 0).n, 0);
assert.equal(g.bestSlide(at(g, 0, 0), 'left', 0), null);

// 舊版存檔可以接著玩，舊設定會換成新的難度
g = Game.restore(JSON.parse(JSON.stringify(new Game('more', rnd))), rnd);
assert.equal(g.left.length, 56);
assert.deepEqual(['easy', 'normal', 'more', 'hard', '?'].map(currentLevel), ['gentle', 'medium', 'hard', 'hard', 'medium']);

// 開局相同的牌要分散：擠在兩格內的組數，要比純隨機（約 18～22 組）少一半以上；每種牌的張數不能變
for (const key of Object.keys(LEVELS)) {
  let near = 0;
  for (let i = 0; i < 50; i++) {
    const { tiles } = new Game(key, rnd);
    const count = {};
    for (const t of tiles) count[t.kind] = (count[t.kind] || 0) + 1;
    assert.ok(Object.values(count).every((n) => n % 2 === 0));
    assert.equal(Object.keys(count).length, LEVELS[key].kinds);
    for (const a of tiles) {
      for (const b of tiles) {
        const dr = Math.abs(a.r - b.r);
        const dc = Math.abs(a.c - b.c);
        if (a.id < b.id && a.kind === b.kind && dr + dc > 1 && Math.max(dr, dc) <= 2) near++;
      }
    }
  }
  assert.ok(near / 50 < 9, `${key} 相同的牌太集中：${near / 50}`);
}

// 隨意亂玩，每一局都一定消得完
for (const key of Object.keys(LEVELS)) {
  const N = 300;
  let shuffles = 0;
  for (let i = 0; i < N; i++) {
    g = new Game(key, rnd);
    const [lo, hi] = LEVELS[key].open;
    assert.ok(g.tapPairs() >= lo && g.tapPairs() <= hi);
    while (g.left.length) {
      const moves = [];
      for (const t of g.left) {
        const p = g.tapMatch(t);
        if (p) moves.push([t, p, []]);
        for (const dir of Object.keys(DIRS)) {
          for (let n = 1; n <= g.push(t, dir).max; n++) {
            const q = g.slideMatch(t, dir, n);
            if (q) moves.push([t, q, [{ dir, n }]]);
          }
        }
      }
      assert.equal(!!g.hint(), moves.length > 0);
      if (!moves.length) {
        shuffles++;
        g.reshuffle();
        assert.ok(g.hint());
        continue;
      }
      g.remove(...moves[Math.floor(rnd() * moves.length)]);
      const cells = g.left.map((t) => t.r * 100 + t.c);
      assert.equal(new Set(cells).size, cells.length);
      assert.ok(g.left.every((t) => g.inside(t.r, t.c)));
    }
  }
  console.log(`${key}：${N} 局全部消完，平均每局自動洗牌 ${(shuffles / N).toFixed(2)} 次`);
}
