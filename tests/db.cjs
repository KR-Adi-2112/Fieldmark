const { fixture, id } = require("./fixture.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
async function test() {
  const { db, exec, rows, rpc, as } = await fixture();
  const { generate, batches, electives } = await import("../public/week.mjs");
  const fingerprint = await rows(
    "select md5(jsonb_agg(jsonb_build_array(term,batch,sec,revision,slots) order by term,batch,sec,revision)::text) as digest from field_private.templates",
  );
  console.log("Seed comparison", fingerprint[0].digest);
  const admin = (op, payload) => rpc(1, op, payload);
  const sel = { batch: "A1", sec: "SEA6213", term: "2026-27-S3" };
  const denied = (promise) =>
    assert.rejects(promise, (e) => e.code === "42501");
  await denied(rpc(0, "status"));
  await denied(rpc(4, "status"));
  await denied(rpc(2, "status", {}, 11));
  assert.equal((await rpc(2, "status")).allowed, false);
  assert.equal((await rpc(3, "status")).allowed, true);
  await denied(rpc(2, "week", sel));
  for (const op of ["policy", "member", "grant", "revoke", "publish", "stats"])
    await denied(rpc(3, op, sel));
  await as(3);
  for (const stmt of [
    "select * from field_private.accounts",
    "update field_private.policy set trial_days=100",
    "delete from field_private.templates",
    "select * from field_private.events",
  ])
    await denied(exec(stmt));
  for (const batch of batches)
    for (const sec of electives) {
      const week = await rpc(3, "week", { ...sel, batch, sec });
      assert.deepEqual(week.slots, generate(batch, sec));
    }
  const base = await admin("stats");
  assert.equal(base.templates, 18);
  assert.equal(base.active7, 2);
  await admin("policy", { mode: "premium", trial: 14, expected: 1 });
  await assert.rejects(
    admin("policy", { mode: "free", trial: 14, expected: 1 }),
    (e) => e.code === "40001",
  );
  assert.equal((await rpc(3, "status")).allowed, false);
  const member = id(2),
    pass = { member, expected: 0, until: "2099-01-01T00:00Z" };
  await assert.rejects(admin("grant", { ...pass, until: "2000-01-01T00:00Z" }));
  await admin("grant", pass);
  assert.equal((await admin("stats")).paid, 1);
  assert.equal((await rpc(2, "status")).allowed, true);
  await assert.rejects(admin("revoke", pass));
  await admin("revoke", { member, expected: 1 });
  await denied(rpc(2, "week", sel));
  await admin("grant", { ...pass, expected: 2 });
  await exec(
    "reset role;update field_private.accounts set paid_until=now() where not admin",
  );
  await denied(rpc(2, "week", sel));
  await admin("policy", { mode: "free", trial: 7, expected: 2 });
  assert.equal((await rpc(2, "status")).allowed, true);
  const { slots } = await rpc(2, "week", sel);
  for (const bad of [
    [],
    [{ ...slots[0], status: "Absent" }],
    [slots[0], slots[0]],
    [{ ...slots[0], end: "05:30" }],
    [{ ...slots[0], name: "SEA6 211 · wrong SEC" }],
  ])
    await assert.rejects(admin("publish", { ...sel, expected: 1, slots: bad }));
  await admin("publish", { ...sel, expected: 1, slots: slots.slice(1) });
  assert.equal((await rpc(2, "week", sel)).revision, 2);
  await assert.rejects(
    admin("publish", { ...sel, expected: 1, slots }),
    (e) => e.code === "40001",
  );
  await admin("publish", { ...sel, expected: 2, slots });
  await require("./semester.cjs")({ rpc, as, exec, rows, generate, batches });
  await exec("reset role;update field_private.accounts set admin=false");
  await denied(admin("saveHeld", {}));
  await denied(admin("stats"));
  await exec("reset role;delete from auth.sessions");
  await denied(rpc(2, "status"));
  await db.close();
  console.log(
    "DB passed · 18 templates, identity, role, grant/expiry, trial, stats, validation, stale revision, revocation",
  );
  if (fs.existsSync("server/upgrade.sql")) {
    const up = await fixture(true);
    assert.equal((await up.rpc(1, "stats")).templates, 18);
    await up.exec("reset role");
    assert.equal((await up.rows("select * from field_legacy.weeks")).length, 1);
    await up.db.close();
    console.log("v1 migration passed");
  }
}
test().catch((e) => {
  console.error(e.code, e.message, e.where, e.stack?.slice(0, 500));
  process.exit(1);
});
