// Shared by the host and player pages of the movie quote trivia game.
// The publishable key below is meant to be public; the database only allows
// reads of the game and scoreboard, and every change goes through checked functions.
const TRIVIA = {
  url: "https://itfmjwykuvvamjiqxfgz.supabase.co",
  key: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml0Zm1qd3lrdXZ2YW1qaXF4Zmd6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzMjE1OTksImV4cCI6MjEwOTg5NzU5OX0.oMWNvWkNPAgMHj66UD1Nb3tkF3_SPwxfEM21TtpWvfY",
  dur: 20,
};
const sb = window.supabase.createClient(TRIVIA.url, TRIVIA.key);
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LETTERS = "ABCD";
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

function optsHTML(q, { dis = false, cls = () => "" } = {}) {
  return `<div class="opts">${q.options.map((o, i) =>
    `<button class="opt o${i} ${cls(i)}" data-i="${i}" ${dis ? "disabled" : ""}><b>${LETTERS[i]}</b><span>${esc(o)}</span></button>`).join("")}</div>`;
}
function ranked(players) {
  return [...players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}
function boardHTML(players, limit, meId) {
  const r = ranked(players).slice(0, limit);
  if (!r.length) return `<p class="note">No players yet.</p>`;
  return `<ol class="board">${r.map((p) => `<li class="${p.id === meId ? "me" : ""}"><span class="n">${esc(p.name)}</span><span class="g">${p.last_gain ? "+" + p.last_gain : ""}</span><span class="s">${p.score}</span></li>`).join("")}</ol>`;
}
function podiumHTML(players) {
  const t = ranked(players).slice(0, 3);
  return `<div class="podium">${t.map((p, i) => `<div class="p${i + 1}"><span>${i + 1}</span>${esc(p.name)}<br>${p.score}</div>`).join("")}</div>`;
}

// Keeps the game row and its players fresh: live updates, plus a light poll as a safety net.
function watchGame(gameId, onGame, onPlayers) {
  let stopped = false;
  const loadGame = async () => {
    const { data } = await sb.from("trivia_games").select("*").eq("id", gameId).maybeSingle();
    if (data && !stopped) onGame(data);
  };
  const loadPlayers = async () => {
    const { data } = await sb.from("trivia_players").select("id,name,score,last_gain,answered_round").eq("game_id", gameId);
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
