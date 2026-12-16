// Voice-over for the recaps. The lines are written in fun.js (`slide.say`); a script records them once
// with a text-to-speech service and saves the mp3 files in public/voice/. The page never talks to that
// service and holds no key: it only looks a line up by its hash and plays the file if one exists.
// No file, or a blocked browser, means silence: the music and the animation carry on regardless.

/** Short stable hash of a line (FNV-1a, 32 bit). The recording script and the browser must agree on it. */
export function hashLine(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** Length of a recorded clip, from its size: the files are constant-bitrate 64 kbps mp3. */
export const clipSeconds = (bytes) => (bytes * 8) / 64000

let manifest = null
/** { hash: seconds } for every clip that exists. Loaded once; empty when there are no recordings yet. */
export function loadVoiceManifest() {
  manifest ??= fetch('/voice/manifest.json').then((r) => (r.ok ? r.json() : { clips: {} })).then((j) => j.clips || {}).catch(() => ({}))
  return manifest
}

/** The clip for a slide, or null: { url, seconds }. */
export function clipFor(clips, say) {
  if (!say) return null
  const h = hashLine(say)
  return clips[h] ? { url: `/voice/${h}.mp3`, seconds: clips[h] } : null
}
