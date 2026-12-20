import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { celebrate } from '../lib/celebrate.js'
const btnPrimary = 'display bg-brand text-ink rounded-[6px] h-12 px-5 tracking-[0.08em] text-[16px] inline-flex items-center justify-center'

// A full-screen draw. Shows the steps revealed so far. The admin gets a "Draw next" button (names shuffle first, then
// the result lands); a viewer just watches whatever arrives. `style` is 'balls' (a lottery ball that settles) or
// 'cards' (face-down cards that flip).
export default function LiveDraw({ title, steps, total, style = 'balls', pool = [], onNext, onClose, children }) {
  const admin = typeof onNext === 'function'
  const [spin, setSpin] = useState(null) // the name shown while shuffling
  const [busy, setBusy] = useState(false)
  const done = steps.length >= total
  const last = steps[steps.length - 1]
  const seen = useRef(steps.length)

  // A viewer sees a new step land: celebrate the last one.
  useEffect(() => {
    if (steps.length > seen.current && steps.length >= total) celebrate({ pieces: 90 })
    seen.current = steps.length
  }, [steps.length, total])
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose?.() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])

  const next = async () => {
    if (busy || done) return
    setBusy(true)
    const names = pool.length ? pool : ['…']
    let i = 0
    const t = setInterval(() => setSpin(names[i++ % names.length]), 85)
    await new Promise((r) => setTimeout(r, style === 'cards' ? 500 : 1500))
    clearInterval(t); setSpin(null)
    await onNext()
    setBusy(false)
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[100] bg-bg text-ink flex flex-col items-center px-4 py-6 overflow-y-auto">
      <button type="button" onClick={onClose} aria-label="Close the draw" className="absolute top-3 right-3 h-11 w-11 grid place-items-center rounded-full bg-raised"><X size={20} /></button>
      <p className="display tracking-[0.25em] text-ink-muted text-[14px] mt-2">LIVE DRAW</p>
      <h2 className="display text-[28px] sm:text-[40px] text-center">{title}</h2>
      <p className="text-ink-muted mb-4">{steps.length} of {total} drawn</p>

      {style === 'cards' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full max-w-3xl mb-4">
          {Array.from({ length: total }, (_, i) => {
            const s = steps[i], isNext = i === steps.length
            return (
              <button key={i} type="button" disabled={!admin || !isNext || busy} onClick={next} aria-label={s ? `${s.title}: ${s.big}` : `Card ${i + 1}, face down`}
                className={`dd-card h-36 rounded-[10px] border-2 p-2 flex flex-col items-center justify-center text-center ${s ? 'dd-flip bg-lime text-bg border-lime' : isNext ? 'bg-brand border-brand-bright animate-pulse' : 'bg-raised border-line'}`}>
                {s ? <><span className="display text-[13px] tracking-[0.15em] opacity-70">{s.title}</span><span className="display text-[24px] leading-tight break-words max-w-full">{s.big}</span>{s.sub && <span className="text-[12px] mt-1">{s.sub}</span>}</>
                  : <span className="display text-[34px] opacity-60">{i + 1}</span>}
              </button>
            )
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center w-full max-w-xl mb-4">
          <div className={`dd-ball ${spin ? 'dd-spin' : last ? 'dd-land' : ''} h-60 w-60 sm:h-72 sm:w-72 rounded-full bg-brand grid place-items-center text-center p-6`} key={spin ? 'spin' : steps.length} aria-live="polite">
            {spin ? <span className="display text-[34px] text-ink/80">{spin}</span>
              : last ? <span><span className="display block text-[16px] tracking-[0.2em] text-[#C9D8FF]">{last.title}</span><span className="display block text-[40px] sm:text-[48px] leading-tight break-words">{last.big}</span>{last.sub && <span className="block text-[14px] mt-1 text-[#C9D8FF]">{last.sub}</span>}</span>
                : <span className="display text-[30px]">{admin ? 'Ready' : 'Waiting for the first draw…'}</span>}
          </div>
        </div>
      )}

      {admin && !done && <button type="button" className={btnPrimary} aria-busy={busy} disabled={busy} onClick={next}>{busy ? 'Drawing…' : steps.length === 0 ? 'Start the draw' : 'Draw next'}</button>}
      {!admin && !done && <p className="text-ink-muted">Watching live. New results appear as they are drawn.</p>}

      {style !== 'cards' && steps.length > 0 && (
        <ol className="w-full max-w-xl mt-5 space-y-1">
          {[...steps].reverse().map((s, i) => (
            <li key={steps.length - i} className="flex items-baseline gap-3 border-b border-line py-1.5"><span className="display text-ink-muted w-24 shrink-0">{s.title}</span><span className="display text-[20px]">{s.big}</span>{s.sub && <span className="text-[13px] text-ink-muted ml-auto text-right">{s.sub}</span>}</li>
          ))}
        </ol>
      )}
      {done && children && <div className="mt-5 flex flex-wrap gap-3 justify-center">{children}</div>}
    </div>,
    document.body,
  )
}
