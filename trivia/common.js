// Shared by the host and player pages of the movie quote trivia game.
// The publishable key below is meant to be public; the database only allows
// reads of the game and scoreboard, and every change goes through checked functions.
const TRIVIA = {
  url: "https://itfmjwykuvvamjiqxfgz.supabase.co",
  key: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml0Zm1qd3lrdXZ2YW1qaXF4Zmd6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzMjE1OTksImV4cCI6MjEwOTg5NzU5OX0.oMWNvWkNPAgMHj66UD1Nb3tkF3_SPwxfEM21TtpWvfY",
  dur: 30,
};
const sb = window.supabase.createClient(TRIVIA.url, TRIVIA.key);
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LETTERS = "ABCD";
const PARTS = ["Which movie is it from?", "Who said it?", "What year did it come out?"];
const BONUS_NOTE = "Points for each right answer (faster = more), plus a bonus: 250 for two right, 750 for all three.";
const PART_SHORT = ["The movie", "Who said it", "The year"];
const MODES = [["quote", "Famous quote"], ["poster", "Poster (described)"], ["emoji", "Emoji clue"], ["scene", "Famous scene"], ["song", "Movie song"], ["mix", "Mix it up"]];
// Pop culture rounds (written ahead, not by the movie writer): what each of the three answers asks.
const POP = {
  music:  { name: "Hit songs", clue: "Name that song", ask: ["Which song is it?", "Who recorded it?", "What year did it come out?"], short: ["The song", "The artist", "The year"] },
  tv:     { name: "TV shows", clue: "Name that show", ask: ["Which show is it?", "Who starred in it?", "What year did it premiere?"], short: ["The show", "The star", "The year"] },
  canada: { name: "Canadian favourites", clue: "Canadian favourite", ask: ["What is it?", "Which name goes with it?", "What year did it happen or start?"], short: ["What it is", "The name", "The year"] },
  fad:    { name: "Fads and gadgets", clue: "Fad or gadget", ask: ["What is it?", "Which company made it?", "What year did it launch?"], short: ["What it is", "The company", "The year"] },
  moment: { name: "Big moments", clue: "Big moment", ask: ["What was it?", "Who was at the centre of it?", "What year did it happen?"], short: ["The moment", "The person", "The year"] },
  party:  { name: "New Year's party mix" },
};
const modeLabel = (m) => POP[m]?.name || (MODES.find((x) => x[0] === m) || ["", m])[1];
const partShorts = (kind) => POP[kind]?.short || ["The movie", whoLabel(kind), "The year"];
const KIND_LABEL = { quote: "The line", poster: "The poster", emoji: "Emoji clue", scene: "Famous scene", song: "The song" };
const partLabel = (n, kind) => POP[kind]?.ask ? POP[kind].ask[n] : (n === 1 && kind && kind !== "quote" ? (kind === "scene" ? "Who's in that scene?" : "Who starred in it?") : PARTS[n]);
const whoLabel = (kind) => (kind && kind !== "quote" ? "The star" : "Who said it");
function clueHTML(q) {
  const k = q.kind || "quote";
  const label = k === "quote" ? "" : `<div class="clue-kind">${POP[k]?.clue || KIND_LABEL[k]}</div>`;
  if (k === "emoji") return label + `<div class="quote emoji">${esc(q.quote)}</div>`;
  if (k === "quote") return `<div class="quote">“${esc(q.quote)}”</div>`;
  return label + `<div class="quote desc">${esc(q.quote)}</div>`;
}

// Four years to choose from: the right one plus three nearby, shuffled.
function makeYears(year) {
  const y = Number(year);
  const pool = [-7, -5, -4, -3, -2, 2, 3, 4, 5, 7].map((d) => y + d).filter((v) => v <= new Date().getFullYear() && v > 1900);
  const picks = pool.sort(() => Math.random() - 0.5).slice(0, 3).concat(y).sort(() => Math.random() - 0.5);
  return { years: picks.map(String), yearAnswer: picks.indexOf(y) };
}
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
}

