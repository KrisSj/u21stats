// Slår ihop arkivet, matchdetaljerna, matchstatistiken och truppen till data/bundle.json,
// den enda fil sidan läser. Sidan räknar själv ihop statistiken, så att den kan filtreras.
// Matcher före config.season_start tas inte med. Användning: node scripts/bundle.mjs
import { readdir } from "node:fs/promises";
import { readFile } from "node:fs/promises";
import { config, path, readJSON, writeJSON, makeParser } from "./lib.mjs";

const { team_id, season_start = "", max_age = 21 } = config;
const files = new Set(await readdir(path("data/match/")).catch(() => []));
const load = (f) => (files.has(f) ? readJSON(`data/match/${f}`, null) : null);

const matches = [];
for (const m of await readJSON("data/matches.json", [])) {
  if (season_start && String(m.date) < season_start) continue;
  matches.push({ ...m, info: await load(`${m.id}.json`), stats: await load(`${m.id}-stats.json`) });
}
const team = { ...(await readJSON("data/team.json", {})), id: team_id };
// Sålda spelare: datum upptäcks av fetch.mjs, pris (och ev. rättat datum) från config.sales.
const dep = await readJSON("data/departures.json", {});
const sold = { ...(dep.left ?? {}) };
const released = Object.keys(dep.released ?? {}).map(Number); // släppta 18-åringar, visas inte
for (const [id, s] of Object.entries(config.sales ?? {})) sold[id] = { ...sold[id], ...s };

// Sparade taktiker (tactics/*.xml): lagets inställningar och spelarnas positioner på de tre tavlorna.
// Spelar-id används bara för att följa en plats mellan tavlorna; sidan fyller själv i spelare.
const tparser = makeParser(["Pos", "Sub"]);
const tactics = [];
for (const f of (await readdir(path("tactics/")).catch(() => [])).filter((f) => f.endsWith(".xml")).sort((a, b) => a.localeCompare(b, "sv"))) {
  try {
    const root = tparser.parse(await readFile(path(`tactics/${f}`), "utf8"))?.SoccerTactics;
    const t = root?.Team ?? {};
    const players = (root?.Pos ?? []).map((p, k) => ({ gk: p.pos === "goalie", key: String(p.pid ?? k),
      b: [[+p.x, +p.y], [+(p.x1 ?? p.x), +(p.y1 ?? p.y)], [+(p.x2 ?? p.x), +(p.y2 ?? p.y)]] }));
    if (players.length) tactics.push({ name: f.replace(/\.xml$/, ""), team: { tactics: t.tactics, playstyle: t.playstyle, aggression: t.aggression }, players });
  } catch (e) { console.warn(`  tactics/${f}: kunde inte läsas (${e.message})`); }
}

await writeJSON("data/bundle.json", {
  team,
  config: { season_start, max_age },
  generated: new Date().toISOString(),
  squad: await readJSON("data/players.json", []),
  history: await readJSON("data/player_history.json", {}),
  sold,
  released,
  tactics,
  tacticSquads: await readJSON("data/tactic_squads.json", []),
  matches,
}, false);
const n = (c) => matches.filter((m) => m.category === c).length;
console.log(`✔ bundle.json: ${matches.length} matcher (serie ${n("serie")}, världsliga ${n("vl")}, cup ${n("cup")}), ${matches.filter((m) => m.stats).length} med statistik, ${tactics.length} taktiker`);
