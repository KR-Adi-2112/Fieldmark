import { createClient } from "@supabase/supabase-js";
import { esc, requireThat } from "../public/domain.mjs";
import { admin } from "./admin.mjs";
export const production = true;
const url = FIELD_URL,
  key = FIELD_KEY,
  issuer = new URL(url).hostname.split(".")[0];
const authKey = "fieldmark-session-" + issuer,
  receiptKey = "fieldmark-receipt-" + issuer;
const supabase = createClient(url, key, {
  auth: {
    storageKey: authKey,
    detectSessionInUrl: false,
    persistSession: true,
    autoRefreshToken: true,
  },
  global: {
    fetch: async (input, init = {}) => {
      const controller = new AbortController();
      const abort = () => controller.abort();
      init.signal?.addEventListener("abort", abort, { once: true });
      const timer = setTimeout(abort, 12000);
      try {
        return await fetch(input, {
          ...init,
          signal: controller.signal,
          cache: "no-store",
          referrerPolicy: "no-referrer",
        });
      } finally {
        clearTimeout(timer);
        init.signal?.removeEventListener("abort", abort);
      }
    },
  },
});
const $ = (s) => document.querySelector(s);
const uuid = (s) =>
  typeof s === "string" && /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(s);
const grace = 72 * 60 * 60 * 1000;
let user = null,
  receipt = null,
  verified = null,
  panel = null,
  launch,
  invalid = false,
  checking = false,
  adminClose = null;
const display = (n) =>
  new Date(n).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " IST";
