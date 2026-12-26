// 背景計時與評分（不碰畫面，可在 Node 中測試）
// 只算真正在玩的時間：打開對話框、切到別的 App、關掉螢幕時都會暫停。
// 分數是遊戲用的參考值，下面的秒數是憑經驗訂的，不是醫學或心理測驗的標準。

export const COMBO_MS = 10000; // 10 秒內找到下一對就算連消
const BREAK_MS = 90000; // 超過 90 秒沒動作，當作休息去了，不算進反應
const MIN_MOVES = 8; // 自己找到的牌少於這個數量就不評分
const HALF = { starter: 8, gentle: 10, medium: 12, hard: 15 }; // 找牌每多花這麼多秒，速度分數減半

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export class Stats {
  // saved：上次存下的資料；partial：這局不是從頭開始記錄的
  constructor(saved = null, partial = false, clock = () => performance.now()) {
    this.clock = clock;
    this.since = null;
    this.played = saved?.played || 0;
    this.mark = saved?.mark || 0;
    this.moves = saved?.moves || []; // 每消一對：{ find, hand, cells, chain, hinted }
    this.misses = saved?.misses || 0;
    this.hinted = saved?.hinted || false;
    this.broken = saved?.broken || false;
    this.partial = saved?.partial ?? partial;
  }

  toJSON() {
    const { mark, moves, misses, hinted, broken, partial } = this;
    return { played: Math.round(this.time()), mark: Math.round(mark), moves, misses, hinted, broken, partial };
  }

  time() {
    return this.played + (this.since === null ? 0 : this.clock() - this.since);
  }

  run(on) {
    if (on && this.since === null) this.since = this.clock();
    if (!on && this.since !== null) {
      this.played = this.time();
      this.since = null;
    }
  }

  hint() {
    this.hinted = true;
  }

  miss() {
    this.misses++;
  }

  undo() {
    this.moves.pop();
    this.mark = this.time();
    this.broken = true;
  }

  // 自動洗牌後，重新開始找
  restart() {
    this.mark = this.time();
  }

  // grabbed：手指按下的時間；cells：滑了幾格
  clear(grabbed, cells) {
    const now = this.time();
    const find = Math.max(0, grabbed - this.mark);
    const chain = this.moves.length > 0 && !this.hinted && !this.broken && find <= COMBO_MS;
    this.moves.push({ find: Math.round(find), hand: Math.round(now - grabbed), cells, chain, hinted: this.hinted });
    this.mark = now;
    this.hinted = false;
    this.broken = false;
    return this.combo();
  }

  // 給自動難度用：扣掉走開休息的時間
  pace() {
    const rest = [...this.moves.map((m) => m.find), this.time() - this.mark].reduce((s, f) => s + Math.max(0, f - BREAK_MS), 0);
    return {
      secs: (this.time() - rest) / 1000,
      hints: this.moves.filter((m) => m.hinted).length / Math.max(1, this.moves.length),
    };
  }

  // 目前連消幾對
  combo() {
    let n = 0;
    for (let i = this.moves.length - 1; i >= 0; i--) {
      n++;
      if (!this.moves[i].chain) break;
    }
    return n;
  }

  bestCombo() {
    let best = 0;
    let n = 0;
    for (const m of this.moves) {
      n = m.chain ? n + 1 : 1;
      best = Math.max(best, n);
    }
    return best;
  }

  result(level) {
    const secs = Math.round(this.time() / 1000);
    const own = this.moves.filter((m) => !m.hinted && m.find <= BREAK_MS);
    const base = { secs, combo: this.bestCombo(), reaction: null, agility: null, find: null };
    if (this.partial || own.length < MIN_MOVES) return base;

    const find = median(own.map((m) => m.find)) / 1000;
    const chain = own.filter((m) => m.chain).length / Math.max(1, this.moves.length - 1);
    // 找牌 2 秒以內滿分
    const speed = 2 ** (-Math.max(0, find - 2) / HALF[level]);
    // 手的動作：點一下約 0.3 秒，每滑一格加 0.25 秒；花 3 倍時間就減半
    const hand = 2 ** (-Math.max(0, median(own.map((m) => m.hand / (300 + 250 * m.cells))) - 1) / 2);
    const accuracy = this.moves.length / (this.moves.length + this.misses);
    return {
      ...base,
      find: Math.round(find * 10) / 10,
      reaction: Math.round(100 * (0.7 * speed + 0.3 * chain)),
      agility: Math.round(100 * (0.5 * hand + 0.3 * accuracy + 0.2 * chain)),
    };
  }
}

// 和自己最近幾局（同難度）比，回傳平均差距；資料不夠回傳 null
export function compare(result, records) {
  const past = records.filter((r) => r.level === result.level && r.reaction !== null).slice(-5);
  if (result.reaction === null || past.length < 2) return null;
  const avg = (k) => past.reduce((s, r) => s + r[k], 0) / past.length;
  return Math.round((result.reaction - avg('reaction') + result.agility - avg('agility')) / 2);
}

/* ---------- 依通關時間自動調整難度 ---------- */
export const LADDER = ['starter', 'gentle', 'medium', 'hard'];
// 平均每消一對花的秒數；換算成整局，「普通」28 對約是 3 分 44 秒與 9 分 20 秒
export const FAST = 8;
export const SLOW = 20;

// auto：{ level, streak }，streak 為連續偏快（正）或偏慢（負）的局數
// round：{ secs, pairs, hints（提示占幾成）, done }；done 為 false 表示沒玩完就換新局
export function adjust(auto, { secs, pairs, hints, done }) {
  const pace = secs / pairs;
  let v = 0;
  if (pace >= SLOW || (done && hints > 0.5)) v = -1;
  else if (done && pace <= FAST && hints <= 0.2) v = 1;
  // 才玩一下就換新局，不當作快或慢
  if (!done && !v) return auto;
  const streak = v && Math.sign(auto.streak) === v ? auto.streak + v : v;
  if (Math.abs(streak) < 2) return { level: auto.level, streak };
  const i = LADDER.indexOf(auto.level) + v;
  return { level: LADDER[Math.max(0, Math.min(LADDER.length - 1, i))], streak: 0 };
}
