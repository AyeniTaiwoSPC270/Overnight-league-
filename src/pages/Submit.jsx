import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { statsMatchScore } from '../lib/highlights.js'
import FriendlyForm from '../components/FriendlyForm.jsx'
import HighlightsUpload from '../components/HighlightsUpload.jsx'
import { BackBar, Field, Loading, btnPrimary, inputCls } from '../components/ui.jsx'

export default function Submit() {
  const { data, nameOf, actions, error } = useLeague()
  const [params] = useSearchParams()
  const [friendly, setFriendly] = useState(params.get('type') === 'friendly') // league match or friendly game
  const [matchId, setMatchId] = useState(params.get('match') || '')
  const [hg, setHg] = useState('')
  const [ag, setAg] = useState('')
  const [homeClub, setHomeClub] = useState('')
  const [awayClub, setAwayClub] = useState('')
  const [playerId, setPlayerId] = useState('')
  const [pin, setPin] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [shot, setShot] = useState(null) // { stats, blob } from a screenshot
  const [shotKey, setShotKey] = useState(0)

  const match = useMemo(() => data?.matches.find((m) => m.id === matchId), [data, matchId])
  if (!data || !nameOf) return <Loading error={error} />

  const home = data.players.find((p) => p.id === match?.home)
  const away = data.players.find((p) => p.id === match?.away)
  const open = data.matches.filter((m) => m.status !== 'final')
  const whoCan = match ? data.players.filter((p) => [match.home, match.away].includes(p.id)) : []

  const send = async (e) => {
    e.preventDefault(); setMsg(null); setBusy(true)
    try {
      // The picture is uploaded only now, at send time, and its read stats are dropped if the typed score no longer matches.
      const imagePath = shot?.blob ? await actions.uploadHighlight(shot.blob) : null
      const keep = shot?.stats && statsMatchScore(shot.stats, Number(hg), Number(ag))
      await actions.submitScore({ matchId, playerId, pin, hg: Number(hg), ag: Number(ag), homeClub, awayClub, stats: keep ? shot.stats : null, imagePath: keep ? imagePath : null })
      setMsg({ ok: true, text: `Match ${match.no} sent. It shows as PENDING until the admin approves it.` })
      setHg(''); setAg(''); setPin(''); setShot(null); setShotKey((k) => k + 1)
    } catch (x) { setMsg({ ok: false, text: x.message }) } finally { setBusy(false) }
  }
  const scoreCls = 'w-full h-16 bg-bg border border-line rounded-[6px] text-center display text-[48px] text-lime'
  const valid = match && hg !== '' && ag !== '' && playerId && pin.length >= 4

  return (
    <div className="max-w-md mx-auto">
      <BackBar title="Submit score" />
      <div className="grid grid-cols-2 gap-2 mb-4">
        {[[false, 'League match'], [true, 'Friendly']].map(([v, t]) => (
          <button key={t} type="button" onClick={() => setFriendly(v)} className={`display h-11 rounded-[2px] tracking-[0.08em] ${friendly === v ? 'bg-brand text-ink' : 'bg-raised text-ink-muted'}`}>{t}</button>
        ))}
      </div>
      {friendly ? (
        <>
          <p className="text-ink-muted text-[13px] mb-3">A casual game between any two league players. It counts straight away in the <Link to="/friendlies" className="text-brand-bright">friendly table</Link>, never in the league.</p>
          <FriendlyForm />
        </>
      ) : (
      <form onSubmit={send} className="space-y-4">
        <Field label="Match">
          <select className={inputCls} value={matchId} onChange={(e) => { setMatchId(e.target.value); setPlayerId(''); setHomeClub(''); setAwayClub('') }}>
            <option value="">Pick a match</option>
            {open.map((m) => <option key={m.id} value={m.id}>Slot {m.slot} · #{m.no} · {nameOf(m.home)} v {nameOf(m.away)}</option>)}
          </select>
        </Field>

        <div className="bg-surface border border-line rounded-[6px] p-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3">
            <Field label={home?.name ?? 'Home'}><input className={scoreCls} inputMode="numeric" pattern="[0-9]*" maxLength={2} value={hg} onChange={(e) => setHg(e.target.value.replace(/\D/g, ''))} aria-label="Home goals" /></Field>
            <span className="display text-[28px] pb-3 text-ink-muted">–</span>
            <Field label={away?.name ?? 'Away'}><input className={scoreCls} inputMode="numeric" pattern="[0-9]*" maxLength={2} value={ag} onChange={(e) => setAg(e.target.value.replace(/\D/g, ''))} aria-label="Away goals" /></Field>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Home club">
            <select className={inputCls} value={homeClub} onChange={(e) => setHomeClub(e.target.value)} disabled={!home}>
              <option value="">{home?.clubs.length ? 'Club used' : 'Not set'}</option>
              {home?.clubs.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Away club">
            <select className={inputCls} value={awayClub} onChange={(e) => setAwayClub(e.target.value)} disabled={!away}>
              <option value="">{away?.clubs.length ? 'Club used' : 'Not set'}</option>
              {away?.clubs.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        </div>

        <Field label="I am">
          <select className={inputCls} value={playerId} onChange={(e) => setPlayerId(e.target.value)} disabled={!match}>
            <option value="">Pick your name</option>
            {whoCan.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="PIN">
          <input className={inputCls} type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} />
        </Field>

        {/* Always shown, so players can see it exists; its buttons switch on once a match, a name and a PIN are chosen. */}
        <HighlightsUpload key={shotKey} playerId={match ? playerId : ''} pin={pin} uploaderIsHome={match ? playerId === match.home : true}
          hint={!match ? 'Pick a match first.' : !playerId ? 'Pick your name first.' : pin.length < 4 ? 'Enter your PIN first.' : ''}
          onResult={(r) => { setShot(r); if (r.hg != null && r.ag != null) { setHg(String(r.hg)); setAg(String(r.ag)) } }} onClear={() => setShot(null)} />

        {msg && <p role="alert" className={msg.ok ? 'text-lime' : 'text-live'}>{msg.text}</p>}
        <button className={`${btnPrimary} w-full`} disabled={!valid || busy}>{busy ? 'Sending…' : 'Send for approval'}</button>
        <p className="text-ink-muted text-[13px]">Shows as PENDING until the admin approves it. It won't count on the table before then. Forgot your PIN? Ask the admin to reset it. <Link to="/fixtures" className="text-brand-bright">See fixtures</Link></p>
      </form>
      )}
    </div>
  )
}
