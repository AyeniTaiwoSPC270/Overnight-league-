import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { Card, Loading, PageTitle, inputCls } from '../components/ui.jsx'
import { computeRivalry } from '../lib/fun.js'

// Goal-difference cell colour: green when the row player dominates, red when dominated.
export function gdStyle(gd, max) {
  if (!gd || !max) return {}
  const a = Math.min(1, Math.abs(gd) / max) * 0.55
  return { background: gd > 0 ? `rgba(184,243,58,${a})` : `rgba(255,64,83,${a})`, color: a > 0.35 ? '#0A0D13' : undefined }
}

export function Grid({ players, cell, style }) {
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-center">
      <thead className="bg-raised"><tr><th className="p-2" />{players.map((p) => <th key={p.id} className="label !text-ink p-2">{p.name.replace('Player ', 'P')}</th>)}</tr></thead>
      <tbody>{players.map((a) => (
        <tr key={a.id} className="border-t border-line">
          <th className="label !text-ink text-left p-2 whitespace-nowrap">{a.name}</th>
          {players.map((b) => a.id === b.id
            ? <td key={b.id} className="bg-raised text-ink-muted">·</td>
            : <td key={b.id} className="p-2" style={style?.(a, b)}>{cell(a, b)}</td>)}
        </tr>))}</tbody>
    </table></div>
  )
}

export default function H2H() {
  const { data, h2h, awards, finals, nameOf, error } = useLeague()
  const [pair, setPair] = useState(['', ''])
  if (!data || !h2h) return <Loading error={error} />
  const ps = data.players
  const riv = pair[0] && pair[1] && pair[0] !== pair[1] ? computeRivalry(ps, finals, pair[0], pair[1]) : null
  const max = Math.max(1, ...ps.flatMap((a) => ps.filter((b) => b.id !== a.id).map((b) => Math.abs(h2h[a.id][b.id].gd))))
  const bully = awards.biggestBully
  return (
    <>
      <PageTitle title="Head-to-head" sub="Row player's record against column player" />
      {bully && <p className="mb-4"><span className="label">Biggest Bully</span> <span className="font-semibold">{bully.name}</span> · +{bully.gd} v {bully.victim}</p>}
      <div className="space-y-4">
        <Card title="Rivalry">
          <div className="grid grid-cols-2 gap-3 max-w-md">
            {[0, 1].map((k) => (
              <select key={k} className={inputCls} value={pair[k]} aria-label={k ? 'Second player' : 'First player'} onChange={(e) => setPair((p) => p.map((v, j) => (j === k ? e.target.value : v)))}>
                <option value="">{k ? 'Player two' : 'Player one'}</option>
                {ps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            ))}
          </div>
          {pair[0] && pair[0] === pair[1] && <p className="text-ink-muted mt-3">Pick two different players.</p>}
          {pair[0] && pair[1] && pair[0] !== pair[1] && !riv && <p className="text-ink-muted mt-3">They have not played each other yet.</p>}
          {riv && (
            <div className="mt-4 space-y-2">
              <p className="display text-[34px] leading-9">{nameOf(pair[0])} <span className="text-lime">{riv.w}</span> – {riv.d} – <span className="text-lime">{riv.l}</span> {nameOf(pair[1])}</p>
              <p className="text-ink-muted">Goals {riv.gf}–{riv.ga} · {riv.mp} meeting{riv.mp === 1 ? '' : 's'}</p>
              <p>Last meeting: {nameOf(riv.last.home)} {riv.last.hg} – {riv.last.ag} {nameOf(riv.last.away)} <span className="text-ink-muted">(match {riv.last.no})</span></p>
              <p>Biggest result: {nameOf(riv.biggest.home)} {riv.biggest.hg} – {riv.biggest.ag} {nameOf(riv.biggest.away)}</p>
              <p><Link to={`/share?card=result&match=${riv.last.id}`} className="text-brand-bright">Share the last meeting as a card</Link></p>
            </div>
          )}
        </Card>
        <Card title="W-D-L" pad={false}><Grid players={ps} cell={(a, b) => { const c = h2h[a.id][b.id]; return c.mp ? `${c.w}-${c.d}-${c.l}` : '-' }} /></Card>
        <Card title="Goal difference" pad={false}><Grid players={ps} cell={(a, b) => { const c = h2h[a.id][b.id]; return c.mp ? (c.gd > 0 ? `+${c.gd}` : c.gd) : '-' }} style={(a, b) => gdStyle(h2h[a.id][b.id].gd, max)} /></Card>
      </div>
    </>
  )
}
