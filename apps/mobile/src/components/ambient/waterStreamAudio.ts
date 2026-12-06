// Long, seamless generative calming nature soundscape (warm ocean/rain breeze + soothing Fmaj7 harmonic pad + gentle water chimes)
// Zero harsh 3-second loop seams and ultra-lightweight for fast OTA updates.
export const CALM_SOUNDSCAPE_HTML = `<!DOCTYPE html>
<html>
<head><meta name="viewport" content="width=device-width,initial-scale=1"/></head>
<body style="margin:0;background:transparent;">
<script>
(function() {
  if (window.__nuraCalmRunning) return;
  window.__nuraCalmRunning = true;

  function startCalmSoundscape() {
    try {
      var AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      var ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(function() {});
      }

      var master = ctx.createGain();
      master.gain.setValueAtTime(0.001, ctx.currentTime);
      master.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 2.5);
      master.connect(ctx.destination);

      // 1. Long 16-second circular pink/brown water breeze buffer (zero treble hiss)
      var len = ctx.sampleRate * 16;
      var noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var out = noiseBuf.getChannelData(0);
      var b0 = 0, b1 = 0, b2 = 0, lp1 = 0, lp2 = 0;
      for (var i = 0; i < len; i++) {
        var white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.96300 * b1 + white * 0.2965164;
        b2 = 0.57000 * b2 + white * 1.0526913;
        var pink = (b0 + b1 + b2 + white * 0.1848) * 0.07;
        lp1 += 0.09 * (pink - lp1);
        lp2 += 0.09 * (lp1 - lp2);
        out[i] = lp2 * 1.5;
      }
      // Crossfade last 1.5s into first 1.5s for completely inaudible loop
      var fadeSamples = Math.floor(ctx.sampleRate * 1.5);
      for (var j = 0; j < fadeSamples; j++) {
        var ratio = j / fadeSamples;
        var tailIdx = len - fadeSamples + j;
        out[j] = out[j] * ratio + out[tailIdx] * (1 - ratio);
      }

      var streamSrc = ctx.createBufferSource();
      streamSrc.buffer = noiseBuf;
      streamSrc.loop = true;

      var streamFilter = ctx.createBiquadFilter();
      streamFilter.type = 'lowpass';
      streamFilter.frequency.value = 380;
      streamFilter.Q.value = 0.5;

      var streamGain = ctx.createGain();
      streamGain.gain.value = 0.7;

      // Slow ocean-breath LFO modulating filter warmth (0.07 Hz ~ 14s cycle)
      var swellLfo = ctx.createOscillator();
      var swellDepth = ctx.createGain();
      swellLfo.frequency.value = 0.07;
      swellDepth.gain.value = 110;
      swellLfo.connect(swellDepth);
      swellDepth.connect(streamFilter.frequency);
      swellLfo.start();

      streamSrc.connect(streamFilter);
      streamFilter.connect(streamGain);
      streamGain.connect(master);
      streamSrc.start();

      // 2. Warm calming harmonic pad (174.61 Hz F3 + 220 Hz A3 + 261.63 Hz C4 + 329.63 Hz E4)
      var padFreqs = [174.61, 220.0, 261.63, 329.63];
      padFreqs.forEach(function(freq, idx) {
        var osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;

        var padGain = ctx.createGain();
        padGain.gain.value = idx === 0 ? 0.055 : 0.03;

        var padLfo = ctx.createOscillator();
        var padLfoGain = ctx.createGain();
        padLfo.frequency.value = 0.045 + idx * 0.013;
        padLfoGain.gain.value = 0.022;
        padLfo.connect(padLfoGain);
        padLfoGain.connect(padGain.gain);

        osc.connect(padGain);
        padGain.connect(master);
        osc.start();
        padLfo.start();
      });

      // 3. Soft gentle water-chime notes every ~6.5 seconds
      var pentatonic = [523.25, 587.33, 659.25, 440.0, 698.46];
      var chimeIdx = 0;
      setInterval(function() {
        try {
          if (ctx.state === 'suspended') return;
          var now = ctx.currentTime;
          var osc = ctx.createOscillator();
          var g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = pentatonic[chimeIdx % pentatonic.length];
          chimeIdx++;
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.032, now + 0.35);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 4.8);
          osc.connect(g);
          g.connect(master);
          osc.start(now);
          osc.stop(now + 5.0);
        } catch (err) {}
      }, 6500);
    } catch (e) {}
  }

  startCalmSoundscape();
})();
</script>
</body>
</html>`;
