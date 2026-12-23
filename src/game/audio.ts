let ctx: AudioContext | null = null;

function tone(freq: number, dur: number, type: OscillatorType, gain: number) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  amp.gain.value = gain;
  amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + dur);
}

export function unlockAudio() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
}

export function playSound(name: string, mute: boolean) {
  if (mute) return;
  unlockAudio();
  if (name === "step") tone(520, 0.08, "square", 0.04);
  if (name === "open") {
    tone(660, 0.1, "square", 0.05);
    tone(880, 0.14, "square", 0.04);
  }
  if (name === "buy") tone(440, 0.12, "triangle", 0.05);
  if (name === "stamp") {
    tone(220, 0.08, "square", 0.07);
    tone(330, 0.18, "square", 0.06);
    tone(494, 0.28, "triangle", 0.05);
  }
}
