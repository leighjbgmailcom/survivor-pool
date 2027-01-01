// Connects a walker's Google Health account and copies their daily step totals. Steps are the only thing read.
// Needs two secrets: WALK_GOOGLE_CLIENT_ID and WALK_GOOGLE_CLIENT_SECRET.
const SITE = "https://leighjbgmailcom.github.io/survivor-pool/walk/";
const SCOPE = "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly";
const cors = {
  "Access-Control-Allow-Origin": "https://leighjbgmailcom.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
class Told extends Error {} // a message that's safe to show the walker

async function rpc(name: string, args: Record<string, unknown>) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/walkg_${name}`, { method: "POST", headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  const t = await r.text(), d = t ? JSON.parse(t) : null;
  if (!r.ok) { if (d?.code === "P0001") throw new Told(d.message); throw new Error(`${name}: ${t.slice(0, 300)}`); }
  return d;
}

// Google tokens are stored encrypted, with a key made from the client secret.
const b64 = (a: Uint8Array) => btoa(String.fromCharCode(...a)), un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function aes(secret: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("walk-token:" + secret));
  return crypto.subtle.importKey("raw", h, "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function seal(t: string, secret: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aes(secret), new TextEncoder().encode(t));
  return b64(iv) + "." + b64(new Uint8Array(c));
}
async function unseal(s: string, secret: string) {
  const [iv, c] = s.split(".").map(un64);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await aes(secret), c));
}
const google = (path: string, form: Record<string, string>) => fetch("https://oauth2.googleapis.com/" + path, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form) });
const civil = (s: string) => { const [year, month, day] = s.split("-").map(Number); return { date: { year, month, day }, time: { hours: 0, minutes: 0, seconds: 0, nanos: 0 } }; };

type Job = { id: string; token: string; from: string; to: string };
async function sync(j: Job, id: string, secret: string) {
  let refresh: string;
  try { refresh = await unseal(j.token, secret); } catch { await rpc("problem", { p_account: j.id, p_token: j.token, p_problem: "reconnect" }); return "reconnect"; }
  const t = await google("token", { client_id: id, client_secret: secret, refresh_token: refresh, grant_type: "refresh_token" }), tok = await t.json().catch(() => ({}));
  if (!t.ok) {
    const p = tok.error === "invalid_grant" ? "reconnect" : "delay";
    await rpc("problem", { p_account: j.id, p_token: j.token, p_problem: p }); if (p === "delay") console.error("token", t.status, tok.error); return p;
  }
  const r = await fetch("https://health.googleapis.com/v4/users/me/dataTypes/steps/dataPoints:dailyRollUp", {
    method: "POST", headers: { Authorization: `Bearer ${tok.access_token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ range: { start: civil(j.from), end: civil(j.to) }, windowSizeDays: 1, dataSourceFamily: "users/me/dataSourceFamilies/all-sources" }),
  });
  if (!r.ok) { console.error("steps", r.status, (await r.text()).slice(0, 400)); await rpc("problem", { p_account: j.id, p_token: j.token, p_problem: "delay" }); return "delay"; }
  const d = await r.json(), days = [];
  for (const p of d.rollupDataPoints ?? []) {
    const c = p.civilStartTime?.date, n = Number(p.steps?.countSum);
    if (c?.year && c.month && c.day && Number.isFinite(n)) days.push({ day: [c.year, String(c.month).padStart(2, "0"), String(c.day).padStart(2, "0")].join("-"), steps: Math.round(n) });
  }
  await rpc("store", { p_account: j.id, p_token: j.token, p_days: days });
  return "ok";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const id = Deno.env.get("WALK_GOOGLE_CLIENT_ID")?.trim(), secret = Deno.env.get("WALK_GOOGLE_CLIENT_SECRET")?.trim(), b = await req.json();
    if (!id || !secret) return json({ ok: false, closed: true, message: "Automatic steps aren't switched on yet." });
    const said: Record<string, string> = { reconnect: "Google needs you to connect again.", delay: "Google didn't answer properly. We'll keep trying every hour." };
    if (b.action === "check") return json({ ok: true });
    if (b.action === "start") {
      const { state } = await rpc("begin", { p_session: b.session });
      return json({ ok: true, url: "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({ client_id: id, redirect_uri: SITE, response_type: "code", scope: SCOPE, access_type: "offline", prompt: "consent", state }) });
    }
    if (b.action === "finish") {
      const who = await rpc("claim", { p_session: b.session, p_state: b.state });
      const r = await google("token", { client_id: id, client_secret: secret, code: String(b.code ?? ""), redirect_uri: SITE, grant_type: "authorization_code" }), t = await r.json().catch(() => ({}));
      if (!r.ok || !t.refresh_token) { console.error("connect", r.status, t.error); throw new Told("Google didn't finish connecting. Please try again."); }
      if (!String(t.scope ?? "").split(" ").includes(SCOPE)) { await google("revoke", { token: t.refresh_token }).catch(() => {}); throw new Told("The activity box wasn't ticked on Google's page, so your steps can't be read. Connect again and tick it."); }
      await rpc("save", { p_account: who.id, p_token: await seal(t.refresh_token, secret) });
      const s = await sync(await rpc("one", { p_session: b.session }), id, secret);
      return json({ ok: true, message: s === "ok" ? "Google Health is connected and your steps are in." : "Connected, but the first update didn't work. " + said[s] });
    }
    if (b.action === "sync") { const s = await sync(await rpc("one", { p_session: b.session }), id, secret); return json({ ok: s === "ok", message: s === "ok" ? "Your steps are up to date." : said[s] }); }
    if (b.action === "remove") {
      const { token } = await rpc("remove", { p_session: b.session, p_wipe: b.wipe === true });
      if (token) try { await google("revoke", { token: await unseal(token, secret) }); } catch { /* already gone at Google */ }
      return json({ ok: true });
    }
    if (b.action === "all") {
      const jobs: Job[] = await rpc("due", { p_key: String(b.key ?? "") });
      const run = (async () => { for (let i = 0; i < jobs.length; i += 5) await Promise.all(jobs.slice(i, i + 5).map((j) => sync(j, id, secret).catch((e) => console.error(String(e))))); })();
      // deno-lint-ignore no-explicit-any
      const bg = (globalThis as any).EdgeRuntime; if (bg?.waitUntil) bg.waitUntil(run); else await run;
      return json({ ok: true, count: jobs.length });
    }
    return json({ ok: false, message: "Unknown request." }, 400);
  } catch (e) {
    if (e instanceof Told) return json({ ok: false, out: e.message === "SIGNED_OUT", message: e.message === "SIGNED_OUT" ? "Please sign in again." : e.message }, 400);
    console.error(e); return json({ ok: false, message: "Something went wrong. Please try again." }, 500);
  }
});
