// Run: node test.mjs   (no dependencies)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8");
const html = read("./index.html");
const script = html.slice(html.indexOf("<script>") + "<script>".length, html.lastIndexOf("</script>"));
const context = { window: {} };
vm.runInNewContext(script, context);
const G = context.window.__game;
const plain = o => JSON.parse(JSON.stringify(o));

function seeded(seed) {
  return () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
}
function game(n, mode = "joul") {
  const s = G.freshState();
  s.mode = mode;
  for (let i = 0; i < n; i++) assert.equal(G.addPlayer(s, "Mängija " + i, i % 2 ? "laps" : "suur"), null);
  assert.equal(G.startGame(s), null);
  return s;
}
/* Tehtud!, and a yes vote if one is asked for. */
function finish(s) {
  assert.equal(G.completeTurn(s), true);
  if (s.screen === "vote") assert.equal(G.voteYes(s), true);
  assert.equal(s.screen, "win");
}
function turn(s, rnd) {
  G.drawPlayer(s, rnd);
  finish(s);
  G.nextTurn(s);
}
/* Draws must be in the player's pool and unused, unless every pool task was used. */
function checkTask(s, before) {
  const player = s.players.find(p => p.id === s.turn.playerId);
  const ids = G.pool(s, player).map(t => t.id);
  assert.ok(ids.includes(s.turn.taskId), "task fits type and mode");
  const task = G.CONTENT.tasks.find(t => t.id === s.turn.taskId);
  assert.ok([player.type, "koik"].includes(task.who) && [s.mode, "molemad"].includes(task.mode));
  if (ids.some(id => !before.includes(id))) assert.ok(!before.includes(task.id), "no repeat while unused tasks remain");
  else assert.notEqual(task.id, before.at(-1), "no immediate repeat after reset");
}

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("ok   " + name); }
  catch (e) { process.exitCode = 1; console.log("FAIL " + name + "\n" + e.message); }
}

test("content.js is inlined byte for byte", () => assert.ok(html.includes(read("./content.js").trimEnd())));

for (const n of [2, 3, 16]) {
  test(`fairness over 300 turns, ${n} players`, () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = game(n), rnd = seeded(seed), order = [];
      for (let i = 0; i < 300; i++) { turn(s, rnd); order.push(s.lastId); }
      for (let i = 0; i + n <= order.length; i += n) assert.equal(new Set(order.slice(i, i + n)).size, n);
      for (let i = 1; i < order.length; i++) assert.notEqual(order[i], order[i - 1]);
      assert.equal(s.players.reduce((a, p) => a + p.gifts, 0), 300);
    }
  });
}

for (const mode of ["joul", "aasta"]) {
  test(`tasks fit type and mode and do not repeat early (${mode}, with swaps)`, () => {
    const s = game(5, mode), rnd = seeded(7);
    for (let i = 0; i < 600; i++) {
      let before = [...s.usedTasks];
      G.drawPlayer(s, rnd);
      checkTask(s, before);
      if (i % 3 === 0) {
        before = [...s.usedTasks];
        assert.equal(G.swapTask(s, rnd), true);
        checkTask(s, before);
      }
      finish(s);
      G.nextTurn(s);
    }
  });
}

test("one type only: every pool task appears once before any repeats", () => {
  for (const type of ["laps", "suur"]) {
    const s = G.freshState();
    G.addPlayer(s, "A", type); G.addPlayer(s, "B", type); G.startGame(s);
    const size = G.pool(s, s.players[0]).length, rnd = seeded(3), seen = [];
    for (let i = 0; i < size; i++) { G.drawPlayer(s, rnd); seen.push(s.turn.taskId); finish(s); G.nextTurn(s); }
    assert.equal(new Set(seen).size, size);
  }
});

test("swap works once per turn and keeps the old task used", () => {
  const s = game(3), rnd = seeded(11);
  G.drawPlayer(s, rnd);
  const first = s.turn.taskId;
  assert.equal(G.swapTask(s, rnd), true);
  const second = s.turn.taskId;
  assert.notEqual(first, second);
  assert.equal(G.swapTask(s, rnd), false);
  assert.equal(s.turn.taskId, second);
  assert.ok(s.usedTasks.includes(first));
});

