// WELD_SEED=1 node scripts/shot.mjs out/controller test/controller.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (name, ok, extra) => console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && extra !== undefined ? ` -> ${JSON.stringify(extra).slice(0, 400)}` : ""}`);

export default async ({ app, page, out, shot }) => {
  const E = (fn, ...a) => page.evaluate(fn, ...a);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await wait(2000);
  const T = await E(() => Object.values(window.__editor.store.doc.shapes).find((s) => s.kind === "thread")?.id);
  const dir = path.join(out, "data", "scratch", "controller");
  mkdirSync(dir, { recursive: true });
  await E(([T, dir]) => window.weld.thread.set(T, { mode: "full", cwd: dir }), [T, dir]);
  const door = await app.evaluate(({}, T) => ({ url: globalThis.__door.url, key: globalThis.__door.keyFor(T), bin: globalThis.__door.bin }), T);
  const weld = (args, input) => {
    try { return execFileSync(path.join(door.bin, "weld"), args, { cwd: dir, encoding: "utf8", input, env: { ...process.env, WELD_URL: door.url, WELD_TOKEN: door.key, WELD_FROM: T } }); }
    catch (e) { return `(failed) ${e.stdout ?? ""}${e.stderr ?? ""}`; }
  };

  const sample = file => readFileSync(path.resolve("../../docs/controller", file), "utf8");
  const groups = [];
  for (const name of ["playback", "ideas"]) {
    const spec = sample(name + ".json");
    const result = weld(["draw", "-"], spec);
    const id = /= #(\w+)/.exec(result)?.[1];
    check(name + " drawn", !!id, result);
    if (!id) continue;
    const parts = await E(g => {
      const e = window.__editor, d = e.store.doc;
      const ids = d.order.filter(i => d.shapes[i].group === g);
      // Give the still example its own space so the other drawing stays outside its screenshot.
      if (!d.scenes?.[g]) {
        const nodes = ids.map(i => d.shapes[i]).filter(s => s.kind !== "arrow");
        e.store.run(() => e.store.put(...nodes.map(s => ({ ...s, x: s.x + 4000 }))));
      }
      e.fit(ids);
      return { kinds: ids.map(i => d.shapes[i].kind), moments: e.moments(g).length };
    }, id);
    groups.push(id);
    check(name + " is editable nodes and wires", parts.kinds.includes("arrow") && parts.kinds.includes("panel") && !parts.kinds.includes("image"), parts);
    if (name === "playback") {
      check("three moments", parts.moments === 3, parts);
      await E(g => window.__editor.showMoment(g, 1), id);
    }
    await wait(1450);
    await page.mouse.click(24, 140);
    await wait(350);
    await shot(name);
  }
  const html = path.join(dir, "console.html");
  writeFileSync(html, '<!doctype html><title>Playback console</title><body style="display:grid;place-items:center;margin:0;height:100vh">' + sample("controller.svg"));
  const opened = weld(["open", html]);
  check("artwork opens in its own page", /opened/.test(opened));
  let loaded = false;
  for (let n = 0; n < 40 && !loaded; n++) {
    await wait(200);
    loaded = await app.evaluate(async ({ webContents }) => {
      const guest = webContents.getAllWebContents().find(w => w.getType() === "webview" && /console\.html/.test(w.getURL()));
      return !!guest && await guest.executeJavaScript("!!document.querySelector('svg[data-plotter] circle')").catch(() => false);
    });
  }
  check("Plotter SVG is present in the page", loaded);
  await page.reload();
  await page.waitForFunction(() => !!window.__editor);
  await wait(1500);
  check("both native groups survive reload", await E(ids => ids.length === 2 && ids.every(g => Object.values(window.__editor.store.doc.shapes).some(s => s.group === g && s.kind === "panel")), groups));
  check("the animation survives reload", await E(g => window.__editor.moments(g).length === 3, groups[0]));
  check("no page errors", errors.length === 0, errors);
}
