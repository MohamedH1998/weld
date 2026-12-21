// WELD_SEED=0 node scripts/shot.mjs out/jump test/jump-diagrams.mjs
// JUMP_BENCH=1 also measures the same palette interactions against an older build.
import assert from "node:assert/strict";

export default async function ({ page, shot }) {
  const button = name => page.getByRole("button", { name, exact: true }).first();
  const field = page.getByRole("textbox", { name: "Jump to" });
  const rows = page.locator(".palette-row");
  const wait = ms => page.waitForTimeout(ms);
  const open = async () => {
    await button("Jump to").click();
    await field.waitFor();
    await wait(300);
  };
  await button("More shapes").click();
  await page.getByRole("tab", { name: "Diagrams" }).click();
  await button("Three calls, end to end or stacked").click();
  await page.mouse.click(705, 535);
  await wait(500);
  await page.mouse.click(90, 100);
  await open();
  const empty = await rows.allTextContents();
  await field.fill("Profile");
  await wait(350);
  await shot("search");
  console.log("Profile results:", await rows.count());

  if (process.env.JUMP_BENCH) {
    await field.press("Escape");
    await wait(350);
    // All generated groups are offscreen. Only one label contains 'profile'.
    await page.evaluate(() => {
      const s = window.__editor.store;
      const shapes = {}, order = [], scenes = {};
      for (let i = 0; i < 500; i++) {
        const group = "g" + i, marks = [];
        for (let j = 0; j < 40; j++) {
          const id = group + "-" + j;
          shapes[id] = { id, group, kind: "rect", x: 5000 + j * 160, y: 5000 + i * 80, w: 140, h: 60,
            text: i === 499 && j === 39 ? "Profile" : "Item " + i + " / " + j, tone: "ink", fill: "none" };
          order.push(id);
          marks.push(shapes[id]);
        }
        scenes[group] = { at: 0, moments: [{ id: group + "-start", shapes: marks, over: 500, hold: 500 }] };
      }
      s.setDoc({ shapes, order, scenes });
      s.emit();
    });
    await wait(600);
    const opens = [];
    for (let i = 0; i < 23; i++) {
      const ms = await page.evaluate(async () => {
        const start = performance.now();
        document.querySelector('button[aria-label="Jump to"]').click();
        await Promise.resolve();
        document.querySelector(".palette input").getBoundingClientRect();
        return performance.now() - start;
      });
      if (i >= 3) opens.push(ms);
      if (i < 22) {
        await field.press("Escape");
        await page.locator(".palette").waitFor({ state: "detached" });
      }
    }
    opens.sort((a,b) => a - b);
    console.log(JSON.stringify({ opens: opens.length, p50: opens[9], p95: opens[18] }));
    await wait(350);
    const results = await page.evaluate(async () => {
      const input = document.querySelector(".palette input");
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      const samples = [], hits = [];
      for (let run = 0; run < 35; run++) {
        for (const q of ["p", "pr", "pro", "prof", "profi", "profil", "profile"]) {
          await new Promise(requestAnimationFrame);
          const start = performance.now();
          set.call(input, q);
          input.dispatchEvent(new Event("input", { bubbles: true }));
          await Promise.resolve(); // React flushes discrete input before layout.
          document.querySelector(".palette").getBoundingClientRect();
          if (run >= 5) samples.push(performance.now() - start);
          if (q === "profile") hits.push(document.querySelectorAll(".palette-row").length);
        }
      }
      samples.sort((a, b) => a - b);
      return { samples: samples.length, p50: samples[Math.ceil(samples.length * .5) - 1],
        p95: samples[Math.ceil(samples.length * .95) - 1], results: [...new Set(hits)] };
    });
    console.log(JSON.stringify(results));
    return;
  }

  assert.equal(await rows.count(), 1);
  assert.match(await rows.innerText(), /Profile.*diagram/s);
  await field.fill("  200 MS  ");
  assert.equal(await rows.count(), 1, "two matching marks in one diagram");
  await field.fill("");
  assert.deepEqual(await rows.allTextContents(), empty);
  await field.fill("profile");
  await field.press("Escape");
  await wait(350);

  const offscreen = () => page.evaluate(() => {
    const s = window.__editor.store;
    s.cam = { x: 5000, y: 5000, z: 1 };
    s.emit();
    return JSON.stringify(s.doc);
  });
  const checkFit = async before => {
    await wait(700);
    const result = await page.evaluate(() => {
      const s = window.__editor.store, { x, y, z } = s.cam;
      const marks = Object.values(s.doc.shapes).filter(sh => sh.group && !sh.away && sh.kind !== "arrow");
      return { doc: JSON.stringify(s.doc), fits: marks.length > 1 && marks.every(sh =>
        sh.x >= x && sh.y >= y && (sh.x + sh.w - x) * z <= innerWidth && (sh.y + sh.h - y) * z <= innerHeight) };
    });
    assert.ok(result.fits, "whole diagram on screen");
    assert.equal(result.doc, before, "jump leaves board content untouched");
  };
  const before = await offscreen();
  await open();
  await field.fill("pROFile");
  await field.press("Enter");
  await checkFit(before);
  await shot("landed");

  const again = await offscreen();
  await open();
  await field.fill("Orders");
  await rows.click({ timeout: 2000 });
  await checkFit(again);

  await open();
  await field.fill("Profile");
  await page.evaluate(() => {
    const s = window.__editor.store;
    const find = word => Object.values(s.doc.shapes).find(sh => sh.text.includes(word));
    s.run(() => s.put({ ...find("Profile"), text: "Account" }, { ...find("Reviews"), away: true }));
  });
  await wait(120);
  assert.equal(await rows.count(), 0, "old label dropped");
  await field.fill("Reviews");
  assert.equal(await rows.count(), 0, "hidden label excluded");
  await field.fill("Account");
  assert.equal(await rows.count(), 1, "edit searchable while open");
  await page.evaluate(() => {
    const s = window.__editor.store;
    s.run(() => s.remove([...s.doc.order]));
  });
  await wait(120);
  assert.equal(await rows.count(), 0, "deleted diagram dropped");
  console.log("ok  Jump finds current labels and fits the whole diagram");
}
