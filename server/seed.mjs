import { generate, batches, electives } from "../public/week.mjs";
import { checkWeek } from "../public/domain.mjs";
console.log("begin;");
for (const batch of batches)
  for (const sec of electives) {
    const slots = generate(batch, sec);
    checkWeek(slots, true);
    console.log(
      `insert into field_private.templates(term,batch,sec,revision,slots) values('2026-27-S3','${batch}','${sec}',1,'${JSON.stringify(slots).replaceAll("'", "''")}'::jsonb) on conflict do nothing;`,
    );
  }
console.log("commit;");
