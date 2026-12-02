// NEON APEX sound: everything is synthesized with WebAudio, no audio files.
// An engine hum that follows speed, a filtered-noise drift scrape, countdown
// beeps and a short finish jingle. Created lazily on the first user gesture.
export function makeAudio() {
  const state = {
    ctx: null,
    master: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    noise: null,
    noiseGain: null,
    noiseFilter: null,
    muted: false,
    started: false,
  };

  function ensure() {
    if (state.ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    const ctx = new AudioCtx();
    state.ctx = ctx;
    state.master = ctx.createGain();
    state.master.gain.value = 0.5;
    state.master.connect(ctx.destination);

    state.engineOsc = ctx.createOscillator();
    state.engineOsc.type = 'sawtooth';
    state.engineOsc2 = ctx.createOscillator();
    state.engineOsc2.type = 'square';
    state.engineGain = ctx.createGain();
    state.engineGain.gain.value = 0;
    state.engineOsc.connect(state.engineGain);
    state.engineOsc2.connect(state.engineGain);
    state.engineGain.connect(state.master);
    state.engineOsc.start();
    state.engineOsc2.start();

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    state.noise = ctx.createBufferSource();
    state.noise.buffer = noiseBuffer;
    state.noise.loop = true;
    state.noiseFilter = ctx.createBiquadFilter();
    state.noiseFilter.type = 'bandpass';
    state.noiseFilter.frequency.value = 900;
    state.noiseFilter.Q.value = 0.8;
    state.noiseGain = ctx.createGain();
    state.noiseGain.gain.value = 0;
    state.noise.connect(state.noiseFilter);
    state.noiseFilter.connect(state.noiseGain);
    state.noiseGain.connect(state.master);
    state.noise.start();
    state.started = true;
    return true;
  }

  function beep(freq, when, duration, volume) {
    if (!state.ctx) return;
    const osc = state.ctx.createOscillator();
    const gain = state.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, state.ctx.currentTime + when);
    gain.gain.exponentialRampToValueAtTime(0.001, state.ctx.currentTime + when + duration);
    osc.connect(gain);
    gain.connect(state.master);
    osc.start(state.ctx.currentTime + when);
    osc.stop(state.ctx.currentTime + when + duration + 0.05);
  }

  return {
    /** Call from a click / keydown so the browser allows audio. */
    unlock() {
      if (ensure() && state.ctx.state === 'suspended') state.ctx.resume();
    },
    setMuted(muted) {
      state.muted = muted;
      if (state.master) state.master.gain.value = muted ? 0 : 0.5;
      // Unmuting after a tab switch: the context may be suspended, so resume it.
      if (!muted && state.ctx && state.ctx.state === 'suspended') state.ctx.resume();
    },
    isMuted() {
      return state.muted;
    },
    /** Continuous engine + drift sound from the player's car state. */
    update(speed, drifting, offTrack) {
      if (!state.ctx || state.muted || state.ctx.state !== 'running') return;
      const t = state.ctx.currentTime;
      const ratio = Math.min(1, Math.abs(speed) / 760);
      const freq = 55 + ratio * 165 + (drifting ? 18 : 0);
      state.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
      state.engineOsc2.frequency.setTargetAtTime(freq * 0.5 + 2, t, 0.06);
      const vol = 0.02 + ratio * 0.075;
      state.engineGain.gain.setTargetAtTime(vol, t, 0.09);
      const scrape = drifting || offTrack ? 0.11 : 0;
      state.noiseGain.gain.setTargetAtTime(scrape, t, 0.08);
      state.noiseFilter.frequency.setTargetAtTime(drifting ? 1400 : 700, t, 0.1);
    },
    countdownBeep(final) {
      if (!state.ctx) return;
      beep(final ? 880 : 440, 0, final ? 0.45 : 0.16, 0.25);
    },
    lapBeep() {
      if (!state.ctx) return;
      beep(660, 0, 0.12, 0.2);
      beep(990, 0.1, 0.18, 0.2);
    },
    finishJingle() {
      if (!state.ctx) return;
      const notes = [523, 659, 784, 1047];
      notes.forEach((freq, i) => beep(freq, i * 0.13, 0.22, 0.22));
    },
  };
}
