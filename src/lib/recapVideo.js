// Records the recap's best slides as one short video, in the browser: each slide's card drifts in with a slow
// zoom, the synthesised music plays under it and the narrator's clips are mixed in. It takes about as long as
// the video runs, because the browser records it live.
// The container is whatever the phone can write: MP4 where allowed (iPhone, new Chrome), otherwise WebM.
import { loadFonts, renderCard } from './cards.js'
import { createRecapMusic } from './recapSound.js'
import { clipFor } from './voice.js'

const W = 720, H = 1280                 // recorded size; the cards are drawn at 1080x1920 and scaled down
const PICK_PLAYER = ['intro', 'record', 'goals', 'best', 'awards', 'persona', 'final']
const PICK_LEAGUE = ['intro', 'goals', 'champion', 'rounds', 'award-0', 'award-2', 'final']
// H.264 MP4 first (plays in WhatsApp and everywhere). Plain "video/mp4" is only trusted on Safari, where it means H.264;
// elsewhere it can quietly mean VP9 inside an MP4, which many apps refuse. WebM is the honest fallback.
const SAFARI = typeof navigator !== 'undefined' && /^((?!chrome|android).)*safari/i.test(navigator.userAgent)
const MIMES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', ...(SAFARI ? ['video/mp4'] : []), 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']

export const videoSupport = () => typeof MediaRecorder !== 'undefined' && MIMES.some((m) => MediaRecorder.isTypeSupported(m))

/** Which slides go in the video, in order. */
export function pickSlides(slides, isLeague) {
  const keys = isLeague ? PICK_LEAGUE : PICK_PLAYER
  return keys.map((k) => slides.find((s) => s.key === k)).filter(Boolean)
}

export async function renderRecapVideo({ slides, seasonName, isLeague, clips, onProgress }) {
  if (!videoSupport()) throw new Error('This browser cannot record video.')
  await loadFonts()
  const picked = pickSlides(slides, isLeague)
  const music = createRecapMusic()
  if (!(await music.start())) throw new Error('Audio is blocked. Tap again to allow it.')
  const ctx = music.context

  // Draw every card once, and decode the narrator's clips, before the live recording starts.
  const scenes = []
  for (const s of picked) {
    const c = document.createElement('canvas')
    if (s.card) renderCard(c, s.card.kind, s.card.data, 'story')
    else renderCard(c, 'slide', { season: seasonName, tone: s.tone, kicker: s.kicker, big: s.big, sub: s.sub }, 'story')
    let buf = null, secs = 0
    const clip = clipFor(clips, s.say)
    if (clip) { try { buf = await ctx.decodeAudioData(await (await fetch(clip.url)).arrayBuffer()); secs = buf.duration } catch { buf = null } }
    scenes.push({ s, c, buf, dur: Math.max(s.key === 'final' ? 4.5 : 3.4, secs + 0.9) })
  }
  const total = scenes.reduce((t, x) => t + x.dur, 0)

  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')
  const stream = new MediaStream([...cv.captureStream(30).getVideoTracks(), ...music.recordNode.stream.getAudioTracks()])
  const mime = MIMES.find((m) => MediaRecorder.isTypeSupported(m))
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 })
  const chunks = []
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
  const done = new Promise((res) => { rec.onstop = res })
  rec.start(500)

  const t0 = performance.now()
  let idx = -1, sceneStart = 0
  await new Promise((resolve) => {
    const frame = () => {
      const t = (performance.now() - t0) / 1000
      if (t >= total) return resolve()
      let acc = 0, k = 0
      while (k < scenes.length - 1 && t >= acc + scenes[k].dur) { acc += scenes[k].dur; k++ }
      if (k !== idx) {
        idx = k; sceneStart = acc
        music.slide(scenes[k].s.tone)
        const b = scenes[k].buf
        if (b) {
          const src = ctx.createBufferSource(); src.buffer = b; src.connect(music.master)
          setTimeout(() => { src.start(); music.duck(true); setTimeout(() => music.duck(false), b.duration * 1000) }, 350)
        }
      }
      const local = t - sceneStart, sc = scenes[k]
      const z = 1 + 0.07 * (local / sc.dur)                    // slow push-in
      const fade = Math.min(1, local / 0.35)                   // quick fade up from the previous slide
      g.fillStyle = '#0A0D13'; g.fillRect(0, 0, W, H)
      g.globalAlpha = fade
      g.drawImage(sc.c, -(W * (z - 1)) / 2, -(H * (z - 1)) / 2, W * z, H * z)
      g.globalAlpha = 1
      g.fillStyle = '#B8F33A'; g.fillRect(0, H - 8, W * (t / total), 8)  // thin progress line
      onProgress?.(Math.min(1, t / total))
      requestAnimationFrame(frame)
    }
    frame()
  })
  rec.stop(); await done
  music.stop()
  const type = mime.split(';')[0]
  return { blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm', seconds: Math.round(total) }
}
