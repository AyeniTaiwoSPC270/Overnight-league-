import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Share2, X } from 'lucide-react'
import { recapSlides } from '../lib/fun.js'
import { loadFonts, renderCard } from '../lib/cards.js'

// Same flat colours as the PNG card (cards.js TONES), so what you see is what you share.
const TONE = { blue: 'bg-brand text-ink', lime: 'bg-lime text-bg', dark: 'bg-raised text-ink', red: 'bg-live text-ink' }
const SOFT = { blue: 'text-[#C9D8FF]', lime: 'text-[#2B3A08]', dark: 'text-ink-muted', red: 'text-[#FFD0D5]' }

// Full-screen, tap-through recap for one player. Right half / arrow = next, left half = back.
export default function Recap({ rec, seasonName, onClose }) {
  const slides = recapSlides(rec, seasonName)
  const [i, setI] = useState(0)
  const [msg, setMsg] = useState('')
  const canvas = useRef(null)
  const s = slides[i]
  const go = (d) => setI((x) => Math.min(slides.length - 1, Math.max(0, x + d)))

  useEffect(() => {
    const key = (e) => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  // The slide is drawn on a canvas only at the moment someone shares or downloads it.
  const makeBlob = async () => {
    await loadFonts()
    renderCard(canvas.current, 'slide', { season: seasonName, tone: s.tone, kicker: s.kicker, big: s.big, sub: s.sub }, 'story')
    return new Promise((res) => canvas.current.toBlob(res, 'image/png'))
  }
  const fileName = `overnight-league-recap-${rec.name.toLowerCase().replace(/\W+/g, '-')}-${s.key}.png`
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

  return (
    <div className={`fixed inset-0 z-50 flex flex-col ${TONE[s.tone]}`} role="dialog" aria-label={`${rec.name} season recap`}>
      <canvas ref={canvas} className="hidden" />
      <div className="flex gap-1.5 px-4 pt-4">
        {slides.map((x, k) => <span key={x.key} className={`h-1 flex-1 rounded-full ${k <= i ? 'bg-current' : 'bg-current opacity-25'}`} />)}
      </div>
      <div className="flex items-center justify-between px-4 pt-3">
        <span className="display text-[22px] tracking-[0.1em]">OVERNIGHT LEAGUE</span>
        <button onClick={onClose} aria-label="Close recap" className="p-2"><X size={26} strokeWidth={1.75} /></button>
      </div>
      <div className="flex-1 relative flex flex-col items-center justify-center text-center px-6">
        {/* Invisible tap zones: left half back, right half forward. */}
        <button className="absolute inset-y-0 left-0 w-1/2" onClick={() => go(-1)} aria-label="Previous slide" />
        <button className="absolute inset-y-0 right-0 w-1/2" onClick={() => go(1)} aria-label="Next slide" />
        <p className={`display text-[22px] sm:text-[28px] tracking-[0.25em] uppercase ${SOFT[s.tone]}`}>{s.kicker}</p>
        <p className="display uppercase leading-[0.95] my-4 text-[clamp(56px,16vw,150px)] break-words max-w-full">{s.big}</p>
        <p className={`text-[17px] sm:text-[22px] font-semibold max-w-[28ch] ${SOFT[s.tone]}`}>{s.sub}</p>
      </div>
      <div className="px-4 pb-6 flex flex-col items-center gap-2">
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
