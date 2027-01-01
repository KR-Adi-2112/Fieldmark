import assert from "node:assert/strict";
import { generate } from "../public/week.mjs";
import {
  newGroup,
  empty,
  migrate,
  validate,
  keyOf,
  assignIDs,
  setMark,
  changeWeek,
  available,
  sessions,
  weekday,
  checkWeek,
  plus,
  today,
} from "../public/domain.mjs";
import { merge } from "../public/store.mjs";
const clone = structuredClone;
const monday = "2026-12-07",
  tuesday = "2026-12-08";
const rows = generate("A1", "SEA6213");
const data = empty(),
  g = data.groups["3-A"];
Object.assign(g, { batch: "A1", sec: "SEA6213", slots: assignIDs(rows, g) });
const old = g.slots[0],
  id = keyOf(monday, old);
const v1 = {
  version: 1,
  group: "3-A",
  groups: {
    "3-A": {
      batch: "A1",
      sec: "SEA6213",
      slots: rows,
      records: {},
      base: [{ name: old.name, credits: 3, p: 4, a: 1 }],
      extra: {},
      target: 80,
      weight: 2,
      per: 17,
    },
  },
};
const legacy = v1.groups["3-A"];
legacy.records[monday + "T09:15"] = { ...rows[0], status: "Cancelled" };
assert.equal(Object.keys(migrate(v1).groups["3-A"].records).length, 1);
const dup = clone(v1);
dup.groups["3-A"].base.push(legacy.base[0]);
assert.throws(() => migrate(dup), /Duplicate/);
const malformed = clone(v1);
malformed.groups["3-A"].slots[0].end = "08:00";
assert.throws(() => migrate(malformed));
const orphan = clone(v1);
orphan.groups["3-A"].slots[0].time = "09:30";
const migrated = migrate(orphan).groups["3-A"];
assert.equal(sessions(migrated, monday).length, 4);
assert.equal(sessions(migrated, monday)[0][1].time, "09:15");
assert.equal(sessions(migrated, plus(monday, 7))[0][1].time, "09:30");
assert.deepEqual(migrate(JSON.parse(JSON.stringify(data))), data);
const bad = clone(data);
bad.groups["3-A"].slots[0].end = "08:00";
assert.throws(() => validate(bad));
assert.throws(
  () => checkWeek([...rows, { ...rows[0], time: "10:00" }], true),
  /Overlapping/,
);
assert.throws(
  () => available(g, monday, { d: 1, time: "10:00", end: "11:00" }),
  /conflict/,
);
available(g, "2026-09-28", { d: 1, time: "09:15", end: "11:00" });
assert.throws(() => setMark(g, id, "No"));
setMark(g, id, "Cancelled");
const updated = g.slots.map((r) =>
  r.id === old.id ? { ...r, time: "09:30", name: "Field crops" } : r,
);
changeWeek(g, updated, monday);
assert.equal(sessions(g, monday).length, 4);
setMark(g, id, "Clear");
assert.deepEqual(sessions(g, monday)[0][1], old);
assert.equal(sessions(g, plus(monday, 7))[0][1].cid, old.cid);
assert.equal(sessions(g, plus(monday, 7))[0][1].time, "09:30");
assert.equal(sessions(g, tuesday).length, 4);
validate(data);
const d = empty(),
  any = d.groups["3-A"];
const now = today(),
  when = plus(now, -2);
const row = { ...old, d: weekday(when) };
any.slots = [row];
const mark = keyOf(when, row);
const p = clone(d),
  a = clone(d),
  target = clone(d);
setMark(p.groups["3-A"], mark, "Present");
setMark(a.groups["3-A"], mark, "Absent");
target.groups["3-A"].target = 91;
const merged = merge(d, target, p);
assert.equal(merged.groups["3-A"].records[mark].status, "Present");
assert.equal(merged.groups["3-A"].target, 91);
assert.deepEqual(merge(d, p, target), merged);
assert.throws(() => merge(d, p, a), /Another tab/);
const cut = clone(d);
cut.groups["3-A"].base = [
  { name: row.name, cid: row.cid, through: when, p: 2, a: 1, credits: 3 },
];
assert.throws(() => setMark(cut.groups["3-A"], mark, "Absent"), /opening/);
assert.throws(() => merge(d, cut, a), /Opening/);
const fake = clone(a);
fake.groups["3-A"].records[mark].name = "Different";
assert.throws(() => validate(fake));
const special = clone(d);
const event = { ...row, id: "extra", time: "07:00", end: "08:30" };
special.groups["3-A"].extra[keyOf(when, event)] = event;
validate(special);
assert.equal(sessions(special.groups["3-A"], when).length, 2);
console.log(
  "PASS v1/v2 migration, conflicts, edited history, invalid restores, cutoffs, merging",
);
const { stats } = await import("../public/math.mjs");
assert.deepEqual(
  stats(["Present", "Cancelled"], 80, [{ p: 3, a: 1 }]),
  stats(["Present", "Present", "Present", "Present", "Absent"], 80),
);
