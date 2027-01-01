import { generate, batches, electives, label } from "./public/week.mjs";
import assert from "node:assert/strict";
const checks = {
  A1: "CPE S MHF S FGC E HMG - GMN PC",
  A2: "MPE S CHF S HGC G FMG E PMC -N",
  B1: "GFM N PME C CGH S MPG S FCE H-",
  B2: "PFM C GME N MGH S CPG S HC- FE",
  C1: "FHC E -PG G HGM N PME C CFS MS",
  C2: "-HC G FPG E PGM C HME N MFS CS",
};
for (const batch of batches)
  for (const elective of electives) {
    const slots = generate(batch, elective);
    assert.equal(slots.length, 20);
    assert.equal(slots.filter((s) => s.type === "Theory").length, 9);
    assert.equal(slots.filter((s) => s.name === label(elective)).length, 2);
    const codes = [...checks[batch].replace(/[ -]/g, "")].map((c) =>
      label(c === "S" ? elective : c),
    );
    assert.deepEqual(
      slots.map((s) => s.name),
      codes,
      batch,
    );
    for (const [i, s] of slots.entries()) {
      assert(s.name.length <= 70 && s.end > s.time);
      assert(
        !slots
          .slice(i + 1)
          .some((t) => s.d === t.d && s.time < t.end && t.time < s.end),
      );
    }
    for (const [k, count] of Object.entries({
      P: 2,
      E: 2,
      C: 3,
      F: 2,
      M: 3,
      G: 3,
      H: 2,
      N: 1,
    }))
      assert.equal(
        slots.filter((s) => s.name === label(k)).length,
        count,
        batch + k,
      );
  }
assert.throws(() => generate("D1", "SEA6211"));
console.log("18 combinations passed");
