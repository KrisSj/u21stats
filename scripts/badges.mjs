// Hämtar lagemblem från ManagerZone för vårt lag och varje motståndare i arkivet,
// beskär bort den genomskinliga kanten och sparar dem i data/badges/<lag-id>.png.
// Ett emblem som redan finns hämtas inte igen. Användning: node scripts/badges.mjs [--force]
import { access, mkdir, writeFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { config, path, readJSON, sleep, force } from "./lib.mjs";

const exists = (f) => access(path(f)).then(() => true, () => false);

// Minsta rektangel som innehåller alla pixlar som inte är (nästan) genomskinliga.
export function trim(png, threshold = 8) {
  const { width: w, height: h, data } = png;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] <= threshold) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return png;
  const out = new PNG({ width: x1 - x0 + 1, height: y1 - y0 + 1 });
  PNG.bitblt(png, out, x0, y0, out.width, out.height, 0, 0);
  return out;
}

async function download(id) {
  const res = await fetch(`https://www.managerzone.com/dynimg/badge.php?team_id=${id}&sport=soccer`, { headers: { "User-Agent": "u21stats" } });
  const buf = Buffer.from(await res.arrayBuffer());
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("png") || !buf.length) throw new Error(`HTTP ${res.status}`);
  return PNG.sync.write(trim(PNG.sync.read(buf)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await mkdir(path("data/badges/"), { recursive: true });
  const ids = new Set([config.team_id, ...(await readJSON("data/matches.json", [])).map((m) => m.opponentId)].filter(Boolean));
  let saved = 0, failed = 0;
  for (const id of ids) {
    const file = `data/badges/${id}.png`;
    if (!force && (await exists(file))) continue;
    try {
      await writeFile(path(file), await download(id));
      saved++;
    } catch (e) {
      failed++;
      console.log(`  ${id}: inget emblem (${e.message})`);
    }
    await sleep(500);
  }
  console.log(`✔ Emblem: ${saved} nya${failed ? `, ${failed} misslyckades` : ""}, ${ids.size} lag totalt`);
}
