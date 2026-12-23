import { CONFIG } from "./config";

type Pixel = [number, number, string];

function paint(ctx: CanvasRenderingContext2D, pixels: Pixel[], ox: number, oy: number, scale: number) {
  for (const [x, y, color] of pixels) {
    ctx.fillStyle = color;
    ctx.fillRect(ox + x * scale, oy + y * scale, scale, scale);
  }
}

const NAVY = CONFIG.colors.navy;
const CORAL = CONFIG.colors.coral;
const CREAM = CONFIG.colors.cream;
const SAGE = CONFIG.colors.sageDark;

export function drawClimber(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  frame: number,
  facing: 1 | -1,
  reacting: boolean,
) {
  const bob = reacting ? -1 : frame % 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);
  const pixels: Pixel[] = [
    [2, 0 + bob, NAVY],
    [3, 0 + bob, NAVY],
    [4, 0 + bob, NAVY],
    [1, 1 + bob, CORAL],
    [2, 1 + bob, CORAL],
    [3, 1 + bob, CORAL],
    [4, 1 + bob, CORAL],
    [5, 1 + bob, CORAL],
    [2, 2 + bob, CREAM],
    [3, 2 + bob, NAVY],
    [4, 2 + bob, CREAM],
    [2, 3 + bob, CREAM],
    [3, 3 + bob, CREAM],
    [4, 3 + bob, CREAM],
    [1, 4 + bob, NAVY],
    [2, 4 + bob, CORAL],
    [3, 4 + bob, CORAL],
    [4, 4 + bob, CORAL],
    [5, 4 + bob, NAVY],
    [2, 5 + bob, NAVY],
    [4, 5 + bob, NAVY],
    [2, 6 + bob, SAGE],
    [4, 6 + bob, SAGE],
    [1, 7 + bob, NAVY],
    [2, 7 + bob, NAVY],
    [4, 7 + bob, NAVY],
    [5, 7 + bob, NAVY],
  ];
  if (frame % 2 === 1 && !reacting) {
    pixels.push([1, 6 + bob, NAVY], [5, 7 + bob, NAVY]);
  }
  paint(ctx, pixels, -4 * scale, -8 * scale, scale);
  if (reacting) {
    ctx.fillStyle = CORAL;
    ctx.fillRect(5 * scale, -11 * scale, scale, 3 * scale);
    ctx.fillRect(5 * scale, -7 * scale, scale, scale);
  }
  ctx.restore();
}

export function drawPeak(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  claimed: boolean,
) {
  ctx.save();
  ctx.translate(x, y);
  const fill = claimed ? CONFIG.colors.coral : CONFIG.colors.navy;
  const pixels: Pixel[] = [
    [0, -4, fill],
    [-1, -3, fill],
    [0, -3, CREAM],
    [1, -3, fill],
    [-2, -2, fill],
    [-1, -2, CREAM],
    [0, -2, CREAM],
    [1, -2, CREAM],
    [2, -2, fill],
    [-3, -1, fill],
    [3, -1, fill],
    [-3, 0, NAVY],
    [3, 0, NAVY],
  ];
  paint(ctx, pixels, 0, 0, scale);
  ctx.restore();
}

export function drawCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
) {
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = "#f7f1e4";
  const blocks = [
    [0, 1],
    [1, 0],
    [2, 0],
    [3, 1],
    [1, 1],
    [2, 1],
    [4, 1],
    [1, 2],
    [2, 2],
    [3, 2],
  ];
  for (const [bx, by] of blocks) {
    ctx.fillRect(x + bx * scale, y + by * scale, scale, scale);
  }
  ctx.restore();
}
