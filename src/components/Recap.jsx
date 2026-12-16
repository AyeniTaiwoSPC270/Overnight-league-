import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Film, Share2, Volume2, VolumeX, X } from 'lucide-react'
import { loadFonts, renderCard } from '../lib/cards.js'
import { createRecapMusic } from '../lib/recapSound.js'
import { clipFor, loadVoiceManifest } from '../lib/voice.js'
import { renderRecapVideo, videoSupport } from '../lib/recapVideo.js'

// Same flat colours as the PNG card (cards.js TONES), so what you see is what you share.
const TONE = { blue: 'bg-brand text-ink', lime: 'bg-lime text-bg', dark: 'bg-raised text-ink', red: 'bg-live text-ink' }
const TONE_HEX = { blue: '#2A5FF0', lime: '#B8F33A', dark: '#1B2330', red: '#FF4053' }
const SOFT = { blue: 'text-[#C9D8FF]', lime: 'text-[#2B3A08]', dark: 'text-ink-muted', red: 'text-[#FFD0D5]' }
const CONFETTI = ['#B8F33A', '#F3F6FA', '#2A5FF0', '#FF4053', '#FFD23F']

// A tiny seeded random so a slide's shapes sit in the same place every time it is shown.
const rng = (seed) => { let x = seed * 9301 + 49297; return () => ((x = (x * 9301 + 49297) % 233280) / 233280) }

// Counts every number inside `text` up from zero ("17-3-1", "+45", "9.98"), then settles on the real text.
function CountText({ text, delay = 0.45, ms = 1500 }) {
  const [p, setP] = useState(0)
  useEffect(() => {
    let raf, start
    const t = setTimeout(() => {
      const tick = (now) => {
        start ??= now
        const k = Math.min(1, (now - start) / ms)
        setP(1 - Math.pow(2, -10 * k)) // ease-out-expo: fast start, soft landing
        if (k < 1) raf = requestAnimationFrame(tick); else setP(1)
      }
      raf = requestAnimationFrame(tick)
    }, delay * 1000)
    return () => { clearTimeout(t); cancelAnimationFrame(raf) }
  }, [text, delay, ms])
  return <span className="tabular-nums">{p >= 1 ? text : text.replace(/\d+/g, (n) => String(Math.round(Number(n) * p)))}</span>
}

function Shapes({ seed, tone }) {
  const shapes = useMemo(() => {
    const r = rng(seed + 3)
    return Array.from({ length: 7 }, (_, i) => {
      const size = 60 + Math.floor(r() * 150)
      return { i, size, left: Math.floor(r() * 100), top: Math.floor(r() * 100), ring: r() > 0.5, sq: r() > 0.7, t: 7 + r() * 7, d: -r() * 8, dx: Math.floor(r() * 80 - 40), dy: -30 - Math.floor(r() * 70), rot: Math.floor(r() * 160 - 80) }
    })
  }, [seed])
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
      <span className="rc-glow bg-current" style={{ width: 420, height: 420, left: '-120px', top: '8%' }} />
      <span className="rc-glow bg-current" style={{ width: 300, height: 300, right: '-90px', bottom: '10%', animationDelay: '-2s' }} />
      {shapes.map((s) => (
        <span key={s.i} className="rc-shape" style={{
          width: s.size, height: s.size, left: `${s.left}%`, top: `${s.top}%`, '--t': `${s.t}s`, '--d': `${s.d}s`, '--dx': `${s.dx}px`, '--dy': `${s.dy}px`, '--rot': `${s.rot}deg`,
          borderRadius: s.sq ? '14px' : '9999px', border: s.ring ? '4px solid currentColor' : 'none', background: s.ring ? 'transparent' : 'currentColor', opacity: s.ring ? 0.14 : 0.08,
        }} />
      ))}
      <span className="sr-only">{tone}</span>
    </div>
  )
}

function Confetti({ seed }) {
  const bits = useMemo(() => {
    const r = rng(seed + 11)
    return Array.from({ length: 42 }, (_, i) => ({ i, left: Math.floor(r() * 100), w: 6 + Math.floor(r() * 8), h: 10 + Math.floor(r() * 14), c: CONFETTI[Math.floor(r() * CONFETTI.length)], t: 3 + r() * 3, d: -r() * 6, cx: Math.floor(r() * 120 - 60), cr: Math.floor(360 + r() * 900) }))
  }, [seed])
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
      {bits.map((b) => <span key={b.i} className="rc-confetti" style={{ left: `${b.left}%`, width: b.w, height: b.h, background: b.c, '--t': `${b.t}s`, '--d': `${b.d}s`, '--cx': `${b.cx}px`, '--cr': `${b.cr}deg` }} />)}
    </div>
  )
}


