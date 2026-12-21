import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CaretLeft, CaretRight, Play, Pause, ArrowCounterClockwise } from "@phosphor-icons/react";
import { position } from "@weld/canvas/anim";
import { Editor } from "@weld/canvas/editor";
import { clock, render, stage, themeFor } from "@weld/canvas/render";
import type { Id, Moment, Rect } from "@weld/canvas/types";
import "./diagram-focus.css";

export interface FocusScene {
  g: Id;
  at: number;
  moments: Moment[];
  bounds: Rect;
}

// Keep the board, including its undo history and camera, out of the player.
// The small editor reads only this group's snapshot and uses the board's wire and motion timing.
function player({ g, moments, bounds }: FocusScene) {
  const e = new Editor();
  e.store.persist = false;
  const first = moments[0]!.shapes;
  const doc = { shapes: Object.fromEntries(first.map(s => [s.id, s])), order: first.map(s => s.id) };
  e.store.setDoc(doc);
  let elapsed = 0;
  const starts = moments.map((m, i) => {
    if (i) elapsed += m.over;
    const start = elapsed;
    elapsed += m.hold;
    return start;
  });
  const selected = new Set<Id>();
  function draw(canvas: HTMLCanvasElement, dark: boolean, ms: number, thumb = false) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio;
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
    const z = Math.min(2, .86 * w / Math.max(1, bounds.w), .82 * h / Math.max(1, bounds.h));
    const cam = { x: bounds.x + (bounds.w - w / z) / 2, y: bounds.y + (bounds.h - h / z) / 2, z };
    const th = themeFor(dark);
    // The canvas renderer shares its animation clock across sheets.
    const priorClock = { ...clock }, priorStage = { ...stage };
    try {
      e.playing = { g, doc: e.store.doc, moments, held: ms, t0: 0, once: true };
      const frame = e.viewDoc(th);
      render(canvas.getContext("2d")!, { w, h, dpr }, frame, cam, selected, null, e.overlay, th, false, "below");
      if (!thumb) return position({ moments, once: true, at: 0 }, ms).b;
    } finally {
      Object.assign(clock, priorClock);
      Object.assign(stage, priorStage);
    }
  }
  return { starts, duration: elapsed, draw };
}

export function DiagramFocus({ scene, dark, close }: { scene: FocusScene; dark: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const screen = useRef<HTMLCanvasElement>(null);
  const progress = useRef<SVGCircleElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const film = useMemo(() => player(scene), [scene]);
  const [at, setAt] = useState(scene.at);
  const [running, setRunning] = useState(false);
  const time = useRef(film.starts[scene.at]!);
  const last = scene.moments.length - 1;
  const showProgress = (ms: number) => {
    progress.current!.style.strokeDashoffset = String(1 - ms / (film.duration || 1));
  };
  const seek = (i: number) => {
    time.current = film.starts[i]!;
    setRunning(false);
    setAt(i);
    showProgress(time.current);
    film.draw(screen.current!, dark, time.current);
  };
  const toggle = () => {
    if (!running && time.current >= film.starts[last]!) seek(0);
    setRunning(!running);
  };

  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    screen.current!.focus();
    showProgress(time.current);
    return () => {
      el.close();
      document.querySelector<HTMLButtonElement>('button[aria-label="Focus diagram"]')?.focus({ preventScroll: true });
    };
  }, []);
  useLayoutEffect(() => {
    const canvas = screen.current!;
    const resize = () => film.draw(canvas, dark, time.current);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    const previews = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const thumb = entry.target as HTMLCanvasElement;
        film.draw(thumb, dark, film.starts[Number(thumb.dataset.index)]!, true);
        previews.unobserve(thumb);
      }
    }, { root: strip.current });
    strip.current!.querySelectorAll("canvas").forEach(c => previews.observe(c));
    return () => { observer.disconnect(); previews.disconnect(); };
  }, [film, dark]);
  useLayoutEffect(() => {
    strip.current!.children[at]?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [at]);
  useLayoutEffect(() => {
    if (!running) return;
    const start = performance.now() - time.current;
    let current = -1;
    let raf = requestAnimationFrame(function frame(now) {
      time.current = Math.max(0, Math.min(now - start, film.duration));
      const i = film.draw(screen.current!, dark, time.current);
      showProgress(time.current);
      if (i !== undefined && i !== current) { current = i; setAt(i); }
      if (time.current < film.duration) raf = requestAnimationFrame(frame);
      else setRunning(false);
    });
    return () => cancelAnimationFrame(raf);
  }, [running, dark, film]);

  const action = running ? "Pause" : at === last ? "Replay" : "Play";
  const Transport = running ? Pause : at === last ? ArrowCounterClockwise : Play;
  return (
    <dialog className="diagram-focus" ref={dialog} aria-label="Diagram focus" style={{ background: themeFor(dark).bg }}
      onCancel={e => { e.preventDefault(); close(); }}
      onKeyDown={e => {
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === "ArrowLeft") seek(Math.max(0, at - 1));
        else if (e.key === "ArrowRight") seek(Math.min(last, at + 1));
        else if (e.key === "Home") seek(0);
        else if (e.key === "End") seek(last);
        else if (e.code === "Space") { if (!e.repeat) toggle(); }
        else return;
        e.preventDefault();
      }}>
      <header>
        <button onClick={close} title="Back to board (Esc)"><ArrowLeft size={16} />Back to board</button>
        <span aria-live="polite">Moment {at + 1} of {last + 1}</span>
      </header>
      <canvas className="focus-stage" tabIndex={-1} ref={screen} aria-label={scene.moments[at]!.shapes.filter(s => !s.away).map(s => s.text).filter(Boolean).join(", ")} />
      <footer>
        <div className="focus-strip" ref={strip}>
          {scene.moments.map((m, i) => (
            <button key={m.id} aria-label={`Moment ${i + 1}`} aria-current={at === i ? "step" : undefined} onClick={() => seek(i)}>
              <canvas data-index={i} aria-hidden="true" />
            </button>
          ))}
        </div>
        <div className="focus-controls">
          <button aria-label="Previous moment" title="Previous moment (←)" disabled={at === 0} onClick={() => seek(at - 1)}><CaretLeft size={19} /></button>
          <button className="transport" aria-label={action} title={`${action} (Space)`} onClick={toggle}>
            <svg className="focus-progress" aria-hidden="true" width="54" height="54" viewBox="0 0 54 54">
              <circle cx="27" cy="27" r="26" stroke="var(--live-line)" />
              <circle ref={progress} cx="27" cy="27" r="26" stroke="var(--live-accent)" pathLength="1" strokeDasharray="1" />
            </svg>
            <Transport weight="fill" size={20} />
          </button>
          <button aria-label="Next moment" title="Next moment (→)" disabled={at === last} onClick={() => seek(at + 1)}><CaretRight size={19} /></button>
        </div>
      </footer>
    </dialog>
  );
}
