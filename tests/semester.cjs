const assert = require("node:assert/strict");
module.exports = async ({ rpc, as, exec, rows, generate, batches }) => {
  const denied = (promise) =>
    assert.rejects(promise, (e) => e.code === "42501");
  const stale = (promise) => assert.rejects(promise, (e) => e.code === "40001");
  const owner = (op, p) => rpc(1, op, p);
  const student = (op, p) => rpc(2, op, p);
  const orig = {
    term: "2026-27-S3",
    batch: "A1",
    sec: "SEA6213",
    weekRevision: 3,
  };
  const through = "2026-12-26",
    scope = { ...orig, through };
  const names = generate("A1", "SEA6213").map((r) => r.name);
  const counts = { [names[0]]: 15, [names[1]]: 0 };
  const payload = { ...scope, counts, verified: true, expected: 0 };
  for (const op of ["saveTerm", "saveHeld", "publish"])
    await denied(student(op, payload));
  for (const n of [0, 4])
    for (const op of ["terms", "heldDates", "held", "saveHeld", "saveTerm"])
      await denied(rpc(n, op, scope));
  await denied(rpc(1, "saveHeld", payload, 12));
  await as(2);
  for (const table of ["terms", "all_weeks", "term_weeks", "held_counts"]) {
    await denied(exec("select * from field_private." + table));
    if (table !== "all_weeks")
      await denied(exec("delete from field_private." + table));
  }
  assert.deepEqual(await student("heldDates", orig), []);
  assert.equal((await student("terms"))[0].published.length, 18);
  for (const override of [
    { counts: { absent: 3 } },
    { counts: { [names[0]]: { held: 3, absent: 2 } } },
    { counts: {} },
    { verified: false },
    { verified: null },
    { verified: "true" },
    { present: 3 },
    { through: "2026-09-29" },
    { through: "2099-01-01" },
    { batch: "D1" },
    { sec: "ZZZ" },
    { term: "unknown" },
  ])
    await assert.rejects(owner("saveHeld", { ...payload, ...override }));
  for (const v of [1000, -1, 1.5, "3", "", false, null, []])
    await assert.rejects(
      owner("saveHeld", { ...payload, counts: { [names[0]]: v } }),
    );
  await stale(owner("saveHeld", { ...payload, weekRevision: 2 }));
  assert.equal((await owner("saveHeld", payload)).revision, 1);
  await stale(owner("saveHeld", payload));
  await assert.rejects(student("held", { ...scope, missed: 1 }));
  assert.deepEqual(await student("heldDates", orig), [through]);
  const got = await student("held", scope);
  assert.deepEqual(got.counts, counts);
  assert.equal(got.revision, 1);
  assert.deepEqual(
    Object.keys(got).sort(),
    [...Object.keys(scope), "revision", "counts", "updated"].sort(),
  );
  for (const extra of [
    { through: "2026-12-25" },
    { batch: "A2", weekRevision: 1 },
    { sec: "SEA6212", weekRevision: 1 },
  ]) {
    assert.deepEqual(
      (await student("held", { ...scope, ...extra })).counts,
      {},
    );
  }
  const corrected = { [names[0]]: 16 };
  await owner("saveHeld", { ...payload, expected: 1, counts: corrected });
  assert.deepEqual((await student("held", scope)).counts, corrected);
  await owner("saveHeld", { ...payload, expected: 2, counts: {} });
  assert.deepEqual(await student("heldDates", orig), []);
  await owner("saveHeld", { ...payload, expected: 3 });
  await owner("publish", {
    term: orig.term,
    batch: orig.batch,
    sec: orig.sec,
    expected: 3,
    slots: generate("A1", "SEA6213"),
  });
  await stale(student("held", scope));
  assert.deepEqual(
    await student("heldDates", { ...orig, weekRevision: 4 }),
    [],
  );
  console.log(
    "PASS held-only schema, admin/denial checks, exact scopes, no default snapshot, revisions, correction and withdrawal",
  );
  const term = "2027-S4",
    choices = {
      OPT1: "Elective One",
      OPT2: "Elective Two",
      OPT3: "Elective Three",
    };
  const fresh = {
    term,
    title: "Semester four",
    starts: "2027-02-10",
    ends: "2027-07-22",
    choices,
    expected: 0,
  };
  for (const change of [
    { term: "2026-27-S3" },
    { choices: {} },
    { choices: { foo: null } },
    { choices: { BAD: "" } },
    { ends: "2026-10-01" },
    { admin: true },
  ]) {
    await assert.rejects(owner("saveTerm", { ...fresh, ...change }));
  }
  await owner("saveTerm", fresh);
  await stale(owner("saveTerm", fresh));
  assert.equal((await student("terms")).length, 1);
  assert.equal((await owner("terms")).length, 2);
  const dest = { term, batch: "B1", sec: "OPT1" };
  await assert.rejects(student("week", dest));
  assert.deepEqual((await owner("week", dest)).slots, []);
  const subject = {
    name: "NEW401 · Soil",
    d: 2,
    time: "09:00",
    end: "11:00",
    type: "Practical",
  };
  const pub = { ...dest, expected: 0, termRevision: 1, slots: [subject] };
  for (const bad of [
    [],
    [subject, subject],
    [{ ...subject, d: 7 }],
    [{ ...subject, name: "OPT2 · Wrong" }],
    [{ ...subject, name: "OPT2 | Wrong" }],
    [{ ...subject, name: "opt2 Wrong" }],
    [{ ...subject, type: "Bad" }],
    [{ ...subject, absent: 1 }],
    [{ ...subject, name: "" }],
  ])
    await assert.rejects(owner("publish", { ...pub, slots: bad }));
  await denied(student("publish", pub));
  for (const batch of batches)
    for (const [sec, title] of Object.entries(choices)) {
      const slots = [
        subject,
        { ...subject, d: 1, type: "Theory", name: sec + " · " + title },
      ];
      await owner("publish", { ...pub, batch, sec, slots });
      const match = await student("week", { term, batch, sec });
      assert.deepEqual(match.slots, slots);
      assert.equal(match.meta.title, fresh.title);
    }
  assert.equal((await owner("stats")).templates, 36);
  assert.equal(
    (await student("terms")).find((t) => t.term === term).published.length,
    18,
  );
  await assert.rejects(
    owner("saveTerm", { ...fresh, choices: { OPT2: "A" }, expected: 1 }),
  );
  await owner("saveTerm", { ...fresh, title: "Updated", expected: 1 });
  await stale(owner("publish", { ...pub, expected: 1 }));
  await owner("publish", { ...pub, expected: 1, termRevision: 2 });
  const updated = await student("week", dest);
  assert.equal(updated.revision, 2);
  assert.equal(updated.meta.title, "Updated");
  assert.equal((await student("week", orig)).revision, 4);
  const earlier = {
    ...fresh,
    term: "2025-S4",
    starts: "2025-01-01",
    ends: "2025-06-01",
  };
  await owner("saveTerm", earlier);
  const unit = { ...dest, term: earlier.term };
  await owner("publish", {
    ...pub,
    ...unit,
    slots: [{ ...subject, name: "OPT20 · Similar code" }],
  });
  const exact = {
    ...unit,
    termRevision: 1,
    weekRevision: 1,
    through: "2025-05-01",
  };
  const held = {
    ...exact,
    verified: true,
    expected: 0,
    counts: { "OPT20 · Similar code": 9 },
  };
  await owner("saveHeld", held);
  await stale(student("held", { ...exact, termRevision: undefined }));
  await stale(student("held", { ...exact, weekRevision: "1" }));
  await denied(student("saveHeld", held));
  await exec("reset role");
  const before = await rows(
    "select (select count(*) from field_private.accounts where admin) admins,(select count(*) from field_private.held_counts) snapshots,(select count(*) from field_private.all_weeks) weeks",
  );
  await exec(require("node:fs").readFileSync("server/semester.sql", "utf8"));
  assert.deepEqual(
    await rows(
      "select (select count(*) from field_private.accounts where admin) admins,(select count(*) from field_private.held_counts) snapshots,(select count(*) from field_private.all_weeks) weeks",
    ),
    before,
  );
  assert.deepEqual((await student("held", exact)).counts, held.counts);
  assert.deepEqual(await student("week", dest), updated);
  assert.equal((await student("week", orig)).revision, 4);
  await denied(rpc(0, "terms"));
  await denied(student("saveHeld", held));
  await as(2);
  await denied(exec("select * from field_private.held_counts"));
  await owner("saveTerm", { ...earlier, starts: "2025-01-07", expected: 1 });
  await stale(student("held", exact));
  await stale(owner("saveHeld", { ...held, expected: 1 }));
  const newer = { ...exact, termRevision: 2 };
  assert.deepEqual((await student("held", newer)).counts, {});
  await owner("saveHeld", { ...held, termRevision: 2 });
  assert.deepEqual((await student("held", newer)).counts, held.counts);
  await owner("publish", { ...pub, ...unit, termRevision: 2, expected: 1 });
  await owner("saveTerm", { ...earlier, ends: "2025-04-01", expected: 2 });
  await exec("reset role");
  const rollback = require("node:fs").readFileSync(
    "server/rollback-preview.sql",
    "utf8",
  );
  await exec(rollback);
  await denied(exec("set role anon; select public.fieldmark('status')"));
  await assert.rejects(student("terms"));
  await as(2);
  await denied(exec("select field_private.dispatch_rc('terms','{}'::jsonb)"));
  assert.equal((await student("week", orig)).revision, 4);
  await exec("reset role");
  await exec(require("node:fs").readFileSync("server/semester.sql", "utf8"));
  assert.equal((await student("week", unit)).revision, 2);
  console.log(
    "PASS migration replay, role preservation, changed semester boundaries, obsolete snapshots, legacy RPC rollback and reapply",
  );
  await exec(
    "reset role;update field_private.policy set mode='premium';update field_private.accounts set paid_until=null where not admin",
  );
  for (const op of ["terms", "held", "heldDates", "week"])
    await denied(student(op, dest));
  console.log(
    "PASS new term, 18 future combinations, missing/incorrect choices, semester and template conflicts, expiry",
  );
};
