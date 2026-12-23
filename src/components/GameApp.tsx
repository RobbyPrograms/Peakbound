"use client";

import { useEffect, useRef, useState } from "react";
import { CONFIG } from "@/game/config";
import { drawFrame } from "@/game/draw";
import { GameEngine, type GameSnapshot } from "@/game/engine";
import type { HudTab } from "@/game/types";

const TABS: Array<{ id: HudTab; label: string }> = [
  { id: "map", label: "Map" },
  { id: "places", label: "Places" },
  { id: "upgrades", label: "Upgrades" },
  { id: "bag", label: "Bag" },
];

export default function GameApp() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<GameSnapshot | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new GameEngine();
    engineRef.current = engine;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pointers = new Map<number, { x: number; y: number }>();
    let dragging = false;
    let lastTap = { x: 0, y: 0 };
    let pinchDist = 0;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      engine.resize(rect.width, rect.height);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener("resize", resize);

    const local = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const onDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      const p = local(e);
      pointers.set(e.pointerId, p);
      dragging = false;
      lastTap = p;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      const p = local(e);
      const prev = pointers.get(e.pointerId)!;
      pointers.set(e.pointerId, p);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist > CONFIG.camera.pinchMinDist) {
          engine.zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, dist / pinchDist);
        }
        pinchDist = dist;
        dragging = true;
        return;
      }
      const dx = p.x - prev.x;
      const dy = p.y - prev.y;
      if (Math.hypot(p.x - lastTap.x, p.y - lastTap.y) > CONFIG.camera.tapSlopPx) dragging = true;
      if (dragging) engine.pan(dx, dy);
    };
    const onUp = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      pointers.delete(e.pointerId);
      if (!p) return;
      if (!dragging && pointers.size === 0) engine.tap(p.x, p.y, performance.now());
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      engine.zoomAt(e.clientX - rect.left, e.clientY - rect.top, e.deltaY > 0 ? 0.9 : 1.1);
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    let raf = 0;
    let hudAt = 0;
    const loop = (now: number) => {
      engine.tick(now);
      const rect = canvas.getBoundingClientRect();
      drawFrame(ctx, engine, now);
      void rect;
      if (now - hudAt > 160) {
        hudAt = now;
        setHud(engine.snapshot());
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    setHud(engine.snapshot());

    const onVis = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else raf = requestAnimationFrame(loop);
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, []);

  return (
    <div className="shell">
      <canvas ref={canvasRef} className="map" aria-label="Peakbound map" />
      <div className="hud">
        <div className="top">
          <div className="panel stack">
            <div className="stat">
              <span className="pip coin" />
              {hud?.coins ?? 0}
            </div>
            <div className="stat">
              <span className="pip gem" />
              {hud?.gems ?? 0}
            </div>
            <div className="stat">
              <span className="pip energy" />
              {hud?.energy ?? CONFIG.energy.start}
            </div>
            <div className="pet">
              <span className="pet-face" />
              <span>
                Scout pet
                <small>Sleeping until later</small>
              </span>
            </div>
          </div>
          <div className="panel range">
            <strong>{hud?.rangeName ?? "Boulder Foothills"}</strong>
            <span>
              {hud?.peaksClaimed ?? 0}/{hud?.peakCount ?? 5} peaks
            </span>
            <span>{((hud?.explored ?? 0) * 100).toFixed(1)}% explored</span>
          </div>
        </div>
        <p className="hint panel">{hud?.hint}</p>
        <div className="bottom">
          {hud?.tab !== "map" && (
            <div className="panel sheet">
              {hud?.tab === "places" && <p>Peaks wait here after the stamp step.</p>}
              {hud?.tab === "upgrades" && <p>Boots, lantern, and pack arrive in a later step.</p>}
              {hud?.tab === "bag" && <p>Chests and save tools arrive in a later step.</p>}
            </div>
          )}
          <button
            className="panel climber"
            type="button"
            onClick={() => {
              const game = engineRef.current;
              if (!game) return;
              game.camera.x = game.climber.x;
              game.camera.y = game.climber.y;
            }}
          >
            <span className="portrait" />
            <span>
              {hud?.climberName ?? "Wren"}
              <small>{hud?.walking ? `${hud.etaSec}s` : "Ready"}</small>
            </span>
          </button>
          <nav className="tabs">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={hud?.tab === tab.id ? "tab on" : "tab"}
                onClick={() => {
                  const game = engineRef.current;
                  game?.setTab(tab.id);
                  setHud(game?.snapshot() ?? null);
                }}
              >
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </div>
      <a
        className="attrib"
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noreferrer"
      >
        © OpenStreetMap contributors
      </a>
    </div>
  );
}
