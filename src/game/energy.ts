import { CONFIG } from "./config";

export function energyBlocksSend(playMs: number, energy: number): boolean {
  if (playMs < CONFIG.energy.unblockedMs) return false;
  return energy < CONFIG.energy.costPerSend;
}

export function regenEnergy(energy: number, dtMs: number): number {
  const next = energy + (CONFIG.energy.regenPerMinute * dtMs) / 60000;
  return Math.min(CONFIG.energy.max, next);
}
