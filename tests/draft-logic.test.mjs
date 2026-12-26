// Node tests for the pure draft logic. Run: node tests/draft-logic.test.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const L = require("../js/draft-logic.js");

const CHAMPS = {
  Aatrox: { id: "Aatrox", name: "Aatrox", roles: ["top"] },
  Ahri: { id: "Ahri", name: "Ahri", roles: ["mid"] },
  LeeSin: { id: "LeeSin", name: "Lee Sin", roles: ["jungle"] },
  Jinx: { id: "Jinx", name: "Jinx", roles: ["adc"] },
  Thresh: { id: "Thresh", name: "Thresh", roles: ["support"] },
  Yasuo: { id: "Yasuo", name: "Yasuo", roles: ["mid", "top", "adc"] },
  Zed: { id: "Zed", name: "Zed", roles: ["mid", "jungle"] },
  Ashe: { id: "Ashe", name: "Ashe", roles: ["adc", "support"] },
  Gnar: { id: "Gnar", name: "Gnar", roles: ["top"] },
  Vi: { id: "Vi", name: "Vi", roles: ["jungle"] },
  Orianna: { id: "Orianna", name: "Orianna", roles: ["mid"] },
  Caitlyn: { id: "Caitlyn", name: "Caitlyn", roles: ["adc"] },
  Lulu: { id: "Lulu", name: "Lulu", roles: ["support"] },
};

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log("ok -", name);
}

check("draft order is the standard 20 actions, 10 bans / 10 picks", () => {
  assert.equal(L.DRAFT_ORDER.length, 20);
  assert.equal(L.DRAFT_ORDER.filter((s) => s.type === "ban").length, 10);
  assert.equal(L.DRAFT_ORDER.filter((s) => s.type === "pick").length, 10);
  // Phase boundaries: bans 0-5, picks 6-11, bans 12-15, picks 16-19
  assert.deepEqual(
    L.DRAFT_ORDER.map((s) => s.type[0]).join(""),
    "bbbbbb" + "pppppp" + "bbbb" + "pppp"
  );
  // Each side gets 5 bans and 5 picks
  for (const side of ["blue", "red"]) {
    assert.equal(L.DRAFT_ORDER.filter((s) => s.side === side && s.type === "ban").length, 5);
    assert.equal(L.DRAFT_ORDER.filter((s) => s.side === side && s.type === "pick").length, 5);
  }
});

check("duplicate champion in one game is rejected (ban then pick)", () => {
  const s = L.createSeries();
  assert.equal(L.validateAssign(s, 0, 0, "Ahri").ok, true);
  L.assignChampion(s, 0, 0, "Ahri", CHAMPS); // blue ban 1
  const v = L.validateAssign(s, 0, 6, "Ahri"); // blue pick 1
  assert.equal(v.ok, false);
  assert.equal(v.code, "used-in-game");
});

check("occupied step is rejected", () => {
  const s = L.createSeries();
  L.assignChampion(s, 0, 0, "Ahri", CHAMPS);
  assert.equal(L.validateAssign(s, 0, 0, "Zed").code, "occupied");
});

check("Fearless: pick in Game 1 locks pick AND ban in Game 2+", () => {
  const s = L.createSeries();
  s.format = 5;
  L.assignChampion(s, 0, 6, "Ahri", CHAMPS); // blue pick, game 1
  const locks = L.fearlessLocks(s, 1);
  assert.equal(locks.get("Ahri"), 1);
  // cannot pick in game 2
  assert.deepEqual(L.validateAssign(s, 1, 6, "Ahri"),
    { ok: false, code: "fearless-locked", game: 1 });
  // cannot ban in game 2 either
  assert.equal(L.validateAssign(s, 1, 0, "Ahri").code, "fearless-locked");
  // still locked in game 5
  assert.equal(L.validateAssign(s, 4, 6, "Ahri").code, "fearless-locked");
  // but game 1 itself is unaffected
  assert.equal(L.fearlessLocks(s, 0).size, 0);
});

