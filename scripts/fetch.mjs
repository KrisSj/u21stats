// Hämtar laget, spelarna och matchlistorna från ManagerZone och sparar U21-matcherna i ett arkiv.
// MZ:s matchlista räcker bara ett par veckor bakåt, så data/matches.json sparas mellan körningarna
// (nyckel = match-id) och växer för varje körning.
// Användning: node scripts/fetch.mjs [--fixtures]   (--fixtures läser test/fixtures/ i stället för MZ)
import { readFile } from "node:fs/promises";
import { config, path, BASE, get, num, makeParser, readJSON, writeJSON, category, isPlayed } from "./lib.mjs";

const useFixtures = process.argv.includes("--fixtures");
const { sport_id = 1, team_id, username, max_age = 21 } = config;

const sources = {
  manager: [`${BASE}/xml/manager_data.php?sport_id=${sport_id}&username=${encodeURIComponent(username)}`, "manager_data.xml"],
  players: [`${BASE}/xml/team_playerlist.php?sport_id=${sport_id}&team_id=${team_id}`, "team_playerlist.xml"],
  played: [`${BASE}/xml/team_matchlist.php?sport_id=${sport_id}&team_id=${team_id}&match_status=1&limit=500`, "team_matchlist_played.xml"],
  upcoming: [`${BASE}/xml/team_matchlist.php?sport_id=${sport_id}&team_id=${team_id}&match_status=2&limit=500`, "team_matchlist_upcoming.xml"],
};

async function load(key) {
  const [url, fixture] = sources[key];
  if (useFixtures) return readFile(path(`test/fixtures/${fixture}`), "utf8").catch(() => "");
  return get(url);
}

const parser = makeParser(["Player", "Match", "Team"]);

function parseTeam(xml) {
  const doc = parser.parse(xml || "<x/>");
  const user = doc?.ManagerZone_UserData?.UserData ?? {};
  const teams = Array.isArray(user.Team) ? user.Team : user.Team ? [user.Team] : [];
  const t = teams.find((x) => String(x.teamId) === String(team_id)) ?? {};
  return {
    name: t.teamName ?? null,
    short: t.nameShort ?? null,
    seniorSeries: t.seriesName ?? null,
    rank: num(t.rankPos),
    rankPoints: num(t.rankPoints),
  };
}

function parsePlayers(xml) {
  const root = parser.parse(xml)?.ManagerZone_PlayerList?.TeamPlayers ?? {};
  const players = (root.Player ?? []).map((p) => ({
    id: num(p.id),
    name: p.name ?? "?",
    shirt: num(p.shirtNo),
    age: num(p.age),
    birthSeason: num(p.birthSeason),
    height: num(p.height),
    weight: num(p.weight),
    country: p.countryShortname ?? null,
    value: num(p.value),
    salary: num(p.salary),
    injury: p.injuryType || null,
    injuryDays: num(p.injuryDays),
    junior: p.junior === "1",
  }));
  return { teamName: root.teamName ?? null, country: root.countryShortname ?? null, currency: root.teamCurrency ?? null, players };
}

function parseMatches(xml) {
  return (parser.parse(xml)?.ManagerZone_MatchList?.Match ?? []).map((m) => {
    const teams = m.Team ?? [];
    const us = teams.find((t) => String(t.teamId) === String(team_id)) ?? teams[0] ?? {};
    const them = teams.find((t) => t !== us) ?? {};
    // Ospelade matcher har goals="0" i MZ:s XML, så de får inget resultat.
    const played = m.status === "played";
    const gf = played ? num(us.goals) : null, ga = played ? num(them.goals) : null;
    return {
      id: num(m.id),
      date: m.date ?? null,
      type: m.type ?? null,
      typeName: m.typeName || null,
      typeId: num(m.typeId),
      category: category(m.type, m.typeName),
      home: us.field === "home",
      opponent: them.teamName ?? "?",
      opponentId: num(them.teamId),
      opponentCountry: them.countryShortname ?? null,
      played,
      goalsFor: gf,
      goalsAgainst: ga,
      result: gf === null || ga === null ? null : gf > ga ? "V" : gf < ga ? "F" : "O",
    };
  });
}

const now = new Date().toISOString();
const { teamName, country, currency, players } = parsePlayers(await load("players"));
let team = { id: team_id, name: teamName, country, manager: username };
try { team = { ...team, ...Object.fromEntries(Object.entries(parseTeam(await load("manager"))).filter(([, v]) => v)) }; } catch {}

