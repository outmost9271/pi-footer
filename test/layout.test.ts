import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, chooseRow, parseRows, parseSnapshot, type Segment } from "../src/layout.ts";

const g = (badges: string[], optional = false) => ({ badges, optional });
const primary = [g(["[CTX 872K]"], true), g(["[FAST 2X]"], true), g(["[Codex 7d09h03m 23% 2]"])];
const extras = [g(["[AGY-G 5h 80% 1h40m]", "[AGY-G 7d 85% 6d14h]"]),
  g(["[AGY-3P 5h 100% —]", "[AGY-3P 7d 88% 6d14h]"])];
const width = (s: string) => s.length;

test("detail snapshots copy text and styles, preserve row order and allow clearing", () => {
  const part = { text: "one", fg: "accent", bold: true };
  const rows = [{ variants: [[part], [{ text: "1" }]], right: { text: "00:00" } },
    { variants: [[{ text: "two", fg: "unknown" }]] }];
  const snapshot = parseRows({ source: "tasks", rows });
  assert.ok(snapshot);
  part.text = "changed";
  assert.deepEqual(snapshot.rows[0].variants[0], [{ text: "one", fg: "accent", bold: true }]);
  assert.equal(snapshot.rows[0].right?.text, "00:00");
  assert.deepEqual(snapshot.rows[1].variants[0], [{ text: "two", fg: undefined, bold: false }]);
  assert.deepEqual(parseRows({ source: "tasks", rows: [] }), { source: "tasks", rows: [] });
});

test("invalid rows reject the entire snapshot, including malformed right columns and sparse arrays", () => {
  const valid = { variants: [[{ text: "ok" }]] };
  for (const bad of [null, () => "text", { variants: [] }, { variants: [[]] }, { variants: [Array(1)] },
    { variants: [[{ text: "bad\x1b[2J" }]] }, { variants: [[{ text: "" }]] }, { variants: [[null]] },
    { ...valid, right: [{ text: "not a segment" }] }, { ...valid, right: { text: "a\nb" } }]) {
    assert.equal(parseRows({ source: "tasks", rows: [valid, bad] }), undefined);
  }
  for (const source of ["", "Bad", "my tasks", "a".repeat(41), 1]) {
    assert.equal(parseRows({ source, rows: [] }), undefined);
  }
});

test("detail snapshot bounds are inclusive", () => {
  const payload = (rows = 8, variants = 6, parts = 16, length = 256) => ({
    source: "a".repeat(40),
    rows: Array(rows).fill({ variants: Array(variants).fill(Array(parts).fill({ text: "x".repeat(length) })) }),
  });
  assert.ok(parseRows(payload()));
  for (const data of [payload(9), payload(1, 7), payload(1, 1, 17), payload(1, 1, 1, 257)]) {
    assert.equal(parseRows(data), undefined);
  }
});

test("detail variants reserve two columns only with a right segment and fall back to the last head", () => {
  const variants = [[{ text: "ab" }, { text: "cd" }], [{ text: "xy" }]];
  const row = { variants, right: { text: "99" } };
  const paint = ({ text }: Segment) => text;
  assert.deepEqual(chooseRow(8, width, row, paint), { head: "abcd", tail: "99" });
  assert.deepEqual(chooseRow(7, width, row, paint), { head: "xy", tail: "99" });
  assert.deepEqual(chooseRow(5, width, row, paint), { head: "xy", tail: "" });
  assert.deepEqual(chooseRow(1, width, row, paint), { head: "xy", tail: "" });
  assert.deepEqual(chooseRow(4, width, { variants }, paint), { head: "abcd", tail: "" });
});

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
