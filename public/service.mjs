// Replaced at build time. This module and the grid are never shipped in production.
import { generate } from "./week.mjs";
export const production = false;
export function boot(open) {
  return open("demo");
}
export function writable() {
  return true;
}
export function accountPanel() {}
export function getWeek(batch, sec) {
  return { revision: 1, slots: generate(batch, sec) };
}

export function terms() {
  return [];
}
export function sharedCounts() {
  return [];
}
