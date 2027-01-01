// Revised tentative timetable, GKVK II B.Sc. Agriculture 2026–27, pp. 1–2.
// Codes retain the space printed in the source. HRT follows the grid.
export const catalog = {
  E: ["AEX6 211", "Fundamentals of Extension Education", 2],
  C: ["AGR6 211", "Crop Production Technology-1 (Kharif Crops)", 3],
  F: ["AGR6 212", "Principles and Practice of Natural Farming", 2],
  P: ["PAT6 211", "Fundamentals of Nematology", 2],
  G: ["GPB6 211", "Principles of Genetics", 3],
  H: ["HRT6 211", "Production Technology of Fruit and Plantation Crops", 2],
  M: ["MDC6 211", "Entrepreneurship Development and Business Management", 3],
  N: [
    "NCC6 211 / NSS6 211",
    "National Cadet Corps / National Service Scheme",
    1,
  ],
  SEA6211: ["SEA6 211", "Beneficial Insect Farming", 2],
  SEA6212: ["SEA6 212", "Horticulture Nursery Management", 2],
  SEA6213: ["SEA6 213", "Soil Health Clinic-Soil, Plant & Water Analysis", 2],
};
export const electives = ["SEA6211", "SEA6212", "SEA6213"];
export const batches = ["A1", "A2", "B1", "B2", "C1", "C2"];
export const label = (k) => catalog[k].slice(0, 2).join(" · ");
