// Synthesised sound effects (Web Audio). No audio files to host or license.

export function createAudio() {
  let ctx = null;
  let master = null;
  let noise = null;
  let muted = false;

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    const len = ctx.sampleRate;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  function env(gainNode, t, a, peak, decay) {
    gainNode.gain.setValueAtTime(0.0001, t);
    gainNode.gain.exponentialRampToValueAtTime(peak, t + a);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, t + a + decay);
  }

  function noiseBurst({freq, q = 1, type = 'bandpass', peak = 0.6, decay = 0.15, sweepTo}) {
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + decay);
    f.Q.value = q;
    const g = ctx.createGain();
    env(g, t, 0.005, peak, decay);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + decay + 0.05);
  }

  function ring(freq, peak, decay, detune = 1.5) {
    const t = ctx.currentTime;
    for (const mul of [1, detune, 2.76]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = freq * mul;
      const g = ctx.createGain();
      env(g, t, 0.002, peak / mul, decay);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
  }

  function thud(freq, peak, decay) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.4, t + decay);
    const g = ctx.createGain();
    env(g, t, 0.004, peak, decay);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + decay + 0.05);
  }

  const sounds = {
    swing: () => noiseBurst({freq: 900, sweepTo: 2600, q: 0.8, peak: 0.25, decay: 0.16}),
    heavySwing: () => noiseBurst({freq: 500, sweepTo: 1800, q: 0.7, peak: 0.35, decay: 0.26}),
    block: () => { ring(620, 0.25, 0.25, 1.41); noiseBurst({freq: 3000, q: 2, peak: 0.3, decay: 0.08}); },
    parry: () => { ring(1250, 0.42, 0.7, 1.5); noiseBurst({freq: 5200, q: 3, peak: 0.45, decay: 0.12}); },
    hit: () => { thud(160, 0.6, 0.18); noiseBurst({freq: 700, q: 1.2, peak: 0.35, decay: 0.1}); },
    hurt: () => { thud(110, 0.75, 0.25); noiseBurst({freq: 500, q: 1, peak: 0.4, decay: 0.14}); },
    guardBreak: () => { ring(300, 0.35, 0.5, 1.19); thud(90, 0.7, 0.35); },
    dodge: () => noiseBurst({freq: 400, sweepTo: 200, type: 'lowpass', q: 0.5, peak: 0.3, decay: 0.2}),
    glint: () => ring(2400, 0.08, 0.35, 1.5),
    danger: () => { ring(180, 0.2, 0.4, 1.06); ring(2200, 0.06, 0.3, 1.5); },
    finisher: () => { thud(70, 0.9, 0.6); ring(900, 0.2, 1.1, 1.5); },
    wave: () => { thud(80, 0.7, 0.9); thud(120, 0.5, 1.2); },
    victory: () => { ring(523, 0.2, 1.6); setTimeout(() => ring(784, 0.2, 1.8), 220); }
  };

  return {
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    play(name) {
      if (muted || !ctx || ctx.state !== 'running') return;
      sounds[name]?.();
    },
    setMuted(v) {
      muted = v;
    },
    dispose() {
      ctx?.close();
      ctx = null;
    }
  };
}
