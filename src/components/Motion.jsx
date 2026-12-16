// Small motion helpers shared by every page. The site animates for everyone, on purpose (the owner's call).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

/**
 * A number that counts to its value: from 0 the first time, then from the old value whenever it changes,
 * so a live result ticks the table's points up in front of you.
 */
export function Count({ value, decimals = 0, signed = false, ms = 1100, delay = 0 }) {
  const [shown, setShown] = useState(0)
  const from = useRef(0)
  const ok = typeof value === 'number' && Number.isFinite(value)
  useEffect(() => {
    if (!ok) return
    const start0 = from.current
    let raf, start
    const tick = (now) => {
      start ??= now
      const k = Math.min(1, (now - start) / ms)
      const v = k >= 1 ? value : start0 + (value - start0) * (1 - Math.pow(2, -10 * k)) // ease-out-expo
      from.current = v; setShown(v)
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    const t = setTimeout(() => { raf = requestAnimationFrame(tick) }, delay)
    return () => { clearTimeout(t); cancelAnimationFrame(raf) }
  }, [value, ok, ms, delay])
  if (!ok) return <>{value ?? '-'}</>
  const n = Number(shown.toFixed(decimals))
  return <span className="tabular-nums">{signed && n > 0 ? '+' : ''}{n.toFixed(decimals)}</span>
}

/**
 * Rows that glide to their new place when the order changes (the FLIP trick: measure, move, play back).
 * Climbers flash lime and fallers flash red. Uses offsetTop, so scrolling the page never fakes a move.
 * Returns ref(key) to put on each row.
 */
export function useFlip(order) {
  const els = useRef(new Map())
  const prev = useRef(new Map())
  const sig = order.join('|')
  useLayoutEffect(() => {
    const now = new Map()
    for (const [k, el] of els.current) now.set(k, el.offsetTop)
    for (const [k, top] of now) {
      const old = prev.current.get(k)
      if (old == null || old === top) continue
      const el = els.current.get(k)
      el.animate([{ transform: `translateY(${old - top}px)` }, { transform: 'translateY(0)' }], { duration: 800, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' })
      const tint = old > top ? 'rgba(184, 243, 58, 0.28)' : 'rgba(255, 64, 83, 0.25)'
      el.animate([{ backgroundColor: tint }, { backgroundColor: 'transparent' }], { duration: 1800, easing: 'ease-out' })
    }
    prev.current = now
  }, [sig])
  return (k) => (el) => { if (el) els.current.set(k, el); else els.current.delete(k) }
}

/** Floating shapes behind a hero banner, like the recaps. Seeded so they do not jump on every render. */
export function Floaters({ seed = 1, count = 6, color = 'currentColor' }) {
  const shapes = useMemo(() => {
    let s = seed * 9301 + 49297
    const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280 }
    return Array.from({ length: count }, (_, i) => ({
      i, size: 40 + Math.floor(r() * 110), left: Math.floor(r() * 100), top: Math.floor(r() * 100),
      ring: r() > 0.5, sq: r() > 0.7, t: 6 + r() * 6, d: -r() * 8, dx: Math.floor(r() * 80 - 40), dy: -20 - Math.floor(r() * 50), rot: Math.floor(r() * 160 - 80),
    }))
  }, [seed, count])
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none">
      {shapes.map((x) => (
        <span key={x.i} className="rc-shape" style={{
          width: x.size, height: x.size, left: `${x.left}%`, top: `${x.top}%`, marginLeft: -x.size / 2, marginTop: -x.size / 2,
          borderRadius: x.sq ? 10 : 9999, opacity: 0.13, ...(x.ring ? { border: `3px solid ${color}` } : { background: color }),
          '--t': `${x.t}s`, '--d': `${x.d}s`, '--dx': `${x.dx}px`, '--dy': `${x.dy}px`, '--rot': `${x.rot}deg`,
        }} />
      ))}
    </div>
  )
}
