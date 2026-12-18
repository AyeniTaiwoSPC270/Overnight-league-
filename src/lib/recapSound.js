// The recap soundtrack. When public/audio/ holds the ElevenLabs music and effects (scripts/make-audio.mjs) those
// play: one looping track per slide colour, crossfaded, with whoosh/boom/cheer effects. When it does not, the
// built-in synth below plays instead, so the page works with no files at all.
// The synth: the Web Audio API, no audio files, nothing to license.
// A 122 BPM loop (kick, offbeat hats, clap, a bass line and a little arpeggio over four chords) that gets
// louder or darker with the colour of the slide, plus a whoosh-and-boom on every slide change.
// Browsers keep audio silent until a tap, so start() is called from the recap's open click, and every
// failure is swallowed on purpose: sound must never break the page.

export const BPM = 122
export const STEP = 60 / BPM / 4 // one sixteenth note, in seconds
// Four bars, one chord each (A minor, F, C, G): root note then the arpeggio, as MIDI numbers.
export const CHORDS = [
  { root: 33, arp: [57, 60, 64, 67] },
  { root: 29, arp: [53, 57, 60, 65] },
  { root: 36, arp: [60, 64, 67, 72] },
  { root: 31, arp: [55, 59, 62, 67] },
]
export const midi = (n) => 440 * Math.pow(2, (n - 69) / 12)

/** What plays on each of the 16 steps of a bar, for a slide colour. Pure, so it can be tested. */
export function patternFor(tone) {
  const loud = tone === 'lime' || tone === 'red'
  const calm = tone === 'dark'
  return {
    kick: (i) => i % 4 === 0 && !(calm && i === 12),
    hat: (i) => i % 4 === 2 || (loud && i % 2 === 1),
    clap: (i) => i === 4 || i === 12,
    bass: (i) => [0, 3, 6, 10, 14].includes(i),
    arp: (i) => !calm && i % 2 === 0,
    cutoff: calm ? 700 : loud ? 3200 : 1700,
    gain: calm ? 0.7 : loud ? 1 : 0.85,
  }
}

