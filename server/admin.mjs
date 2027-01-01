import {
  originalTerm,
  dayOK,
  checkWeek,
  days,
  esc,
  requireThat,
  trimName,
  today,
  plus,
} from "../public/domain.mjs";
import { batches, label } from "../public/courses.mjs";
const list = (items, active, format = (x) => x) =>
  items
    .map(
      (k) =>
        `<option value="${esc(k)}" ${active === k ? "selected" : ""}>${esc(format(k))}</option>`,
    )
    .join("");
const btn = (action, title) =>
  `<button type=button data-admin="${action}">${title}</button>`;
export function admin(root, call, display, changed) {
  let alive = true,
    loading = false,
    member,
    stats,
    week,
    params,
    terms = [],
    meta,
    snap,
    published,
    dirty = false,
    picked = -1;
  const $ = (s) => root.querySelector(s);
  root.innerHTML = `<div class=info role=status id=result>Loading…</div><article id=stats></article>
 <article><h3>Member access</h3><form id=find><label>Student account code<input required name=member maxlength=36 autocomplete=off></label><button>Look up member</button></form><div id=member></div></article>
 <article><h3>Semester timetables</h3><div id=library></div>
 <div id=editor></div><div id=heldAdmin></div></article>`;
  const courseLabel = (t, k) =>
    t.term === originalTerm ? label(k) : k + " · " + t.choices[k];
  const termBy = (id) => terms.find((t) => t.term === id);
  const selectList = (t, active) =>
    list(Object.keys(t.choices), active, (k) => courseLabel(t, k));
  function templateOptions() {
    const f = $("#load"),
      t = termBy(f.term.value);
    f.sec.innerHTML = selectList(t);
    const missing = batches
      .flatMap((b) => Object.keys(t.choices).map((c) => b + "/" + c))
      .filter((k) => !t.published.includes(k));
    $("#coverage").textContent =
      t.starts +
      " – " +
      t.ends +
      " · " +
      t.published.length +
      " published. " +
      (missing.length
        ? "Missing: " + missing.join(", ")
        : "All combinations published.");
    $("#editTerm").hidden = t.term === originalTerm;
  }
  function termEditor(t) {
    $("#termEditor").innerHTML = `<form id=semester>
    <h3>${t ? "Edit " + esc(t.term) : "New semester"}</h3>
    <label>Semester number<select name=number ${t ? "disabled" : ""}>${list([1, 2, 3, 4, 5, 6, 7, 8], Number(t?.term.slice(-1) || 4))}</select></label>
    <label>Display label<input required maxlength=70 name=titleText placeholder="Year II · Semester 4" value="${esc(t?.title || "")}"></label>
    <label>First day<input required type=date name=starts min="2000-01-01" max="2099-12-31" value="${esc(t?.starts || "")}"></label>
    <label>Last day<input required type=date name=ends min="2000-01-01" max="2099-12-31" value="${esc(t?.ends || "")}"></label>
    <label>Electives · one code and title per line<textarea required name=choices rows=4 maxlength=1600 placeholder="ABC401 | Course title">${
      t
        ? esc(
            Object.entries(t.choices)
              .map(([code, title]) => code + " | " + title)
              .join("\n"),
          )
        : ""
    }</textarea></label>
    <small>Use CODE | Title. Use NONE | No elective for a common timetable. Keep published codes. A new semester gets a permanent ID from start year and number.</small>
    <button class=Present>Save semester</button>${btn("closeTerm", "Cancel")}</form>`;
    $("#semester").dataset.term = t?.term || "";
  }
  async function library(selected = originalTerm) {
    terms = await call("terms");
    if (!alive) return;
    $("#library").innerHTML = `<form id=load>
    <label>Semester<select name=term>${list(
      terms.map((t) => t.term),
      selected,
      (id) => termBy(id).title + " · " + id,
    )}</select></label>
    <small id=coverage></small>
    <label>Section & batch<select name=batch>${list(batches)}</select></label>
    <label>Elective<select name=sec></select></label>
    <button>Load server template</button></form>
    <div class=stack>${btn("newTerm", "New semester")}<button id=editTerm type=button data-admin=editTerm>Edit semester details</button></div>
    <div id=termEditor></div>`;
    templateOptions();
    $("#load").term.onchange = templateOptions;
  }
  const scopeText = () => [params.term, params.batch, params.sec].join(" · ");
  async function load(next, copy = false) {
    const result = await call("week", next);
    if (result.revision) checkWeek(result.slots, true);
    if (!alive) return;
    const t = termBy(next.term);
    requireThat(
      !result.meta || result.meta.revision === t.revision,
      "Semester changed. Reopen Administration.",
    );
    let draft;
    if (copy) {
      requireThat(
        next.term === params.term &&
          (next.batch !== params.batch || next.sec !== params.sec),
        "Pick a different combination.",
      );
      checkWeek(week.slots, true);
      if (
        !confirm(
          "Copy into " +
            next.batch +
            " · " +
            next.sec +
            "? Review every session before publishing. Only an exact elective label will be substituted. Unsaved source edits will be left behind.",
        )
      )
        return;
      const from = courseLabel(meta, params.sec);
      draft = week.slots.map((r) =>
        r.name === from ? { ...r, name: courseLabel(t, next.sec) } : { ...r },
      );
    } else if (dirty && !confirm("Discard your unpublished template edits?"))
      return;
    params = next;
    meta = t;
    week = result;
    published = structuredClone(result.slots);
    dirty = copy;
    if (copy) week.slots = draft;
    picked = -1;
    edit();
    heldAdmin();
    note(copy ? "Draft copied. Review all classes." : "Template loaded.");
    $("#editor").scrollIntoView();
  }
  function scopeForCounts() {
    return {
      ...params,
      weekRevision: week.revision,
      ...(params.term === originalTerm ? {} : { termRevision: meta.revision }),
    };
  }
  function heldAdmin() {
    snap = null;
    const max = meta.ends < today() ? meta.ends : today();
    $("#heldAdmin").innerHTML =
      !week.revision || max < meta.starts
        ? "<p>Shared counts become available once a published semester starts.</p>"
        : `
    <details><summary>Share classes held · ${esc(scopeText())}</summary>
    <p>Published timetable v${week.revision} only. Check the numbers before sharing. Never enter a student's attendance. Editing this semester or publishing a new timetable revision hides earlier snapshots.</p>
    <form id=heldDate><label>Through date<input type=date name=through required min="${meta.starts}" max="${max}"></label>
    <button>Open held counts</button></form><div id=countsEditor></div></details>`;
  }
  async function countsEditor(through) {
    const res = await call("held", { ...scopeForCounts(), through });
    if (!alive) return;
    snap = res;
    const names = [...new Set(published.map((r) => r.name))];
    $("#countsEditor").innerHTML = `<form id=share>
    <strong>${esc(scopeText())} · ${esc(through)}</strong>
    <small>Admin-verified · Unofficial · ${Object.keys(res.counts).length ? "Edit existing snapshot" : "No current snapshot"}. Leave unverified courses blank. A save replaces this entire date.</small>
    ${names.map((name) => `<label>${esc(name)}<input autocomplete=off data-course-name="${esc(name)}" inputmode=numeric maxlength=3 pattern="[0-9]{1,3}" placeholder="Classes held" value="${Object.hasOwn(res.counts, name) ? Number(res.counts[name]) : ""}"></label>`).join("")}
    <button class=Present>Publish held counts</button>${Object.keys(res.counts).length ? btn("withdraw", "Withdraw this snapshot") : ""}</form>`;
  }
  async function saveCounts(withdraw = false) {
    const counts = withdraw
      ? {}
      : Object.fromEntries(
          [...$("#share").querySelectorAll("input")]
            .filter((el) => el.value !== "")
            .map((el) => [el.dataset.courseName, Number(el.value)]),
        );
    requireThat(
      withdraw || Object.keys(counts).length,
      "Enter at least one verified held total.",
    );
    if (
      !confirm(
        (withdraw
          ? "Withdraw "
          : "I verified these class totals. Publish " +
            Object.keys(counts).length +
            " course(s) for ") +
          scopeText() +
          " through " +
          snap.through +
          "? Saved personal totals are never changed.",
      )
    )
      return;
    await call("saveHeld", {
      ...scopeForCounts(),
      through: snap.through,
      counts,
      verified: true,
      expected: snap.revision,
    });
    await countsEditor(snap.through);
    alert(withdraw ? "Snapshot withdrawn." : "Held counts published.");
  }
  function note(text) {
    if (alive) $("#result").textContent = text;
  }
  async function run(fn) {
    if (!alive || loading) return;
    loading = true;
    root.inert = true;
    try {
      await fn();
    } catch (e) {
      if (alive) {
        note(e.message);
        alert(e.message);
      }
    } finally {
      loading = false;
      root.inert = false;
    }
  }
  async function overview() {
    stats = await call("stats");
    if (!alive) return;
    $("#stats").innerHTML = `<h3>Usage</h3>
 <b>${Number(stats.active7)}</b> online accounts in 7 days
 <p>${Number(stats.activeToday)} today · ${Number(stats.registered)} verified · ${Number(stats.paid)} active premium · ${Number(stats.templates)} templates</p>
 <small>Distinct accounts with an access check, including admins. UTC days. Offline opens are excluded. No attendance is reported.</small>
 <form id=policy><h3>Access policy</h3>
 <label>Mode<select name=mode>${list(["free", "trial", "premium"], stats.mode, (m) => ({ free: "Free for all signed-in users", trial: "Trial or premium", premium: "Premium only" })[m])}</select></label>
 <label>Trial days from signup<input required name=days type=number min=0 max=365 value="${Number(stats.trial)}"></label>
 <button class=Present>Save access policy</button></form>${btn("refresh", "Refresh usage")}`;
  }
  async function lookup(uid) {
    const result = await call("member", { member: uid });
    if (!alive) return;
    member = result;
    $("#member").innerHTML = `<code>${esc(member.member)}</code>
 <p>${member.paid_until ? "Premium expires at " + esc(display(member.paid_until)) : "No premium grant"}</p>
 <form id=grant><label>Last premium day (India)<input name=until required type=date min="${today()}" max="2099-12-31" value="${plus(today(), 30)}"></label>
 <button class=Present>Set premium expiry</button>
 ${btn("revoke", "Revoke premium")}</form>
 <small>Grant replaces the previous expiry. Revoking premium does not cancel free access or a valid trial.</small>`;
  }
  function edit() {
    const slot = week.slots[picked];
    $("#editor").innerHTML =
      `<h3>${esc(scopeText())}</h3>Revision ${Number(week.revision)} · ${week.slots.length} ${week.slots.length === 1 ? "class" : "classes"}
 <p>Only this batch and elective will change. Publish weekly classes only. Never include student details.</p>
 <form id=slot><label>Subject and code<input name=subject list=knownCourses maxlength=70 required value="${esc(slot?.name || "")}" placeholder="CODE · Course name"></label>
 <datalist id=knownCourses>${list([...new Set([courseLabel(meta, params.sec), ...week.slots.map((r) => r.name)])])}</datalist>
 ${params.sec === "NONE" ? "" : btn("useChoice", "Fill selected elective")}
 <label>Day<select name=day>${list([1, 2, 3, 4, 5, 6, 0], slot?.d, (i) => days[i])}</select></label>
 <label>Start<input type=time name=time required value="${slot?.time || "09:15"}"></label>
 <label>End<input type=time name=end required value="${slot?.end || "11:15"}"></label>
 <label>Type<select name=kind>${list(["Theory", "Practical"], slot?.type)}</select></label>
 <button>${slot ? "Apply edit" : "Add session"}</button> ${slot ? btn("cancel", "Cancel edit") : ""}</form>
 <button data-admin=publish class=Present>Publish template revision</button>
 <details><summary>Copy draft to another combination</summary><form id=copy><label>Target batch<select name=batch>${list(batches, params.batch)}</select></label><label>Target elective<select name=sec>${selectList(meta, params.sec)}</select></label><button>Copy and review</button></form></details>
 ${week.slots.map((s, i) => `<p><strong>${days[s.d]} · ${s.time}–${s.end}</strong><br>${esc(s.name)} · ${s.type}<br>${btn("edit" + i, "Edit session")} ${btn("delete" + i, "Delete session")}</p>`).join("")}`;
  }
  root.oninput = (e) => {
    if (e.target.closest("#heldDate")) {
      $("#countsEditor").replaceChildren();
      snap = null;
    }
    if (e.target.closest("#find")) {
      member = null;
      $("#member").replaceChildren();
    }
  };
  root.onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    run(async () => {
      if (f.id === "policy") {
        if (!confirm("Apply this access policy to all accounts?")) return;
        await call("policy", {
          mode: f.mode.value,
          trial: +f.days.value,
          expected: stats.revision,
        });
        await overview();
        note("Policy updated.");
        changed();
      } else if (f.id === "find") {
        member = null;
        $("#member").replaceChildren();
        const code = f.member.value.trim();
        requireThat(
          /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(code),
          "Paste the student account code.",
        );
        await lookup(code);
        note("Member loaded.");
      } else if (f.id === "grant") {
        const until = new Date(
          plus(f.until.value, 1) + "T00:00:00+05:30",
        ).toISOString();
        if (
          !confirm(
            "Set premium for " +
              member.member +
              " through " +
              f.until.value +
              " IST?",
          )
        )
          return;
        await call("grant", {
          member: member.member,
          expected: member.revision,
          until,
        });
        await lookup(member.member);
        await overview();
        note("Premium expiry saved.");
      } else if (f.id === "semester") {
        const starts = f.starts.value,
          ends = f.ends.value,
          title = trimName(f.titleText.value);
        const term =
          f.dataset.term || starts.slice(0, 4) + "-S" + f.number.value;
        requireThat(
          f.dataset.term || !termBy(term),
          "Semester exists. Choose it and edit details instead.",
        );
        requireThat(
          dayOK(starts) &&
            dayOK(ends) &&
            ends >= starts &&
            Date.parse(ends) - Date.parse(starts) <= 366 * 86400000 &&
            title,
          "Check the semester dates and name.",
        );
        const choices = Object.create(null);
        for (const line of f.choices.value.trim().split("\n")) {
          if (!line.trim()) continue;
          const [code, name, ...extra] = line.split("|").map(trimName);
          requireThat(
            !extra.length &&
              /^[A-Z][A-Z0-9_-]{0,15}$/.test(code) &&
              name &&
              !Object.hasOwn(choices, code) &&
              code.length + name.length <= 67,
            "One unique CODE | Title per line. Use uppercase codes, up to 16 characters.",
          );
          choices[code] = name;
        }
        requireThat(
          Object.keys(choices).length > 0 && Object.keys(choices).length <= 20,
          "Enter 1–20 choices.",
        );
        if (
          !confirm(
            "Save " +
              term +
              " · " +
              title +
              " from " +
              starts +
              " through " +
              ends +
              "? Open drafts will close. Semester edits archive earlier shared counts. Recheck them before sharing again.",
          )
        )
          return;
        await call("saveTerm", {
          term,
          starts,
          ends,
          title,
          choices,
          expected: termBy(term)?.revision || 0,
        });
        $("#editor").replaceChildren();
        $("#heldAdmin").replaceChildren();
        dirty = false;
        await library(term);
        note("Semester saved. Load each combination to publish classes.");
      } else if (f.id === "heldDate") {
        await countsEditor(f.through.value);
      } else if (f.id === "share") {
        await saveCounts();
      } else if (f.id === "load" || f.id === "copy") {
        await load(
          {
            term: f.id === "copy" ? params.term : f.term.value,
            batch: f.batch.value,
            sec: f.sec.value,
          },
          f.id === "copy",
        );
      } else if (f.id === "slot") {
        const slots = week.slots.slice();
        slots[picked < 0 ? slots.length : picked] = {
          name: trimName(f.subject.value),
          type: f.kind.value,
          d: +f.day.value,
          time: f.time.value,
          end: f.end.value,
        };
        checkWeek(slots, true);
        dirty = true;
        week.slots = slots.sort(
          (a, b) => (a.d || 7) - (b.d || 7) || a.time.localeCompare(b.time),
        );
        picked = -1;
        edit();
        note("Draft changed. Publish when ready.");
      }
    });
  };
  root.onclick = (e) => {
    const a = e.target.dataset.admin;
    if (!a) return;
    run(async () => {
      if (a === "newTerm") return termEditor();
      if (a === "editTerm") return termEditor(termBy($("#load").term.value));
      if (a === "closeTerm") return $("#termEditor").replaceChildren();
      if (a === "useChoice") {
        $("#slot").subject.value = courseLabel(meta, params.sec);
        return;
      }
      if (a === "withdraw") return saveCounts(true);
      if (a === "refresh") {
        await overview();
        note("Updated.");
        return;
      }
      if (a === "revoke") {
        if (!confirm("Revoke premium for " + member.member + "?")) return;
        await call("revoke", {
          member: member.member,
          expected: member.revision,
        });
        await lookup(member.member);
        await overview();
        note("Premium revoked.");
        return;
      }
      if (a === "publish") {
        requireThat(picked < 0, "Apply or cancel your edit first.");
        checkWeek(week.slots, true);
        if (
          !confirm(
            "Publish " +
              week.slots.length +
              " sessions for " +
              scopeText() +
              "? Students can download this revision.",
          )
        )
          return;
        const result = await call("publish", {
          ...params,
          slots: week.slots,
          ...(params.term !== originalTerm
            ? { termRevision: meta.revision }
            : {}),
          expected: week.revision,
        });
        week.revision = result.revision;
        dirty = false;
        published = structuredClone(week.slots);
        const key = params.batch + "/" + params.sec;
        if (!meta.published.includes(key)) meta.published.push(key);
        $("#load").term.value = params.term;
        templateOptions();
        $("#load").batch.value = params.batch;
        $("#load").sec.value = params.sec;
        heldAdmin();
        edit();
        note("Published revision " + week.revision + ".");
        alert("Published revision " + week.revision + ".");
        return;
      }
      if (a.startsWith("edit")) picked = +a.slice(4);
      else if (a.startsWith("delete")) {
        if (!confirm("Remove this session from the draft?")) return;
        dirty = true;
        week.slots.splice(+a.slice(6), 1);
        picked = -1;
      } else if (a === "cancel") picked = -1;
      edit();
      $("#editor").scrollIntoView();
    });
  };
  run(async () => {
    await overview();
    await library();
    note("Server checks every change.");
  });
  return () => {
    alive = false;
    root.oninput = root.onclick = root.onsubmit = null;
  };
}
