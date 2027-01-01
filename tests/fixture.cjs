// Disposable SQL sandbox. The hosted auth schema and request context are simulated.
const { PGlite } = require("@electric-sql/pglite");
const fs = require("node:fs");
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
async function fixture(upgrade = false) {
  const db = new PGlite();
  const exec = (s) => db.exec(s);
  const rows = async (s, args) => (await db.query(s, args)).rows;
  await exec(`create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid primary key,created_at timestamptz,email text,email_confirmed_at timestamptz,banned_until timestamptz,deleted_at timestamptz);
 create table auth.sessions(id uuid primary key,user_id uuid);
 create function auth.uid() returns uuid language sql as $$ select current_setting('audit.user_id')::uuid $$;
 create function auth.jwt() returns jsonb language sql as $$ select jsonb_build_object('session_id',current_setting('audit.session_id')) $$;`);
  for (let n = 1; n <= 6; n++)
    await exec(
      `insert into auth.users values('${id(n)}',now()-interval '${n === 3 ? 1 : 20} days','test${n}@example.invalid',${n === 4 ? "null" : "now()"},null,null);insert into auth.sessions values('${id(n + 10)}','${id(n)}')`,
    );
  if (upgrade) {
    await exec(fs.readFileSync("tests/v1.sql", "utf8"));
    await exec(
      `insert into field_private.accounts(id,admin) values('${id(1)}',true);insert into public.weeks values(3,'A','[]')`,
    );
  }
  await exec(
    fs.readFileSync(upgrade ? "server/upgrade.sql" : "access.sql", "utf8"),
  );
  await exec(fs.readFileSync("server/seed.sql", "utf8"));
  await exec(fs.readFileSync("server/semester.sql", "utf8"));
  if (!upgrade)
    await exec(
      `insert into field_private.accounts(id,admin) values('${id(1)}',true)`,
    );
  const as = async (n, sid = n + 10) =>
    exec(
      `reset role; set audit.user_id='${id(n)}';set audit.session_id='${id(sid)}';set role ${n ? "authenticated" : "anon"}`,
    );
  const rpc = async (n, op, payload = {}, sid = n + 10) => {
    await as(n, sid);
    return (
      await rows("select public.fieldmark($1,$2::jsonb) as result", [
        op,
        JSON.stringify(payload),
      ])
    )[0].result;
  };
  return { db, exec, rows, as, rpc };
}
module.exports = { fixture, id };
