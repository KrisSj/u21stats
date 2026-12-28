// Gemensamma hjälpare för hämtningsskripten.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { XMLParser } from "fast-xml-parser";

const ROOT = new URL("..", import.meta.url);
export const path = (p) => new URL(p, ROOT);
export const config = JSON.parse(await readFile(path("config.json"), "utf8"));
export const BASE = "https://www.managerzone.com";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const force = process.argv.includes("--force");

export const num = (v) => (v === undefined || v === null || v === "" || isNaN(Number(v)) ? null : Number(v));

export function makeParser(arrays) {
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "",
    parseAttributeValue: false,
    isArray: (name) => arrays.includes(name),
  });
}

// Hämtar en URL som text. Försöker igen vid nätverksfel, felstatus eller tomt svar.
export async function get(url, { tries = 3, wait = 2000 } = {}) {
  let last = "";
  for (let i = 1; i <= tries; i++) {
    if (i > 1) await sleep(wait * i);
    try {
      const res = await fetch(url, { headers: { "User-Agent": "u21stats" } });
      const body = await res.text();
      if (res.ok && body.trim()) return body;
      last = `HTTP ${res.status}, ${body.length} tecken`;
    } catch (e) {
      last = e.message;
    }
  }
  throw new Error(`${url}: ${last}`);
}

export async function readJSON(file, fallback) {
  try { return JSON.parse(await readFile(path(file), "utf8")); } catch { return fallback; }
}

export async function writeJSON(file, data, pretty = true) {
  await mkdir(new URL(".", path(file)), { recursive: true });
  await writeFile(path(file), (pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data)) + "\n");
}

// Vilken sorts U21-match är det? "serie", "vl" (U21 World League), "cup" eller null (inte med på sidan).
// Cup = alla sorters cuper (officiella, pris- och kompiscuper) med "U21" i namnet.
export function category(type, typeName) {
  const { series_types = ["u21_league"], world_types = ["u21_world_league"], cup_pattern = "\\bU21\\b", cup_exclude_types = [] } = config;
  if (series_types.includes(type)) return "serie";
  if (world_types.includes(type)) return "vl";
  if (cup_exclude_types.includes(type)) return null;
  if (typeName && new RegExp(cup_pattern, "i").test(typeName)) return "cup";
  return null;
}

// MZ:s tider är svensk tid. En match räknas som spelad tre timmar efter avspark.
export const kickoff = (date) => Date.parse(String(date).replace(" ", "T").slice(0, 16) + ":00+01:00");
export const isPlayed = (date) => kickoff(date) < Date.now() - 3 * 3600e3;

// Tolkar match_info.php: lag, mål, kort och laguppställningar.
const infoParser = makeParser(["Team", "Player"]);
export function parseMatchInfo(xml) {
  const m = infoParser.parse(xml)?.ManagerZone?.Match;
  if (!m) return null;
  const teams = (m.Team ?? []).map((t) => ({
    id: num(t.id),
    name: t.name ?? "?",
    short: t.shortname ?? null,
    country: t.country ?? null,
    field: t.field ?? null,
    goals: num(t.goals),
    players: (t.Player ?? []).map((p) => ({
      id: num(p.id),
      name: p.name ?? "?",
      shirt: num(p.shirtno),
      goals: num(p.Goals?.pro) ?? 0,
      own: num(p.Goals?.own) ?? 0,
      yellow: num(p.Cards?.yellow) ?? 0,
      red: num(p.Cards?.red) ?? 0,
    })),
  }));
  return { id: num(m.id), date: m.date ?? null, spectators: num(m.spectators), teams };
}
