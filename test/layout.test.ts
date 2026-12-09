import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, parseSnapshot } from "../src/layout.ts";

const g = (badges: string[], optional = false) => ({ badges, optional });
const primary = [g(["[CTX 872K]"], true), g(["[FAST 2X]"], true), g(["[Codex 7d09h03m 23% 2]"])];
const extras = [g(["[AGY-G 5h 80% 1h40m]", "[AGY-G 7d 85% 6d14h]"]),
  g(["[AGY-3P 5h 100% —]", "[AGY-3P 7d 88% 6d14h]"])];
const width = (s: string) => s.length;

test("wide heading has Codex or DS immediately before both ordered AGY pools", () => {
  const a = arrange(160, width, primary, extras);
  assert.match(a.heading, /\[Codex [^\]]+\] \[AGY-G 5h/);
  assert.match(a.heading, /\[AGY-G 7d [^\]]+\] \[AGY-3P 5h/);
  assert.deepEqual(a.overflow, []);
  const b = arrange(160, width, [g(["[DS ¥84.87]"])], extras);
  assert.match(b.heading, /^\[DS ¥84\.87\] \[AGY-G 5h/);
});

test("drops optional badges before wrapping, then keeps overflow pools whole", () => {
  assert.deepEqual(arrange(70, width, primary, extras), {
    heading: `${primary[2].badges[0]} ${extras[0].badges.join(" ")}`,
    overflow: [extras[1].badges.join(" ")],
  });
  assert.deepEqual(arrange(45, width, primary, extras).overflow, extras.map(pool => pool.badges.join(" ")));
  assert.deepEqual(arrange(25, width, primary, extras).overflow, extras.flatMap(pool => pool.badges));
  assert.equal(arrange(160, width, [], extras).heading, "");
});

test("validates payloads, normalizes only declared style hints, and supports clearing", () => {
  assert.equal(parseSnapshot({ source: "codex", groups: [{ badges: [[{ text: "[Codex]" }]] }] }), undefined);
  assert.equal(parseSnapshot({ source: "agy", groups: [{ badges: [[{ text: "\u001b[2J" }]] }] }), undefined);
  assert.equal(parseSnapshot({ source: "agy", groups: [{ badges: [[null]] }] }), undefined);
  assert.deepEqual(parseSnapshot({ source: "agy", groups: [] })?.groups, []);
  const parsed = parseSnapshot({ source: "agy", groups: [{ badges: [[{ text: "[AGY-G]", fg: "#94b8c4", bold: true }]] }] });
  assert.deepEqual(parsed?.groups[0].badges[0][0], { text: "[AGY-G]", fg: "#94b8c4", bold: true });
});
