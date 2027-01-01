import { stats } from "./public/math.mjs";
import assert from "node:assert/strict";
for (let t = 1; t <= 100; t++)
  for (let n = 0; n <= 50; n++)
    for (let p = 0; p <= n; p++) {
      const s = stats(
        [
          ...Array(p).fill("Present"),
          ...Array(n - p).fill("Absent"),
          "Cancelled",
          "Unrecorded",
          undefined,
        ],
        t,
      );
      assert.equal(s.n, n);
      assert.equal(s.p, p);
      if (!n) {
        assert.equal(s.percent, "—");
        continue;
      }
      const k = Number(s.hint.split(" ").pop());
      if (p * 100 >= t * n)
        assert(p * 100 >= t * (n + k) && p * 100 < t * (n + k + 1));
      else if (t === 100) assert.equal(s.hint, "100% unreachable");
      else
        assert(
          (p + k) * 100 >= t * (n + k) && (p + k - 1) * 100 < t * (n + k - 1),
        );
    }
console.log("132600 cases passed");
import { plan } from "./public/math.mjs";
for (const [credits, limit] of [
  [1, 3],
  [2, 6],
  [3, 10],
])
  assert.equal(plan(credits, 17, 80).limit, limit);
assert.equal(plan(2, 15, 85).min, 26);
const live=stats([...Array(12).fill('Present'),...Array(3).fill('Absent'),'Cancelled',...Array(4).fill('Unrecorded')],80)
assert.equal(live.percent,'80%')
assert.equal(live.n,15)
assert.equal(live.p,12)