const LIME = '#B8F33A'
const STEP = 700 // ms per slot in the race: ~15 seconds for a 21-slot season

// The title race. One frame per slot; rows keep their DOM node and only move, so the browser animates the overtakes.
// The clock stops while paused (hold the screen), the same moment the CSS animations stop.
function Race({ extra, paused }) {
  const { frames, highlight } = extra
  const [t, setT] = useState(0)
  const stopped = useRef(paused)
  stopped.current = paused
  useEffect(() => {
    const id = setInterval(() => { if (!stopped.current) setT((x) => x + 80) }, 80)
    return () => clearInterval(id)
  }, [])
  const fi = Math.min(frames.length - 1, Math.max(0, Math.floor((t - 500) / STEP)))
  const frame = frames[fi]
  const maxPts = Math.max(1, ...frames[frames.length - 1].rows.map((r) => r.pts))
  const ROW = 46
  const rows = [...frame.rows].sort((a, b) => (a.id < b.id ? -1 : 1))
  return (
    <div className="w-full max-w-sm mt-3">
      <div className="flex items-end justify-between mb-2">
        <span className="display text-[20px] tracking-[0.2em] opacity-80">SLOT</span>
        <span className="display text-[64px] leading-[56px] tabular-nums">{frame.slot}<span className="text-[24px] opacity-60"> / {frames[frames.length - 1].slot}</span></span>
      </div>
      <div className="relative" style={{ height: rows.length * ROW }}>
        {rows.map((r) => {
          const lead = highlight ? r.id === highlight : r.pos === 1
          return (
            <div key={r.id} className="absolute left-0 right-0 flex items-center gap-2 px-2" style={{ height: ROW - 6, transform: `translateY(${(r.pos - 1) * ROW}px)`, transition: 'transform 0.6s cubic-bezier(0.3, 0.8, 0.3, 1)' }}>
              <span className="display w-5 text-[18px] text-left tabular-nums">{r.pos}</span>
              <span className={`display w-[88px] text-left text-[20px] tracking-[0.05em] uppercase truncate ${lead ? 'text-lime' : ''}`}>{r.name}</span>
              <span className="flex-1 h-5 rounded-[3px] bg-white/10 overflow-hidden"><span className={`block h-full rounded-[3px] ${lead ? 'bg-lime' : 'bg-white/65'}`} style={{ width: `${Math.max(1.5, (r.pts / maxPts) * 100)}%`, transition: 'width 0.6s cubic-bezier(0.3, 0.8, 0.3, 1)' }} /></span>
              <span className="display w-8 text-right text-[22px] tabular-nums">{r.pts}</span>
            </div>
          )
        })}
      </div>
      <div className="h-14 mt-2 flex flex-col items-center justify-center gap-1" aria-live="polite">
        {frame.events.map((e) => <p key={`${fi}-${e.type}`} className={`rc-pop display text-[20px] tracking-[0.08em] uppercase px-3 py-0.5 rounded-[3px] ${e.type === 'clinch' ? 'bg-lime text-bg' : 'bg-white/15'}`}>{e.text}</p>)}
      </div>
    </div>
  )
}

