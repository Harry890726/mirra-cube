// 執行：node mahjong/stats.test.mjs
import assert from 'node:assert/strict';
import { Stats, compare } from './stats.js';

let now = 0;
const make = (saved, partial) => new Stats(saved, partial, () => now);
// 找牌 find 秒、手動作 hand 秒、滑 cells 格
const move = (s, find, hand = 0.3, cells = 0) => {
  now += find * 1000;
  const g = s.time();
  now += hand * 1000;
  return s.clear(g, cells);
};
const play = (n, find, hand, cells) => {
  const s = make();
  s.run(true);
  for (let i = 0; i < n; i++) move(s, find, hand, cells);
  return s;
};

// 暫停的時間不算
let s = make();
s.run(true);
now += 3000;
s.run(false);
now += 60000;
s.run(true);
now += 2000;
assert.equal(s.time(), 5000);

// 連消：10 秒內才接得上；提示與上一步會中斷
s = play(3, 5);
assert.equal(s.combo(), 3);
assert.equal(move(s, 11), 1);
assert.equal(move(s, 5), 2);
s.hint();
assert.equal(move(s, 1), 1);
assert.equal(move(s, 1), 2);
s.undo();
assert.equal(s.moves.length, 6);
assert.equal(move(s, 1), 1);
assert.equal(s.bestCombo(), 3);

// 越快分數越高，落在 0～100；滿分條件
const fast = play(20, 1.5).result('medium');
const mid = play(20, 8, 1.2, 1).result('medium');
const slow = play(20, 30, 4, 1).result('medium');
assert.deepEqual([fast.agility, fast.combo, fast.secs], [100, 20, 36]);
assert.ok(fast.reaction === 100 && fast.reaction > mid.reaction && mid.reaction > slow.reaction && slow.reaction >= 0);
assert.ok(fast.agility > mid.agility && mid.agility > slow.agility);
console.log('快／中／慢：', [fast, mid, slow].map((r) => `反應 ${r.reaction} 敏捷 ${r.agility}`).join('、'));

// 滑錯會降低敏捷度，不影響反應力
s = play(20, 1.5);
for (let i = 0; i < 20; i++) s.miss();
assert.equal(s.result('medium').reaction, 100);
assert.equal(s.result('medium').agility, 85);

// 走開很久的那一次不算進反應；大多靠提示或中途才開始記錄就不評分
s = play(20, 3);
const before = s.result('medium').find;
move(s, 600);
assert.equal(s.result('medium').find, before);
s = make();
s.run(true);
for (let i = 0; i < 20; i++) {
  s.hint();
  move(s, 1);
}
assert.equal(s.result('medium').reaction, null);
s = make(null, true);
s.run(true);
for (let i = 0; i < 20; i++) move(s, 1);
assert.equal(s.result('medium').reaction, null);

// 存檔後接著玩，結果一樣，關掉的時間不算
s = play(10, 4);
const saved = JSON.parse(JSON.stringify(s));
now += 1e7;
const t = make(saved);
assert.deepEqual(t.result('hard'), s.result('hard').secs > 1000 ? { ...s.result('hard'), secs: t.result('hard').secs } : s.result('hard'));
assert.equal(t.time(), 43000);

// 只和同難度的自己比
const rec = (level, v) => ({ level, reaction: v, agility: v });
assert.equal(compare(rec('hard', 70), [rec('hard', 60), rec('gentle', 90)]), null);
assert.equal(compare(rec('hard', 70), [rec('hard', 60), rec('hard', 50), rec('gentle', 90)]), 15);
console.log('計時與評分測試通過');
