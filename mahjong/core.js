// 遊戲規則（不碰畫面，可在 Node 中測試）
// 牌：{ id, kind, r, c, gone }

// open：開局可以直接點掉的對數範圍，越少越難
export const LEVELS = {
  starter: { name: '入門', rows: 6, cols: 5, kinds: 8, open: [3, 5], autoOnly: true }, // 只有自動難度會用到
  gentle: { name: '簡單', rows: 7, cols: 6, kinds: 11, open: [3, 5] },
  medium: { name: '普通', rows: 8, cols: 7, kinds: 14, open: [2, 4] },
  hard: { name: '困難', rows: 8, cols: 8, kinds: 16, open: [1, 2] },
};

// 舊版的牌數設定：只用來接著玩完以前存下的牌局
const OLD_LEVELS = {
  easy: { rows: 6, cols: 5, kinds: 8, next: 'gentle' },
  normal: { rows: 7, cols: 6, kinds: 11, next: 'medium' },
  more: { rows: 8, cols: 7, kinds: 14, next: 'hard' },
};
export const currentLevel = (key) => (LEVELS[key] ? key : OLD_LEVELS[key]?.next || 'medium');

export const DIRS = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};

function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export class Game {
  constructor(levelKey, rnd = Math.random) {
    this.levelKey = levelKey;
    this.rnd = rnd;
    const { rows, cols, kinds, open = [1, 99] } = LEVELS[levelKey] || OLD_LEVELS[levelKey];
    this.rows = rows;
    this.cols = cols;
    this.history = [];
    this.tiles = [];
    const deck = [];
    for (let i = 0; i < (rows * cols) / 2; i++) deck.push(i % kinds, i % kinds);
    for (let id = 0; id < deck.length; id++) {
      this.tiles.push({ id, kind: deck[id], r: Math.floor(id / cols), c: id % cols, gone: false });
    }
    this.reshuffle(...open);
    this.spread(open[1]);
  }

  static restore(data, rnd = Math.random) {
    const g = new Game(data.levelKey, rnd);
    if (!Array.isArray(data.tiles) || data.tiles.length !== g.tiles.length) throw new Error('bad save');
    g.tiles = data.tiles.map((t) => ({ ...t }));
    g.history = [];
    return g;
  }

  toJSON() {
    return { levelKey: this.levelKey, tiles: this.tiles };
  }

  get left() {
    return this.tiles.filter((t) => !t.gone);
  }

  grid() {
    const g = Array.from({ length: this.rows }, () => Array(this.cols).fill(null));
    for (const t of this.tiles) if (!t.gone) g[t.r][t.c] = t;
    return g;
  }

  inside(r, c) {
    return r >= 0 && c >= 0 && r < this.rows && c < this.cols;
  }

  // 從 (r,c) 往四個方向看，第一張碰到的牌若與 tile 相同就回傳最近的那張
  matchFrom(grid, tile, r, c) {
    let best = null;
    let bestDist = Infinity;
    for (const [dr, dc] of Object.values(DIRS)) {
      let d = 1;
      while (this.inside(r + dr * d, c + dc * d) && !grid[r + dr * d][c + dc * d]) d++;
      if (!this.inside(r + dr * d, c + dc * d)) continue;
      const other = grid[r + dr * d][c + dc * d];
      if (other !== tile && other.kind === tile.kind && d < bestDist) {
        best = other;
        bestDist = d;
      }
    }
    return best;
  }

  tapMatch(tile) {
    return this.matchFrom(this.grid(), tile, tile.r, tile.c);
  }

  // 往某方向推：前面連在一起的牌會一起走
  push(tile, dir) {
    const [dr, dc] = DIRS[dir];
    const grid = this.grid();
    const group = [];
    let { r, c } = tile;
    while (this.inside(r, c) && grid[r][c]) {
      group.push(grid[r][c]);
      r += dr;
      c += dc;
    }
    let max = 0;
    while (this.inside(r, c) && !grid[r][c]) {
      max++;
      r += dr;
      c += dc;
    }
    return { group, max };
  }

  slideMatch(tile, dir, n) {
    const { group, max } = this.push(tile, dir);
    if (n < 1 || n > max) return null;
    const [dr, dc] = DIRS[dir];
    const grid = this.grid();
    for (const t of group) grid[t.r][t.c] = null;
    for (const t of group) grid[t.r + dr * n][t.c + dc * n] = t;
    return this.matchFrom(grid, tile, tile.r + dr * n, tile.c + dc * n);
  }

  // 手放開的位置不必很準：前後差一格也算
  bestSlide(tile, dir, cells) {
    const n = Math.round(cells);
    const near = [n, n + 1, n - 1].sort((a, b) => Math.abs(a - cells) - Math.abs(b - cells));
    for (const k of near) {
      const partner = this.slideMatch(tile, dir, k);
      if (partner) return { n: k, partner };
    }
    // 直接往旁邊相同的牌滑過去
    const partner = this.tapMatch(tile);
    if (partner) {
      const [dr, dc] = DIRS[dir];
      if (Math.sign(partner.r - tile.r) === dr && Math.sign(partner.c - tile.c) === dc) return { n: 0, partner };
    }
    return null;
  }

  // 依序走完每一段（steps：[{ dir, n }]）；有一段走不過去就回傳 false
  walk(tile, steps) {
    for (const { dir, n } of steps) {
      const { group, max } = this.push(tile, dir);
      if (n > max) return false;
      const [dr, dc] = DIRS[dir];
      for (const t of group) {
        t.r += dr * n;
        t.c += dc * n;
      }
    }
    return true;
  }

  // 假裝走過 steps，看 fn 的結果，再把牌放回原位
  after(tile, steps, fn) {
    const before = this.tiles.map((t) => [t.r, t.c]);
    const result = this.walk(tile, steps) ? fn() : null;
    this.tiles.forEach((t, i) => ([t.r, t.c] = before[i]));
    return result;
  }

  // 轉一個彎的滑法。slack：每一段容許差幾格
  bestTurn(tile, dir1, cells1, dir2, cells2, slack) {
    const n1 = Math.round(cells1);
    const n2 = Math.round(cells2);
    const tries = [];
    for (let i = -slack; i <= slack; i++) {
      for (let j = -slack; j <= slack; j++) {
        const a = n1 + i;
        const b = n2 + j;
        if (a > 0 && b > 0) tries.push({ a, b, off: Math.abs(a - cells1) + Math.abs(b - cells2) });
      }
    }
    tries.sort((x, y) => x.off - y.off);
    for (const { a, b } of tries) {
      const steps = [{ dir: dir1, n: a }, { dir: dir2, n: b }];
      const partner = this.after(tile, steps, () => this.tapMatch(tile));
      if (partner) return { steps, partner };
    }
    return null;
  }

  remove(tile, partner, steps = []) {
    this.history.push(this.tiles.map((t) => ({ ...t })));
    this.walk(tile, steps);
    tile.gone = true;
    partner.gone = true;
  }

  undo() {
    const prev = this.history.pop();
    if (!prev) return false;
    this.tiles = prev;
    return true;
  }

  hint() {
    const left = this.left;
    for (const tile of left) {
      const partner = this.tapMatch(tile);
      if (partner) return { tile, partner, dir: null, n: 0 };
    }
    let best = null;
    for (const tile of left) {
      for (const dir of Object.keys(DIRS)) {
        const { group, max } = this.push(tile, dir);
        for (let n = 1; n <= max; n++) {
          const cost = n + group.length;
          if (best && cost >= best.cost) break;
          const partner = this.slideMatch(tile, dir, n);
          if (partner) {
            best = { tile, partner, dir, n, cost };
            break;
          }
        }
      }
    }
    return best;
  }

  tapPairs() {
    return this.left.filter((t) => this.tapMatch(t)).length / 2;
  }

  // 把相同的牌拉開：隨機交換兩張，變得更分散、開局能點的牌又沒變少才留下
  spread(maxPairs) {
    const tiles = this.left;
    const minPairs = this.tapPairs(); // 不讓開局能點的牌變少
    // 一張牌離其他相同的牌越近、或在同一排同一列，分數越高
    const crowd = (t) => {
      let sum = 0;
      for (const o of tiles) {
        if (o === t || o.kind !== t.kind) continue;
        const dr = o.r - t.r;
        const dc = o.c - t.c;
        sum += 1 / (dr * dr + dc * dc) + (dr && dc ? 0 : 0.15);
      }
      return sum;
    };
    for (let i = 0; i < 1500; i++) {
      const a = tiles[Math.floor(this.rnd() * tiles.length)];
      const b = tiles[Math.floor(this.rnd() * tiles.length)];
      if (a.kind === b.kind) continue;
      const before = crowd(a) + crowd(b);
      [a.kind, b.kind] = [b.kind, a.kind];
      if (crowd(a) + crowd(b) < before) {
        const pairs = this.tapPairs();
        if (pairs >= minPairs && pairs <= maxPairs) continue;
      }
      [a.kind, b.kind] = [b.kind, a.kind];
    }
  }

  // 位置不變，只換牌面；保證洗完一定有牌可以消
  reshuffle(minPairs = 1, maxPairs = Infinity) {
    const left = this.left;
    if (!left.length) return;
    const kinds = left.map((t) => t.kind);
    const need = Math.min(minPairs, left.length / 2);
    for (let i = 0; i < 300; i++) {
      shuffle(kinds, this.rnd);
      left.forEach((t, j) => (t.kind = kinds[j]));
      const pairs = this.tapPairs();
      if (pairs >= need && pairs <= maxPairs) return;
    }
    if (this.hint()) return;
    // 極少見：牌太分散，直接把剩下的牌排在一起
    kinds.sort((a, b) => a - b);
    left.forEach((t, j) => {
      t.kind = kinds[j];
      t.r = Math.floor(j / this.cols);
      t.c = j % this.cols;
    });
  }
}
