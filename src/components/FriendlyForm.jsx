// The "log a friendly" form, shared by the Friendlies page and the Submit a score page. One player logs it with
// their own PIN and it counts straight away.
import { useState } from 'react'
import { useLeague } from '../lib/League.jsx'
import { statsMatchScore } from '../lib/highlights.js'
import { Card, Field, btnPrimary, inputCls, Notice } from './ui.jsx'
import HighlightsUpload from './HighlightsUpload.jsx'
import { celebrate } from '../lib/celebrate.js'

export default function FriendlyForm() {
  const { data, nameOf, actions } = useLeague()
  const [me, setMe] = useState('')
  const [opp, setOpp] = useState('')
  const [mine, setMine] = useState('')
  const [theirs, setTheirs] = useState('')
  const [pin, setPin] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [shot, setShot] = useState(null)
  const [shotKey, setShotKey] = useState(0)
  const everyone = data?.allPlayers || []
  const ready = me && opp && me !== opp && mine !== '' && theirs !== '' && pin

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(null)
    try {
      const imagePath = shot?.blob ? await actions.uploadHighlight(shot.blob) : null
      // Stats are stored with the submitter as "home", so they only stay if the typed score still agrees with them.
      const keep = shot?.stats && statsMatchScore(shot.stats, Number(mine), Number(theirs))
      await actions.friendlySubmit({ playerId: me, pin, opponentId: opp, myGoals: Number(mine), theirGoals: Number(theirs), stats: keep ? shot.stats : null, imagePath: keep ? imagePath : null })
      celebrate({ pieces: 45 })
      setMsg({ ok: true, text: `Logged. ${nameOf(me)} ${mine}–${theirs} ${nameOf(opp)} is in the friendly table.` })
      setMine(''); setTheirs(''); setPin(''); setShot(null); setShotKey((k) => k + 1)
    } catch (err) { setMsg({ ok: false, text: err.message }) } finally { setBusy(false) }
  }

  return (
    <Card title="Log a friendly">
          <form onSubmit={submit} className="space-y-3">
            <Field label="I am"><select className={inputCls} value={me} onChange={(e) => setMe(e.target.value)}><option value="">Choose…</option>{everyone.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="I played"><select className={inputCls} value={opp} onChange={(e) => setOpp(e.target.value)}><option value="">Choose…</option>{everyone.filter((p) => p.id !== me).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="My goals"><input className={inputCls} type="number" min="0" max="30" inputMode="numeric" value={mine} onChange={(e) => setMine(e.target.value)} /></Field>
              <Field label="Their goals"><input className={inputCls} type="number" min="0" max="30" inputMode="numeric" value={theirs} onChange={(e) => setTheirs(e.target.value)} /></Field>
            </div>
            <Field label="My PIN"><input className={inputCls} type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)} /></Field>
            <HighlightsUpload key={shotKey} playerId={me} pin={pin} uploaderIsHome hint={!me ? 'Pick your name first.' : pin.length < 4 ? 'Enter your PIN first.' : ''}
              onResult={(r) => { setShot(r); if (r.hg != null && r.ag != null) { setMine(String(r.hg)); setTheirs(String(r.ag)) } }} onClear={() => setShot(null)} />
            <button className={btnPrimary} aria-busy={busy} disabled={!ready || busy}>{busy ? 'Logging…' : 'Log friendly'}</button>
          </form>
          <Notice msg={msg} className="mt-3" />
        </Card>
  )
}
