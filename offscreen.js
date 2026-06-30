// offscreen.js
// Synthesizes a short, pleasant chime using the Web Audio API. Running in an
// offscreen document because MV3 service workers cannot play audio directly.

let audioContext = null;

function getContext() {
  if (!audioContext) {
    audioContext = new (self.AudioContext || self.webkitAudioContext)();
  }
  return audioContext;
}

/**
 * Play a gentle two-note chime.
 * @param {number} volume 0..1
 */
function playChime(volume = 0.6) {
  const ctx = getContext();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});

  const now = ctx.currentTime;
  const master = ctx.createGain();
  const peak = Math.max(0, Math.min(1, Number(volume) || 0)) * 0.4;
  master.gain.value = peak;
  master.connect(ctx.destination);

  // Two soft sine tones (a perfect fifth) with quick attack and gentle decay.
  const notes = [
    { freq: 660, start: 0.0, dur: 0.5 },
    { freq: 990, start: 0.12, dur: 0.6 },
  ];

  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = note.freq;

    const t0 = now + note.start;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(1, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.dur);

    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + note.dur + 0.05);
  }
}

chrome.runtime.onMessage.addListener((message) => {
  if (!message || message.target !== 'offscreen') return;
  if (message.command === 'playChime') {
    try {
      playChime(message.volume);
    } catch (e) {
      console.warn('[MindfulBreak] chime error:', e);
    }
  }
});
