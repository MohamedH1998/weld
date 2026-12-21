// WELD_SEED=0 node scripts/shot.mjs out/focus test/diagram-focus.mjs
// FOCUS_BEFORE=1 runs the board-only comparison on the previous build.
import assert from "node:assert/strict";

export default async ({ page, shot }) => {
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
  const old = !!process.env.FOCUS_BEFORE;
  if (old) await shot("board");
  else {
    await button("Focus diagram").click({timeout: 3000});
    await page.locator("dialog[open]").waitFor();
    await page.mouse.move(30, 80);
    await wait(400);
    await shot("focus");
  }
  if (old) await button("Play").click();
  else await page.keyboard.press("Space");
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
  if (old) return;
  const dialog = page.locator("dialog[open]");
  const current = () => dialog.locator('[aria-current="step"]').getAttribute("aria-label");
  const key = name => page.keyboard.press(name);
  assert.equal(await dialog.getByRole("button", { name: "Pause" }).count(), 1);
  await key("Space");
  await key("Home");
  await key("ArrowRight");
  assert.equal(await current(), "Moment 2");
  await key("ArrowLeft");
  assert.equal(await current(), "Moment 1");
  await dialog.getByRole("button", { name: "Moment 4" }).click();
  assert.equal(await current(), "Moment 4");
  await page.mouse.move(20, 300);
  await wait(250);
  await shot("last");
  await key("Space");
  assert.equal(await current(), "Moment 1");
  await key("Escape");
  await dialog.waitFor({state: "detached"});
  assert.equal(await state(), before);
  await button("Focus diagram").click();
  await key("End");
  assert.equal(await current(), "Moment 4");
  await button("Back to board").click();
  assert.equal(await state(), before);
  assert.deepEqual(errors, []);
  console.log("ok  focus, step, replay and return without changing the board");
}
