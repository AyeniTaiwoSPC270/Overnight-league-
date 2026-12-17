// "Snap the match highlights screen": the player picks a screenshot, it is shrunk, an AI reads the score, goal times
// and stats, and the result is handed to the parent form to check and send. The score stays editable: a misread digit
// must never be a reason to lose the game.
import { useRef, useState } from 'react'
import { useLeague } from '../lib/League.jsx'
import { readingToStats } from '../lib/highlights.js'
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
  const [state, setState] = useState({ busy: false, preview: null, warnings: [], error: '', done: false })
  const ready = playerId && pin.length >= 4

  const pick = async (file) => {
    if (!file) return
    setState({ busy: true, preview: URL.createObjectURL(file), warnings: [], error: '', done: false })
    try {
      const { blob, base64 } = await shrinkImage(file)
      const reading = await actions.readHighlights(playerId, pin, base64)
      // The left team is the home side only when the uploader is home and on the left, or away and on the right.
      const out = readingToStats(reading, { swap: uploaderIsHome !== left })
      setState((s) => ({ ...s, busy: false, warnings: out.warnings, done: true }))
      onResult({ hg: out.hg, ag: out.ag, stats: out.stats, blob })
    } catch (e) {
      setState((s) => ({ ...s, busy: false, error: e.message }))
    }
  }
  const clear = () => { setState({ busy: false, preview: null, warnings: [], error: '', done: false }); if (input.current) input.current.value = ''; onClear() }

  return (
    <div className="bg-surface border border-line rounded-[6px] p-4 space-y-3">
      <p className="font-semibold">Snap the match highlights <span className="text-ink-muted font-normal">(optional)</span></p>
      <p className="text-ink-muted text-[13px]">Upload the post-match screen. We read the score, goal times and stats for you, so you only check them. Pick your name and PIN first.</p>
      <Field label="On the screenshot, my team is on the">
        <select className={inputCls} value={left ? 'left' : 'right'} onChange={(e) => setLeft(e.target.value === 'left')}>
          <option value="left">left</option><option value="right">right</option>
        </select>
      </Field>
      <input ref={input} type="file" accept="image/*" disabled={!ready || state.busy} onChange={(e) => pick(e.target.files?.[0])} className="block w-full text-[14px]" />
      {state.busy && <p role="status" className="text-ink-muted">Reading your screenshot…</p>}
      {state.preview && <img src={state.preview} alt="Your highlights screenshot" className="max-h-48 rounded-[6px] border border-line" />}
      {state.done && !state.error && <p role="status" className="text-lime">Read it. Check the score above before you send.</p>}
      {state.warnings.map((w) => <p key={w} className="text-live text-[13px]">{w}</p>)}
      {state.error && <p role="alert" className="text-red-400 text-[13px]">{state.error}</p>}
      {state.preview && !state.busy && <button type="button" onClick={clear} className="text-[13px] text-brand-bright">Remove picture</button>}
    </div>
  )
}
