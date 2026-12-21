import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseMatchInfo, category } from "../scripts/lib.mjs";

test("match_info tolkas till lag, spelare, mål och kort", async () => {
  const m = parseMatchInfo(await readFile(new URL("fixtures/match_info_1636825353.xml", import.meta.url), "utf8"));
  assert.equal(m.id, 1636825353);
  assert.equal(m.spectators, 161);
  assert.equal(m.teams.length, 2);
  const us = m.teams.find((t) => t.id === 46272);
  assert.equal(us.goals, 2);
  assert.equal(us.players.length, 15);
  assert.equal(us.players.reduce((s, p) => s + p.goals, 0), 2);
  assert.equal(us.players.find((p) => p.name === "Verner Hjälm").red, 1);
});

test("matchtyper sorteras i serie, cup eller bort", () => {
  assert.equal(category("u21_league", "div2.9"), "serie");
  assert.equal(category("cup_playoff", "MZ 25 Years - U21 Edition"), "cup");
  assert.equal(category("private_cup_group", "U21 Season Break Cup"), "cup");
  assert.equal(category("u21_world_league", "div4.81"), null);
  assert.equal(category("cup_group", "U23 Generations Cup"), null);
  assert.equal(category("league", "Allsvenskan"), null);
});
