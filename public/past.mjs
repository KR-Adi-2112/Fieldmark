import {
  esc,
  dayOK,
  today,
  creditsFor,
  sameCourse,
  dateOf,
  range,
  originalTerm,
  requireThat,
} from "./domain.mjs";
import { stats } from "./math.mjs";
import { sharedCounts, production } from "./service.mjs";

export function openingByType(base, type) {
  if (type === "Combined") return base;
  return base
    .filter((b) => b.theory)
    .map((b) =>
      type === "Theory"
        ? b.theory
        : { p: b.p - b.theory.p, a: b.a - b.theory.a },
    );
}
const count = (x) => typeof x === "string" && /^[0-9]{1,3}$/.test(x);
function pair(held, missed) {
  requireThat(
    count(held) && count(missed),
    "Enter held and your missed count (0–999). Type 0 if none.",
  );
  requireThat(+missed <= +held, "Missed cannot exceed held.");
  return { p: +held - +missed, a: +missed };
}
export function rowFor(g, c, through, { held, missed, split, th, tm }) {
  const bounds = range(g);
  requireThat(
    dayOK(through) &&
      through >= bounds.starts &&
      through <= today() &&
      through <= bounds.ends,
    "Choose a cutoff in this semester, no later than today.",
  );
  const result = {
    cid: c.cid,
    name: c.name,
    credits: g.base.find((b) => b.cid === c.cid)?.credits ?? creditsFor(c),
    through,
    ...pair(held, missed),
  };
  if (split) {
    result.theory = pair(th, tm);
    requireThat(
      result.theory.p <= result.p && result.theory.a <= result.a,
      "Theory and practical figures do not add up.",
    );
  }
  const clash = Object.entries(g.records).find(
    ([id, r]) =>
      sameCourse(c, r) && r.status !== "Cancelled" && dateOf(id) <= through,
  );
  requireThat(
    !clash,
    "A check-in on " +
      dateOf(clash?.[0] || "") +
      " overlaps. Use an earlier cutoff or correct that log first.",
  );
  return result;
}
const field = (key, name) =>
  `<label>${name}<input name="${key}" autocomplete=off inputmode=numeric pattern="[0-9]{1,3}" maxlength=3 placeholder="—"></label>`;
const act = (key, name) =>
  `<button type=button data-past="${key}">${name}</button>`;
const line = (s) => s.p + " / " + s.n + " held · " + s.percent;
export function sourceNote(row) {
  const ref = row.source;
  if (!ref) return "";
  return (
    "<small>Admin reference · Unofficial · " +
    esc(ref.term + " · " + ref.batch + " · " + ref.sec) +
    " · timetable " +
    ref.weekRevision +
    " · snapshot " +
    ref.revision +
    (row.p + row.a !== ref.held
      ? " · Held edited locally from " + ref.held
      : "") +
    "</small>"
  );
}
function section(c, g) {
  const old = g.base.find((r) => r.cid === c.cid);
  return `<fieldset data-row="${esc(c.cid)}"><legend>${esc(c.name)}</legend>
 ${old && (old.through || old.p + old.a) ? `<small>Saved through ${old.through || "unknown date"} · ${old.p + old.a} held · ${old.a} missed</small>${sourceNote(old)}<div class=row>${act("edit", "Edit saved")}<button type=button data-act="forget-${esc(c.cid)}">Clear saved</button></div>` : ""}
 <div class=pair>${field("held", "Held")}${field("missed", "I missed")}</div>
 <details><summary>Split by type if known</summary>
 <label class=toggle><input type=checkbox name=split>I know the full breakdown</label>
 <div class=pair hidden>${field("th", "Theory held")}${field("tm", "Theory missed")}</div>
 <small>Anything left is practical. Leave off to count combined only.</small></details>
 <output></output>${act("reset", "Skip this subject")}
 </fieldset>`;
}
export function pastPage(g, courses, can) {
  const { starts, ends } = range(g),
    max = ends < today() ? ends : today();
  return `<h2>Past attendance</h2>Copy your paper totals through one day, including that day. Count each class once. Leave unknown subjects blank.
 ${
   !can
     ? ""
     : !courses.length
       ? "<article>Add a subject in Week first.</article>"
       : max < starts
         ? "<article>This semester hasn’t started.</article>"
         : `
 ${g.base.some((b) => !b.through && b.p + b.a > 0) ? "<article>Some earlier totals have no cutoff. Choose Edit saved, set the last covered date and save to enable new check-ins for those subjects.</article>" : ""}
 <form id=past autocomplete=off><label>Through date<input type=date required min="${starts}" max="${max}" name=cutoff></label>
 ${
   production && g.batch && g.revision
     ? `<details id=shortcut><summary>Get shared classes held</summary>
 <strong>${esc(g.term?.title || originalTerm)} · ${esc(g.batch)} · ${esc(g.sec)}</strong>
 <p>Admin-verified, unofficial. Only classes held are shared. Add your own missed counts here on your phone.</p>
 ${act("find", "Check available dates")}<div id=dates></div></details>`
     : ""
 }
 <small id=source>Manual entry · Private on this device. Enter 0 for no absences.</small>
 ${courses.map((c) => section(c, g)).join("")}
 <div id=preview class=info role=status></div>
 <button class=Present>Save past attendance</button>
 <small>Each completed subject replaces its earlier opening counts. Other subjects and daily check-ins stay unchanged.</small></form>`
 }`;
}

