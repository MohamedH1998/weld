// WELD_SEED=0 node scripts/shot.mjs out/image-sequence test/image-sequence.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export default async ({ page, out, shot }) => {
  const dir = path.join(out, "data", "assets");
  mkdirSync(dir, { recursive: true });
  const hashes = Array.from({ length: 60 }, (_, i) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="240"><circle cx="${35 + i * 7}" cy="120" r="28"/></svg>`;
    const hash = createHash("sha1").update(svg).digest("hex");
    writeFileSync(path.join(dir, hash + ".svg"), svg);
    return hash;
  });
  await page.evaluate(hashes => {
    const e = window.__editor, s = e.store;
    const moments = hashes.map((hash, i) => ({
      id: "m" + i, over: 2, hold: 48, ease: "even",
      shapes: [{ id: "disc", group: "film", kind: "image", x: 211, y: 153, w: 480, h: 240, tone: "ink", fill: "none", text: "",
        img: { hash, ext: "svg", w: 480, h: 240, name: i + ".svg" } }],
    }));
    const ctx = CanvasRenderingContext2D.prototype, fill = ctx.fillRect, draw = ctx.drawImage;
    const stats = window.sequenceStats = { blanks: 0, images: new Set() };
    ctx.fillRect = function (...args) {
      if (e.playing && args[0] === 211 && args[1] === 153) stats.blanks++;
      return fill.apply(this, args);
    };
    ctx.drawImage = function (...args) {
      if (args[1] === 211 && args[2] === 153) stats.images.add(args[0].src);
      return draw.apply(this, args);
    };
    s.setCamera({ x: 0, y: 0, z: 1 });
    s.setDoc({ shapes: { disc: moments[0].shapes[0] }, order: ["disc"], scenes: { film: { moments, at: 0 } } });
    s.select(["disc"]);
    s.emit();
  }, hashes);
  await page.waitForFunction(() => window.sequenceStats.images.size > 0);
  const slider = page.getByRole("slider", { name: "Frame" });
  const button = name => page.getByRole("button", { name, exact: true }).first();
  await button("Play").click();
  await page.waitForFunction(() => window.sequenceStats.images.size > 5);
  await shot("playing");
  await page.waitForFunction(() => window.__editor.playedMs > 2850);
  await page.waitForFunction(() => window.__editor.playedMs < 900);
  await button("Pause").click();
  for (const i of [59, 3, 47, 0]) {
    await slider.fill(String(i));
    assert.equal(await page.evaluate(() => window.__editor.playingAt), i);
  }
  await slider.press("ArrowRight");
  assert.equal(await slider.inputValue(), "1");
  await button("Stop").click();
  const result = await page.evaluate(() => ({
    blanks: window.sequenceStats.blanks, images: window.sequenceStats.images.size,
    saved: window.__editor.scene("film").at,
  }));
  assert.equal(result.blanks, 0);
  assert.ok(result.images > 20);
  assert.equal(result.saved, 0);
  console.log("ok  image playback, loop, scrub and stop", result);
};