test("a swap that resets the pool keeps the swapped-out task used", () => {
  for (let seed = 1; seed <= 50; seed++) {
    const s = game(2), rnd = seeded(seed);
    G.drawPlayer(s, rnd);
    const first = s.turn.taskId;
    const player = s.players.find(p => p.id === s.turn.playerId);
    s.usedTasks = [...G.pool(s, player).map(t => t.id).filter(id => id !== first), first];
    assert.equal(G.swapTask(s, rnd), true);
    assert.notEqual(s.turn.taskId, first);
    assert.deepEqual(plain(s.usedTasks), [first, s.turn.taskId]);
  }
});

test("undo restores the state exactly, one level", () => {
  let s = game(4);
  const rnd = seeded(5);
  for (let i = 0; i < 9; i++) turn(s, rnd);
  const before = plain({ ...s, undo: null });
  G.drawPlayer(s, rnd); G.swapTask(s, rnd); finish(s); G.nextTurn(s);
  s = G.parse(JSON.stringify(s));
  s = G.undoTurn(s);
  assert.deepEqual(plain(s), before);
  assert.equal(G.undoTurn(s), s);
});

test("a turn cannot be completed twice", () => {
  const s = game(2);
  G.drawPlayer(s, seeded(2));
  finish(s);
  assert.equal(G.completeTurn(s), false);
  assert.equal(G.voteYes(s), false);
  assert.equal(G.voteNo(s), false);
  assert.equal(s.players.reduce((a, p) => a + p.gifts, 0), 1);
});

test("removing the current player returns to the sack without a gift", () => {
  const s = game(3);
  G.drawPlayer(s, seeded(9));
  const id = s.turn.playerId;
  assert.equal(G.removePlayer(s, id), null);
  assert.equal(s.screen, "sack");
  assert.equal(s.turn, null);
  assert.equal(s.undo, null);
  const gone = s.players.find(p => p.id === id);
  assert.equal(gone.active, false);
  assert.equal(gone.gifts, 0);
  const rnd = seeded(4);
  for (let i = 0; i < 20; i++) { turn(s, rnd); assert.notEqual(s.lastId, id); }
  assert.equal(G.removePlayer(s, G.activePlayers(s)[0].id), G.ERR.few);
});

test("removed player with gifts stays in the summary; added player joins the round", () => {
  const s = game(3), rnd = seeded(8);
  turn(s, rnd);
  const id = s.lastId;
  G.removePlayer(s, id);
  assert.ok(G.summaryPlayers(s).some(p => p.id === id));
  G.addPlayer(s, "Uus", "laps");
  const round = [...s.round];
  const next = [];
  for (let i = 0; i < 3; i++) { turn(s, rnd); next.push(s.lastId); }
  assert.ok(next.includes(s.players.at(-1).id) && !round.includes(s.players.at(-1).id));
});

test("names: empty, duplicate (trimmed, Estonian case) and the 16 limit", () => {
  const s = G.freshState();
  assert.equal(G.addPlayer(s, "   ", "suur"), G.ERR.empty);
  assert.equal(G.addPlayer(s, "Õie", "suur"), null);
  assert.equal(G.addPlayer(s, "  õIE ", "laps"), G.ERR.duplicate);
  assert.equal(G.startGame(s), G.ERR.few);
  for (let i = 1; i < 16; i++) G.addPlayer(s, "N" + i, "suur");
  assert.equal(G.addPlayer(s, "Seitsmeteist", "suur"), G.ERR.full);
  assert.equal(G.editPlayer(s, s.players[1].id, "õie", "suur"), G.ERR.duplicate);
});

