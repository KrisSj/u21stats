// Hämtar matchviewerns statistikfil (getMatchFiles.php?type=stats) för varje spelad U21-match
// och sparar originalet i data/match/<id>-stats.xml och en kompakt version i data/match/<id>-stats.json.
// MZ skapar filen först när någon öppnat matchen i 2D-visningen och rensar den efter några dagar, så bara
// matcher med avspark de senaste stats_lookback_hours timmarna (config.json, 48) hämtas. Äldre matcher utan
// sparad fil försöks inte igen.
// Med --force byggs den kompakta versionen om från sparade original.
// Obs: filen svarar ibland tomt, och från vissa nätverk alltid tomt. I GitHub Actions fungerar den.
// Användning: node scripts/stats.mjs [--force]
//             node scripts/stats.mjs --file <xml>   (tolka en lokal fil, för test)
import { readFile, writeFile, access } from "node:fs/promises";
import { config, path, BASE, get, sleep, force, readJSON, writeJSON, makeParser, kickoff } from "./lib.mjs";

const parser = makeParser(["Team", "Player", "Goal", "Substitution", "Tactic", "Save", "Miss"]);
const n = (v) => Number(String(v ?? 0).replace(",", ".")) || 0;
const secs = (t) => { const [m, s] = String(t).split(":"); return Number(m) * 60 + Number(s); };

// Gör om MZ:s XML till lagstatistik, spelarstatistik och händelser med matchminut.
export function compactStats(xml) {
  const root = parser.parse(xml)?.SoccerStatistics;
  if (!root?.Team) return null;
  const minute = (clock) => Math.floor(secs(clock) / 60) + 1;
  const out = { teams: {}, players: {}, events: [], best: {} };
  const pairs = []; // (speltid, matchklocka) för att räkna om taktikbyten till matchminut
  const assists = {};
  for (const t of root.Team) {
    const s = t.Statistics ?? {};
    out.teams[t.id] = {
      possession: n(s.possession), shotsOnGoal: n(s.shotsOnGoal), shotsWide: n(s.shotsWide),
      saves: n(s.saves), goodPasses: n(s.goodPasses), interceptedPasses: n(s.interceptedPasses),
      tacklesWon: n(s.tacklesWon), freekicks: n(s.freekicks), corners: n(s.corners),
      distance: Math.round(n(s.distancesCovered)),
    };
    out.best[t.id] = t.MetaData?.highlight_player_id ?? null;
  }
  const allPlayers = [...(root.Player ?? []), ...root.Team.flatMap((t) => t.Player ?? [])];
  // Roll ur startformationen: origin = "x,y" på en plan 0–1000 lång. Målvakten står vid sitt eget mål,
  // så djupet räknas från det. Spelare utan origin började på bänken.
  const gkY = {};
  for (const p of allPlayers) if (p.goalkeeper === "1" && p.origin) gkY[p.teamId] = n(String(p.origin).split(",")[1]);
  const role = (p) => {
    if (!p.origin) return "sub";
    if (p.goalkeeper === "1") return "gk";
    const y = n(String(p.origin).split(",")[1]), depth = (gkY[p.teamId] ?? 0) > 500 ? 1000 - y : y;
    return depth < 340 ? "def" : depth < 600 ? "mid" : "fwd";
  };
  for (const p of allPlayers) {
    const s = p.Statistics ?? {};
    out.players[p.id] = {
      team: p.teamId, gk: p.goalkeeper === "1" ? 1 : 0, goals: n(s.goals),
      passes: n(s.goodPasses), lost: n(s.interceptedPasses), saves: n(s.saves), assists: 0,
      shots: n(s.shotsOnGoal) + n(s.shotsWide), onTarget: n(s.shotsOnGoal), role: role(p),
    };
    for (const g of p.Goal ?? []) {
      out.events.push({ min: minute(g.clock), type: "goal", team: g.team, pid: p.id, assist: g.assister ?? null });
      if (g.assister) assists[g.assister] = (assists[g.assister] ?? 0) + 1;
      pairs.push([secs(g.time), secs(g.clock)]);
    }
    for (const e of [...(p.Save ?? []), ...(p.Miss ?? [])]) if (e.time && e.clock) pairs.push([secs(e.time), secs(e.clock)]);
  }
  for (const [pid, c] of Object.entries(assists)) if (out.players[pid]) out.players[pid].assists = c;
  for (const s of root.Events?.Substitution ?? root.Substitution ?? []) {
    out.events.push({ min: n(s.minute), type: "sub", team: s.teamId, pid: s.playerId, out: s.substitutedId });
    if (s.time && s.clock) pairs.push([secs(s.time), secs(s.clock)]);
  }
  for (const t of root.Events?.Tactic ?? root.Tactic ?? []) {
    const ts = secs(t.time);
    const near = [...pairs].sort((a, b) => Math.abs(a[0] - ts) - Math.abs(b[0] - ts))[0] ?? [ts, ts];
    out.events.push({ min: Math.max(1, Math.floor((ts - (near[0] - near[1])) / 60) + 1), type: "tactic", team: t.teamId, setting: t.new_setting });
  }
  out.events.sort((a, b) => a.min - b.min || (a.type === "goal" ? -1 : 1));
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const fi = process.argv.indexOf("--file");
  if (fi > 0) {
    console.log(JSON.stringify(compactStats(await readFile(process.argv[fi + 1], "utf8")), null, 2));
    process.exit(0);
  }
  const exists = (f) => access(path(f)).then(() => true, () => false);
  const since = Date.now() - (config.stats_lookback_hours ?? 48) * 3600e3;
  let saved = 0, missing = 0, old = 0;
  for (const m of await readJSON("data/matches.json", [])) {
    if (!m.played) continue;
    const file = `data/match/${m.id}-stats.json`;
    if (!force && (await exists(file))) continue;
    const raw = `data/match/${m.id}-stats.xml`;
    let xml = (await exists(raw)) ? await readFile(path(raw), "utf8") : null, fetched = false;
    if (!xml && kickoff(m.date) < since) { old++; continue; }
    if (!xml) { try { xml = await get(`${BASE}/matchviewer/getMatchFiles.php?type=stats&mid=${m.id}&sport=soccer`); fetched = true; } catch {} }
    const stats = xml ? compactStats(xml) : null;
    if (!stats) { missing++; continue; }
    if (fetched) await writeFile(path(raw), xml);
    await writeJSON(file, stats, false);
    saved++;
    console.log(`  ${m.id} ${m.date} ${m.opponent}: statistik sparad${fetched ? "" : " (från sparat original)"}`);
    if (fetched) await sleep(1500);
  }
  console.log(`✔ Matchstatistik: ${saved} nya${missing ? `, ${missing} gav inget svar (försöker igen nästa körning)` : ""}${old ? `, ${old} äldre utan statistik hoppades över` : ""}`);
}
