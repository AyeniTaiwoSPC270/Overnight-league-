// "Snap the match highlights screen": the player picks a screenshot, it is shrunk, an AI reads the score, goal times
// and stats, and the result is handed to the parent form to check and send. The score stays editable: a misread digit
// must never be a reason to lose the game.
import { useRef, useState } from 'react'
import { useLeague } from '../lib/League.jsx'
import { mergeReadings, readingToStats, readingWeight } from '../lib/highlights.js'
import { shrinkImage } from '../lib/imageResize.js'
import { Field, inputCls } from './ui.jsx'

/**
 * `uploaderIsHome`: whether the person uploading is the home player of this game (always true for a friendly).
 * `onResult({ hg, ag, stats, blob })` fires after a successful read; `onClear()` when the picture is removed.
 */
export default function HighlightsUpload({ playerId, pin, uploaderIsHome, onResult, onClear }) {
  const { actions } = useLeague()
  const input = useRef(null)
  const [left, setLeft] = useState(true) // "I am the team on the left of the screen"
  const [state, setState] = useState({ busy: false, previews: [], progress: '', warnings: [], error: '', done: false })
  const ready = playerId && pin.length >= 4

  // Up to six pictures of one game (results, stats, highlights). Each is read on its own, then merged.
  const pick = async (fileList) => {
    const files = [...(fileList || [])].slice(0, 6)
    if (!files.length) return
    setState({ busy: true, previews: files.map((f) => URL.createObjectURL(f)), progress: '', warnings: [], error: '', done: false })
    try {
      const readings = [], blobs = []
      for (let i = 0; i < files.length; i++) {
        setState((s) => ({ ...s, progress: files.length > 1 ? `Reading picture ${i + 1} of ${files.length}…` : '' }))
        const { blob, base64 } = await shrinkImage(files[i])
        try { readings.push(await actions.readHighlights(playerId, pin, base64)); blobs.push(blob) } catch (e) {
          // One bad picture should not lose the others; but if every one fails, say why.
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
      setState((s) => ({ ...s, busy: false, progress: '', done: true, warnings: [...(skipped ? [`${skipped} picture${skipped === 1 ? '' : 's'} could not be read and ${skipped === 1 ? 'was' : 'were'} skipped.`] : []), ...out.warnings] }))
      onResult({ hg: out.hg, ag: out.ag, stats: out.stats, blob: blobs[best] })
    } catch (e) {
      setState((s) => ({ ...s, busy: false, progress: '', error: e.message }))
    }
  }
  const clear = () => { setState({ busy: false, previews: [], progress: '', warnings: [], error: '', done: false }); if (input.current) input.current.value = ''; onClear() }

  return (
    <div className="bg-surface border border-line rounded-[6px] p-4 space-y-3">
      <p className="font-semibold">Snap the match screens <span className="text-ink-muted font-normal">(optional)</span></p>
      <p className="text-ink-muted text-[13px]">Upload up to 6 pictures of the same game: the results screen plus the stats tabs (Summary, Shooting, Passing, Defending, Events for goal times). We read them for you, so you only check the numbers. Pick your name and PIN first.</p>
      <Field label="On the screenshot, my team is on the">
        <select className={inputCls} value={left ? 'left' : 'right'} onChange={(e) => setLeft(e.target.value === 'left')}>
          <option value="left">left</option><option value="right">right</option>
        </select>
      </Field>
      <input ref={input} type="file" accept="image/*" multiple disabled={!ready || state.busy} onChange={(e) => pick(e.target.files)} className="block w-full text-[14px]" />
      {state.busy && <p role="status" className="text-ink-muted">{state.progress || 'Reading your screenshot…'}</p>}
      {state.previews.length > 0 && <div className="flex gap-2 flex-wrap">{state.previews.map((u) => <img key={u} src={u} alt="Your screenshot" className="max-h-32 rounded-[6px] border border-line" />)}</div>}
      {state.done && !state.error && <p role="status" className="text-lime">Read it. Check the score above before you send.</p>}
      {state.warnings.map((w) => <p key={w} className="text-live text-[13px]">{w}</p>)}
      {state.error && <p role="alert" className="text-red-400 text-[13px]">{state.error}</p>}
      {state.previews.length > 0 && !state.busy && <button type="button" onClick={clear} className="text-[13px] text-brand-bright">Remove pictures</button>}
    </div>
  )
}
