// Hämtar match_info.php (laguppställningar, mål, kort, publik) för varje spelad U21-match
// i data/matches.json som saknar detaljer, och sparar den i data/match/<id>.json.
// Spelade matcher hämtas en gång. Användning: node scripts/details.mjs [--force]
import { access } from "node:fs/promises";
import { config, path, BASE, get, sleep, force, readJSON, writeJSON, parseMatchInfo } from "./lib.mjs";

const { sport_id = 1 } = config;
const exists = (f) => access(path(f)).then(() => true, () => false);

let saved = 0, failed = 0;
for (const m of await readJSON("data/matches.json", [])) {
  if (!m.played) continue;
  const file = `data/match/${m.id}.json`;
  if (!force && (await exists(file))) continue;
  try {
    const info = parseMatchInfo(await get(`${BASE}/xml/match_info.php?sport_id=${sport_id}&match_id=${m.id}`));
    if (!info?.teams?.length) throw new Error("inget Match-element");
    await writeJSON(file, info);
    saved++;
    console.log(`  ${m.id} ${m.date} ${m.opponent}: sparad`);
  } catch (e) {
    failed++;
    console.log(`  ${m.id}: ${e.message}`);
  }
  await sleep(400);
}
console.log(`✔ Matchdetaljer: ${saved} nya${failed ? `, ${failed} misslyckades (försöker igen nästa körning)` : ""}`);