test("damaged saved data gives a fresh state", () => {
  const fresh = plain(G.freshState());
  const good = game(2);
  G.drawPlayer(good, seeded(1));
  const broken = [
    null, "", "{", "null", "[]", "42", '"x"', '{"v":2}', '{"v":1}',
    JSON.stringify({ ...good, v: 0 }),
    JSON.stringify({ ...good, screen: "nope" }),
    JSON.stringify({ ...good, players: [null] }),
    JSON.stringify({ ...good, players: [] }),
    JSON.stringify({ ...good, turn: null }),
    JSON.stringify({ ...good, turn: { playerId: "p1", taskId: "zzz", swapped: false } }),
    JSON.stringify({ ...good, usedTasks: "v01" }),
    JSON.stringify({ ...good, titles: { p1: 99 } })
  ];
  for (const raw of broken) assert.deepEqual(plain(G.parse(raw)), fresh, String(raw));
  assert.deepEqual(plain(G.parse(JSON.stringify(good))), plain(good));
  assert.equal(G.parse(JSON.stringify({ ...good, undo: { v: 9 } })).undo, null);
});

test("summary titles are distinct, assigned once; new evening keeps names only", () => {
  for (let seed = 1; seed <= 50; seed++) {
    const s = game(16), rnd = seeded(seed);
    for (let i = 0; i < 20; i++) turn(s, rnd);
    G.removePlayer(s, s.players[0].id);
    G.addPlayer(s, "Hiline", "laps");
    G.endEvening(s, rnd);
    const titles = G.summaryPlayers(s).map(p => s.titles[p.id]);
    assert.equal(titles.length, 17);
    assert.equal(new Set(titles).size, 17);
    const first = plain(s.titles);
    G.endEvening(s, rnd);
    assert.deepEqual(plain(s.titles), first);
    const n = G.newEvening(s);
    assert.equal(n.players.length, 16);
    assert.ok(n.players.every(p => p.gifts === 0 && p.active));
    assert.deepEqual(plain({ ...n, players: [] }), plain(G.freshState()));
  }
});

/* Boots the whole page script against a stubbed DOM and returns what it saved. */
function boot({ saved, claude } = {}) {
  const element = () => ({
    style: { setProperty() {} }, dataset: {}, classList: { add() {} },
    append() {}, replaceChildren() {}, addEventListener() {}, setAttribute() {}, insertAdjacentHTML() {},
    querySelector: () => null, querySelectorAll: () => []
  });
  const store = new Map(saved ? [["kingi-lunastus", saved]] : []);
  const window = {
    claude, innerWidth: 390, scrollTo() {}, matchMedia: () => ({ matches: false }),
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  };
  vm.runInNewContext(script, {
    window, performance, setTimeout, setInterval, clearInterval,
    document: { getElementById: element, createElement: element, documentElement: element() }
  });
  return store.get("kingi-lunastus") ?? null;
}

test("boot restores the hot state only when there is no usable save", () => {
  const hotState = JSON.stringify(game(3)), own = JSON.stringify(game(2));
  const data = JSON.parse(hotState);
  assert.equal(boot(), null);
  assert.equal(boot({ claude: {} }), null);
  assert.equal(boot({ claude: { hot: { data } } }), hotState);
  assert.equal(boot({ claude: { hot: { ready: start => start(data) } } }), hotState);
  assert.equal(boot({ saved: "{broken", claude: { hot: { data } } }), hotState);
  assert.equal(boot({ saved: own, claude: { hot: { data } } }), own);
});

/* Draws until the wanted type is up, finishing the other turns. */
function drawType(s, type, rnd) {
  for (;;) {
    G.drawPlayer(s, rnd);
    const p = s.players.find(x => x.id === s.turn.playerId);
    if (p.type === type) return p;
    finish(s);
    G.nextTurn(s);
  }
}

test("adults are voted on; yes gives the present", () => {
  const s = game(3), rnd = seeded(21);
  const p = drawType(s, "suur", rnd), gifts = p.gifts;
  G.completeTurn(s);
  assert.equal(s.screen, "vote");
  assert.equal(p.gifts, gifts);
  assert.equal(G.voteYes(s), true);
  assert.deepEqual([s.screen, p.gifts, p.retry], ["win", gifts + 1, false]);
});