// Line chart of points after every slot; the lines draw themselves left to right (stroke-dashoffset), then the names appear.
function Lines({ extra }) {
  const { frames, champion, highlight } = extra
  const W = 330, H = 230, PADR = 64, PADL = 6
  const maxPts = Math.max(1, ...frames[frames.length - 1].rows.map((r) => r.pts))
  const x = (i) => PADL + (i / (frames.length - 1)) * (W - PADL - PADR)
  const y = (v) => H - 14 - (v / maxPts) * (H - 30)
  const ids = frames[0].rows.map((r) => r.id)
  const line = (id) => frames.map((f, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(f.rows.find((r) => r.id === id).pts).toFixed(1)}`).join(' ')
  const last = frames[frames.length - 1].rows
  // Nudge end labels apart so neighbouring names stay readable.
  const labels = [...last].sort((a, b) => y(a.pts) - y(b.pts)); let prevY = -99
  const place = new Map(labels.map((r) => { const yy = Math.max(y(r.pts), prevY + 13); prevY = yy; return [r.id, yy] }))
  const star = highlight || champion
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-sm mt-4" role="img" aria-label="Points after every slot">
      {[0.25, 0.5, 0.75, 1].map((g) => <line key={g} x1={PADL} x2={W - PADR} y1={y(maxPts * g)} y2={y(maxPts * g)} stroke="currentColor" strokeOpacity="0.12" />)}
      {ids.filter((id) => id !== star).map((id, k) => <path key={id} d={line(id)} pathLength="1" fill="none" stroke="currentColor" strokeOpacity="0.4" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="rc-draw" style={{ '--d': `${0.4 + k * 0.1}s` }} />)}
      <path d={line(star)} pathLength="1" fill="none" stroke={LIME} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="rc-draw" style={{ '--d': '0.3s' }} />
      {last.map((r) => <text key={r.id} x={W - PADR + 6} y={place.get(r.id) + 4} fontSize="11" fontWeight="700" fill={r.id === star ? LIME : 'currentColor'} fillOpacity={r.id === star ? 1 : 0.7} className="rc-fade" style={{ '--d': '4.4s' }}>{r.name.toUpperCase()}</text>)}
      {[1, Math.ceil(frames.length / 2), frames.length].map((n) => <text key={n} x={x(n - 1)} y={H} fontSize="10" textAnchor={n === 1 ? 'start' : n === frames.length ? 'end' : 'middle'} fill="currentColor" fillOpacity="0.55">{n === 1 ? 'Slot 1' : n}</text>)}
    </svg>
  )
}

// One player's league position after every slot (1st at the top): the rollercoaster, with the high and the low marked.
function Path({ extra }) {
  const { points, size, peak, low } = extra
  const W = 330, H = 230, PAD = 18
  const x = (i) => PAD + (i / (points.length - 1)) * (W - PAD * 2)
  const y = (pos) => PAD + ((pos - 1) / Math.max(1, size - 1)) * (H - PAD * 2 - 8)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.pos).toFixed(1)}`).join(' ')
  const idx = (m) => points.findIndex((p) => p.slot === m.slot)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-sm mt-4" role="img" aria-label="League position after every slot">
      {Array.from({ length: size }, (_, k) => <line key={k} x1={PAD} x2={W - PAD} y1={y(k + 1)} y2={y(k + 1)} stroke="currentColor" strokeOpacity={k === 0 ? 0.3 : 0.1} />)}
      <text x={PAD} y={y(1) - 5} fontSize="10" fill="currentColor" fillOpacity="0.6">1st</text>
      <text x={PAD} y={y(size) + 13} fontSize="10" fill="currentColor" fillOpacity="0.6">{size}th</text>
      <path d={d} pathLength="1" fill="none" stroke={LIME} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="rc-draw" style={{ '--d': '0.3s', '--dur': '4s' }} />
      {[[peak, 'Peak'], [low, 'Low']].map(([m, t]) => (
        <g key={t} className="rc-fade" style={{ '--d': '4.3s' }}>
          <circle cx={x(idx(m))} cy={y(m.pos)} r="7" fill={LIME} />
          <text x={Math.min(W - 54, Math.max(8, x(idx(m)) - 22))} y={y(m.pos) + (t === 'Peak' ? 22 : -12)} fontSize="12" fontWeight="700" fill="currentColor">{t}: {m.pos}</text>
        </g>))}
    </svg>
  )
}

const PILL = { W: 'bg-lime text-bg', D: 'bg-draw text-bg', L: 'bg-live text-ink' }

