import { batches, electives, label } from "./courses.mjs";
import { pastPage, bindPast, openingByType, sourceNote } from "./past.mjs";
import { stats, plan } from "./math.mjs";
import {
  types,
  marks,
  days,
  today,
  weekday,
  dateOf,
  uid,
  trimName,
  esc,
  dayOK,
  keyOf,
  requireThat,
  creditsFor,
  empty,
  newGroup,
  sameCourse,
  courseID,
  assignIDs,
  checkWeek,
  sessions,
  available,
  effective,
  changeWeek,
  originalTerm,
  setMark,
  summary,
  migrate,
} from "./domain.mjs";
import { openStore } from "./store.mjs";
import {
  production,
  boot,
  terms,
  getWeek,
  accountPanel,
  writable,
} from "./service.mjs";

const $ = (s) => document.querySelector(s);
const tabs = ["Day", "Progress", "Week", "Past", "History", "Setup"];
const button = (label, act, cls = "") =>
  `<button type=button data-act="${esc(act)}" class="${cls}">${esc(label)}</button>`;
const options = (a, v) =>
  a
    .map((x) => `<option ${x == v ? "selected" : ""}>${esc(x)}</option>`)
    .join("");
const notes =
  "Grid uses HRT6 211, course list HRT6 212. Verify the code. NCC/NSS share one slot. Batch-only blanks and Students Activities are omitted.";
let readPast,
  remoteTerms = [];
let page = "Day",
  viewDay = today(),
  date = viewDay,
  follow = true,
  db,
  g,
  store,
  raw,
  confirmed = "",
  moving = "",
  busy = false,
  changed = false;
function notify(msg = "") {
  $("#notice").textContent = msg;
}
function external() {
  changed = true;
  $("#stale").hidden = false;
}
function clearPending() {
  confirmed = moving = "";
}
function syncDay() {
  const now = today();
  if (now === viewDay || busy || !db) return false;
  viewDay = now;
  if (follow) date = now;
  clearPending();
  if (["Day", "History"].includes(page) && !$("#picker")) {
    render();
    notify("Day changed in India. Review the date before marking.");
    return true;
  }
  return false;
}
function chooseDate(d) {
  requireThat(dayOK(d), "Choose a valid date.");
  date = d;
  follow = d === today();
  clearPending();
}
function sample(group) {
  const a = newGroup();
  if (group[0] === "3" || production) return a;
  const rows = [];
  for (let d = 1; d <= 6; d++)
    for (let i = 0; i < 3; i++)
      rows.push({
        d,
        time: ["09:00", "11:00", "14:00"][i],
        name: ["Agronomy", "Soil Science", "Plant Pathology", "Horticulture"][
          (d + i) % 4
        ],
        type: types[+(i === 2)],
      });
  a.slots = assignIDs(rows, a);
  return a;
}
function show(next, msg = "") {
  db = next;
  changed = false;
  $("#stale").hidden = true;
  clearPending();
  render();
  notify(msg);
}
async function reload(msg = "") {
  try {
    show(await store.read(), msg);
  } catch (e) {
    db = g = null;
    raw = null;
    try {
      raw = await store.raw();
    } catch {}
    $("main").innerHTML =
      `<h2>Recover your data</h2><article>We couldn’t read this browser’s data. Your saved copy has been left untouched.<p>Download it before restoring. If storage is unavailable, enable it and reload.</p>
 ${raw ? button("Download original", "raw") : ""} ${button("Retry", "reload")}
 <p><label>Restore a valid backup<input type=file id=file accept=".json"></label></p>
 ${button("Undo last restore", "previous")} ${button("Start empty", "empty")}</article>`;
    $("nav").innerHTML = "";
    $("#account").hidden = false;
    notify(
      "Recovery needed. " +
        (e instanceof SyntaxError ? "Unreadable data." : e.message),
    );
  }
}
function lock(value) {
  busy = value;
  for (const selector of ["main", "nav", "#stale"]) $(selector).inert = value;
}
async function commit(fn, msg = "Saved on this device.", nextPage = page) {
  if (busy) return;
  requireThat(
    writable(),
    "Renew access online to edit. History and export remain available.",
  );
  lock(true);
  try {
    const draft = structuredClone(db),
      local = draft.groups[draft.group];
    await fn(local, draft);
    requireThat(
      writable(),
      "Access changed during this edit. Recheck your account.",
    );
    const next = await store.save(draft);
    page = nextPage;
    show(next, msg);
    return true;
  } catch (e) {
    const message =
      e.name === "QuotaExceededError"
        ? "Storage full. Export your data before continuing."
        : e.message;
    if (message.includes("Another tab")) await reload(message);
    else {
      if (e.name === "QuotaExceededError" || page === "Setup") render();
      notify("Not saved. " + message);
      alert("Not saved. " + message);
    }
  } finally {
    lock(false);
  }
}
function download(data, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([data], { type: "application/json" }),
  );
  link.download = "Fieldmark-" + name + "-" + today() + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