test("no gives no present; the next turn is a new task with a sure present, swap included", () => {
  const s = game(3), rnd = seeded(22);
  const p = drawType(s, "suur", rnd), gifts = p.gifts, firstTask = s.turn.taskId;
  G.completeTurn(s);
  assert.equal(G.voteNo(s), true);
  assert.deepEqual([s.screen, p.gifts, p.retry], ["back", gifts, true]);
  G.nextTurn(s);
  assert.equal(s.screen, "sack");
  for (;;) {
    G.drawPlayer(s, rnd);
    if (s.turn.playerId === p.id) break;
    finish(s); G.nextTurn(s);
  }
  assert.notEqual(s.turn.taskId, firstTask);
  assert.equal(G.swapTask(s, rnd), true);
  G.completeTurn(s);
  assert.deepEqual([s.screen, p.gifts, p.retry], ["win", gifts + 1, false]);
});

test("nobody fails twice in a row, and votes do not change the draw order rules", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = game(3), rnd = seeded(seed), order = [], failed = new Set();
    s.voteKids = seed % 2 === 0;
    for (let i = 0; i < 300; i++) {
      G.drawPlayer(s, rnd);
      const id = s.turn.playerId;
      order.push(id);
      G.completeTurn(s);
      if (failed.has(id)) assert.equal(s.screen, "win", "a second chance is never voted on");
      if (s.screen === "vote") { G.voteNo(s); failed.add(id); } else failed.delete(id);
      G.nextTurn(s);
    }
    for (let i = 0; i + 3 <= order.length; i += 3) assert.equal(new Set(order.slice(i, i + 3)).size, 3);
  }
});

test("children skip the vote by default and are voted on when chosen", () => {
  const s = game(3), rnd = seeded(23);
  assert.equal(s.voteKids, false);
  drawType(s, "laps", rnd);
  G.completeTurn(s);
  assert.equal(s.screen, "win");
  G.nextTurn(s);
  s.voteKids = true;
  drawType(s, "laps", rnd);
  G.completeTurn(s);
  assert.equal(s.screen, "vote");
});

test("undo after a failed vote restores the state before the draw, retry included", () => {
  let s = game(3);
  const rnd = seeded(24);
  drawType(s, "suur", rnd);
  G.completeTurn(s); G.voteNo(s); G.nextTurn(s);
  for (let i = 0; i < 6; i++) {
    const before = plain({ ...s, undo: null });
    G.drawPlayer(s, rnd);
    G.completeTurn(s);
    if (s.screen === "vote") G.voteNo(s);
    G.nextTurn(s);
    const after = plain(s);
    s = G.undoTurn(G.parse(JSON.stringify(s)));
    assert.deepEqual(plain(s), before);
    s = G.parse(JSON.stringify(after));
  }
});

test("vote and back survive a reload; removal and a new evening clear retry", () => {
  let s = game(3);
  const p = drawType(s, "suur", seeded(25));
  G.completeTurn(s);
  assert.deepEqual(plain(G.parse(JSON.stringify(s))), plain(s));
  G.voteNo(s);
  assert.deepEqual(plain(G.parse(JSON.stringify(s))), plain(s));
  s.voteKids = true;
  const n = G.newEvening(s);
  assert.equal(n.voteKids, true);
  assert.ok(n.players.every(x => x.retry === false));
  G.removePlayer(s, p.id);
  assert.deepEqual([s.screen, s.turn, p.retry], ["sack", null, false]);
});

test("saves made before voting still load; wrong types are rejected", () => {
  const s = game(3), rnd = seeded(26);
  turn(s, rnd);
  G.drawPlayer(s, rnd);
  const old = plain(s);
  for (const state of [old, old.undo]) {
    delete state.voteKids;
    state.players.forEach(p => delete p.retry);
  }
  assert.deepEqual(plain(G.parse(JSON.stringify(old))), plain(s));
  const fresh = plain(G.freshState());
  assert.deepEqual(plain(G.parse(JSON.stringify({ ...s, voteKids: "yes" }))), fresh);
  assert.deepEqual(plain(G.parse(JSON.stringify({ ...s, players: s.players.map(p => ({ ...p, retry: 1 })) }))), fresh);
  assert.deepEqual(plain(G.parse(JSON.stringify({ ...s, screen: "vote", turn: null }))), fresh);
});

console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ", 0 failed"}`);
