import assert from "node:assert/strict";
import { generate } from "../public/week.mjs";
import {
  empty,
  newGroup,
  keyOf,
  assignIDs,
  setMark,
  validate,
  changeWeek,
  recurring,
  migrate,
} from "../public/domain.mjs";
import { rowFor, openingByType } from "../public/past.mjs";
import { stats } from "../public/math.mjs";
import { merge } from "../public/store.mjs";
const data = empty(),
  g = data.groups[data.group];
Object.assign(g, {
  batch: "A1",
  sec: "SEA6213",
  revision: 1,
  slots: assignIDs(generate("A1", "SEA6213"), g),
});
const c = g.slots[0],
  d = "2026-12-26",
  base = { held: "15", missed: "3" };
const row = rowFor(g, c, d, base);
assert.deepEqual([row.p, row.a], [12, 3]);
assert.equal(
  stats(["Cancelled", null, "Unrecorded", null, null], 80, [row]).percent,
  "80%",
);
assert.deepEqual(openingByType([row], "Theory"), []);
assert.deepEqual(openingByType([row], "Practical"), []);
const split = rowFor(g, c, d, { ...base, split: true, th: "10", tm: "1" });
assert.deepEqual(openingByType([split], "Theory"), [{ p: 9, a: 1 }]);
assert.deepEqual(openingByType([split], "Practical"), [{ p: 3, a: 2 }]);
for (const input of [
  { held: "" },
  { missed: "" },
  { missed: null },
  { held: "2e1" },
  { held: "1.5" },
  { held: "1000" },
  { missed: "-1" },
  { missed: "16" },
  { split: true, th: "8", tm: "4" },
  { split: true, th: "14", tm: "1" },
])
  assert.throws(() => rowFor(g, c, d, { ...base, ...input }));
for (const cutoff of ["", "2026-09-01", "2026-11-31", "2099-01-01"])
  assert.throws(() => rowFor(g, c, cutoff, base));
const zero = rowFor(g, c, d, { held: "0", missed: "0" });
assert.equal(stats([], 80, [zero]).percent, "—");
const id = keyOf("2026-12-21", c);
setMark(g, id, "Cancelled");
g.base = [split];
validate(data);
assert.throws(() => setMark(g, id, "Absent"), /cutoff/);
assert.throws(() => setMark(g, id, "Present"), /cutoff/);
g.base = [];
setMark(g, id, "Absent");
assert.throws(() => rowFor(g, c, d, base), /overlap/);
g.base = [split];
assert.throws(() => validate(data), /overlaps/);
g.base = [rowFor(g, c, "2026-12-20", base)];
validate(data);
const orig = structuredClone(data);
const draft = structuredClone(data);
draft.groups[data.group].base = [
  rowFor(g, c, "2026-12-20", { ...base, missed: "2" }),
];
g.base[0].a = 5;
assert.throws(() => merge(orig, draft, data), /Another tab/);
const broken = structuredClone(data);
broken.groups["3-A"].base[0].theory = { p: 13, a: 0 };
assert.throws(() => validate(broken));
const term = {
  term: "2026-S4",
  title: "Example four",
  starts: "2026-08-01",
  ends: "2026-12-31",
};
const x = newGroup(),
  key = "term-" + term.term;
data.groups[key] = x;
data.group = key;
changeWeek(
  x,
  assignIDs(
    [
      {
        name: "F401 · Example",
        time: "09:00",
        end: "11:00",
        d: 1,
        type: "Practical",
      },
    ],
    x,
  ),
  "2026-10-10",
  term,
);
Object.assign(x, { batch: "A2", sec: "OPT1", revision: 1 });
assert.equal(recurring(x, "2026-07-27").length, 0);
const monday = "2026-10-12";
setMark(x, keyOf(monday, x.slots[0]), "Present");
changeWeek(
  x,
  assignIDs([{ ...x.slots[0], name: "Another" }], x),
  "2026-10-13",
  { ...term, starts: "2026-10-20" },
);
assert.equal(recurring(x, monday)[0].name, "F401 · Example");
assert.equal(recurring(x, "2026-10-19").length, 0);
assert.equal(recurring(x, "2026-10-26")[0].name, "Another");
assert.deepEqual(migrate(JSON.parse(JSON.stringify(data))), data);
console.log(
  "PASS combined and optional split, explicit missing/zero, overlap in both directions, stale edits, archived semester dates and multi-term backup",
);

const imported = structuredClone(data.groups["3-A"]);
delete imported.base[0].through;
setMark(imported, id, "Present");
setMark(imported, id, "Clear");
assert.throws(() => setMark(imported, id, "Absent"), /missing cutoff/);

const badRef = structuredClone(data);
badRef.groups["3-A"].base[0].source = {
  term: "2027-S4",
  batch: "A1",
  sec: "SEA6213",
  weekRevision: 1,
  revision: 2,
  held: 5,
};
assert.throws(() => validate(badRef), /shared reference/);

// A subject that currently exists only in frozen weeks must retain its identity.
const { courseID } = await import("../public/domain.mjs");
const saved = empty(),
  unit = saved.groups["3-A"];
const template = [
  {
    name: "ABC401 · Field study",
    time: "09:00",
    end: "11:00",
    type: "Practical",
    d: 1,
  },
];
const original = assignIDs(template, unit)[0];
unit.slots = [original];
changeWeek(unit, [], "2026-12-22");
changeWeek(unit, assignIDs(template, unit), "2026-12-23");
assert.equal(original.cid, unit.slots[0].cid);
assert.equal(courseID(unit, "  abc401   · Field STUDY "), original.cid);
const mon = keyOf("2026-12-21", original);
unit.base = [
  rowFor(unit, unit.slots[0], "2026-12-21", { held: "1", missed: "0" }),
];
assert.throws(() => setMark(unit, mon, "Present"), /cutoff/);
const alias = "Farm study";
changeWeek(unit, [{ ...unit.slots[0], name: alias }], "2026-12-24");
unit.base[0].name = alias;
const reloaded = assignIDs(template, unit);
assert.equal(reloaded[0].cid, original.cid);
assert.throws(
  () => assignIDs([...template, { ...template[0], name: alias }], unit),
  /historical/,
);
changeWeek(unit, reloaded, "2026-12-25");
validate(saved);
const bad = structuredClone(saved);
bad.groups["3-A"].base[0].name = template[0].name.toUpperCase();
bad.groups["3-A"].base[0].cid = "unrelated";
assert.throws(() => validate(bad), /Conflicting/);
unit.base = [];
setMark(unit, mon, "Present");
unit.slots = [];
const wrong = { ...original, cid: "other", name: original.name.toLowerCase() };
assert.throws(
  () => rowFor(unit, wrong, "2026-12-21", { held: "1", missed: "0" }),
  /overlap/,
);
unit.base = [
  {
    cid: wrong.cid,
    name: wrong.name,
    credits: 1,
    p: 1,
    a: 0,
    through: "2026-12-21",
  },
];
assert.throws(() => validate(saved), /overlaps/);
assert.throws(() => courseID(unit, wrong.name), /Ambiguous/);
console.log(
  "PASS deleted/recreated course, rename and redownload, normalized one-off, ambiguous aliases and backup overlap",
);
