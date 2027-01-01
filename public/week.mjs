import { label, batches, electives } from "./courses.mjs";
export * from "./courses.mjs";
// Columns in batches order for practicals, A/B/C for theory.
// S is the section SEC. Dash means no printed course.
const grid = [
  ["CMGPF-", "PFH", "EMC", "SSNCEG"],
  ["MCPG-F", "HMP", "FEG", "SSCNGE"],
  ["FHCMHP", "GGG", "CHM", "EGSSNC"],
  ["HFMCPH", "MPM", "GGE", "-ESSCN"],
  ["GPFHCM", "MCF", null, "NCE-SS"],
  ["P-HFMC", null, null, "CN-ESS"],
];
export function generate(batch, sec) {
  if (!batches.includes(batch) || !electives.includes(sec))
    throw Error("Invalid choice");
  const slots = [],
    i = batches.indexOf(batch);
  grid.forEach((row, j) =>
    row.forEach((col, k) => {
      if (!col) return;
      const theory = k === 1 || k === 2;
      let code = col[theory ? Math.floor(i / 2) : i];
      if (code === "-") return;
      if (code === "S") code = sec;
      const [time, end] = (
        j === 5
          ? k === 0
            ? "08:45 10:45"
            : "11:00 13:00"
          : [
              "09:15 11:15",
              "11:30 12:30",
              "13:30 14:30",
              j === 4 ? "13:30 15:30" : "14:45 16:45",
            ][k]
      ).split(" ");
      slots.push({
        d: j + 1,
        time,
        end,
        name: label(code),
        type: theory ? "Theory" : "Practical",
      });
    }),
  );
  return slots;
}
