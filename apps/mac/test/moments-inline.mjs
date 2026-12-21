// WELD_SEED=0 node scripts/shot.mjs out/moments-inline test/moments-inline.mjs
import assert from "node:assert/strict";

export default async ({ app, page, shot }) => {
  const button = name => page.getByRole("button", { name, exact: true }).first();
  const wait = ms => page.waitForTimeout(ms);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await button("More shapes").click();
  await page.getByRole("tab", { name: "Diagrams" }).click();
  await button("Three calls, end to end or stacked").click();
  await page.mouse.click(690, 400);
  await page.mouse.move(30, 80);
  await wait(500);
  await page.evaluate(() => {
    const e = window.__editor;
    e.fit(e.store.sel);
  });
  await wait(700);
  const state = () => page.evaluate(() => {
    const s = window.__editor.store;
    return JSON.stringify([s.doc, s.cam, [...s.sel], s.canUndo]);
  });
  const before = await state();
  const tab = n => page.getByRole("tab", {name: "Moment " + n, exact: true});
  const preview = page.locator("canvas.fixed");
  const active = n => page.waitForFunction(n => {
    const e = window.__editor;
    return !e.playing && e.scene(e.sceneGroup)?.at === n - 1;
  }, n, { timeout: 2500 });
  const bar = page.getByRole("tablist", { name: "Moments" });
  const checkRoom = async () => {
    const box = await bar.boundingBox();
    const dock = await page.locator(".ask-col").boundingBox();
    assert.ok(box && dock && box.y + box.height + 6 < dock.y, "moment controls clear the composer");
  };
  await checkRoom();
  await shot("inline");
  await tab(4).hover();
  await preview.waitFor({state: "visible", timeout: 2500});
  await wait(200);
  await shot("hover");
  assert.equal(await state(), before, "hover changes no board state");
  await tab(4).click();
  await active(4);
  await preview.waitFor({state:"hidden",timeout:2000});
  await tab(1).click();
  await active(1);
  await button("Play").click();
  await wait(250);
  const times = await page.evaluate(async () => {
    const samples = [];
    let prev = await new Promise(requestAnimationFrame);
    for (let i = 0; i < 180; i++) {
      const next = await new Promise(requestAnimationFrame);
      samples.push(next - prev);
      prev = next;
    }
    samples.sort((a,b) => a-b);
    return { median: samples[89], p95: samples[170], over25ms: samples.filter(t => t > 25).length };
  });
  console.log("Frame intervals", JSON.stringify(times));
  await page.evaluate(async () => {
    const e = window.__editor;
    const view = e.viewDoc;
    let paints = 0;
    e.viewDoc = function (theme) { paints++; return view.call(this, theme); };
    const frames = async n => { while (n--) await new Promise(requestAnimationFrame); };
    try {
      e.pause();
      await frames(3);
      paints = 0;
      await frames(8);
      if (paints) throw new Error("paused scene kept painting");
      e.invalidate();
      await frames(2);
      if (!paints) throw new Error("paused scene ignored invalidation");
      e.resume();
    } finally {
      e.viewDoc = view;
    }
  });
  await tab(1).click();
  await active(1);
  const centre = async n => {
    const b = await tab(n).boundingBox();
    return [b.x + b.width/2, b.y + b.height/2];
  };
  await page.mouse.move(...await centre(1));
  await page.mouse.down();
  const [x,y] = await centre(4);
  await page.mouse.move(x-6, y, {steps: 12});
  await page.mouse.up();
  await active(4);
  await page.mouse.move(30, 80);
  await wait(400);
  await checkRoom();
  await shot("released");
  const stay = page.getByRole("spinbutton", {name:"Stay"});
  await stay.click();
  const field = page.getByRole("textbox", {name:"Stay"});
  await field.fill("3.1");
  await field.press("Enter");
  assert.equal(await stay.getAttribute("aria-valuenow"), "3100", "can edit immediately after a drag");
  await page.emulateMedia({colorScheme:"dark", reducedMotion:"reduce"});
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(940, 660));
  await wait(400);
  await page.evaluate(() => {
    const e = window.__editor;
    e.fit(e.store.sel);
  });
  await wait(400);
  await checkRoom();
  const camera = () => page.evaluate(() => window.__editor.store.cam);
  const fit = await camera();
  await tab(1).click();
  await active(1);
  await wait(300);
  assert.deepEqual(await camera(), fit, "fit on the last moment leaves room for the first");
  await tab(3).hover();
  await preview.waitFor({state:"visible", timeout: 2000});
  const picture = await preview.boundingBox(), controls = await bar.boundingBox();
  assert.ok(picture.y > controls.y + controls.height, "compact preview stays clear of the caption");
  await shot("compact");
  assert.deepEqual(errors, []);
  console.log("ok  hover, playback and scrub release on the board");
}
