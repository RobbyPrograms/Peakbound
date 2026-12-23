import { CONFIG } from "./config";
import { ditherOn } from "./fog";
import type { GameEngine } from "./engine";
import { drawClimber, drawCloud, drawPeak } from "./sprites";

export function drawFrame(ctx: CanvasRenderingContext2D, game: GameEngine, now: number) {
  const { width, height, camera } = game;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = CONFIG.colors.navy;
  ctx.fillRect(0, 0, width, height);

  const terrain = game.terrainCanvas();
  const mpp = CONFIG.map.metersPerPixel;
  const scale = camera.zoom * mpp;
  const origin = game.worldToScreen(0, 0);

  ctx.save();
  ctx.translate(origin.x, origin.y);
  ctx.scale(scale, scale);
  ctx.drawImage(terrain, 0, 0);
  ctx.restore();

  drawFog(ctx, game);
  drawWorldBits(ctx, game, now);
}

function drawFog(ctx: CanvasRenderingContext2D, game: GameEngine) {
  const fogCanvas = game.fogCanvasNow();
  const cell = game.fog.cellM;
  const origin = game.worldToScreen(0, 0);
  const scale = game.camera.zoom;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(origin.x, origin.y);
  ctx.scale(scale * cell, scale * cell);
  ctx.drawImage(fogCanvas, 0, 0);
  ctx.restore();

  // Soft dithered fringe in screen space along partially revealed cells.
  const fog = game.fog;
  const x0 = Math.max(0, Math.floor((game.camera.x - game.width / 2 / game.camera.zoom) / fog.cellM) - 1);
  const y0 = Math.max(0, Math.floor((game.camera.y - game.height / 2 / game.camera.zoom) / fog.cellM) - 1);
  const x1 = Math.min(fog.cols - 1, Math.ceil((game.camera.x + game.width / 2 / game.camera.zoom) / fog.cellM) + 1);
  const y1 = Math.min(fog.rows - 1, Math.ceil((game.camera.y + game.height / 2 / game.camera.zoom) / fog.cellM) + 1);
  ctx.fillStyle = CONFIG.colors.fogDeep;
  for (let r = y0; r <= y1; r++) {
    for (let c = x0; c <= x1; c++) {
      const remain = 1 - fog.revealed[r * fog.cols + c];
      if (remain <= 0.08 || remain >= 0.92) continue;
      const sx = game.worldToScreen(c * fog.cellM, r * fog.cellM);
      const size = Math.max(2, Math.round(fog.cellM * game.camera.zoom));
      const step = Math.max(2, Math.round(size / 4));
      for (let py = 0; py < size; py += step) {
        for (let px = 0; px < size; px += step) {
          if (ditherOn(remain, c * 4 + px, r * 4 + py)) {
            ctx.fillRect(Math.round(sx.x + px), Math.round(sx.y + py), step, step);
          }
        }
      }
    }
  }
}

function drawWorldBits(ctx: CanvasRenderingContext2D, game: GameEngine, now: number) {
  const pixel = Math.max(3, Math.round(3.2 * game.camera.zoom));
  for (const peak of game.map.peaks) {
    const p = game.worldToScreen(peak.x, peak.y);
    if (p.x < -20 || p.y < -20 || p.x > game.width + 20 || p.y > game.height + 20) continue;
    drawPeak(ctx, Math.round(p.x), Math.round(p.y), pixel, false);
    if (game.camera.zoom > 0.7) {
      ctx.fillStyle = CONFIG.colors.navy;
      ctx.font = `${Math.max(10, Math.round(11 * game.camera.zoom))}px var(--font-pixel), sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(peak.name, p.x, p.y - 10 * pixel);
    }
  }

  for (const sparkle of game.sparkles) {
    const t = (now - sparkle.born) / sparkle.life;
    const p = game.worldToScreen(sparkle.x, sparkle.y - t * sparkle.drift);
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = CONFIG.colors.sparkle;
    const s = Math.max(2, Math.round(2 * game.camera.zoom));
    ctx.fillRect(Math.round(p.x), Math.round(p.y), s, s);
    ctx.fillRect(Math.round(p.x - s), Math.round(p.y + s), s, s);
    ctx.globalAlpha = 1;
  }

  const c = game.climber;
  const reacting = now < c.reactUntil;
  const bobFrame = Math.floor(now / 180);
  const screen = game.worldToScreen(c.x, c.y);
  drawClimber(ctx, Math.round(screen.x), Math.round(screen.y), pixel, bobFrame, c.facing, reacting);

  for (const cloud of game.clouds) {
    const p = game.worldToScreen(cloud.x, cloud.y);
    drawCloud(ctx, p.x, p.y, Math.max(2, cloud.s * game.camera.zoom * 0.6));
  }
}
