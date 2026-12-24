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

type Q = { kind?: string; quote: string; who?: string; options: string[]; answer: number; actors: string[]; actorAnswer: number; year: number | string; fact?: string };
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
  let body: { pin?: string; game?: string; theme?: string; rounds?: number; mode?: string; replace?: number; tourney?: string; round?: number };
  try { body = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const pin = String(body.pin || ""), game = String(body.game || "");
  const theme = String(body.theme || "").slice(0, 120).replace(/[\r\n]+/g, " ");
  const replaceAt = Number.isInteger(body.replace) ? Number(body.replace) : -1; // replace one question, before the game starts
  const rounds = replaceAt >= 0 ? 1 : Math.min(10, Math.max(1, Number(body.rounds) || 5));
  const MODES = ["quote", "poster", "emoji", "scene", "song", "mix"];
  const mode = MODES.includes(String(body.mode)) ? String(body.mode) : "quote";
  // A tournament round instead of a live game: same writer, saved to that round.
  const tourney = String(body.tourney || ""), tRound = Number(body.round) || 0;
  const isTT = /^[0-9a-f-]{36}$/i.test(tourney);
  if (isTT ? !(tRound >= 1 && tRound <= 10) : !/^[0-9a-f-]{36}$/i.test(game)) return json({ error: "bad_game" }, 400);
  if ((await rpc("trivia_check_pin", { p_pin: pin })) !== true) return json({ error: "bad_pin" }, 403);

  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) return json({ error: "no_api_key" }, 500);

  const themeLine = theme
    ? ` Theme requested by the host: "${theme}". Every movie must clearly fit it: movies set in or about that world (its sport, jobs, places, everyday moments) or characters who do that. A player should be able to see why each movie fits the theme. If there aren't enough real matches, use the closest movies that genuinely relate, never unrelated ones.`
    : " Mix decades and genres, mostly crowd-pleasers.";
  // A theme that names a person ("Adam Sandler") would make the actor part the same easy answer every time.
  const personLine = theme ? ` If the theme names a person (an actor, director or character), the actor part must NOT be that person: for quotes, use lines said by OTHER characters in those movies, played by co-stars; for other clue kinds, make "actor" a well-known co-star. Don't use the theme person as a wrong choice either.` : "";
  const CLUES: Record<string, string> = {
    quote: `"kind": "quote". "clue": a famous line spoken in the movie. It must NOT contain the movie's title or most of its words (for example, "I am Iron Man" is not allowed for Iron Man). Use only short, famous catchphrases that are widely quoted, 15 words or fewer, and only ones you are certain come from that movie and that character. Only lines clearly said by one character. No song lyrics. "actor" = the actor who says the line; "who" = that character.`,
    poster: `"kind": "poster". "clue": describe the movie's best-known poster in your own words, in one or two sentences (under 30 words): what is pictured, the setting, colours and poses. Don't name the movie, any actor or character, and don't quote any text from the poster. "actor" = the movie's lead actor; "who" = their character.`,
    emoji: `"kind": "emoji". "clue": 3 to 6 emoji that hint at the plot or most famous moments. Emoji only, no letters, numbers or words. "actor" = the movie's lead actor; "who" = their character.`,
    song: `"kind": "song". "clue": a well-known song from the movie (its theme song or a famous song that plays in it), written as: The song "<song title>" by <performer>. Then, in a few of your own words, when it plays (for example "heard over the opening credits"). NEVER quote any lyrics. The song title must not contain the movie's title. "actor" = the movie's lead actor (not the singer, unless they star in it); "who" = their character.`,
    scene: `"kind": "scene". "clue": one sentence (under 25 words) describing the movie's most iconic scene in your own words, without naming the movie, actors or characters. "actor" = the actor at the centre of that scene; "who" = their character.`,
  };
  const clueRule = mode === "mix"
    ? `Mix the clue types: spread the questions across these kinds, about equally:\n${Object.values(CLUES).map((c) => "  * " + c).join("\n")}`
    : CLUES[mode];
  const promptFor = (n: number, avoid: string[]) => `You write questions for a friendly workplace movie trivia game played on a video call.
Write ${n} questions. Each one shows a clue about a well-known movie. Players answer three things: which movie, which actor (see below), and what year the movie came out.${themeLine}${personLine}
Clue: ${clueRule}
Rules:
- Pick movies most people at work would know. Favour movies you know well; a well-known pick is better than a wrong clue.
- Clues must be suitable for work (no profanity, nothing crude or violent). Avoid violent gangster and crime movies.
- Use ${n} different movies.${avoid.length ? ` These movies were used in recent games, so don't use them: ${avoid.join("; ")}.` : ""}
- "movie": the right movie. "wrongMovies": 3 other real movie titles that are plausible guesses (similar era or genre, on theme where possible).
- "actor": the right actor (name only). "wrongActors": 3 other real actors who are plausible guesses (similar era, ideally some from the same movie).
- "who": the character's name. "year": the movie's release year as a number. "fact": one short fun fact about the movie that you are confident is true.
- Before you answer, check each question: is the clue right for that movie, is the actor right, and is the year right? Drop any you're unsure of.
Reply only by calling the save_questions tool, once, with all of them. Don't write anything else.`;
  const str = { type: "string" }, list3 = { type: "array", items: str, minItems: 3, maxItems: 3 };
  const TOOL = {
    name: "save_questions",
    description: "Save the trivia questions.",
    input_schema: {
      type: "object", required: ["questions"],
      properties: { questions: { type: "array", items: { type: "object",
        required: ["kind", "clue", "movie", "wrongMovies", "actor", "wrongActors", "who", "year", "fact"],
        properties: { kind: { type: "string", enum: ["quote", "poster", "emoji", "scene", "song"] }, clue: str, movie: str, wrongMovies: list3, actor: str, wrongActors: list3, who: str, year: { type: "integer" }, fact: str } } } },
    },
  };

  const tidy = (q: Q) => ({
    kind: q.kind || "quote", quote: q.quote.trim().slice(0, 200), who: String(q.who || "").slice(0, 60),
    options: q.options.map((o) => o.trim().slice(0, 80)), answer: q.answer,
    actors: q.actors.map((o) => o.trim().slice(0, 60)), actorAnswer: q.actorAnswer,
    year: String(Number(q.year)), fact: String(q.fact || "").slice(0, 280), ...makeYears(Number(q.year)),
  });
  const SVC = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const db = (path: string, init: RequestInit = {}) => fetch(`${SB_URL}/rest/v1/${path}`, {
    ...init, headers: { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const themeKey = `v2:${mode === "quote" ? "" : mode + ":"}` + (theme.toLowerCase().replace(/\s+/g, " ").trim() || "general"); // v2: questions saved after the answer-checking fix

  // No question whose actor answer is the person the theme is about.
  const themeSq = squash(theme);
  const isThemePerson = (q: { actors: string[]; actorAnswer: number }) => themeSq.length >= 5 && (q.actors || []).some((x) => {
    const a = squash(x || ""); return a.length >= 5 && (themeSq.includes(a) || a.includes(themeSq));
  }); // the theme's person as the answer or as one of the choices

  // Replacing one question: the game must still be in the lobby; avoid every movie already in it.
  let current: ReturnType<typeof tidy>[] = [];
  let otherRounds: string[] = [];
  if (isTT) {
    const t = (await (await db(`trivia_tt?select=first_at,round_minutes&id=eq.${tourney}`)).json())?.[0];
    if (!t) return json({ error: "no_tourney" }, 404);
    if (Date.now() >= Date.parse(t.first_at) + (tRound - 1) * t.round_minutes * 60000) return json({ error: "game_started" }, 409);
    const keys = (await (await db(`trivia_tt_keys?select=round_no,questions&tt_id=eq.${tourney}`)).json()) || [];
    for (const k of keys) {
      if (k.round_no === tRound) { if (replaceAt >= 0) current = k.questions || []; }
      else for (const q of k.questions || []) otherRounds.push(q.options[q.answer]); // no movie twice in one day
    }
    if (replaceAt >= 0 && replaceAt >= current.length) return json({ error: "no_question" }, 400);
  } else if (replaceAt >= 0) {
    const g = (await (await db(`trivia_games?select=phase,round,src,theme&id=eq.${game}`)).json())?.[0];
    if (!g || g.phase !== "lobby" || g.round !== 0) return json({ error: "game_started" }, 409);
    current = (await (await db(`trivia_keys?select=questions&game_id=eq.${game}`)).json())?.[0]?.questions || [];
    if (replaceAt >= current.length) return json({ error: "no_question" }, 400);
  }
  const inGame = [...current.map((q) => q.options[q.answer]), ...otherRounds];

  // Movies used in the last few games, so a new game feels new.
  let recent: string[] = [];
  try {
    const rows = await (await db("trivia_games?select=created_at,trivia_keys(questions)&order=created_at.desc&limit=4")).json();
    for (const g of rows || []) for (const q of (g.trivia_keys?.questions || [])) {
      const t = q?.options?.[q.answer];
      if (t && !recent.includes(t)) recent.push(t);
    }
  } catch (e) { console.error("recent", String(e)); }
  recent = [...new Set([...inGame, ...recent])];
  const recentSet = new Set(recent.map((t) => t.toLowerCase()));

  // 1. Saved questions for this theme first: least used, not in the last few games.
  type Saved = { id: string; movie: string; question: ReturnType<typeof tidy>; times_used: number };
  let library: Saved[] = [];
  try { library = await (await db(`trivia_library?select=id,movie,question,times_used&theme_key=eq.${encodeURIComponent(themeKey)}&order=times_used.asc,last_used.asc.nullsfirst&limit=200`)).json(); }
  catch (e) { console.error("library", String(e)); }
  if (!Array.isArray(library)) library = [];
  const fresh = library.filter((r) => !recentSet.has(r.movie.toLowerCase()));
  const leastUse = fresh.length ? fresh[0].times_used : 0;
  const pool = [...fresh.filter((r) => r.times_used === leastUse).sort(() => Math.random() - 0.5), ...fresh.filter((r) => r.times_used !== leastUse)];
  const out: ReturnType<typeof tidy>[] = [];
  const picked: Saved[] = [];
  for (const r of pool) {
    if (picked.length >= rounds) break;
    if (isThemePerson(r.question)) continue; // the theme's own person is never the actor answer
    picked.push(r); out.push({ ...r.question, ...makeYears(Number(r.question.year)) });
  }

  // 2. Ask Claude only for what's still needed; keep every good extra in the library for next time.
  let lastProblem = "", fromClaude = 0;
  const known = library.map((r) => r.movie);
  const newOnes: ReturnType<typeof tidy>[] = [];
  for (let attempt = 0; attempt < 2 && out.length < rounds; attempt++) {
    const need = rounds - out.length;
    const used = [...new Set([...recent, ...known, ...out.map((q) => q.options[q.answer])])].slice(0, 60);
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 16000, output_config: { effort: "medium" }, tools: [TOOL], tool_choice: { type: "auto" },
        messages: [{ role: "user", content: promptFor(need + 3, used) }] }),
    });
    if (!r.ok) { lastProblem = `Claude answered ${r.status}`; console.error("claude", r.status, (await r.text()).slice(0, 300)); continue; }
    const data = await r.json();
    const call = (data.content || []).find((c: { type: string }) => c.type === "tool_use");
    let qs: Q[] = Array.isArray(call?.input?.questions) ? call.input.questions : [];
    if (!qs.length) {
      const text = (data.content || []).filter((c: { type: string }) => c.type === "text").map((c: { text: string }) => c.text).join("");
      try { const m = text.match(/\{[\s\S]*\}/); qs = JSON.parse(m ? m[0] : text).questions || []; } catch { /* handled below */ }
    }
    if (!qs.length) { lastProblem = `Claude sent no questions (${data.stop_reason || "no reason"})`; console.error("empty", JSON.stringify(data).slice(0, 300)); continue; }
    type Raw = { kind?: string; clue?: string; quote?: string; movie?: string; wrongMovies?: string[]; actor?: string; wrongActors?: string[]; who?: string; year?: number; fact?: string };
    const real = (x: unknown) => typeof x === "string" && x.trim().length >= 2 && !/^(x|a|n\/a|none|unknown|tbd|\.\.\.)$/i.test(x.trim());
    const build = (raw: Raw): Q | null => {
      raw.quote = raw.clue ?? raw.quote;
      const kind = ["quote", "poster", "emoji", "scene", "song"].includes(String(raw.kind)) ? String(raw.kind) : "quote";
      if (mode !== "mix" && kind !== mode) return null;
      if (kind === "emoji" && /[A-Za-z0-9]/.test(raw.quote || "")) return null;
      if (/no wait|wrong (monster|movie)|actually:|try this:/i.test(raw.quote || "")) return null; // Claude second-guessing itself inside the clue
      if (!(kind === "emoji" ? (raw.quote || "").trim().length >= 2 : real(raw.quote)) || !real(raw.movie) || !real(raw.actor) || !Array.isArray(raw.wrongMovies) || !Array.isArray(raw.wrongActors)) return null;
      if (!raw.wrongMovies.every(real) || !raw.wrongActors.every(real)) return null;
      const options = [raw.movie!, ...raw.wrongMovies.slice(0, 3)].map((t) => t.trim()).sort(() => Math.random() - 0.5);
      const actors = [raw.actor!, ...raw.wrongActors.slice(0, 3)].map((t) => t.trim()).sort(() => Math.random() - 0.5);
      return { kind, quote: raw.quote!, who: raw.who || "", options, answer: options.indexOf(raw.movie!.trim()), actors, actorAnswer: actors.indexOf(raw.actor!.trim()), year: raw.year ?? 0, fact: raw.fact || "" };
    };
    const clueKey = (c: string) => squash(c) || c.replace(/\s+/g, "");
    const seenQuotes = new Set(out.map((o) => clueKey(o.quote)));
    const built = (qs as unknown as Raw[]).map((x) => (x && "movie" in x ? build(x) : (x as unknown as Q))).filter((x): x is Q => !!x)
      .filter((q) => { const k = clueKey(q.quote); if (seenQuotes.has(k)) return false; seenQuotes.add(k); return true; });
    const good = built.filter(valid), dropped = qs.length - good.length;
    if (dropped) console.log(`dropped ${dropped} of ${qs.length} (built ${built.length}; title in the line or missing details)`, JSON.stringify(qs[0]).slice(0, 400));
    for (const q of good) {
      const t = tidy(q), title = t.options[t.answer].toLowerCase();
      if (newOnes.some((o) => o.options[o.answer].toLowerCase() === title) || known.some((k) => k.toLowerCase() === title)) continue;
      const personFull = isThemePerson(t);
      if (personFull) continue; // not saved either: it would never be used for this theme
      newOnes.push(t);
      if (out.length < rounds && !personFull && !out.some((o) => o.options[o.answer].toLowerCase() === title) && !recentSet.has(title)) { out.push(t); fromClaude++; }
    }
    if (out.length < rounds) lastProblem = `only ${out.length} of ${rounds} questions passed the checks`;
  }
  // Still short: top up from saved questions for this theme, even ones used recently.
  if (out.length < rounds) {
    for (const r of library) {
      if (out.length >= rounds) break;
      if (isThemePerson(r.question) || picked.includes(r) || out.some((o) => o.options[o.answer].toLowerCase() === r.movie.toLowerCase()) || inGame.some((t) => t.toLowerCase() === r.movie.toLowerCase())) continue;
      picked.push(r); out.splice(picked.length - 1, 0, { ...r.question, ...makeYears(Number(r.question.year)) });
    }
  }
  if (out.length < rounds) return json({ error: "bad_ai_output", kept: out.length, detail: lastProblem }, 502);

  // 3. Save Claude's new questions to the library, and count the saved ones we reused.
  if (newOnes.length) {
    const rows = newOnes.map((q) => { const { years: _y, yearAnswer: _a, ...keep } = q; return { theme_key: themeKey, movie: q.options[q.answer], question: keep }; });
    const res = await db("trivia_library?on_conflict=theme_key,movie", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(rows) });
    if (!res.ok) console.error("library save", res.status, (await res.text()).slice(0, 200));
  }
  const now = new Date().toISOString();
  for (const r of picked) { await db(`trivia_library?id=eq.${r.id}`, { method: "PATCH", body: JSON.stringify({ times_used: r.times_used + 1, last_used: now }) }); }
  if (fromClaude) await db(`trivia_library?theme_key=eq.${encodeURIComponent(themeKey)}&movie=in.(${out.slice(picked.length).map((q) => `"${q.options[q.answer].replace(/"/g, "")}"`).join(",")})`,
    { method: "PATCH", body: JSON.stringify({ times_used: 1, last_used: now }) });
  const src = !picked.length ? "Claude" : fromClaude ? "saved + Claude" : "saved questions";

  if (replaceAt >= 0) {
    // Take the rejected one out of the saved library too, so it isn't picked again for this theme.
    const old = current[replaceAt], oldTitle = old.options[old.answer];
    await db(`trivia_library?theme_key=eq.${encodeURIComponent(themeKey)}&movie=eq.${encodeURIComponent(oldTitle)}`, { method: "DELETE" });
    const next = [...current]; next[replaceAt] = out[0];
    const r2 = isTT ? await rpc("tt_set_round", { p_pin: pin, p_tt: tourney, p_round: tRound, p_questions: next, p_mode: mode, p_theme: theme || null })
      : await rpc("trivia_set_questions", { p_pin: pin, p_game: game, p_questions: next, p_src: "checked by host", p_theme: theme || null });
    if (!r2 || r2.error) return json({ error: r2?.error || "save_failed" }, 400);
    return json({ ok: true, replaced: replaceAt, removed: oldTitle });
  }
  const shuffled = [...out].sort(() => Math.random() - 0.5);
  const saved = isTT ? await rpc("tt_set_round", { p_pin: pin, p_tt: tourney, p_round: tRound, p_questions: shuffled, p_mode: mode, p_theme: theme || null })
    : await rpc("trivia_set_questions", { p_pin: pin, p_game: game, p_questions: shuffled, p_src: src, p_theme: theme || null });
  if (!saved || saved.error) return json({ error: saved?.error || "save_failed" }, 400);
  return json({ ok: true, count: out.length, saved: picked.length, fromClaude });
});