check("Fearless: a BAN in Game 1 does not lock Game 2", () => {
  const s = L.createSeries();
  L.assignChampion(s, 0, 0, "Zed", CHAMPS); // banned game 1
  assert.equal(L.validateAssign(s, 1, 6, "Zed").ok, true); // pickable game 2
  assert.equal(L.validateAssign(s, 1, 0, "Zed").ok, true); // bannable again
});

check("editing an earlier game cannot steal a later game's pick", () => {
  const s = L.createSeries();
  L.assignChampion(s, 1, 6, "Jinx", CHAMPS); // picked in game 2
  const v = L.validateAssign(s, 0, 6, "Jinx");
  assert.equal(v.ok, false);
  assert.equal(v.code, "picked-later");
  assert.equal(v.game, 2);
});

check("auto role picks the champion's first free lane", () => {
  const s = L.createSeries();
  // Blue picks are steps 6, 9, 10, 17, 18
  assert.equal(L.assignChampion(s, 0, 6, "Ahri", CHAMPS), "mid");
  // Yasuo lanes mid/top/adc — mid taken, so top
  assert.equal(L.assignChampion(s, 0, 9, "Yasuo", CHAMPS), "top");
  assert.equal(L.assignChampion(s, 0, 10, "LeeSin", CHAMPS), "jungle");
  assert.equal(L.assignChampion(s, 0, 17, "Jinx", CHAMPS), "adc");
  assert.equal(L.assignChampion(s, 0, 18, "Thresh", CHAMPS), "support");
});

check("setPickRole swaps roles between teammates", () => {
  const s = L.createSeries();
  L.assignChampion(s, 0, 6, "Ahri", CHAMPS);  // mid
  L.assignChampion(s, 0, 9, "Yasuo", CHAMPS); // top
  L.setPickRole(s.games[0], 6, "top");
  assert.equal(s.games[0].pickRoles[6], "top");
  assert.equal(s.games[0].pickRoles[9], "mid");
});

check("clearStep frees the champion and its role", () => {
  const s = L.createSeries();
  L.assignChampion(s, 0, 6, "Ahri", CHAMPS);
  L.clearStep(s.games[0], 6);
  assert.equal(s.games[0].steps[6], null);
  assert.equal(s.games[0].pickRoles[6], undefined);
  assert.equal(L.validateAssign(s, 0, 6, "Ahri").ok, true);
  assert.equal(L.currentStepIndex(s.games[0]), 0);
});

check("series score counts winners within the format only", () => {
  const s = L.createSeries();
  s.format = 3;
  s.games[0].winner = "blue";
  s.games[1].winner = "red";
  s.games[3].winner = "blue"; // game 4 outside Bo3 — ignored
  assert.deepEqual(L.seriesScore(s), { blue: 1, red: 1 });
});

check("export summary contains bans, role-ordered picks, locks, notes", () => {
  const s = L.createSeries();
  s.teamBlue = "Cloud9";
  s.teamRed = "Rivals";
  // Game 1: blue bans Zed, picks Ahri (mid) + Aatrox (top)
  L.assignChampion(s, 0, 0, "Zed", CHAMPS);
  L.assignChampion(s, 0, 6, "Ahri", CHAMPS);
  L.assignChampion(s, 0, 9, "Aatrox", CHAMPS);
  s.games[0].winner = "blue";
  s.games[0].notes = "Play for mid prio.";
  const text = L.exportSummary(s, CHAMPS);
  assert.match(text, /Cloud9 vs Rivals \(Bo3\)/);
  assert.match(text, /Score: Cloud9 1 – 0 Rivals/);
  assert.match(text, /Game 1 — Winner: Cloud9/);
  assert.match(text, /Cloud9 bans: Zed/);
  assert.match(text, /Cloud9 picks: Top Aatrox, Mid Ahri/);
  assert.match(text, /Notes: Play for mid prio\./);
  // Game 2 header lists the fearless locks from game 1
  assert.match(text, /Fearless locked: Ahri, Aatrox/);
});

console.log(`\n${passed} tests passed`);
