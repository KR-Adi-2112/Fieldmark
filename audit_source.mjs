// Independent per-course expectations by section and batch, keyed to the source PDF.
// Each two-digit entry is a weekday (Mon=1) plus a position in that day's row.
import assert from "node:assert/strict";
import { generate } from "./public/week.mjs";
import { stats, plan } from "./public/math.mjs";
const terms = {
  "AEX6 211": ["13", "23", "43", "34", "44", "53", "62", "14", "24"],
  "AGR6 211": [
    "33",
    "52",
    "13",
    "11 62",
    "21 53",
    "24 31",
    "14 41",
    "44 51",
    "34 61",
  ],
  "AGR6 212": ["23", "12", "52", "31", "41", "51", "61", "11", "21"],
  "GPB6 211": ["32 43", "32 43", "23 32", "51", "34", "11", "21", "24", "14"],
  "MDC6 211": ["42 52", "13 22", "33 42", "21", "11", "41", "31", "61", "51"],
  "HRT6 211": ["22", "33", "12", "41", "31", "61", "51", "31", "41"],
  "PAT6 211": ["12", "42", "22", "61", "51", "21", "11", "41", "31"],
  "NCC6 211 / NSS6 211": ["", "", "", "53", "62", "14", "24", "34", "44"],
  SEC: ["", "", "", "14 24", "14 24", "34 44", "34 44", "53 62", "53 62"],
};
let checked = 0;
for (const [i, batch] of ["A1", "A2", "B1", "B2", "C1", "C2"].entries()) {
  for (const sec of ["SEA6 211", "SEA6 212", "SEA6 213"]) {
    const schedule = generate(batch, sec.replace(" ", ""));
    assert.equal(schedule.length, 20);
    const expected = [];
    for (const [code, list] of Object.entries(terms)) {
      for (const [idx, type] of [
        [Math.floor(i / 2), "Theory"],
        [i + 3, "Practical"],
      ]) {
        for (const point of list[idx].split(" ").filter(Boolean)) {
          const [d, pos] = point.split("").map(Number);
          const range = (
            d === 6
              ? ["08:45–10:45", "11:00–13:00"]
              : d === 5
                ? ["09:15–11:15", "11:30–12:30", "13:30–15:30"]
                : ["09:15–11:15", "11:30–12:30", "13:30–14:30", "14:45–16:45"]
          )[pos - 1];
          expected.push([d, range, code === "SEC" ? sec : code, type]);
        }
      }
    }
    assert.deepEqual(
      schedule
        .map((r) => [r.d, r.time + "–" + r.end, r.name.split(" · ")[0], r.type])
        .sort(),
      expected.sort(),
      batch + sec,
    );
    checked += schedule.length;
  }
}
console.log(
  "Passed independent PDF fixture for",
  checked,
  "session placements",
);
let plans = 0;
for (let c = 1; c <= 12; c++)
  for (let s = 1; s <= 60; s++)
    for (let t = 1; t <= 100; t++) {
      const { total, min, limit } = plan(c, s, t);
      assert.equal(total, c * s);
      assert(min * 100 >= total * t && (min - 1) * 100 < total * t);
      assert.equal(limit, total - min);
      plans++;
    }
console.log(plans, "plan boundaries passed");
for (const [p, n, expected] of [
  [0, 51, "0%"],
  [40, 51, "78.4%"],
  [41, 51, "80.3%"],
  [799, 1000, "79.9%"],
  [800, 1000, "80%"],
  [999, 999, "100%"],
]) {
  const s = stats(
    [
      ...Array(p).fill("Present"),
      ...Array(n - p).fill("Absent"),
      "Cancelled",
      "Unrecorded",
    ],
    80,
  );
  assert.equal(s.percent, expected);
}
console.log("Passed larger-count display cases");
