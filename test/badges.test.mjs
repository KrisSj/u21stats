import test from "node:test";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { trim } from "../scripts/badges.mjs";

test("trim tar bort genomskinlig kant runt emblemet", () => {
  const png = new PNG({ width: 10, height: 8 });
  png.data.fill(0);
  for (let y = 2; y <= 5; y++) for (let x = 3; x <= 7; x++) png.data[(y * 10 + x) * 4 + 3] = 255;
  const out = trim(png);
  assert.equal(out.width, 5);
  assert.equal(out.height, 4);
  assert.equal(out.data[3], 255);
});

test("trim lämnar en helt genomskinlig bild orörd", () => {
  const png = new PNG({ width: 4, height: 4 });
  png.data.fill(0);
  assert.equal(trim(png).width, 4);
});
