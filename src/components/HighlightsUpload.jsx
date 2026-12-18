// "Snap the match screens": the player adds up to six pictures (from the gallery or straight from the camera), an AI
// reads the score, goal times and stats, and the result is handed to the parent form to check and send. The score
// stays editable: a misread digit must never be a reason to lose the game.
import { useEffect, useRef, useState } from 'react'
import { useLeague } from '../lib/League.jsx'
import { mergeReadings, readingToStats, readingWeight } from '../lib/highlights.js'
import { shrinkImage } from '../lib/imageResize.js'
import { Field, btnPrimary, btnSecondary, inputCls } from './ui.jsx'

const MAX_PICTURES = 6

/**
 * `uploaderIsHome`: whether the person uploading is the home player of this game (always true for a friendly).
 * `onResult({ hg, ag, stats, blob })` fires after a successful read; `onClear()` when the pictures are removed.
 */
export default function HighlightsUpload({ playerId, pin, uploaderIsHome, hint = '', onResult, onClear }) {
  const { actions } = useLeague()
  const gallery = useRef(null), camera = useRef(null)
  const [left, setLeft] = useState(true) // "I am the team on the left of the screen"
  const [pics, setPics] = useState([]) // [{ file, url }]
  const [run, setRun] = useState({ busy: false, pct: 0, label: '', done: false, warnings: [], error: '' })
  const ready = playerId && pin.length >= 4

  // The reader takes several seconds a picture and gives no progress of its own, so the bar fills steadily towards
  // the end of the current picture's share and jumps ahead when it really finishes. It never claims 100% early.
  const bar = useRef({ index: 0, total: 1, started: 0 })
  useEffect(() => {
    if (!run.busy) return undefined
    const t = setInterval(() => {
      const { index, total, started } = bar.current
      const within = 1 - Math.exp(-(Date.now() - started) / 4000) // eases towards 1 over a few seconds
      setRun((r) => ({ ...r, pct: Math.min(97, Math.round(((index + within * 0.95) / total) * 100)) }))
    }, 200)
    return () => clearInterval(t)
  }, [run.busy])

  const add = (list) => {
    const room = MAX_PICTURES - pics.length
    const files = [...(list || [])].slice(0, Math.max(0, room))
    if (files.length) setPics((p) => [...p, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))])
    for (const ref of [gallery, camera]) if (ref.current) ref.current.value = '' // lets the same picture be chosen again
  }
  const removeAt = (i) => { setPics((p) => p.filter((_, j) => j !== i)); setRun((r) => ({ ...r, done: false, warnings: [], error: '' })); onClear() }
  const clearAll = () => { setPics([]); setRun({ busy: false, pct: 0, label: '', done: false, warnings: [], error: '' }); onClear() }

  const read = async () => {
    const files = pics.map((p) => p.file)
    if (!files.length) return
    setRun({ busy: true, pct: 1, label: '', done: false, warnings: [], error: '' })
    try {
      const readings = [], blobs = []
      for (let i = 0; i < files.length; i++) {
        bar.current = { index: i, total: files.length, started: Date.now() }
        setRun((r) => ({ ...r, label: files.length > 1 ? `Reading picture ${i + 1} of ${files.length}…` : 'Reading your picture…' }))
        const { blob, base64 } = await shrinkImage(files[i])
        try { readings.push(await actions.readHighlights(playerId, pin, base64)); blobs.push(blob) } catch (e) {
          // One bad picture should not lose the others; but if there is only one, say why.
          if (files.length === 1) throw e
          readings.push({ error: e.message }); blobs.push(blob)
        }
      }
      if (readings.every((r) => r?.error)) throw new Error(readings[0].error)
      // Keep the picture that told us the most, since the game stores one.
      const best = readings.reduce((bi, r, i) => (readingWeight(r) > readingWeight(readings[bi]) ? i : bi), 0)
      // The left team is the home side only when the uploader is home and on the left, or away and on the right.
      const out = readingToStats(mergeReadings(readings), { swap: uploaderIsHome !== left })
      const skipped = readings.filter((r) => r?.error).length
      setRun({ busy: false, pct: 100, label: '', done: true, error: '', warnings: [...(skipped ? [`${skipped} picture${skipped === 1 ? '' : 's'} could not be read and ${skipped === 1 ? 'was' : 'were'} skipped.`] : []), ...out.warnings] })
      onResult({ hg: out.hg, ag: out.ag, stats: out.stats, blob: blobs[best] })
    } catch (e) {
      setRun({ busy: false, pct: 0, label: '', done: false, warnings: [], error: e.message })
    }
  }

  return (
    <div className="bg-surface border border-line rounded-[6px] p-4 space-y-3">
      <p className="font-semibold">Snap the match screens <span className="text-ink-muted font-normal">(optional)</span></p>
      <p className="text-ink-muted text-[13px]">Add up to {MAX_PICTURES} pictures of the same game: the results screen plus the stats tabs (Summary, Shooting, Passing, Defending, and Events for goal times). Take them with your camera or pick them from your gallery, then press Read.</p>
      {!ready && <p className="text-live text-[13px]">{hint || 'Pick your name and enter your PIN first.'}</p>}
      <Field label="On the screenshot, my team is on the">
        <select className={inputCls} value={left ? 'left' : 'right'} onChange={(e) => setLeft(e.target.value === 'left')}>
          <option value="left">left</option><option value="right">right</option>
        </select>
      </Field>

      {/* Two inputs: the camera one opens the phone camera directly; the gallery one picks existing files. */}
      <input ref={gallery} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => add(e.target.files)} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnSecondary} disabled={!ready || run.busy || pics.length >= MAX_PICTURES} onClick={() => camera.current?.click()}>Take picture</button>
        <button type="button" className={btnSecondary} disabled={!ready || run.busy || pics.length >= MAX_PICTURES} onClick={() => gallery.current?.click()}>Choose from gallery</button>
      </div>

      {pics.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {pics.map((p, i) => (
            <div key={p.url} className="relative">
              <img src={p.url} alt={`Screenshot ${i + 1}`} className="h-24 rounded-[6px] border border-line" />
              {!run.busy && <button type="button" aria-label={`Remove picture ${i + 1}`} onClick={() => removeAt(i)} className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-bg border border-line text-[13px] leading-none">×</button>}
            </div>
          ))}
        </div>
      )}
      {pics.length > 0 && !run.busy && (
        <div className="flex flex-wrap gap-2 items-center">
          <button type="button" className={btnPrimary} onClick={read}>{run.done ? 'Read again' : `Read ${pics.length} picture${pics.length === 1 ? '' : 's'}`}</button>
          <button type="button" onClick={clearAll} className="text-[13px] text-brand-bright">Remove all</button>
        </div>
      )}

      {run.busy && (
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={run.pct} aria-label="Reading your pictures">
          <div className="flex justify-between text-[13px] text-ink-muted mb-1"><span>{run.label}</span><span>{run.pct}%</span></div>
          <div className="h-2 rounded-[2px] bg-raised overflow-hidden"><div className="h-full bg-lime transition-[width] duration-200" style={{ width: `${run.pct}%` }} /></div>
        </div>
      )}
      {run.done && !run.error && <p role="status" className="text-lime">Read it. Check the score above before you send.</p>}
      {run.warnings.map((w) => <p key={w} className="text-live text-[13px]">{w}</p>)}
      {run.error && <p role="alert" className="text-red-400 text-[13px]">{run.error}</p>}
    </div>
  )
}
