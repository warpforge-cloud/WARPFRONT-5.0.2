/* Recorded combat effects are decoded once and share the game's unlocked AudioContext. */
window.WFCombatSamples = (() => {
  const buffers = new Map();
  let loading = null, variation = 0;
  const files = {shot:'gunshot.wav',slash:'dagger-swish.wav',metal:'sword-hit.wav',cannon:'cannon.wav'};
  function prepare(ctx) {
    if (loading) return loading;
    loading = Promise.all(Object.entries(files).map(async ([name, file]) => {
      try {
        const response = await fetch('assets/audio/' + file);
        if (!response.ok) return;
        const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
        buffers.set(name, buffer);
      } catch (_) {
        // The distinct synthesized fallback remains available if a file cannot load.
      }
    }));
    return loading;
  }
  function play(ctx, kind, strength) {
    const names = kind === 'melee' ? ['slash','metal'] : kind === 'cannon' ? ['cannon'] : kind === 'ranged' ? ['shot'] : [];
    if (!names.length || names.some(name => !buffers.has(name))) return false;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.ratio.value = 5;
    compressor.connect(ctx.destination);
    // Keep feedback varied without consuming the game RNG.
    const rate = [1, .96, 1.035, .985][variation++ % 4];
    names.forEach((name, index) => {
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffers.get(name);
      source.playbackRate.value = rate;
      gain.gain.value = (name === 'slash' ? .43 : .38) * Math.max(.7, Math.min(1, strength));
      source.connect(gain); gain.connect(compressor);
      source.start(ctx.currentTime + index * .055);
      source.onended = () => {
        source.disconnect();
        gain.disconnect();
        if (index === names.length - 1) setTimeout(() => compressor.disconnect(), 100);
      };
    });
    return true;
  }
  return {prepare, play};
})();