export function createRecapMusic() {
  let ctx = null, master = null, out = null, timer = null, step = 0, next = 0, tone = 'blue', ducked = false, muted = false, streamDest = null
  let loading = false, files = null, track = null // files: { music: {tone: AudioBuffer}, sfx: {name: AudioBuffer} } once loaded; track: the playing loop
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)

  const noise = () => {
    const b = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate), d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return b
  }
  let noiseBuf = null

  const env = (g, t, a, peak, dur) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur) }
  const osc = (type, f, t, dur, peak, dest, f2) => {
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur)
    env(g, t, 0.005, peak, dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05)
  }
  const burst = (t, dur, peak, hp, dest) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = hp; env(g, t, 0.002, peak, dur)
    s.connect(f); f.connect(g); g.connect(dest); s.start(t); s.stop(t + dur + 0.05)
  }

  const schedule = (t, i) => {
    const bar = Math.floor(i / 16) % CHORDS.length, k = i % 16, c = CHORDS[bar], p = patternFor(tone)
    const bus = ctx.createGain(); bus.gain.value = p.gain
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = p.cutoff
    bus.connect(lp); lp.connect(out)
    if (p.kick(k)) osc('sine', 150, t, 0.22, 0.9, bus, 42)
    if (p.hat(k)) burst(t, 0.05, 0.18, 7000, bus)
    if (p.clap(k)) burst(t, 0.14, 0.3, 1500, bus)
    if (p.bass(k)) osc('sawtooth', midi(c.root), t, STEP * 2.2, 0.32, bus)
    if (p.arp(k)) osc('triangle', midi(c.arp[(k / 2) % 4 | 0] + (k >= 8 ? 12 : 0)), t, STEP * 1.6, 0.14, bus)
    setTimeout(() => { try { bus.disconnect(); lp.disconnect() } catch { /* already gone */ } }, (t - ctx.currentTime + 1) * 1000)
  }
  // Fetch and decode the generated music and effects. Anything that fails just stays on the synth.
  const loadFiles = async () => {
    try {
      const m = await (await fetch('/audio/manifest.json')).json()
      const dec = async (url) => { try { return await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()) } catch { return null } }
      const loaded = { music: {}, sfx: {} }
      await Promise.all(['music', 'sfx'].flatMap((k) => Object.entries(m[k] || {}).map(async ([n, url]) => { const b = await dec(url); if (b) loaded[k][n] = b })))
      if ((Object.keys(loaded.music).length || Object.keys(loaded.sfx).length) && ctx) { files = loaded; playTrack(tone) }
    } catch { /* no generated audio: keep the synth */ }
  }
  const playTrack = (t) => {
    const buf = files?.music[t] || files?.music.blue || Object.values(files?.music || {})[0]
    if (!buf || !ctx || track?.buf === buf) return
    const now = ctx.currentTime, src = ctx.createBufferSource(), g = ctx.createGain()
    src.buffer = buf; src.loop = true; g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(1, now + 0.9)
    src.connect(g); g.connect(out); src.start(now)
    if (track) { const old = track; old.g.gain.cancelScheduledValues(now); old.g.gain.setValueAtTime(old.g.gain.value, now); old.g.gain.linearRampToValueAtTime(0.0001, now + 0.9); old.src.stop(now + 1) }
    track = { src, g, buf }
  }
  const effect = (name, vol = 1) => {
    const b = files?.sfx[name]; if (!b) return
    const s = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = vol; s.buffer = b; s.connect(g); g.connect(out); s.start()
  }
  const pump = () => {
    if (files && Object.keys(files.music).length) return // generated music is playing; otherwise the synth carries on

    // Keep about half a second of notes queued ahead of the clock.
    while (next < ctx.currentTime + 0.5) { schedule(Math.max(next, ctx.currentTime + 0.02), step); next += STEP; step++ }
  }
  const level = () => (muted ? 0 : ducked ? 0.22 : 0.55)

  return {
    /** Create and start the loop. Call from a tap. Returns false when audio is not available. */
    async start() {
      try {
        if (!AC) return false
        if (!ctx) {
          ctx = new AC(); noiseBuf = noise()
          master = ctx.createGain(); master.gain.value = level(); master.connect(ctx.destination)
          out = ctx.createGain(); out.connect(master)
        }
        await ctx.resume()
        if (!files && !loading) { loading = true; loadFiles() }
        if (!timer) { next = ctx.currentTime + 0.1; timer = setInterval(pump, 100) }
        return true
      } catch { return false }
    },
    stop() { try { clearInterval(timer); timer = null; ctx?.close(); ctx = null; files = null; track = null; loading = false } catch { /* ignore */ } },
    /** Change the colour of the music (and play the slide-change hit). */
    slide(newTone) {
      tone = newTone
      if (!ctx) return
      try {
        if (files) {
          playTrack(newTone); effect('whoosh', 0.8); effect('boom', 0.7); if (newTone === 'lime') effect('cheer', 0.6)
          if (Object.keys(files.sfx).length) return // generated effects replace the synth hit
        }
        const t = ctx.currentTime + 0.01
        burst(t, 0.5, 0.35, 2500, out); osc('sine', 120, t + 0.25, 0.6, 0.7, out, 38)
      } catch { /* ignore */ }
    },
    /** Lower the music while the narrator talks. */
    duck(on) { ducked = on; if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.15) },
    mute(on) { muted = on; if (master) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.05) },
    get muted() { return muted },
    get context() { return ctx },
    /** Where the music (and anything else connected) can be recorded from, for the video. */
    get recordNode() {
      if (!ctx) return null
      if (!streamDest) { streamDest = ctx.createMediaStreamDestination(); master.connect(streamDest) }
      return streamDest
    },
    /** Play a decoded buffer (a voice clip) through the same context, so the video hears it too. */
    get master() { return master },
  }
}
