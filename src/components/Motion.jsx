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

// Rows that already have their own entrance (league table rows, recap pieces) are left alone.
const OWN = /(^|\s)(mo-row|mo-pop|mo-bar|rc-[a-z-]+)(\s|$)/
const MAX_STAGGER = 14

/** The list inside a card: table rows, or the children of the card body (looking through single wrappers). */
function listOf(card) {
  if (card.hasAttribute('data-mo-list')) return [...card.children]
  const rows = [...card.querySelectorAll('tbody')].flatMap((tb) => [...tb.children])
  if (rows.length) return rows
  let body = card.querySelector(':scope > div:last-child')
  for (let depth = 0; body && body.children.length === 1 && depth < 3; depth++) body = body.children[0]
  return body && body.children.length >= 2 ? [...body.children] : []
}

/**
 * Site-wide motion, set up once per page by the Layout. Each card waits until it scrolls into view, then rises in
 * and its rows follow one after another. Cards reached later in a scroll come in at once (no leftover delay),
 * and rows added later by a live update slide in on their own.
 */
export function useSiteMotion(key) {
  useEffect(() => {
    const main = document.querySelector('main.mo-page')
    if (!main || typeof IntersectionObserver === 'undefined') return undefined
    document.documentElement.classList.add('mo-js')
    const start = performance.now()
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        if (performance.now() - start > 900) e.target.classList.add('mo-late')
        e.target.classList.add('mo-seen')
        io.unobserve(e.target); waiting.delete(e.target)
      }
    }, { rootMargin: '0px' })
    // A jump (End key, an anchor, fast flick) can carry the page past a card without it ever being on screen, and
    // the observer only reports changes. Anything already scrolled past is shown at once, so nothing stays blank.
    const waiting = new Set()
    let frame = 0
    const sweep = () => {
      frame = 0
      for (const el of waiting) if (el.getBoundingClientRect().bottom < 0) { el.classList.add('mo-late', 'mo-seen'); io.unobserve(el); waiting.delete(el) }
    }
    const onScroll = () => { if (!frame && waiting.size) frame = requestAnimationFrame(sweep) }
    window.addEventListener('scroll', onScroll, { passive: true })
    const mark = (el, i) => {
      if (OWN.test(el.className?.baseVal ?? el.className ?? '')) return
      el.classList.add('mo-item'); el.style.setProperty('--i', Math.min(i, MAX_STAGGER))
    }
    const tagged = new WeakSet()
    const tag = (card) => {
      if (tagged.has(card)) return // per effect run: a card tagged by a previous run's (now disconnected) observer must be re-observed
      tagged.add(card)
      card.dataset.mo = '1'
      listOf(card).forEach(mark)
      io.observe(card); waiting.add(card)
    }
    const SEL = '.mo-card, [data-mo-list]'
    main.querySelectorAll(SEL).forEach(tag)
    const mo = new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue
        if (n.matches(SEL)) tag(n)
        n.querySelectorAll(SEL).forEach(tag)
        // A new row in a list that was already staggered: let it slide in by itself.
        if (!n.classList.contains('mo-item') && [...(n.parentElement?.children || [])].some((s) => s !== n && s.classList.contains('mo-item'))) mark(n, 0)
      }
    })
    mo.observe(main, { childList: true, subtree: true })
    return () => { io.disconnect(); mo.disconnect(); window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [key])
}