function optsHTML(q, { dis = false, cls = () => "", list } = {}) {
  return `<div class="opts">${(list || q.options).map((o, i) =>
    `<button class="opt o${i} ${cls(i)}" data-i="${i}" ${dis ? "disabled" : ""}><b>${LETTERS[i]}</b><span>${esc(o)}</span></button>`).join("")}</div>`;
}
function ranked(players) {
  return [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}
function boardHTML(players, limit, meId) {
  const r = ranked(players).slice(0, limit);
  if (!r.length) return `<p class="note">No players yet.</p>`;
  return `<ol class="board">${r.map((p) => `<li class="${p.id === meId ? "me" : ""}"><span class="n">${esc(p.name)}</span><span class="g">${p.round_gain ? "+" + p.round_gain : ""}</span><span class="s">${p.score}</span></li>`).join("")}</ol>`;
}
function podiumHTML(players) {
  const t = ranked(players).slice(0, 3);
  return `<div class="podium">${t.map((p, i) => `<div class="p${i + 1}"><span>${i + 1}</span>${esc(p.name)}<br>${p.score}</div>`).join("")}</div>`;
}

// Leaderboard with motion: rows start where they stood before this movie, each right answer's points and the
// bonus pop up, scores count up, then rows slide to their new places. Redrawn only when the scores change.
function animateBoard(el, players, limit, meId) {
  if (!el) return;
  const sig = players.map((p) => p.id + ":" + p.score).sort().join("|") + "|" + limit;
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;
  const now = ranked(players).slice(0, limit);
  if (!now.length) { el.innerHTML = `<p class="note">No players yet.</p>`; return; }
  const was = (p) => (p.prev_score ?? p.score);
  const before = [...players].sort((a, b) => was(b) - was(a) || a.name.localeCompare(b.name));
  const oldIdx = new Map(before.map((p, i) => [p.id, i]));
  el.innerHTML = `<ol class="board anim pre">${now.map((p) => {
    const parts = (p.last_parts || []).map((n, k) => (n > 0 ? `<i class="gain" title="${PART_SHORT[k]}">+${n}</i>` : "")).join("");
    const bonus = p.last_bonus ? `<i class="gain bonus">+${p.last_bonus} bonus</i>` : "";
    return `<li data-id="${esc(p.id)}" class="${p.id === meId ? "me" : ""}"><span class="n">${esc(p.name)}</span><span class="g">${parts}${bonus}</span><span class="s" data-from="${was(p)}" data-to="${p.score}">${was(p)}</span></li>`;
  }).join("")}</ol>`;
  const list = el.firstElementChild, rows = [...list.children];
  const done = () => { list.classList.remove("pre"); rows.forEach((r) => { r.classList.add("show"); r.style.transform = ""; const s = r.querySelector(".s"); s.textContent = s.dataset.to; }); };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return done();
  const h = rows[0].getBoundingClientRect().height + 8;
  rows.forEach((r, i) => { const o = Math.min(oldIdx.get(r.dataset.id) ?? i, rows.length - 1); r.style.transform = `translateY(${(o - i) * h}px)`; });
  setTimeout(() => {
    rows.forEach((r) => r.classList.add("show"));
    const t0 = performance.now();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / 1400), e = 1 - Math.pow(1 - k, 3);
      rows.forEach((r) => { const s = r.querySelector(".s"); s.textContent = Math.round(+s.dataset.from + (+s.dataset.to - +s.dataset.from) * e); });
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, 500);
  setTimeout(() => {
    list.classList.remove("pre");
    rows.forEach((r) => { r.style.transition = "transform .9s cubic-bezier(.2,.8,.2,1)"; r.style.transform = ""; });
  }, 2600);
}

// Keeps the game row and its players fresh: live updates, plus a light poll as a safety net.
function watchGame(gameId, onGame, onPlayers) {
  let stopped = false;
  const loadGame = async () => {
    const { data } = await sb.from("trivia_games").select("*").eq("id", gameId).maybeSingle();
    if (data && !stopped) onGame(data);
  };
  const loadPlayers = async () => {
    const { data } = await sb.from("trivia_players").select("id,name,score,last_gain,round_gain,answered_round,answered_step,last_parts,last_bonus,prev_score").eq("game_id", gameId);
    if (data && !stopped) onPlayers(data);
  };
  const ch = sb.channel("trivia-" + gameId)
    .on("postgres_changes", { event: "*", schema: "public", table: "trivia_games", filter: `id=eq.${gameId}` }, loadGame)
    .on("postgres_changes", { event: "*", schema: "public", table: "trivia_players", filter: `game_id=eq.${gameId}` }, loadPlayers)
    .subscribe();
  loadGame(); loadPlayers();
  const t = setInterval(() => { loadGame(); loadPlayers(); }, 2500);
  return () => { stopped = true; clearInterval(t); sb.removeChannel(ch); };
}

// Holiday touch, Dec 1–26 (season.js decides): a sprig of holly and one of mistletoe in the bottom corners,
// swaying a little with berries that shimmer. Purely decorative: behind the content, no clicks, still for reduced motion.
(function holidayDecor() {
  if (!document.documentElement.classList.contains("holly") || new URLSearchParams(location.search).has("nodecor")) return;
  const leaf = (t) => `<path transform="${t}" d="M0 0 C6 -4 10 -2 13 -7 C14 -2 18 0 22 -2 C21 2 24 6 28 7 C24 9 23 13 24 17 C20 15 16 17 13 20 C12 16 8 14 3 15 C5 11 3 6 0 0 Z" fill="url(#hl)" stroke="#0d3b22" stroke-width="1"/>`;
  const holly = `<svg viewBox="0 0 120 90" aria-hidden="true"><defs><linearGradient id="hl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3f9a5c"/><stop offset="1" stop-color="#17583a"/></linearGradient>
    <radialGradient id="hb" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#ff8a8a"/><stop offset=".45" stop-color="#d8182f"/><stop offset="1" stop-color="#7d0614"/></radialGradient></defs>
    <g class="sway">${leaf("translate(52 52) rotate(200) scale(1.5)")}${leaf("translate(58 50) rotate(-25) scale(1.5)")}${leaf("translate(55 46) rotate(-100) scale(1.2)")}
    <circle class="berry" cx="52" cy="54" r="6" fill="url(#hb)"/><circle class="berry b2" cx="62" cy="57" r="6" fill="url(#hb)"/><circle class="berry b3" cx="56" cy="63" r="6" fill="url(#hb)"/>
    <path class="spark" d="M70 40 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z" fill="#fff6c8"/></g></svg>`;
  const mist = `<svg viewBox="0 0 120 90" aria-hidden="true"><defs><linearGradient id="ml" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a7c76a"/><stop offset="1" stop-color="#5b7f34"/></linearGradient>
    <radialGradient id="mb" cx=".35" cy=".35" r=".7"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d9dcc4"/></radialGradient></defs>
    <g class="sway s2"><path d="M60 8 C60 30 58 40 60 58" stroke="#6b5a2e" stroke-width="3" fill="none"/>
    <ellipse cx="44" cy="44" rx="17" ry="7" transform="rotate(-35 44 44)" fill="url(#ml)"/><ellipse cx="76" cy="44" rx="17" ry="7" transform="rotate(35 76 44)" fill="url(#ml)"/>
    <ellipse cx="47" cy="62" rx="14" ry="6" transform="rotate(-55 47 62)" fill="url(#ml)"/><ellipse cx="73" cy="62" rx="14" ry="6" transform="rotate(55 73 62)" fill="url(#ml)"/>
    <path d="M52 6 q8 -8 16 0 q-8 6 -16 0z M60 6 l-6 10 M60 6 l6 10" stroke="#c0182d" stroke-width="3" fill="#d8182f"/>
    <circle class="berry" cx="57" cy="58" r="4.5" fill="url(#mb)"/><circle class="berry b2" cx="64" cy="61" r="4.5" fill="url(#mb)"/><circle class="berry b3" cx="60" cy="66" r="4.5" fill="url(#mb)"/>
    <path class="spark s3" d="M38 24 l1.6 4.8 4.8 1.6 -4.8 1.6 -1.6 4.8 -1.6 -4.8 -4.8 -1.6 4.8 -1.6z" fill="#fff6c8"/></g></svg>`;
  const add = () => {
    const a = document.createElement("div"); a.className = "decor decor-l"; a.innerHTML = holly;
    const b = document.createElement("div"); b.className = "decor decor-r"; b.innerHTML = mist;
    document.body.append(a, b);
  };
  document.body ? add() : addEventListener("DOMContentLoaded", add);
})();

// New Year's touch, Dec 27 – Jan 6: fireworks up top, champagne flutes and a clock about to strike midnight
// in the bottom corners. Same rules as the holly: behind the content, no clicks, still for reduced motion.
(function newYearDecor() {
  if (!document.documentElement.classList.contains("nye") || new URLSearchParams(location.search).has("nodecor")) return;
  const burst = (x, y, r, col, delay) => `<g transform="translate(${x} ${y})"><g class="fw" style="animation-delay:${delay}s" stroke="${col}" fill="${col}" stroke-width="2.4" stroke-linecap="round">${
    Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2, k = i % 2 ? 0.72 : 1, p = (f) => `${(Math.cos(a) * r * f * k).toFixed(1)}`, s = (f) => `${(Math.sin(a) * r * f * k).toFixed(1)}`;
      return `<line x1="${p(0.35)}" y1="${s(0.35)}" x2="${p(0.8)}" y2="${s(0.8)}"/><circle cx="${p(1)}" cy="${s(1)}" r="2.4" stroke="none"/>`; }).join("")}</g></g>`;
  const sky = (list) => `<svg viewBox="0 0 300 300" aria-hidden="true">${list.map((b) => burst(...b)).join("")}</svg>`;
  const flute = (t, cls) => `<g transform="${t}"><g class="${cls}"><path d="M-9 0 L-7 34 Q0 44 7 34 L9 0 Z" fill="#ffffff22" stroke="#e9eefc" stroke-width="1.6"/>
    <path d="M-8.3 11 L-7 34 Q0 44 7 34 L8.3 11 Z" fill="#ffd971"/><path d="M0 41 V64 M-9 65 H9" stroke="#e9eefc" stroke-width="2" stroke-linecap="round"/>
    <circle class="bub" cx="-2" cy="34" r="1.5" fill="#fff"/><circle class="bub b2" cx="2.5" cy="36" r="1.2" fill="#fff"/><circle class="bub b3" cx="0" cy="32" r="1.3" fill="#fff"/></g></g>`;
  const toast = `<svg viewBox="0 0 120 90" aria-hidden="true">${flute("translate(43 17) rotate(14)", "clink")}${flute("translate(77 17) rotate(-14)", "clink c2")}
    <path class="spark" d="M60 0 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2z" fill="#fff6c8"/></svg>`;
  const clock = `<svg viewBox="0 0 120 90" aria-hidden="true"><circle cx="60" cy="46" r="38" fill="#0b1238" stroke="#ffd15c" stroke-width="4"/>${
    Array.from({ length: 12 }, (_, i) => `<path d="M60 14 v${i % 3 ? 4 : 8}" transform="rotate(${i * 30} 60 46)" stroke="#e9eefc" stroke-width="${i % 3 ? 1.6 : 3}"/>`).join("")}
    <path d="M60 46 V27" transform="rotate(-3 60 46)" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M60 46 V20" transform="rotate(-20 60 46)" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
    <path class="sec" d="M60 52 V18" stroke="#ff79b0" stroke-width="1.6" stroke-linecap="round"/><circle cx="60" cy="46" r="3.4" fill="#ffd15c"/></svg>`;
  const add = () => {
    const put = (cls, html) => { const e = document.createElement("div"); e.className = cls; e.setAttribute("aria-hidden", "true"); e.innerHTML = html; document.body.append(e); };
    put("sky sky-l", sky([[95, 95, 78, "#ffd15c", 0], [215, 200, 52, "#ff79b0", -1.7]]));
    put("sky sky-r", sky([[205, 90, 72, "#7fd8ff", -2.6], [85, 205, 56, "#c9b6ff", -0.9]]));
    put("decor decor-l", toast); put("decor decor-r", clock);
    const top = document.querySelector("header.top");
    if (top) { const b = document.createElement("div"); b.className = "nybanner"; b.textContent = `Happy New Year ${window.NEW_YEAR}!`; top.after(b); }
  };
  document.body ? add() : addEventListener("DOMContentLoaded", add);
})();