const list = [...parseMatches(await load("upcoming")), ...parseMatches(await load("played"))].filter((m) => m.category);

// Exempeldata ska inte blandas med riktig data.
const prev = await readJSON("data/team.json", {});
const fresh = !useFixtures && prev.source === "fixtures";
const archive = new Map((fresh ? [] : await readJSON("data/matches.json", [])).map((m) => [m.id, m]));
for (const m of list) archive.set(m.id, { ...archive.get(m.id), ...m }); // spelad skriver över kommande
// Kommande matcher som försvunnit ur listan utan att bli spelade (t.ex. struken cupmatch) tas bort.
const listed = new Set(list.map((m) => m.id));
for (const [id, m] of archive) if (!m.played && !listed.has(id) && isPlayed(m.date)) archive.delete(id);
const matches = [...archive.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));

// Spelarhistorik: en punkt per dag och U21-spelare (ålder, värde, lön), för utvecklingen över tid.
const u21 = players.filter((p) => (p.age ?? 99) <= max_age);
const history = fresh ? {} : await readJSON("data/player_history.json", {});
const today = now.slice(0, 10);
for (const p of u21) {
  const h = (history[p.id] ??= []);
  const point = { date: today, age: p.age, value: p.value, salary: p.salary };
  if (h.at(-1)?.date === today) h[h.length - 1] = point; else h.push(point);
}

// Spelare som försvunnit ur hela truppen sedan förra körningen. 19 år och äldre räknas som sålda den dagen;
// 18-åringar kan inte säljas, så de har släppts och tas bort ur spelarstatistiken.
// Priset finns inte i MZ:s XML; det skrivs in för hand under "sales" i config.json.
const dep = fresh ? {} : await readJSON("data/departures.json", {});
const roster = Object.fromEntries(players.map((p) => [p.id, { name: p.name, age: p.age }]));
const left = dep.left ?? {}, released = dep.released ?? {};
if (!useFixtures && dep.roster) {
  for (const [id, p] of Object.entries(dep.roster)) {
    if (id in roster || left[id] || released[id]) continue;
    if ((p.age ?? 99) >= 19) left[id] = { name: p.name, date: today };
    else released[id] = { name: p.name, date: today };
  }
}
for (const id of [...Object.keys(left), ...Object.keys(released)]) if (id in roster) { delete left[id]; delete released[id]; } // tillbaka i truppen
if (!useFixtures) await writeJSON("data/departures.json", { roster, left, released });

await writeJSON("data/team.json", { ...team, currency, updated: now, source: useFixtures ? "fixtures" : "managerzone" });

// Trupperna som taktiksidan fyller i spelare ur (config.tactic_teams). Bara id, namn, tröjnummer och skada behövs.
// Det egna laget är redan hämtat; övriga lag hämtas här. Misslyckas en hämtning behålls förra körningens trupp.
if (!useFixtures) {
  const prevSquads = await readJSON("data/tactic_squads.json", []);
  const squads = [];
  for (const { id, name } of config.tactic_teams ?? [{ id: team_id }]) {
    try {
      const pl = String(id) === String(team_id) ? { teamName, players } : parsePlayers(await get(`${BASE}/xml/team_playerlist.php?sport_id=${sport_id}&team_id=${id}`));
      if (!pl.players.length) throw new Error("tom trupp");
      squads.push({ id, name: name ?? pl.teamName, players: pl.players.map(({ id, name, shirt, injury }) => ({ id, name, shirt, injury })) });
    } catch (e) {
      const old = prevSquads.find((s) => String(s.id) === String(id));
      console.warn(`  trupp ${id}: kunde inte hämtas (${e.message})${old ? ", behåller förra" : ""}`);
      if (old) squads.push(old);
    }
  }
  await writeJSON("data/tactic_squads.json", squads);
}
await writeJSON("data/players.json", u21);
await writeJSON("data/player_history.json", history, false);
await writeJSON("data/matches.json", matches);

const n = (c) => matches.filter((m) => m.category === c).length;
console.log(`✔ ${team.name}: ${u21.length} U21-spelare, ${matches.length} U21-matcher i arkivet (serie ${n("serie")}, världsliga ${n("vl")}, cup ${n("cup")})`);
