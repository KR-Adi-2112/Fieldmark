import { catalog, label, batches, electives } from "./courses.mjs";
export const types = ["Theory", "Practical", "Unconfirmed", "Optional"];
export const marks = ["Present", "Absent", "Cancelled"];
export const days = "Sun Mon Tue Wed Thu Fri Sat".split(" ");
export const begin = "2026-10-01",
  finish = "2027-02-05";
export const originalTerm = "2026-27-S3";
export const range = (g) =>
  g.term ||
  (g.batch
    ? { starts: begin, ends: finish }
    : { starts: "2000-01-01", ends: "2099-12-31" });
export const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
export const weekday = (d) => new Date(d + "T12:00Z").getUTCDay();
export const plus = (date, n) =>
  new Date(Date.parse(date + "T12:00Z") + 86400000 * n)
    .toISOString()
    .slice(0, 10);
export const dateOf = (id) => id.slice(0, 10);
export const uid = () => crypto.randomUUID();
export const trimName = (s) => s.trim().replace(/\s+/g, " ");
export const dayOK = (s) =>
  typeof s === "string" &&
  /^20\d\d-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  plus(s, 0) === s;
export const esc = (x) =>
  String(x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export const plain = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const numeric = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const text = (x) =>
  typeof x === "string" &&
  !!x.trim() &&
  x.length <= 70 &&
  !/[\u0000-\u001f]/.test(x);
const validID = (x) =>
  typeof x === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(x);
const timeOK = (s) =>
  typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const keyOf = (date, slot) => date + "~" + slot.id;
export function requireThat(
  ok,
  message = "Invalid backup data. No changes saved.",
) {
  if (!ok) throw Error(message);
}
function only(v, keys) {
  requireThat(plain(v) && Object.keys(v).every((k) => keys.includes(k)));
}
const catalogCode = (name) =>
  Object.keys(catalog).find((k) => label(k) === name);
export const creditsFor = (r) =>
  catalog[r.cid]?.[2] ||
  catalog[catalogCode(r.name)]?.[2] ||
  (["Crop Production", "MDC", "GPB"].includes(r.name)
    ? 3
    : r.name === "NSS"
      ? 1
      : 2);
export function empty() {
  return { version: 2, group: "3-A", groups: { "3-A": newGroup() } };
}
export function newGroup() {
  return {
    slots: [],
    prior: [],
    extra: {},
    records: {},
    target: 80,
    per: 17,
    base: [],
  };
}
const courseKey = (name) => trimName(name).toLowerCase();
export const sameCourse = (a, b) =>
  a.cid === b.cid || courseKey(a.name) === courseKey(b.name);
// Retain an unambiguous ID even when a course only survives in an earlier timetable.
// Never fuse two existing courses merely because the latest template reused a name.
export function courseID(g, name) {
  const key = courseKey(name);
  const ids = new Set();
  function scan(rows) {
    for (const r of rows) if (courseKey(r.name) === key) ids.add(r.cid);
  }
  scan(g.slots);
  scan(g.base);
  scan(Object.values(g.records));
  scan(Object.values(g.extra));
  for (const v of g.prior) scan(v.slots);
  requireThat(
    ids.size <= 1,
    "Ambiguous course name. Review the earlier subjects or use a distinct code.",
  );
  return ids.values().next().value || catalogCode(name) || uid();
}
export function assignIDs(rows, g) {
  const byName = new Map(),
    byID = new Map();
  return rows.map((r) => {
    const key = courseKey(r.name);
    const cid = byName.get(key) || courseID(g, r.name);
    requireThat(
      !byID.has(cid) || byID.get(cid) === key,
      "Two template subjects share a historical ID. Review the course names first.",
    );
    byID.set(cid, key);
    byName.set(key, cid);
    return { ...r, id: uid(), cid };
  });
}
export function checkSlot(r, { remote = false, legacy = false } = {}) {
  requireThat(
    plain(r) && text(r.name) && numeric(r.d, 0, 6) && types.includes(r.type),
  );
  if (remote) {
    only(r, ["name", "type", "d", "time", "end"]);
    requireThat(types.slice(0, 2).includes(r.type) && timeOK(r.end));
  } else if (!legacy) requireThat(validID(r.id) && validID(r.cid));
  requireThat(
    (r.type === "Optional" && r.time === "" && !r.end) || timeOK(r.time),
  );
  requireThat(
    r.end === undefined || r.end === "" || (timeOK(r.end) && r.end > r.time),
    "End must be later than start.",
  );
}
export function overlaps(a, b) {
  if (!a.time || !b.time || a.d !== b.d) return false;
  if (a.time === b.time) return true;
  return a.time < b.time ? a.end > b.time : b.end > a.time;
}
export function checkWeek(slots, remote = false) {
  requireThat(
    Array.isArray(slots) &&
      slots.length <= 100 &&
      (!remote || slots.length > 0),
  );
  const ids = new Set();
  for (const [i, s] of slots.entries()) {
    checkSlot(s, { remote });
    if (!remote) {
      only(s, ["cid", "id", "name", "d", "time", "end", "type"]);
      requireThat(!ids.has(s.id));
      ids.add(s.id);
    }
    const clash = slots.slice(0, i).find((t) => overlaps(t, s));
    requireThat(
      !clash,
      "Overlapping sessions on " +
        days[s.d] +
        " near " +
        s.time +
        ". Choose another time.",
    );
  }
}
export function recurring(g, date) {
  const version = g.prior.find((v) => date < v.until);
  const bounds = version?.starts ? version : range(g);
  if (date < bounds.starts || date > bounds.ends) return [];
  return (version?.slots || g.slots).filter((s) => s.d === weekday(date));
}
export function sessions(g, date) {
  const items = new Map(recurring(g, date).map((s) => [keyOf(date, s), s]));
  for (const source of [g.extra, g.records])
    for (const [id, r] of Object.entries(source))
      if (dateOf(id) === date) items.set(id, r);
  return [...items].sort(([, a], [, b]) => a.time.localeCompare(b.time));
}
export function available(g, date, r, except) {
  requireThat(dayOK(date), "Choose a valid date.");
  const clash = sessions(g, date).find(
    ([k, s]) => k !== except && s.status !== "Cancelled" && overlaps(r, s),
  );
  requireThat(
    !clash,
    "Schedule conflict on " +
      date +
      " at " +
      clash?.[1].time +
      ". Check Day before saving.",
  );
}
// Preserve every earlier day. Once a check-in exists today, protect that full date too.
export function effective(g, now = today()) {
  const last = g.prior.at(-1)?.until || now;
  const next = Object.keys(g.records).some((id) => dateOf(id) === now)
    ? plus(now, 1)
    : now;
  return last > next ? last : next;
}
export function changeWeek(g, slots, now = today(), nextTerm) {
  checkWeek(slots);
  const until = effective(g, now);
  if (
    (g.batch || g.slots.length || g.prior.length) &&
    g.prior.at(-1)?.until !== until
  ) {
    g.prior.push({
      until,
      slots: g.slots,
      ...(g.term ? { starts: g.term.starts, ends: g.term.ends } : {}),
    });
  }
  if (nextTerm) g.term = nextTerm;
  g.slots = slots;
  // A future exception must never silently mask a new class.
  for (const [id, r] of Object.entries({ ...g.extra, ...g.records })) {
    const d = dateOf(id);
    if (d < until) continue;
    const linked = recurring(g, d).find((s) => s.id === r.id);
    if (
      linked &&
      ["time", "end", "cid", "type", "name"].every((k) => linked[k] === r[k])
    )
      continue;
    const conflict = recurring(g, d).find(
      (s) => s.id === r.id || overlaps(s, r),
    );
    requireThat(
      !conflict,
      "Existing exception on " +
        d +
        " at " +
        r.time +
        ". Resolve it in Day before changing this week.",
    );
  }
  return until;
}
export function setMark(g, id, status) {
  const date = dateOf(id);
  const r = sessions(g, date).find(([k]) => k === id)?.[1];
  requireThat(
    r && r.type !== "Optional",
    "Session changed. Review the date and try again.",
  );
  requireThat(status === "Clear" || marks.includes(status));
  if (status !== "Cancelled") available(g, date, r, id);
  if (status === "Clear") {
    delete g.records[id];
    return;
  }
  requireThat(
    status === "Cancelled" || date <= today(),
    "Future classes cannot be marked held.",
  );
  const opening = g.base.find((b) => sameCourse(b, r));
  requireThat(
    status === "Cancelled" ||
      !opening ||
      opening.through ||
      opening.p + opening.a === 0 ||
      ["Present", "Absent"].includes(g.records[id]?.status),
    "Set the missing cutoff in Past before adding another check-in for this subject.",
  );
  requireThat(
    status === "Cancelled" || !opening?.through || date > opening.through,
    "This date is covered by opening counts. Adjust their cutoff first.",
  );
  g.records[id] = { ...r, status };
}
export function summary(db) {
  const groups = Object.values(db.groups);
  const count = (k) =>
    groups.reduce((sum, g) => sum + Object.keys(g[k]).length, 0);
  return (
    groups.length +
    " group(s), " +
    count("records") +
    " saved marks including cancellations, " +
    count("base") +
    " opening rows and " +
    count("extra") +
    " one-offs"
  );
}
const groupOK = (k) =>
  typeof k === "string" && /^(?:[1-8]-[A-D]|term-20[0-9]{2}-S[1-8])$/.test(k);
export function validate(db) {
  only(db, ["version", "groups", "group"]);
  requireThat(
    db.version === 2 &&
      plain(db.groups) &&
      groupOK(db.group) &&
      Object.hasOwn(db.groups, db.group),
  );
  for (const [key, g] of Object.entries(db.groups)) {
    only(g, [
      "slots",
      "prior",
      "batch",
      "sec",
      "revision",
      "term",
      "target",
      "per",
      "base",
      "records",
      "extra",
    ]);
    requireThat(
      groupOK(key) && numeric(g.target, 1, 100) && numeric(g.per, 1, 60),
    );
    if (key.startsWith("term-")) {
      only(g.term, ["term", "title", "starts", "ends", "revision"]);
      requireThat(
        typeof g.term.term === "string" &&
          (g.term.revision === undefined ||
            numeric(g.term.revision, 1, 2147483647)),
      );
      requireThat(
        "term-" + g.term.term === key &&
          text(g.term.title) &&
          dayOK(g.term.starts) &&
          dayOK(g.term.ends) &&
          g.term.ends >= g.term.starts &&
          batches.includes(g.batch) &&
          typeof g.sec === "string" &&
          /^[A-Z][A-Z0-9_-]{0,15}$/.test(g.sec),
      );
    } else {
      requireThat(g.term === undefined);
      requireThat(
        (g.batch === undefined && g.sec === undefined) ||
          (key[0] === "3" &&
            batches.includes(g.batch) &&
            electives.includes(g.sec)),
      );
    }
    requireThat(g.revision === undefined || numeric(g.revision, 0, 2147483647));
    checkWeek(g.slots);
    requireThat(Array.isArray(g.prior) && g.prior.length <= 500);
    let last = "";
    for (const v of g.prior) {
      only(v, ["until", "slots", "starts", "ends"]);
      requireThat(
        (v.starts === undefined && v.ends === undefined && !g.term) ||
          (dayOK(v.starts) && dayOK(v.ends) && v.starts <= v.ends),
      );
      requireThat(dayOK(v.until) && v.until > last);
      last = v.until;
      checkWeek(v.slots);
    }
    requireThat(Array.isArray(g.base) && g.base.length <= 200);
    const ids = new Set(),
      names = new Set();
    for (const b of g.base) {
      only(b, [
        "cid",
        "name",
        "credits",
        "p",
        "a",
        "through",
        "theory",
        "source",
      ]);
      if (b.source !== undefined) {
        const ref = b.source;
        only(ref, [
          "term",
          "batch",
          "sec",
          "weekRevision",
          "revision",
          "held",
          "termRevision",
        ]);
        requireThat(
          ref.termRevision === undefined ||
            (g.term && numeric(ref.termRevision, 1, 2147483647)),
        );
        requireThat(
          b.through &&
            g.batch &&
            ref.term === (g.term?.term || originalTerm) &&
            batches.includes(ref.batch) &&
            (g.term
              ? typeof ref.sec === "string" &&
                /^[A-Z][A-Z0-9_-]{0,15}$/.test(ref.sec)
              : electives.includes(ref.sec)) &&
            [ref.revision, ref.weekRevision].every((v) =>
              numeric(v, 1, 2147483647),
            ) &&
            numeric(ref.held, 0, 999),
          "Invalid shared reference.",
        );
      }
      if (b.theory !== undefined) {
        only(b.theory, ["p", "a"]);
        requireThat(
          b.through &&
            numeric(b.theory.p, 0, b.p) &&
            numeric(b.theory.a, 0, b.a),
          "Invalid opening split.",
        );
      }
      requireThat(
        validID(b.cid) &&
          text(b.name) &&
          numeric(b.credits, 1, 12) &&
          [b.p, b.a].every((n) => numeric(n, 0, 999)),
      );
      requireThat(
        !ids.has(b.cid) && !names.has(trimName(b.name).toLowerCase()),
        "Duplicate opening totals. Keep one verified row per subject.",
      );
      ids.add(b.cid);
      names.add(trimName(b.name).toLowerCase());
      requireThat(
        b.through === undefined ||
          b.through === "" ||
          (dayOK(b.through) && b.through <= today()),
        "Invalid opening cutoff.",
      );
    }
    for (const b of g.base) {
      requireThat(
        !g.slots.some((s) => s.cid !== b.cid && sameCourse(b, s)),
        "Conflicting subject IDs in the opening totals and schedule. Verify the course names.",
      );
    }
    const dates = new Set();
    for (const [isMark, items] of [
      [false, g.extra],
      [true, g.records],
    ]) {
      requireThat(plain(items) && Object.keys(items).length <= 3000);
      for (const [id, r] of Object.entries(items)) {
        const day = dateOf(id);
        only(r, [
          "cid",
          "id",
          "name",
          "d",
          "time",
          "end",
          "type",
          ...(isMark ? ["status"] : []),
        ]);
        checkSlot(r);
        requireThat(
          r.type !== "Optional" &&
            dayOK(day) &&
            r.d === weekday(day) &&
            id === keyOf(day, r),
        );
        if (isMark) {
          requireThat(
            marks.includes(r.status) &&
              (r.status === "Cancelled" || day <= today()),
          );
          requireThat(
            r.status === "Cancelled" ||
              !g.base.some(
                (b) => b.through && day <= b.through && sameCourse(b, r),
              ),
            "Opening cutoff overlaps recorded attendance.",
          );
        }
        dates.add(day);
      }
    }
    const byDate = new Map();
    for (const d of dates)
      byDate.set(d, new Map(recurring(g, d).map((s) => [s.id, s])));
    for (const entries of [g.extra, g.records])
      for (const [k, r] of Object.entries(entries)) {
        const map = byDate.get(dateOf(k)),
          before = map.get(r.id);
        requireThat(
          (before &&
            entries === g.records &&
            !["cid", "time", "type", "d", "name", "end"].some(
              (f) => r[f] !== before[f],
            )) ||
            (!before && entries === g.extra),
          "Record does not match its original session.",
        );
        map.set(r.id, r);
      }
    for (const map of byDate.values()) {
      const items = [...map.values()].filter((r) => r.status !== "Cancelled");
      for (let i = 0; i < items.length; i++)
        requireThat(
          !items.slice(i + 1).some((s) => overlaps(s, items[i])),
          "Overlapping sessions in backup.",
        );
    }
  }
  requireThat(
    JSON.stringify(db).length <= 4000000,
    "Local data exceeds the backup size limit.",
  );
  return db;
}
// V1 kept a snapshot by date + start time. Preserve the original on its exact date
// even when the template subsequently moved. Ambiguous legacy overlaps are rejected.
export function migrate(raw) {
  if (raw?.version === 2) return validate(raw);
  requireThat(raw?.version === 1 && plain(raw.groups) && groupOK(raw.group));
  const db = { version: 2, group: raw.group, groups: {} };
  for (const [key, v] of Object.entries(raw.groups)) {
    requireThat(
      groupOK(key) &&
        Array.isArray(v.slots) &&
        Array.isArray(v.base) &&
        plain(v.records) &&
        plain(v.extra),
    );
    const g = (db.groups[key] = {
      ...newGroup(),
      target: v.target,
      per: v.per,
    });
    if (v.batch || v.sec)
      Object.assign(g, { batch: v.batch, sec: v.sec, revision: 0 });
    const cids = new Map();
    function cid(name) {
      if (!cids.has(name)) cids.set(name, catalogCode(name) || uid());
      return cids.get(name);
    }
    function convert(r) {
      checkSlot(r, { legacy: true });
      return {
        id: uid(),
        cid: cid(r.name),
        name: r.name,
        d: r.d,
        time: r.time,
        end: r.end ?? "",
        type: r.type,
      };
    }
    g.slots = v.slots.map(convert);
    checkWeek(g.slots);
    g.base = v.base.map((b) => ({
      name: b.name,
      cid: cid(b.name),
      p: b.p,
      a: b.a,
      credits: b.credits,
    }));
    const snapshots = new Map();
    for (const [isMark, entries] of [
      [false, v.extra],
      [true, v.records],
    ]) {
      for (const [old, r] of Object.entries(entries)) {
        const d = dateOf(old),
          slot = convert(r);
        requireThat(dayOK(d) && old === d + "T" + r.time && weekday(d) === r.d);
        const other = snapshots.get(old);
        if (other)
          requireThat(
            other.name === r.name && other.type === r.type,
            "Conflicting legacy one-off and mark.",
          );
        const current = recurring(g, d).find(
          (x) =>
            x.time === slot.time &&
            x.name === slot.name &&
            x.type === slot.type &&
            x.end === slot.end,
        );
        const s = other || (isMark && current) || slot;
        const id = keyOf(d, s);
        if (!current || other || !isMark) g.extra[id] = s;
        if (isMark) g.records[id] = { ...s, status: r.status };
        snapshots.set(old, s);
      }
    }
    // Freeze the exact legacy dates that no longer match the current template.
    for (const day of [...new Set(Object.keys(g.extra).map(dateOf))].sort()) {
      const extra = Object.entries(g.extra).filter(([k]) => dateOf(k) === day);
      const retained = g.slots.filter(
        (s) =>
          !extra.some(
            ([k, r]) =>
              s.d === r.d &&
              (overlaps(s, r) ||
                (g.records[k] && s.name === r.name && s.type === r.type)),
          ),
      );
      if (retained.length === g.slots.length) continue;
      if (g.prior.at(-1)?.until !== day)
        g.prior.push({ until: day, slots: g.slots });
      g.prior.push({ until: plus(day, 1), slots: retained });
    }
  }
  return validate(db);
}