async function replace(data, label) {
  requireThat(!busy);
  if (
    !confirm(
      label +
        " · " +
        summary(data) +
        ". Replace all local groups? The previous copy will be kept for undo.",
    )
  )
    return;
  lock(true);
  try {
    const saved = await store.save(data, true);
    raw = null;
    page = "Setup";
    show(saved, "Restored on this device.");
  } finally {
    lock(false);
  }
}
function picker() {
  const section = g.batch?.[0] || "";
  return `<form id=picker><h3>Year II · Semester 3</h3>GKVK · Revised tentative timetable<br>1 Oct 2026 – 5 Feb 2027
 <p><label>Section<select required id=section><option value="">Choose section</option>${options(["A", "B", "C"], section)}</select></label></p>
 <p><label>Batch<select required id=batch ${section ? "" : "disabled"}><option value="">Choose batch</option>${options(
   batches.filter((b) => b[0] === section),
   g.batch,
 )}</select></label></p>
 <p><label>SEC elective<select required id=sec ${section ? "" : "disabled"}><option value="">Choose elective</option>${electives.map((k) => `<option value="${k}" ${k === g.sec ? "selected" : ""}>${esc(label(k))}</option>`).join("")}</select></label></p>
 <small id=choice>${g.sec ? esc(label(g.sec)) : ""}</small>
 <button class=Present>Generate week</button>
 <p>${production ? "Connect to download a template." : "20 sessions · Demo template."} Check your week before logging. You can change any class later.</p></form>`;
}
function title(r) {
  return `<small>${esc(r.time || "Time TBD")}${r.end ? "–" + esc(r.end) : ""} · ${r.type}</small><h3>${esc(r.name)}</h3>`;
}
function scheduled(id) {
  return sessions(g, dateOf(id)).find(([k]) => k === id)?.[1];
}
function card(id, r) {
  if (r.type === "Optional")
    return `<article>${title(r)}Optional · Untracked</article>`;
  const status = g.records[id]?.status,
    future = dateOf(id) > today();
  const opening = g.base.find(
    (b) => sameCourse(b, r) && b.through && dateOf(id) <= b.through,
  );
  const undated = g.base.find(
    (b) => sameCourse(b, r) && !b.through && b.p + b.a > 0,
  );
  const controls =
    undated && !["Present", "Absent"].includes(status) && !future
      ? `<p>Earlier totals have no cutoff. Set it in Past before checking in.</p>${button("Past attendance", "Past")}${button("Cancelled", "Cancelled" + id)}`
      : opening
        ? `<p>Covered by Past through ${opening.through}. Edit your totals there.</p>`
        : future
          ? button("Cancelled", "Cancelled" + id)
          : confirmed === id
            ? `Confirmed held · Choose your mark<div class=row>${marks
                .slice(0, 2)
                .map((m) => button(m, m + id, m))
                .join("")}${button("Back", "back")}</div>`
            : `<div class=row>${button("Confirm class held", "held" + id, "Present")}${button("Cancelled", "Cancelled" + id)}</div>`;
  return `<article data-session="${esc(id)}">${title(r)}<p>${dateOf(id)} · <strong>${status || "Unrecorded"}</strong>${g.extra[id] ? " · One-off" : ""}</p>
 ${writable() ? controls + (status ? button("Clear mark", "Clear" + id, "link") : button("Reschedule", "move" + id, "link") + (g.extra[id] ? button("Remove extra", "drop" + id, "link") : "")) : ""}</article>`;
}
function extraForm() {
  const r = moving ? scheduled(moving) : null;
  return `<details id=extra ${r ? "open" : ""}><summary>${r ? "Move " + esc(r.name) + " · original will be cancelled" : "Add extra class"}</summary><form data-extra="yes">
 <input required name=subject aria-label="Extra subject" list=choices maxlength=70 placeholder=Subject value="${esc(r?.name || "")}">
 <datalist id=choices>${options(subjects().map((s) => s.name))}</datalist>
 <label>Date <input required name=when type=date min=2000-01-01 max=2099-12-31 value="${date}"></label>
 <p><label>Start <input required name=time type=time value="${r?.time || ""}"></label> <label>End <input name=end type=time value="${r?.end || ""}"></label></p>
 <select name=kind aria-label="Extra class type">${options(types.slice(0, 3), r?.type)}</select>
 <button class=Present>Save one-off</button>${r ? button("Back", "back") : ""}</form></details>`;
}
function subjects(rows = g.slots) {
  const seen = new Set();
  return rows.filter((r) => !seen.has(r.cid) && seen.add(r.cid));
}
function manager() {
  return `<details id=manager><summary>Manage subjects · Progress order</summary>Add a class to create a subject. Renaming keeps totals. Historical cards keep the original title.${subjects()
    .map(
      (n, i) =>
        `<article>${esc(n.name)}<div class=row>${["Up", "Down", "Rename", "Delete"].map((m) => button(m, m + i)).join("")}</div></article>`,
    )
    .join("")}</details>`;
}
function opening(course, s) {
  const b = g.base.find((r) => r.cid === course.cid) || {
    credits: creditsFor(course),
    p: 0,
    a: 0,
  };
  const q = plan(b.credits, g.per, g.target);
  return `<div><hr>Term estimate · Need ${q.min} of ${q.total} · Can miss ${q.limit} total. Used ${s.n - s.p}.</div>
 ${b.through || b.p + b.a ? `<p>Past · ${b.p} / ${b.p + b.a} held through ${b.through || "unknown cutoff"} · ${b.theory ? "split by type" : "combined only"}</p>${sourceNote(b)}` : ""}
 ${
   writable()
     ? `<details><summary>Credits & opening counts</summary>
 <form data-course="${esc(course.cid)}"><label>Credits<input type=number required min=1 max=12 name=credits value="${b.credits}"></label>
 <button class=Present>Save credits</button></form>${button("Enter or edit past attendance", "Past")}</details>`
     : ""
 }`;
}
function allCourses() {
  return subjects([
    ...g.slots.filter((r) => r.type !== "Optional"),
    ...g.base,
    ...Object.values(g.records),
    ...Object.values(g.extra),
  ]);
}
function progress(records) {
  return (
    allCourses()
      .map(
        (course) =>
          `<article data-cid="${esc(course.cid)}"><h3>${esc(course.name)}</h3>${[
            "Combined",
            ...types.slice(0, 2),
          ]
            .map((type) => {
              const s = stats(
                records
                  .filter(
                    (r) =>
                      r.cid === course.cid &&
                      (type === "Combined" || r.type === type),
                  )
                  .map((r) => r.status),
                g.target,
                openingByType(
                  g.base.filter((b) => b.cid === course.cid),
                  type,
                ),
              );
              return `<p><strong>${type} · ${s.percent}</strong> (${s.p}/${s.n})<br>Estimate · ${s.hint}</p>${type === "Combined" ? opening(course, s) : ""}`;
            })
            .join("")}</article>`,
      )
      .join("") || "Add subjects in Week."
  );
}
function setup() {
  const saved = Object.entries(db.groups);
  const groupLabel = (key, group) =>
    group.term?.title ||
    "Semester " + key[0] + (key.endsWith("-A") ? "" : " · " + key.slice(-1));
  return `<h2>Setup</h2><article><label>Local semester <select id=sem>${g.term ? "<option value='' selected disabled>Choose local week</option>" : ""}${options([1, 2, 3, 4, 5, 6, 7, 8], db.group[0])}</select></label>
 ${saved.length > 1 ? `<p><label>Saved semester <select id=group>${saved.map(([key, group]) => `<option value="${esc(key)}" ${key === db.group ? "selected" : ""}>${esc(groupLabel(key, group))} ${esc(group.batch || "")} ${esc(group.sec || "")}</option>`).join("")}</select></label></p>` : ""}</article>
 ${
   production && writable()
     ? `<article><h3>Published semesters</h3>Each new semester starts separately. Return to earlier attendance in Saved semester.
 ${button("Find semesters online", "findTerms")}<div id=termList></div></article>`
     : ""
 }
 ${writable() && db.group[0] === "3" ? picker() : ""}
 <article><label>Personal target (%) <select id=target ${writable() ? "" : "disabled"}>${options(
   Array.from({ length: 100 }, (_, i) => i + 1),
   g.target,
 )}</select></label>
 <p><label>Sessions per credit <select id=per ${writable() ? "" : "disabled"}>${options(
   Array.from({ length: 60 }, (_, i) => i + 1),
   g.per,
 )}</select></label></p>
 Enter opening totals in Past and edit credits in Progress.</article>
 <article><h3>Local backup</h3>Only on this browser. Save a private copy regularly. A restore replaces all local groups.<p>${button("Export JSON", "export")}</p>
 <label>Restore from JSON<input type=file accept=".json" id=file></label>
 <p>${button("Undo last restore", "previous")}</p></article>
 <article><h3>How it works</h3>A two-hour practical and a one-hour theory class each count once. Only present and absent count. Cancelled and unrecorded never enter the denominator. Estimates use exact ratios. Display truncates to one decimal. Combined totals pool classes. Dates use India time. No official rules implied.</article>`;
}
function render() {
  if (!db) return;
  g = db.groups[db.group];
  $("#account").hidden = page !== "Setup";
  const can = writable();
  const first =
    db.group === "3-A" &&
    !g.batch &&
    !g.slots.length &&
    !Object.keys(g.records).length &&
    page !== "Setup" &&
    can;
  if (first) {
    $("main").innerHTML =
      `<h2>Build your week</h2>${production ? button("Choose another published semester", "browseTerms", "link") : ""}${picker()}<p>${notes}</p>${button(production ? "Account & setup" : "Restore or choose another semester", "Setup")}`;
    $("nav").innerHTML = "";
    return;
  }
  const entries = Object.entries(g.records).sort(
    ([a, r], [b, s]) =>
      dateOf(b).localeCompare(dateOf(a)) || s.time.localeCompare(r.time),
  );
  const records = Object.values(g.records);

  const s = stats(
    records.map((r) => r.status),
    g.target,
    g.base,
  );
  const hero = `<section><small>Live attendance · Target ${g.target}%</small><b>${s.percent}</b>${s.p} attended / ${s.n} held<br>Estimate · ${s.hint}</section>`;
  let html = "";
  if (page === "Day") {
    html =
      hero +
      `<div class=row><h2>${date === today() ? "Today" : days[weekday(date)]}</h2><input aria-label="Class date" type=date min=2000-01-01 max=2099-12-31 value="${date}"></div>
 ${follow ? "" : button("Go to today", "today", "link")}${can ? extraForm() : ""}` +
      (sessions(g, date)
        .map(([id, r]) => card(id, r))
        .join("") ||
        "<article>No classes scheduled for this date. Check Week or add an extra class.</article>");
  }
  if (page === "Past") html = pastPage(g, allCourses(), can);
  if (page === "Progress")
    html =
      hero +
      "<h2>By subject</h2>Combined includes past totals. Only known splits appear under each type. Term estimates assume all planned sessions take place." +
      progress(records);
  if (page === "History")
    html =
      "<h2>History</h2>Recorded sessions only." +
      (entries
        .map(([id, r]) => "<h3>" + dateOf(id) + "</h3>" + card(id, r))
        .join("") || "<article>No marks yet.</article>");
  if (page === "Week")
    html =
      `<h2>Weekly timetable</h2>${can ? manager() : ""}${db.group[0] === "3" ? notes : ""}
 ${
   can
     ? `<form id=weekly><input required maxlength=70 placeholder="Subject name" aria-label=Subject name=subject list=subjects><datalist id=subjects>${options(subjects().map((r) => r.name))}</datalist>
 <div class=pair><label>Day<select aria-label=Day name=day>${options(days, days[weekday(date)])}</select></label><label>Type<select aria-label=Type name=kind>${options(types)}</select></label>
 <label>Starts<input aria-label=Time name=time type=time value="09:00"></label><label>Ends<input type=time name=end></label></div><button class=Present>Add class</button></form>
 Use Manage subjects to rename a course without splitting its totals. Weekly edits apply from ${effective(g)}. Past dates stay unchanged. For a single date, use Day.`
     : ""
 }` +
      [1, 2, 3, 4, 5, 6, 0]
        .map(
          (d) =>
            `<h3>${days[d]}</h3>` +
            g.slots
              .filter((r) => r.d === d)
              .sort((a, b) => a.time.localeCompare(b.time))
              .map(
                (r) =>
                  `<article>${title(r)}${can ? button("Edit", "edit" + g.slots.indexOf(r)) + " " + button("Remove", "remove" + g.slots.indexOf(r)) : ""}</article>`,
              )
              .join(""),
        )
        .join("");
  if (page === "Setup") html = setup();
  $("main").innerHTML =
    `<aside>${production ? "Fieldmark" : "DEMO"} · ${g.term ? esc(g.term.title) : "Sem " + db.group[0]} · ${g.batch ? esc(g.batch) + " · " + esc(g.sec) + " · Tentative" : production || db.group[0] === "3" ? "Local week" : "Sample timetable"}</aside>${can ? "" : "<article>Read only · Check access in Setup. You can still export your data.</article>"}${html}<footer>Personal estimates · Cancelled and unrecorded excluded</footer>`;
  readPast = $("#past") ? bindPast($("#past"), g, allCourses()) : null;
  $("nav").innerHTML = tabs
    .map((t) => button(t, t, t === page ? "active" : ""))
    .join("");
  $("nav .active")?.setAttribute("aria-current", "page");
}
function updatePicker(el) {
  if (el.id === "section") {
    $("#batch").disabled = !el.value;
    $("#batch").innerHTML =
      '<option value="">Choose batch</option>' +
      options(batches.filter((b) => b[0] === el.value));
  }
  if (el.id !== "sec") {
    $("#sec").disabled = !$("#batch").value;
    $("#sec").value = "";
  }
  $("#choice").textContent = $("#sec").value ? label($("#sec").value) : "";
}
function chooseTerm() {
  const f = $("#published"),
    t = remoteTerms.find((t) => t.term === f.term.value);
  f.batch.innerHTML = options(
    batches.filter((b) => t.published.some((k) => k.startsWith(b + "/"))),
    g.batch,
  );
  f.querySelector("small").textContent = t.starts + " – " + t.ends;
  chooseElective();
}
function chooseElective() {
  const f = $("#published"),
    t = remoteTerms.find((t) => t.term === f.term.value);
  f.sec.innerHTML = Object.entries(t.choices)
    .filter(([code]) => t.published.includes(f.batch.value + "/" + code))
    .map(
      ([code, name]) =>
        `<option value="${esc(code)}" ${g.sec === code ? "selected" : ""}>${esc(code + " · " + name)}</option>`,
    )
    .join("");
}
async function click(e) {
  const a = e.target.dataset.act;
  if (!a || busy) return;
  const prior = confirmed;
  clearPending();
  if (a === "browseTerms") {
    page = "Setup";
    render();
    $("#termList").scrollIntoView({ block: "center" });
  }
  if (a === "findTerms" || a === "browseTerms") {
    const box = $("#termList");
    remoteTerms = (await terms()).filter((t) => t.published.length);
    if (!box.isConnected) return;
    box.innerHTML = remoteTerms.length
      ? `<form id=published><label>Semester<select name=term>${remoteTerms.map((t) => `<option value="${esc(t.term)}" ${g.term?.term === t.term ? "selected" : ""}>${esc(t.title)}</option>`).join("")}</select></label>
    <small></small><label>Section & batch<select name=batch></select></label><label>Elective<select name=sec></select></label><button class=Present>Use this timetable</button></form>`
      : "No published schedules yet.";
    if ($("#published")) {
      chooseTerm();
      $("#published").scrollIntoView({ block: "center" });
    }
    return;
  }
  if (a.startsWith("forget-")) {
    const b = g.base.find((b) => b.cid === a.slice(7));
    if (
      !b ||
      !confirm(
        "Clear saved totals for " +
          b.name +
          "? This also resets unsaved entries. Daily logs stay.",
      )
    )
      return;
    await commit((x) => {
      x.base = x.base.map((row) =>
        row.cid === b.cid
          ? { cid: b.cid, name: b.name, credits: b.credits, p: 0, a: 0 }
          : row,
      );
    }, "Past totals cleared.");
    return;
  }
  if (a === "reload") return reload("Loaded the latest data.");
  if (a === "raw") return download(raw, "recovery");
  if (a === "previous") return replace(await store.previous(), "Undo restore");
  if (a === "empty") return replace(empty(), "Start fresh");
  if (a === "export") {
    if (
      changed &&
      !confirm("This view may be stale. Export the displayed copy anyway?")
    )
      return;
    return download(JSON.stringify(db), "backup");
  }
  if (a === "back" || a === "today") {
    if (a === "today") chooseDate(today());
    render();
    return;
  }
  if (tabs.includes(a)) {
    page = a;
    render();
    scrollTo(0, 0);
    return;
  }
  if (a.startsWith("held")) {
    confirmed = a.slice(4);
    render();
    const focus = document.querySelector('button[data-act^="Present"]');
    focus?.focus({ preventScroll: true });
    return;
  }
  if (a.startsWith("move")) {
    moving = a.slice(4);
    render();
    $("#extra").scrollIntoView();
    return;
  }
  if (a.startsWith("drop")) {
    if (confirm("Remove this unmarked extra class?"))
      await commit((x) => {
        delete x.extra[a.slice(4)];
      });
    return;
  }
  const action = ["Up", "Down", "Rename", "Delete"].find((x) =>
    a.startsWith(x),
  );
  if (action) {
    const ns = subjects(),
      i = +a.slice(action.length),
      n = ns[i];
    let next;
    if (
      action === "Delete" &&
      !confirm("Remove all weekly classes for " + n.name + "? History stays.")
    )
      return;
    if (action === "Rename") {
      next = trimName(prompt("New subject name", n.name) || "");
      if (!next || next === n.name) return;
      requireThat(
        next.length <= 70 &&
          !allCourses().some(
            (c) =>
              c.cid !== n.cid && c.name.toLowerCase() === next.toLowerCase(),
          ),
        "Choose a unique subject name up to 70 characters.",
      );
    }
    await commit((x) => {
      if (action === "Delete")
        changeWeek(
          x,
          x.slots.filter((r) => r.cid !== n.cid),
        );
      else if (action === "Rename") {
        changeWeek(
          x,
          x.slots.map((r) => (r.cid === n.cid ? { ...r, name: next } : r)),
        );
        for (const b of x.base) if (b.cid === n.cid) b.name = next;
      } else {
        const j = i + (action === "Up" ? -1 : 1);
        if (ns[j]) {
          [ns[i], ns[j]] = [ns[j], ns[i]];
          const order = ns.map((r) => r.cid);
          x.slots.sort((a, b) => order.indexOf(a.cid) - order.indexOf(b.cid));
        }
      }
    });
    if ($("#manager")) $("#manager").open = true;
    return;
  }
  if (a.startsWith("remove")) {
    if (confirm("Remove weekly class? Marks are preserved."))
      await commit((x) =>
        changeWeek(
          x,
          x.slots.filter((r, i) => i !== +a.slice(6)),
        ),
      );
    return;
  }
  if (a.startsWith("edit")) {
    const i = +a.slice(4),
      r = g.slots[i],
      f = $("#weekly");
    f.dataset.index = i;
    f.subject.value = r.name;
    f.time.value = r.time;
    f.end.value = r.end || "";
    f.day.value = days[r.d];
    f.kind.value = r.type;
    $("#weekly button").textContent = "Save changes";
    scrollTo(0, 0);
    return;
  }
  const status = [...marks, "Clear"].find((m) => a.startsWith(m));
  if (!status) return;
  const id = a.slice(status.length);
  if (status === "Clear" || status === "Cancelled" || prior === id) {
    if (
      status === "Cancelled" &&
      ["Present", "Absent"].includes(g.records[id]?.status) &&
      !confirm("Change this recorded mark to cancelled?")
    )
      return;
    await commit((x) => setMark(x, id, status));
  }
}
async function submit(e) {
  const f = e.target;
  if (f.id === "past") {
    const { base, rows } = readPast();
    const replaced = rows.filter((r) =>
      g.base.some((b) => b.cid === r.cid && (b.through || b.p + b.a)),
    );
    if (
      !confirm(
        "Save verified totals for " +
          rows.length +
          " subject(s) through " +
          rows[0].through +
          " on this device? " +
          (replaced.length
            ? "Replace previous totals for " +
              replaced.map((r) => r.name).join(", ") +
              ", including any old split. "
            : "") +
          "Daily logs stay.",
      )
    )
      return;
    if (
      await commit(
        (x) => {
          x.base = base;
        },
        "Past attendance saved.",
        "Progress",
      )
    )
      scrollTo(0, 0);
    return;
  }
  if (f.id === "published") {
    const batch = f.batch.value,
      sec = f.sec.value,
      term = f.term.value;
    const key = term === originalTerm ? "3-A" : "term-" + term;
    await commit(
      async (_, draft) => {
        const x = (draft.groups[key] ??= newGroup());
        const result = await getWeek(batch, sec, term);
        checkWeek(result.slots, true);
        const meta = result.meta;
        let nextTerm;
        if (term !== originalTerm) {
          requireThat(
            meta?.term === term &&
              meta.revision ===
                remoteTerms.find((t) => t.term === term)?.revision,
            "Semester changed. Reload choices.",
          );
          nextTerm = {
            term,
            title: meta.title,
            revision: meta.revision,
            starts: meta.starts,
            ends: meta.ends,
          };
        }
        if (
          !confirm(
            "Use " +
              term +
              " · " +
              batch +
              " · " +
              sec +
              " (" +
              result.slots.length +
              " weekly classes)? " +
              (x.slots.length
                ? "This replaces weekly edits for this semester from " +
                  effective(x) +
                  ". "
                : "") +
              "Earlier semesters and existing logs stay on this device.",
          )
        )
          throw Error("No change.");
        changeWeek(x, assignIDs(result.slots, x), today(), nextTerm);
        Object.assign(x, { batch, sec, revision: result.revision });
        draft.group = key;
      },
      "Semester saved on this device.",
      "Week",
    );
    if (page === "Week") scrollTo(0, 0);
    return;
  }
  if (f.id === "picker") {
    const batch = $("#batch").value,
      sec = $("#sec").value;
    if (!batch || !sec || batch[0] !== $("#section").value) return;
    let message = "Template saved on this device.";
    await commit(
      async (x) => {
        const template = await getWeek(batch, sec);
        checkWeek(template.slots, true);
        const slots = assignIDs(template.slots, x);
        if (
          x.slots.length &&
          !confirm(
            "Replace your weekly edits with " +
              batch +
              " · " +
              sec +
              " (" +
              slots.length +
              " classes, revision " +
              template.revision +
              ") from " +
              effective(x) +
              "? Earlier dates, history, extras and opening counts stay.",
          )
        )
          throw Error("Template change cancelled.");
        changeWeek(x, slots);
        Object.assign(x, { batch, sec, revision: template.revision });
      },
      message,
      "Week",
    );
    if (page === "Week") scrollTo(0, 0);
    return;
  }
  if (f.dataset.course) {
    const c = allCourses().find((r) => r.cid === f.dataset.course);
    await commit((x) => {
      const existing = x.base.find((b) => b.cid === c.cid);
      if (existing) existing.credits = +f.credits.value;
      else
        x.base.push({
          cid: c.cid,
          name: c.name,
          credits: +f.credits.value,
          p: 0,
          a: 0,
        });
    });
    return;
  }
  const name = trimName(f.subject.value);
  requireThat(name, "Enter a subject.");
  const time = f.time.value,
    end = f.end.value,
    type = f.kind.value;
  if (f.dataset.extra) {
    const when = f.when.value;
    const saved = await commit((x) => {
      const original = moving ? scheduled(moving) : null;
      const cid = original?.name === name ? original.cid : courseID(x, name);
      const r = { name, cid, time, end, d: weekday(when), type, id: uid() };
      requireThat(
        time && (!end || end > time),
        "Check the start and end times.",
      );
      available(x, when, r, moving);
      if (moving) setMark(x, moving, "Cancelled");
      x.extra[keyOf(when, r)] = r;
    });
    if (saved && dayOK(when)) {
      chooseDate(when);
      render();
    }
    return;
  }
  const index = +(f.dataset.index ?? g.slots.length);
  await commit((x) => {
    const old = x.slots[index],
      slots = x.slots.slice();
    slots[index] = {
      name,
      cid: old?.name === name ? old.cid : courseID(x, name),
      id: old?.id || uid(),
      d: days.indexOf(f.day.value),
      time,
      end,
      type,
    };
    changeWeek(x, slots);
  });
}
async function change(e) {
  const el = e.target;
  if (el.closest("#published")) {
    if (el.name === "term") chooseTerm();
    if (el.name === "batch") chooseElective();
    return;
  }
  if (el.closest("#picker")) return updatePicker(el);
  if (el.closest("form")) return;
  clearPending();
  if (el.type === "date") {
    if (el.value) chooseDate(el.value);
    render();
    return;
  }
  if (el.id === "file") {
    const file = el.files?.[0];
    el.value = "";
    if (!file) return;
    requireThat(
      file.size <= 16000000,
      "File is too large. Choose a Fieldmark JSON export.",
    );
    const data = migrate(JSON.parse(await file.text()));
    await replace(data, "Restore backup");
    return;
  }
  if (["target", "per"].includes(el.id))
    await commit((x) => {
      x[el.id] = +el.value;
    });
  if (el.id === "sem" || el.id === "group") {
    const key = el.id === "sem" ? el.value + "-A" : el.value;
    if (!writable()) {
      requireThat(db.groups[key], "Choose a saved semester.");
      db.group = key;
      render();
      return;
    }
    await commit((x, draft) => {
      draft.group = key;
      if (!draft.groups[key]) draft.groups[key] = sample(key);
    });
  }
}
function dispatch(handler) {
  return async (e) => {
    if (!e.target.closest("main,nav,#stale")) return;
    if (e.type === "submit") e.preventDefault();
    if (busy || syncDay()) return;
    try {
      await handler(e);
    } catch (err) {
      const msg =
        err instanceof SyntaxError
          ? "Invalid JSON. Current data unchanged."
          : err.message;
      notify(msg);
      alert(msg);
    }
  };
}
document.addEventListener("click", dispatch(click));
document.addEventListener("submit", dispatch(submit));
document.addEventListener("change", dispatch(change));
let lastAccess;
async function resume() {
  if (!db || busy) return;
  syncDay();
  if (lastAccess !== writable()) {
    lastAccess = writable();
    clearPending();
    render();
  }
  if (await store.stale()) external();
}
async function launch(scope) {
  store = openStore(scope, external);
  lastAccess = writable();
  accountPanel($("#account"));
  await reload();
  const check = () =>
    resume().catch(() =>
      notify("Could not check for updates. Reload before editing."),
    );
  window.addEventListener("focus", check);
  window.addEventListener("pageshow", check);
  window.addEventListener("accesschange", check);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) check();
  });
  setInterval(() => {
    syncDay();
    if (lastAccess !== writable()) check();
  }, 15000);
}
if ("serviceWorker" in navigator) {
  const offline = $("#offline");
  navigator.serviceWorker
    .register("./sw.js")
    .then((reg) => {
      function ready() {
        if (reg.waiting && navigator.serviceWorker.controller)
          offline.textContent =
            "Update ready. Close all Fieldmark tabs and reopen.";
        else if (navigator.serviceWorker.controller)
          offline.textContent = "Offline app saved";
      }
      reg.addEventListener("updatefound", () =>
        reg.installing?.addEventListener("statechange", ready),
      );
      navigator.serviceWorker.ready.then(ready);
      navigator.serviceWorker.addEventListener("controllerchange", ready);
      setTimeout(() => {
        if (!navigator.serviceWorker.controller)
          offline.textContent = "Offline setup incomplete. Reload online.";
      }, 12000);
    })
    .catch(
      () => (offline.textContent = "Offline setup failed. Reload online."),
    );
} else $("#offline").textContent = "Offline mode requires HTTPS or localhost.";
boot(launch).catch(() =>
  notify("Unable to open Fieldmark. Check browser storage and reload online."),
);