// The animated detail under the headline. Each kind staggers its pieces with --d.
function Extra({ extra, tone, paused, card, seasonName }) {
  if (!extra) return null
  if (extra.type === 'wrapped') return <Wrapped card={card} seasonName={seasonName} />
  if (extra.type === 'race') return <Race extra={extra} paused={paused} />
  if (extra.type === 'lines') return <Lines extra={extra} />
  if (extra.type === 'path') return <Path extra={extra} />
  if (extra.type === 'pills') {
    return <div className="flex gap-2 mt-6">{extra.form.map((f, k) => <span key={k} className={`rc-pop display w-11 h-11 rounded-[4px] inline-flex items-center justify-center text-[22px] ${PILL[f]}`} style={{ '--d': `${1.3 + k * 0.12}s` }}>{f}</span>)}</div>
  }
  if (extra.type === 'bars') {
    return (
      <div className="mt-6 w-full max-w-sm space-y-2.5 text-left">
        {extra.rows.map((r, k) => (
          <div key={r.label} className="rc-rise" style={{ '--d': `${1.2 + k * 0.15}s` }}>
            <div className="flex justify-between text-[14px] font-semibold"><span>{r.label}</span><span className="tabular-nums"><CountText text={String(r.value)} delay={1.3 + k * 0.15} /></span></div>
            <div className="h-3 rounded-full bg-current/20 overflow-hidden"><div className="rc-grow h-full rounded-full bg-current" style={{ width: `${Math.max(2, (r.value / Math.max(1, r.max)) * 100)}%`, '--d': `${1.3 + k * 0.15}s` }} /></div>
          </div>
        ))}
      </div>
    )
  }
  if (extra.type === 'list') {
    return <ul className="mt-6 space-y-2 text-left">{extra.items.map((t, k) => <li key={t + k} className="rc-slide-in display text-[22px] sm:text-[26px] tracking-[0.08em] uppercase" style={{ '--d': `${1.2 + k * 0.18}s` }}>{t}</li>)}</ul>
  }
  if (extra.type === 'table') {
    return (
      <ol className="w-full max-w-sm space-y-1 text-left" aria-label="Final table">
        {extra.rows.map((r, k) => (
          <li key={r.name} className={`rc-slide-in flex items-center gap-3 px-3 py-1.5 rounded-[4px] ${k === 0 ? 'bg-lime text-bg' : 'bg-black/25'}`} style={{ '--d': `${0.5 + k * 0.16}s` }}>
            <span className="display w-6 text-[20px]">{r.pos}</span>
            <span className="display flex-1 text-[22px] tracking-[0.06em] uppercase">{r.name}</span>
            <span className="text-[13px] opacity-80 tabular-nums">{r.gd > 0 ? '+' : ''}{r.gd}</span>
            <span className="display w-10 text-right text-[24px]"><CountText text={String(r.pts)} delay={0.6 + k * 0.16} ms={1100} /></span>
          </li>
        ))}
      </ol>
    )
  }
  return null
}

// The whole season on one card: the very same canvas drawing that Share and Save produce, shown as a picture.
function Wrapped({ card, seasonName }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let live = true
    loadFonts().then(() => {
      const c = document.createElement('canvas')
      renderCard(c, card.kind, card.data, 'story')
      if (live) setSrc(c.toDataURL('image/png'))
    })
    return () => { live = false }
  }, [card, seasonName])
  return src ? <img src={src} alt="Your season on one card" className="rc-pop max-h-[58vh] w-auto rounded-[6px] shadow-2xl mt-2" style={{ '--d': '0.3s' }} /> : <p className="mt-6">Drawing your card…</p>
}

