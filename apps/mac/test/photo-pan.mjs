// WELD_SEED=0 node scripts/shot.mjs out/photo-pan test/photo-pan.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

export default async ({ page, out, shot }) => {
  const dir = path.join(out, "data", "assets");
  mkdirSync(dir, { recursive: true });
  const images = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext("2d");
    ctx.font = "300px sans-serif";
    return Array.from({ length: 180 }, (_, i) => {
      ctx.fillStyle = "hsl(" + i * 2 + " 60% 50%)";
      ctx.fillRect(0, 0, 1024, 1024);
      ctx.fillStyle = "white";
      ctx.fillText(String(i), 100, 600);
      return canvas.toDataURL("image/jpeg").split(",")[1];
    });
  });
  const hashes = images.map(data => {
    const jpg = Buffer.from(data, "base64");
    const hash = createHash("sha1").update(jpg).digest("hex");
    writeFileSync(path.join(dir, hash + ".jpg"), jpg);
    return hash;
  });
  const stats = await page.evaluate(async hashes => {
    const s = window.__editor.store;
    let decodes = 0, pixels = 0, largest = 0;
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = async (...args) => {
      const bitmap = await decode(...args);
      decodes++;
      largest = Math.max(largest, bitmap.width);
      pixels += bitmap.width * bitmap.height;
      return bitmap;
    };
    const shapes = Object.fromEntries(hashes.map((hash, i) => [hash, {
      id: hash, kind: "image", x: (i % 18) * 520, y: Math.floor(i / 18) * 520, w: 500, h: 500,
      tone: "ink", fill: "none", text: "", img: { hash, ext: "jpg", w: 1024, h: 1024, name: "test.jpg" },
    }]));
    const camera = x => s.setCamera({ x, y: 20, z: 0.08 });
    camera(20);
    s.setDoc({ shapes, order: hashes });
    s.emit();
    const frame = () => new Promise(requestAnimationFrame);
    const start = await frame();
    let t = start;
    // Allow slower CI hosts to finish the initial load before testing cache reuse.
    while (t - start < 2000 || (decodes < hashes.length && t - start < 15000)) t = await frame();
    const initial = decodes, intervals = [];
    const pan = t;
    while (t - pan < 3000) {
      camera(40 + Math.sin((t - pan) / 300) * 20);
      const next = await frame();
      intervals.push(next - t);
      t = next;
    }
    intervals.sort((a, b) => a - b);
    const result = { initial, panDecodes: decodes - initial, decodedMiB: pixels * 4 / (1 << 20),
      frames: intervals.length, p95ms: +intervals[Math.floor(intervals.length * .95)].toFixed(1), largest };
    s.setCamera({ x: 0, y: 0, z: 3 });
    while (largest < 1024 && (await frame()) - t < 3000) {}
    return { ...result, zoomWidth: largest };
  }, hashes);
  console.log(JSON.stringify(stats));
  await shot("detail");
  await page.evaluate(() => window.__editor.store.setCamera({ x: 20, y: 20, z: 0.08 }));
  await page.waitForTimeout(250);
  await shot("overview");
  assert.equal(stats.zoomWidth, 1024);
  assert.equal(stats.initial, hashes.length);
  assert.equal(stats.panDecodes, 0);
  assert.ok(stats.largest <= 256);
};
