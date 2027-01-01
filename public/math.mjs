export function stats(values, t, opening = []) {
  const p =
    opening.reduce((n, b) => n + b.p, 0) +
    values.filter((x) => x === "Present").length;
  const n =
    p +
    opening.reduce((n, b) => n + b.a, 0) +
    values.filter((x) => x === "Absent").length;
  const margin = 100 * p - t * n;
  return {
    p,
    n,
    percent: n ? Math.floor((1000 * p) / n) / 10 + "%" : "—",
    hint: !n
      ? "No counted classes"
      : margin >= 0
        ? "Can miss " + Math.floor(margin / t)
        : t === 100
          ? "100% unreachable"
          : "Attend next " + Math.ceil(-margin / (100 - t)),
  };
}
export function plan(credits, per, target) {
  const total = credits * per,
    min = Math.ceil((total * target) / 100);
  return { total, min, limit: total - min };
}
