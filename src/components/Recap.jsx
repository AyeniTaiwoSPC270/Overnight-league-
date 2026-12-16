import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Share2, X } from 'lucide-react'
import { loadFonts, renderCard } from '../lib/cards.js'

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

const PILL = { W: 'bg-lime text-bg', D: 'bg-draw text-bg', L: 'bg-live text-ink' }

// The animated detail under the headline. Each kind staggers its pieces with --d.
function Extra({ extra, tone }) {
  if (!extra) return null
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

// Full-screen, tap-through story. Auto-advances like Spotify/Instagram: the bar at the top fills, then the next
// slide wipes in. Tap right/left to skip, hold anywhere to pause. `slides` come from recapSlides or leagueSlides.
export default function Recap({ slides, title, seasonName, onClose }) {
  const [i, setI] = useState(0)
  const [prev, setPrev] = useState(null)
  const [paused, setPaused] = useState(false)
  const [msg, setMsg] = useState('')
  const canvas = useRef(null)
  const down = useRef({ t: 0, x: 0 })
  const s = slides[i]
  const go = (d) => setI((cur) => {
    const n = Math.min(slides.length - 1, Math.max(0, cur + d))
    if (n !== cur) setPrev(slides[cur].tone)
    return n
  })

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
  const ms = s.ms || (s.extra?.type === 'table' ? 9000 : 6000)
  const isTable = s.extra?.type === 'table'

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
        <button onClick={onClose} aria-label="Close recap" className="p-2"><X size={26} strokeWidth={1.75} /></button>
      </div>

      <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-6 touch-manipulation" {...press} data-testid="story">
        <p key={`k${i}`} className={`rc-kicker display text-[22px] sm:text-[28px] uppercase ${SOFT[s.tone]}`}>{s.kicker}</p>
        {!isTable && <p key={`b${i}`} className="rc-slam display uppercase leading-[0.95] my-4 text-[clamp(56px,16vw,150px)] break-words max-w-full" style={{ '--d': '0.35s' }}><CountText text={s.big} /></p>}
        {s.sub && !s.hideSub && <p key={`u${i}`} className={`rc-rise text-[17px] sm:text-[22px] font-semibold max-w-[30ch] ${SOFT[s.tone]}`} style={{ '--d': '1.1s' }}>{s.sub}</p>}
        <div key={`e${i}`} className="w-full flex flex-col items-center"><Extra extra={s.extra} tone={s.tone} /></div>
      </div>

      <div className="relative z-10 px-4 pb-6 flex flex-col items-center gap-2">
        <div className="flex gap-2 items-center">
          <button onClick={() => go(-1)} disabled={i === 0} className="p-3 disabled:opacity-30" aria-label="Back"><ChevronLeft size={24} /></button>
          <button onClick={share} className="display border-2 border-current rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center gap-2"><Share2 size={18} strokeWidth={1.75} /> Share slide</button>
          <button onClick={download} className="display border-2 border-current rounded-[6px] h-11 px-4 tracking-[0.08em] inline-flex items-center gap-2"><Download size={18} strokeWidth={1.75} /> Save</button>
          <button onClick={() => go(1)} disabled={i === slides.length - 1} className="p-3 disabled:opacity-30" aria-label="Next"><ChevronRight size={24} /></button>
        </div>
        {msg && <p className="text-[13px]">{msg}</p>}
      </div>
    </div>
  )
}