// Full-screen, tap-through story. Auto-advances like Spotify/Instagram: the bar at the top fills, then the next
// slide wipes in. Tap right/left to skip, hold anywhere to pause. `slides` come from recapSlides or leagueSlides.
export default function Recap({ slides, title, seasonName, onClose, startAt = null }) {
  const [i, setI] = useState(() => Math.max(0, slides.findIndex((x) => x.key === startAt)))
  const [prev, setPrev] = useState(null)
  const [paused, setPaused] = useState(false)
  const [msg, setMsg] = useState('')
  const canvas = useRef(null)
  const down = useRef({ t: 0, x: 0 })
  const s = slides[i]
  // Sound: the synthesised soundtrack, plus the narrator's recorded line for the slide when one exists.
  // Muting is remembered. Every failure is silent: no sound never stops the story.
  const music = useRef(null), voice = useRef(null)
  const [muted, setMuted] = useState(() => { try { return localStorage.getItem('ol-recap-muted') === '1' } catch { return false } })
  const [clips, setClips] = useState({})
  const [video, setVideo] = useState(null) // { state: 'recording'|'ready'|'error', pct, blob, ext, text }
  const clip = clipFor(clips, s.say)
  const go = (d) => setI((cur) => {
    const n = Math.min(slides.length - 1, Math.max(0, cur + d))
    if (n !== cur) setPrev(slides[cur].tone)
    return n
  })

  useEffect(() => {
    let live = true
    loadVoiceManifest().then((c) => live && setClips(c))
    const m = createRecapMusic(); music.current = m
    m.mute(muted); m.start()
    return () => { live = false; voice.current?.pause(); m.stop(); music.current = null }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // On every slide: the music changes colour with a hit, and the narrator reads the line once the headline has landed.
  useEffect(() => {
    music.current?.slide(s.tone)
    voice.current?.pause(); music.current?.duck(false)
    if (!clip) return undefined
    const a = new Audio(clip.url); voice.current = a; a.muted = muted
    a.onplaying = () => music.current?.duck(true)
    a.onended = () => music.current?.duck(false)
    const t = setTimeout(() => { a.play().catch(() => {}) }, 450)
    return () => { clearTimeout(t); a.pause(); music.current?.duck(false) }
  }, [i, clip?.url]) // eslint-disable-line react-hooks/exhaustive-deps

  // Holding the screen pauses the narrator too.
  useEffect(() => { const a = voice.current; if (!a) return; if (paused) a.pause(); else if (a.currentTime > 0 && !a.ended) a.play().catch(() => {}) }, [paused])

  const toggleMute = () => {
    const n = !muted; setMuted(n)
    try { localStorage.setItem('ol-recap-muted', n ? '1' : '0') } catch { /* private mode */ }
    music.current?.mute(n); if (voice.current) voice.current.muted = n
    if (!n) music.current?.start()
  }

  useEffect(() => {
    const key = (e) => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose]) // eslint-disable-line react-hooks/exhaustive-deps

  // A short press moves a slide; holding pauses. Decided on release so a hold never also skips.
  const press = { onPointerDown: (e) => { down.current = { t: Date.now(), x: e.clientX }; setPaused(true) },
    onPointerUp: (e) => { setPaused(false); if (Date.now() - down.current.t < 260) go(e.clientX < window.innerWidth / 2 ? -1 : 1) },
    onPointerLeave: () => setPaused(false), onPointerCancel: () => setPaused(false) }

  // The slide is drawn on a canvas only at the moment someone shares or downloads it.
  const makeBlob = async () => {
    await loadFonts()
    if (s.card) renderCard(canvas.current, s.card.kind, s.card.data, 'story')
    else renderCard(canvas.current, 'slide', { season: seasonName, tone: s.tone, kicker: s.kicker, big: s.big, sub: s.sub }, 'story')
    return new Promise((res) => canvas.current.toBlob(res, 'image/png'))
  }
  // A video is recorded live in the browser (src/lib/recapVideo.js). It needs a tap to start, and a second tap to share it,
  // because a browser only lets you share straight after a tap and the recording takes about 25 seconds.
  const makeVideo = async () => {
    setVideo({ state: 'recording', pct: 0 }); setMsg('')
    music.current?.mute(true); voice.current?.pause()
    try {
      const out = await renderRecapVideo({ slides, seasonName, isLeague: title === 'League', clips, onProgress: (pct) => setVideo({ state: 'recording', pct }) })
      setVideo({ state: 'ready', ...out })
    } catch (e) { setVideo({ state: 'error', text: e.message || 'Could not make the video.' }) }
    finally { music.current?.mute(muted) }
  }
  const videoName = () => `overnight-league-${title.toLowerCase().replace(/\W+/g, '-')}-${seasonName.toLowerCase().replace(/\W+/g, '-')}.${video.ext}`
  const saveVideo = () => {
    const url = URL.createObjectURL(video.blob)
    const a = document.createElement('a'); a.href = url; a.download = videoName(); a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  const shareVideo = async () => {
    try {
      const file = new File([video.blob], videoName(), { type: video.blob.type })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Overnight League' })
      else { saveVideo(); setMsg('Sharing is not available here, so the video was saved.') }
    } catch (e) { if (e.name !== 'AbortError') setMsg('Could not share. Use Save video instead.') }
  }
  const fileName = `overnight-league-recap-${title.toLowerCase().replace(/\W+/g, '-')}-${s.key}.png`
  const download = async () => {
    const url = URL.createObjectURL(await makeBlob())
    const a = document.createElement('a'); a.href = url; a.download = fileName; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const share = async () => {
    try {
      const file = new File([await makeBlob()], fileName, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Overnight League' }); setMsg('') }
      else { await download(); setMsg('Sharing is not available here, so the slide was downloaded.') }
    } catch (e) { if (e.name !== 'AbortError') setMsg('Could not share. Use Download instead.') }
  }
  // A slide waits for its narrator: long enough for the line plus a beat, never shorter than its own timing.
  const base = s.ms || (s.extra?.type === 'table' ? 9000 : 6000)
  const ms = clip ? Math.max(base, (clip.seconds + 1.5) * 1000) : base
  // The table and the race are the content, so their headline and sub-line stay off the screen (the shared PNG still has them).
  const bare = s.extra?.type === 'table' || s.extra?.type === 'race'

  return (
    <div className={`fixed inset-0 z-50 flex flex-col overflow-hidden select-none ${TONE[s.tone]} ${paused ? 'rc-paused' : ''}`} role="dialog" aria-label={`${title} season recap`}>
      <canvas ref={canvas} className="hidden" />
      {/* Wipe: the previous slide's colour slides away to reveal this one. */}
      {prev && prev !== s.tone && <div key={`w${i}`} className="rc-wipe absolute inset-0 z-20 pointer-events-none" style={{ background: TONE_HEX[prev] }} />}
      <Shapes key={`s${i}`} seed={i + 1} tone={s.tone} />
      {s.confetti && <Confetti key={`c${i}`} seed={i + 1} />}

      <div className="relative z-10 flex gap-1.5 px-4 pt-4">
        {slides.map((x, k) => (
          <span key={x.key} className="h-1 flex-1 rounded-full bg-current/25 overflow-hidden">
            {k < i && <span className="block h-full w-full bg-current" />}
            {k === i && <span key={i} className="rc-fill block h-full w-full bg-current" style={{ '--dur': `${ms}ms` }} onAnimationEnd={() => go(1)} />}
          </span>
        ))}
      </div>
      <div className="relative z-10 flex items-center justify-between px-4 pt-3">
        <span className="display text-[22px] tracking-[0.1em]">OVERNIGHT LEAGUE</span>
        <span className="flex items-center">
          <button onClick={toggleMute} aria-label={muted ? 'Sound on' : 'Sound off'} aria-pressed={muted} className="p-2">{muted ? <VolumeX size={24} strokeWidth={1.75} /> : <Volume2 size={24} strokeWidth={1.75} />}</button>
          <button onClick={onClose} aria-label="Close recap" className="p-2"><X size={26} strokeWidth={1.75} /></button>
        </span>
      </div>

      <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-6 touch-manipulation" {...press} data-testid="story">
        <p key={`k${i}`} className={`rc-kicker display text-[22px] sm:text-[28px] uppercase ${SOFT[s.tone]}`}>{s.kicker}</p>
        {!bare && <p key={`b${i}`} className="rc-slam display uppercase leading-[0.95] my-4 text-[clamp(56px,16vw,150px)] break-words max-w-full" style={{ '--d': '0.35s' }}><CountText text={s.big} /></p>}
        {s.sub && !s.hideSub && !bare && <p key={`u${i}`} className={`rc-rise text-[17px] sm:text-[22px] font-semibold max-w-[30ch] ${SOFT[s.tone]}`} style={{ '--d': '1.1s' }}>{s.sub}</p>}
        <div key={`e${i}`} className="w-full flex flex-col items-center"><Extra extra={s.extra} tone={s.tone} paused={paused} card={s.card} seasonName={seasonName} /></div>
      </div>

      <div className="relative z-10 px-4 pb-6 flex flex-col items-center gap-2">
        <div className="flex gap-2 items-center">
          <button onClick={() => go(-1)} disabled={i === 0} className="p-3 disabled:opacity-30" aria-label="Back"><ChevronLeft size={24} /></button>
          <button onClick={share} className="display border-2 border-current rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center gap-2"><Share2 size={18} strokeWidth={1.75} /> Share slide</button>
          <button onClick={download} className="display border-2 border-current rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center gap-2"><Download size={18} strokeWidth={1.75} /> Save</button>
          <button onClick={() => go(1)} disabled={i === slides.length - 1} className="p-3 disabled:opacity-30" aria-label="Next"><ChevronRight size={24} /></button>
        </div>
        {s.key === 'final' && videoSupport() && (
          <div className="flex gap-2 items-center">
            {(!video || video.state === 'error') && <button onClick={makeVideo} className="display border-2 border-current rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center gap-2"><Film size={18} strokeWidth={1.75} /> Make a video</button>}
            {video?.state === 'recording' && <p className="display tracking-[0.08em]">Recording {Math.round(video.pct * 100)}% · keep this open</p>}
            {video?.state === 'ready' && <>
              <button onClick={shareVideo} className="display border-2 border-current rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center gap-2"><Share2 size={18} strokeWidth={1.75} /> Share video</button>
              <button onClick={saveVideo} className="display border-2 border-current rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center gap-2"><Download size={18} strokeWidth={1.75} /> Save video</button>
            </>}
          </div>
        )}
        {video?.state === 'error' && <p className="text-[13px]">{video.text}</p>}
        {msg && <p className="text-[13px]">{msg}</p>}
      </div>
    </div>
  )
}
