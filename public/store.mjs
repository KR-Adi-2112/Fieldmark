import { empty, validate, migrate, uid, requireThat } from "./domain.mjs";
const legacy = "fieldmark-demo-v1";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const conflict =
  "Another tab changed these data. Nothing was overwritten. Review the latest values and try again.";
const timeline = (g) => [g.slots, g.prior, g.batch, g.sec, g.term, g.revision];
export function merge(original, draft, latest) {
  const out = structuredClone(latest);
  const choose = (a, b, c) => {
    if (same(a, b)) return c;
    if (same(a, c) || same(b, c)) return b;
    throw Error(conflict);
  };
  out.group = choose(original.group, draft.group, latest.group);
  for (const [key, next] of Object.entries(draft.groups)) {
    const base = original.groups[key],
      current = latest.groups[key];
    if (same(base, next)) continue;
    if (!base || !current) {
      out.groups[key] = choose(base, next, current);
      continue;
    }
    const g = out.groups[key];
    // A conflicting schedule or baseline change must be consciously reviewed.
    if (
      !same(timeline(base), timeline(current)) ||
      !same(timeline(base), timeline(next))
    ) {
      const rest = ({ target, per, ...r }) => r;
      if (!same(rest(base), rest(next)) && !same(rest(base), rest(current)))
        throw Error(conflict);
    }
    for (const field of [
      "target",
      "per",
      "batch",
      "sec",
      "revision",
      "term",
      "slots",
      "prior",
      "base",
    ]) {
      const v = choose(base[field], next[field], current[field]);
      if (v === undefined) delete g[field];
      else g[field] = v;
    }
    for (const field of ["extra", "records"])
      for (const id of new Set([
        ...Object.keys(base[field]),
        ...Object.keys(next[field]),
      ])) {
        const v = choose(base[field][id], next[field][id], current[field][id]);
        if (v === undefined) delete g[field][id];
        else g[field][id] = v;
      }
  }
  return validate(out);
}
export function openStore(scope, onExternal) {
  let handle,
    seen = null,
    channel;
  const dbname = "fieldmark-2:" + scope;
  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(dbname, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("data");
      req.onsuccess = () => {
        handle = req.result;
        handle.onversionchange = () => handle.close();
        resolve();
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () =>
        reject(Error("Close other Fieldmark tabs to finish opening storage."));
    });
  }
  function tx(mode, key, fn) {
    return new Promise((resolve, reject) => {
      const t = handle.transaction("data", mode),
        store = t.objectStore("data"),
        req = store.get(key);
      let value, failure;
      req.onsuccess = () => {
        try {
          value = fn(req.result, store);
        } catch (e) {
          failure = e;
          t.abort();
        }
      };
      t.oncomplete = () => resolve(value);
      t.onabort = () => reject(failure || t.error || Error("Write failed"));
    });
  }
  const readRow = (k = "current") => tx("readonly", k, (r) => r);
  async function read() {
    if (!handle) await open();
    if (!channel && "BroadcastChannel" in globalThis) {
      channel = new BroadcastChannel(dbname);
      channel.onmessage = () => onExternal();
    }
    let row = await readRow();
    if (row === undefined) {
      const v1 = scope === "demo" && localStorage.getItem(legacy);
      const first = v1 ? migrate(JSON.parse(v1)) : empty();
      row = await tx("readwrite", "current", (cur, s) => {
        if (cur !== undefined) return cur;
        const initial = { rev: 1, epoch: uid(), data: first };
        s.put(initial, "current");
        return initial;
      });
    }
    requireThat(
      Number.isSafeInteger(row.rev) && row.epoch,
      "Invalid saved version. Use recovery.",
    );
    validate(row.data);
    seen = row;
    return structuredClone(row.data);
  }
  async function save(draft, replace = false) {
    validate(draft);
    const next = await tx("readwrite", "current", (cur, s) => {
      let data = draft;
      if (!seen) {
        requireThat(
          replace && same(cur, recoveryRow),
          "Storage changed. Reload before recovery.",
        );
      } else {
        requireThat(cur && cur.epoch === seen.epoch, conflict);
        if (cur.rev !== seen.rev) {
          requireThat(!replace, conflict);
          data = merge(seen.data, draft, validate(cur.data));
        }
      }
      if (replace && cur !== undefined) s.put(cur, "previous");
      const next = {
        epoch: replace ? uid() : cur.epoch,
        rev: Number.isSafeInteger(cur?.rev) ? cur.rev + 1 : 1,
        data,
      };
      s.put(next, "current");
      return next;
    });
    seen = next;
    channel?.postMessage("refresh");
    return structuredClone(next.data);
  }
  let recoveryRow;
  return {
    read,
    save,
    async raw() {
      seen = null;
      if (handle) recoveryRow = await readRow();
      if (recoveryRow !== undefined)
        return JSON.stringify(recoveryRow?.data ?? recoveryRow);
      return scope === "demo" ? localStorage.getItem(legacy) : null;
    },
    async previous() {
      const row = await readRow("previous");
      requireThat(row, "No previous restore snapshot on this device.");
      return validate(row.data);
    },
    async stale() {
      if (!seen) return false;
      const row = await readRow();
      return row?.rev !== seen.rev || row.epoch !== seen.epoch;
    },
  };
}