function cached() {
  try {
    const r = JSON.parse(localStorage.getItem(receiptKey));
    return uuid(r?.uid) &&
      Number.isFinite(r.checked) &&
      Number.isFinite(r.until)
      ? r
      : null;
  } catch {
    return null;
  }
}
function storedUser() {
  try {
    return JSON.parse(localStorage.getItem(authKey))?.user?.id;
  } catch {
    return null;
  }
}
export function writable() {
  return (
    !invalid &&
    !!user &&
    receipt?.uid === user &&
    receipt.allowed === true &&
    Date.now() >= receipt.checked - 60000 &&
    Date.now() < Math.min(receipt.until, receipt.checked + grace)
  );
}
function forget() {
  invalid = true;
  receipt = verified = null;
  if (cached()?.uid === user) localStorage.removeItem(receiptKey);
  if (adminClose) adminClose();
  document.querySelector("main").replaceChildren();
  if (panel) panel.replaceChildren();
  document.querySelector("nav").replaceChildren();
}
function reset() {
  forget();
  location.reload();
}
async function logout() {
  const online = navigator.onLine;
  if (
    !confirm(
      "Sign out of this browser? Your attendance will stay on this device for your next sign-in." +
        (!online ? " Offline sign-out only removes this browser session." : ""),
    )
  )
    return;
  forget();
  try {
    if (online) {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
    }
  } catch {
    alert("Signed out locally. The server could not confirm revocation.");
  } finally {
    localStorage.removeItem(authKey);
    location.reload();
  }
}
function login(message = "") {
  const root = $("#auth");
  root.innerHTML = `<h2>Sign in to Fieldmark</h2>
 <form id=login><h3>Student and admin access</h3>
 <label>Email address<input name=email type=email required autocomplete=email maxlength=254></label>
 <p id=second hidden><label>Email code<input name=token inputmode=numeric pattern="[0-9]{6,10}" autocomplete=one-time-code></label></p>
 <p role=status id=loginMsg>${esc(message)}</p>
 <button class=Present>Send sign-in code</button><button id=again type=button hidden>Change email or resend</button></form>
 <article>New here? Verifying your email creates your account. Attendance stays in this browser. The service checks access and records the latest online date for aggregate usage. No payments.</article>`;
  const f = $("#login"),
    send = f.querySelector("button"),
    msg = $("#loginMsg");
  $("#again").onclick = () => login();
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (send.disabled) return;
    send.disabled = $("#again").disabled = true;
    try {
      const email = f.email.value.trim();
      if ($("#second").hidden) {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: { shouldCreateUser: true },
        });
        if (error) throw error;
        f.email.readOnly = true;
        $("#second").hidden = $("#again").hidden = false;
        f.token.required = true;
        send.textContent = "Verify and sign in";
        msg.textContent =
          "Check your email for a single-use code. It may take a minute.";
        f.token.focus();
      } else {
        const { data, error } = await supabase.auth.verifyOtp({
          email,
          token: f.token.value.trim(),
          type: "email",
        });
        if (error || !data.session) throw error || Error();
        location.reload();
      }
    } catch (e) {
      msg.textContent =
        e?.status === 429
          ? "Please wait before requesting another code."
          : "Could not sign in. Check your connection, email and code, then try again.";
    } finally {
      send.disabled = $("#again").disabled = false;
    }
  };
}
async function call(op, payload = {}) {
  requireThat(
    navigator.onLine,
    "Connect to manage access or download a timetable.",
  );
  const result = await supabase.rpc("fieldmark", { op, payload });
  if (result.error) {
    const err = Error(
      result.status === 401
        ? "Sign in again."
        : result.error.code === "42501"
          ? "Access denied. Refresh your account."
          : ["40001", "23505"].includes(result.error.code)
            ? op === "heldDates" || op === "held" || op === "saveHeld"
              ? "The semester, timetable or totals changed. Refresh your selection before loading counts."
              : "Changed elsewhere. Reload before saving."
            : result.error.code === "P0001"
              ? "Check the account, expiry or selection."
              : result.error.code === "23514"
                ? "Invalid or overlapping timetable."
                : "Service unavailable. Please retry online.",
    );
    err.denied =
      result.status === 401 ||
      result.status === 403 ||
      result.error.code === "42501";
    err.network = result.status === 0 || result.status >= 500;
    if (err.denied && op !== "status") setTimeout(refresh, 0);
    throw err;
  }
  requireThat(
    !invalid && storedUser() === user,
    "Account changed. Reload before continuing.",
  );
  return result.data;
}
export function getWeek(batch, sec, term = "2026-27-S3") {
  return call("week", { term, batch, sec });
}
export function terms() {
  return call("terms");
}
export function sharedCounts(
  { term, batch, sec, weekRevision, termRevision },
  through,
) {
  const scope = {
    term,
    batch,
    sec,
    weekRevision,
    ...(termRevision !== undefined ? { termRevision } : {}),
  };
  return through
    ? call("held", { ...scope, through })
    : call("heldDates", scope);
}
function screen() {
  if (!panel) return;
  const online = navigator.onLine && verified;
  const badge = online
    ? verified.admin
      ? "Administrator"
      : verified.mode === "free"
        ? "Free access"
        : verified.allowed && writable()
          ? "Active access"
          : "Access required"
    : "Offline or unverified";
  const expiry =
    online && verified.expires
      ? " · Access ends " + display(verified.expires)
      : "";
  const note = online
    ? ""
    : writable()
      ? " · Local logging until " + display(receipt.until)
      : " · Read only. Reconnect to verify.";
  const wasOpen = panel.querySelector("details")?.open;
  if (adminClose) {
    adminClose();
    adminClose = null;
  }
  panel.innerHTML = `<article><strong>${esc(badge)}</strong>${esc(expiry + note)}
 <p>Account code<code>${esc(user)}</code></p>
 Share only this code with your administrator for premium activation. Never share an email code.
 <p><button id=recheck>Check access</button> <button id=logout>Sign out</button></p></article>
 ${online?.admin ? "<details id=tools><summary>Administration</summary><div id=desk></div></details>" : ""}`;
  $("#logout").onclick = logout;
  $("#recheck").onclick = () => refresh(true);
  if ($("#tools")) {
    const tools = $("#tools");
    tools.ontoggle = () => {
      if (tools.open && !adminClose)
        adminClose = admin($("#desk"), call, display, () => refresh(true));
    };
    if (wasOpen) tools.open = true;
  }
}
export function accountPanel(el) {
  panel = el;
  screen();
}
function report() {
  const old = panel?.querySelector("#tools[open]");
  if (!old || !verified?.admin || !navigator.onLine) screen();
  window.dispatchEvent(new Event("accesschange"));
}
async function refresh(force = false) {
  if (invalid || checking || !user) return;
  checking = true;
  try {
    const a = await call("status");
    requireThat(
      a?.uid === user &&
        typeof a.allowed === "boolean" &&
        typeof a.admin === "boolean" &&
        Number.isFinite(Date.parse(a.now)),
      "Account verification failed.",
    );
    const checked = Date.now();
    const remaining = a.expires
      ? Date.parse(a.expires) - Date.parse(a.now)
      : grace;
    receipt = {
      uid: user,
      allowed: a.allowed,
      checked,
      until: checked + Math.max(0, Math.min(remaining, grace)),
    };
    verified = a;
    localStorage.setItem(receiptKey, JSON.stringify(receipt));
  } catch (err) {
    verified = null;
    if (err.denied || (!err.network && navigator.onLine)) {
      receipt = null;
      localStorage.removeItem(receiptKey);
    }
    if (force) alert(err.message);
  } finally {
    checking = false;
    report();
  }
}
export async function boot(open) {
  launch = open;
  $("#auth").textContent = "Checking your session…";
  const prior = cached();
  const local = storedUser();
  if (!navigator.onLine && prior?.uid === local && uuid(local)) {
    user = local;
    receipt = prior;
  } else {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) {
      if (prior && prior.uid === local && error && storedUser() === local) {
        user = local;
        receipt = prior;
      } else {
        login(navigator.onLine ? "" : "Connect to sign in for the first time.");
        return;
      }
    } else {
      user = data.session.user.id;
      requireThat(uuid(user), "Invalid session.");
      receipt = prior?.uid === user ? prior : null;
      await refresh();
    }
  }
  if (!uuid(user)) return login();
  $("#auth").textContent = "";
  await launch(issuer + "-" + user);
  if (!writable()) document.querySelector('nav [data-act="Setup"]')?.click();
  supabase.auth.onAuthStateChange((event, session) => {
    if (
      !invalid &&
      (event === "SIGNED_OUT" || (session && session.user.id !== user))
    )
      setTimeout(reset, 0);
  });
  window.addEventListener("storage", (e) => {
    if (invalid) return;
    if ((e.key === authKey || e.key === null) && storedUser() !== user)
      return reset();
    if (e.key === receiptKey) {
      const next = cached();
      if (next?.uid === user) {
        receipt = next;
        if (!next.allowed) verified = null;
        report();
      } else if (!next) {
        receipt = verified = null;
        report();
      }
    }
  });
  window.addEventListener("offline", () => {
    verified = null;
    report();
  });
  window.addEventListener("online", () => refresh());
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && storedUser() !== user) reset();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      if (storedUser() !== user) return reset();
      if (navigator.onLine) refresh();
    }
  });
  setInterval(
    () => {
      if (!document.hidden && navigator.onLine) refresh();
    },
    5 * 60 * 1000,
  );
}
