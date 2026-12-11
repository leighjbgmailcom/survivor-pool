// Supabase Edge Function "trivia-questions" (project: Snowflake Ball Auction).
// Writes movie-quote trivia with Claude and saves it to a game. Each movie has three parts:
// which movie, which actor said it, what year. Auth: the host PIN, checked by the database.
// The Claude API key lives only in the ANTHROPIC_API_KEY secret and never reaches the browser.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
async function rpc(fn: string, args: unknown) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  return r.json();
}

type Q = { quote: string; who?: string; options: string[]; answer: number; actors: string[]; actorAnswer: number; year: number | string; fact?: string };
const four = (a: unknown) => Array.isArray(a) && a.length === 4 && a.every((o) => typeof o === "string" && o.trim()) &&
  new Set(a.map((o: string) => o.trim().toLowerCase())).size === 4;
const idx = (n: unknown) => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 3;
const squash = (s: string) => s.toLowerCase().replace(/^(the|a|an)\s+/, "").replace(/[^a-z0-9]/g, "");
const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !["with", "from", "that", "this", "your"].includes(w));
// The line must not give the title away: no title inside it (spaces ignored, so "Iron Man" = "ironman"),
// and not most of the title's longer words.
function titleFree(quote: string, title: string) {
  const q = squash(quote), t = squash(title);
  if (t.length >= 3 && q.includes(t)) return false;
  const tw = words(title);
  if (!tw.length) return true;
  const qw = new Set(words(quote));
  return tw.filter((w) => qw.has(w)).length < Math.max(1, Math.ceil(tw.length / 2));
}
function valid(q: Q) {
  const y = Number(q.year);
  return q && typeof q.quote === "string" && q.quote.trim() && four(q.options) && idx(q.answer) &&
    four(q.actors) && idx(q.actorAnswer) && y > 1900 && y <= new Date().getFullYear() &&
    q.options.every((t) => titleFree(q.quote, t));
}
function makeYears(year: number) {
  const pool = [-7, -5, -4, -3, -2, 2, 3, 4, 5, 7].map((d) => year + d).filter((v) => v <= new Date().getFullYear() && v > 1900);
  const picks = pool.sort(() => Math.random() - 0.5).slice(0, 3).concat(year).sort(() => Math.random() - 0.5);
  return { years: picks.map(String), yearAnswer: picks.indexOf(year) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: { pin?: string; game?: string; theme?: string; rounds?: number };
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const pin = String(body.pin || ""), game = String(body.game || "");
  const theme = String(body.theme || "").slice(0, 120).replace(/[\r\n]+/g, " ");
  const rounds = Math.min(10, Math.max(1, Number(body.rounds) || 5));
  if (!/^[0-9a-f-]{36}$/i.test(game)) return json({ error: "bad_game" }, 400);
  if ((await rpc("trivia_check_pin", { p_pin: pin })) !== true) return json({ error: "bad_pin" }, 403);

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "no_api_key" }, 500);

  const themeLine = theme
    ? ` Theme requested by the host: "${theme}". Read it loosely and make every question fit it in some way: movies set in or about that world (its jobs, places, everyday moments), characters who do that kind of work, or famous lines that fit the theme. If there aren't enough great matches, use the closest well-known movies and lines you can, but stay on theme.`
    : " Mix decades and genres, mostly crowd-pleasers.";
  const promptFor = (n: number, avoid: string[]) => `You write questions for a friendly workplace movie trivia game played on a video call.
Write ${n} questions. Each one shows a famous, well-known line spoken in a movie. Players answer three things about it: which movie, which actor said it, and what year the movie came out.${themeLine}
Rules:
- The line must NOT contain the movie's title or most of its words (for example, "I am Iron Man" is not allowed for Iron Man, and "Catch me if you can" is not allowed for Catch Me If You Can). Pick a different line from that movie instead.
- The line must be 15 words or fewer, recognisable, and suitable for work (no profanity, nothing crude or violent).
- Only use lines clearly said by one character, so the actor answer isn't in doubt.
- Use ${n} different movies.${avoid.length ? ` Don't use these movies: ${avoid.join("; ")}.` : ""}
- "options": 4 movie titles, the right one plus 3 plausible wrong ones from a similar era or genre (on theme where possible). "answer" = index of the right one. Vary its position.
- "actors": 4 actor names (names only), the one who says the line plus 3 plausible others (similar era, ideally some from the same movie). "actorAnswer" = index of the right one. Vary its position.
- "who": the character's name. "year": the movie's release year as a number. "fact": one short fun fact about the movie that you are confident is true.
Return only JSON, no other text: {"questions":[{"quote":"...","who":"...","options":["...","...","...","..."],"answer":0,"actors":["...","...","...","..."],"actorAnswer":2,"year":1994,"fact":"..."}]}`;

  const tidy = (q: Q) => ({
    quote: q.quote.trim().slice(0, 200), who: String(q.who || "").slice(0, 60),
    options: q.options.map((o) => o.trim().slice(0, 80)), answer: q.answer,
    actors: q.actors.map((o) => o.trim().slice(0, 60)), actorAnswer: q.actorAnswer,
    year: String(Number(q.year)), fact: String(q.fact || "").slice(0, 280), ...makeYears(Number(q.year)),
  });
  const out: ReturnType<typeof tidy>[] = [];
  let lastProblem = "";
  for (let attempt = 0; attempt < 2 && out.length < rounds; attempt++) {
    const need = rounds - out.length;
    const used = out.map((q) => q.options[q.answer]);
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 5000, messages: [{ role: "user", content: promptFor(need + 3, used) }] }),
    });
    if (!r.ok) { lastProblem = `Claude answered ${r.status}`; console.error("claude", r.status, (await r.text()).slice(0, 300)); continue; }
    const data = await r.json();
    const text: string = (data.content || []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
    let qs: Q[] = [];
    try { const m = text.match(/\{[\s\S]*\}/); qs = JSON.parse(m ? m[0] : text).questions || []; }
    catch { lastProblem = "Claude's answer wasn't readable"; console.error("unreadable", text.slice(0, 300)); continue; }
    const good = qs.filter(valid), dropped = qs.length - good.length;
    if (dropped) console.log(`dropped ${dropped} of ${qs.length} (title in the line or missing details)`);
    for (const q of good) {
      const title = q.options[q.answer].trim().toLowerCase();
      if (out.length < rounds && !out.some((o) => o.options[o.answer].toLowerCase() === title)) out.push(tidy(q));
    }
    if (out.length < rounds) lastProblem = `only ${out.length} of ${rounds} questions passed the checks`;
  }
  if (out.length < rounds) return json({ error: "bad_ai_output", kept: out.length, detail: lastProblem }, 502);

  const saved = await rpc("trivia_set_questions", { p_pin: pin, p_game: game, p_questions: out, p_src: "Claude", p_theme: theme || null });
  if (!saved || saved.error) return json({ error: saved?.error || "save_failed" }, 400);
  return json({ ok: true, count: out.length });
});