export function bindPast(form, g, courses) {
  const fields = [...form.querySelectorAll("fieldset")],
    cut = form.elements.cutoff;
  const scope = {
    term: g.term?.term || originalTerm,
    batch: g.batch,
    sec: g.sec,
    weekRevision: g.revision,
    ...(g.term ? { termRevision: g.term.revision } : {}),
  };
  const source = form.querySelector("#source"),
    manual = source.textContent;
  const sharedLabel = [scope.term, scope.batch, scope.sec].join(" · ");
  let loaded = "";
  const references = new Map();
  const clear = (f) => {
    references.delete(f);
    for (const el of f.querySelectorAll("input"))
      if (el.type === "checkbox") el.checked = false;
      else el.value = "";
    f.querySelector("details").open = false;
  };
  function preview(strict = false) {
    const rows = [],
      errors = [];
    fields.forEach((f, i) => {
      const c = courses[i],
        { held, missed, split, th, tm } = f.elements;
      const out = f.querySelector("output");
      const touched = held.value !== "" || missed.value !== "" || split.checked;
      f.querySelector("details .pair").hidden = !split.checked;
      th.disabled = tm.disabled = !split.checked;
      f.querySelector('[data-past="reset"]').hidden = !touched;
      out.textContent = "";
      if (!touched) return;
      try {
        const row = rowFor(g, c, cut.value, {
          held: held.value,
          missed: missed.value,
          split: split.checked,
          th: th.value,
          tm: tm.value,
        });
        const logs = Object.values(g.records)
          .filter((r) => r.cid === c.cid)
          .map((r) => r.status);
        out.textContent =
          "After save · " +
          line(stats(logs, g.target, [row])) +
          (row.theory
            ? " · Practical " +
              (row.p - row.theory.p) +
              "/" +
              (+held.value - +th.value)
            : "");
        const ref = references.get(f);
        if (ref) {
          requireThat(
            cut.value === ref.through,
            "This shared total is tied to " +
              ref.through +
              ". Skip this row and enter the new date’s totals manually.",
          );
          row.source = ref.source;
        }
        rows.push(row);
      } catch (e) {
        out.textContent = e.message;
        errors.push(c.name + " · " + e.message);
      }
    });
    const base = g.base
      .filter((b) => !rows.some((r) => r.cid === b.cid))
      .concat(rows);
    form.querySelector("#preview").textContent = errors.length
      ? errors[0]
      : (rows.length ? "After save" : "Currently") +
        " · " +
        line(
          stats(
            Object.values(g.records).map((r) => r.status),
            g.target,
            base,
          ),
        );
    if (strict) {
      requireThat(!errors.length, errors[0]);
      requireThat(rows.length, "Enter a subject first.");
      requireThat(!loaded || loaded === cut.value, "Reload the shared date.");
    }
    return { base, rows };
  }
  form.oninput = () => preview();
  form.onclick = async (e) => {
    const op = e.target.dataset.past;
    if (!op) return;
    const f = e.target.closest("fieldset"),
      c = courses[fields.indexOf(f)];
    try {
      if (op === "reset") clear(f);
      if (op === "edit") {
        const old = g.base.find((r) => r.cid === c.cid);
        if (old.through && cut.value && cut.value !== old.through)
          throw Error("Use the saved date or start a new entry manually.");
        if (old.through) cut.value = old.through;
        clear(f);
        const x = f.elements;
        if (old.source)
          references.set(f, { through: old.through, source: old.source });
        x.held.value = old.p + old.a;
        x.missed.value = old.a;
        if (old.theory) {
          f.querySelector("details").open = x.split.checked = true;
          x.th.value = old.theory.p + old.theory.a;
          x.tm.value = old.theory.a;
        }
      }
      if (op === "find") {
        requireThat(
          !g.term || scope.termRevision,
          "Refresh this semester in Setup before loading shared counts.",
        );
        const dates = await sharedCounts(scope);
        if (!form.isConnected) return;
        form.querySelector("#dates").innerHTML = dates.length
          ? dates
              .filter(dayOK)
              .map((d) => act(d, "Use " + d))
              .join("")
          : "No shared counts for this timetable yet. You can enter your own.";
      }
      if (dayOK(op)) {
        const data = await sharedCounts(scope, op);
        if (!form.isConnected) return;
        requireThat(
          Object.keys(scope).every((k) => scope[k] === data[k]) &&
            data.through === op &&
            data.revision > 0,
          "No matching snapshot.",
        );
        const matches = Object.entries(data.counts).map(([name, n]) => {
          const match = courses.filter(
            (c) =>
              c.name === name &&
              g.slots.some((r) => r.cid === c.cid && r.name === name),
          );
          requireThat(
            Number.isInteger(n) && n >= 0 && n <= 999 && match.length === 1,
            "Subject changed. Check your week or enter the totals manually.",
          );
          return [fields[courses.indexOf(match[0])], n];
        });
        requireThat(matches.length > 0, "No shared counts for this date.");
        if (
          !confirm(
            "Use " +
              matches.length +
              " admin-verified, unofficial held counts for " +
              sharedLabel +
              " through " +
              op +
              "? This clears unsaved entries. Your saved data stays until you confirm.",
          )
        )
          return;
        fields.forEach(clear);
        loaded = cut.value = op;
        cut.disabled = true;
        for (const [field, n] of matches) {
          field.elements.held.value = n;
          references.set(field, {
            through: op,
            source: { ...scope, revision: data.revision, held: n },
          });
        }
        source.innerHTML =
          "Admin-verified · Unofficial · " +
          esc(sharedLabel) +
          " through " +
          op +
          " · snapshot " +
          Number(data.revision) +
          ". Check and edit held, then enter your own missed counts. " +
          act("manual", "Clear draft & change date");
        source.scrollIntoView();
      }
      if (op === "manual" && confirm("Clear this draft?")) {
        fields.forEach(clear);
        loaded = cut.value = "";
        cut.disabled = false;
        source.textContent = manual;
      }
      preview();
    } catch (err) {
      alert(err.message);
    }
  };
  preview();
  return () => preview(true);
}
