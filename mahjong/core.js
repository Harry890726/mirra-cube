// 遊戲規則（不碰畫面，可在 Node 中測試）
// 牌：{ id, kind, r, c, gone }

export const LEVELS = {
  easy: { name: '少', rows: 6, cols: 5, kinds: 8 },
  normal: { name: '中', rows: 7, cols: 6, kinds: 11 },
  more: { name: '多', rows: 8, cols: 7, kinds: 14 },
};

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
    const { rows, cols, kinds } = LEVELS[levelKey];
    this.rows = rows;
    this.cols = cols;
    this.history = [];
    this.tiles = [];
    const deck = [];
    for (let i = 0; i < (rows * cols) / 2; i++) deck.push(i % kinds, i % kinds);
    for (let id = 0; id < deck.length; id++) {
      this.tiles.push({ id, kind: deck[id], r: Math.floor(id / cols), c: id % cols, gone: false });
    }
    // 開局至少有幾對可以直接點掉
    this.reshuffle(4);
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

  remove(tile, partner, dir = null, n = 0) {
    this.history.push(this.tiles.map((t) => ({ ...t })));
    if (dir && n) {
      const [dr, dc] = DIRS[dir];
      for (const t of this.push(tile, dir).group) {
        t.r += dr * n;
        t.c += dc * n;
      }
    }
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

  // 位置不變，只換牌面；保證洗完一定有牌可以消
  reshuffle(minPairs = 1) {
    const left = this.left;
    if (!left.length) return;
    const kinds = left.map((t) => t.kind);
    const need = Math.min(minPairs, left.length / 2);
    for (let i = 0; i < 300; i++) {
      shuffle(kinds, this.rnd);
      left.forEach((t, j) => (t.kind = kinds[j]));
      if (this.tapPairs() >= need) return;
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
