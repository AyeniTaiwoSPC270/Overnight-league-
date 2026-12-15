import { useLeague } from '../lib/League.jsx'
import { Card, Loading, PageTitle } from '../components/ui.jsx'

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
  const { data, h2h, awards, error } = useLeague()
  if (!data || !h2h) return <Loading error={error} />
  const ps = data.players
  const max = Math.max(1, ...ps.flatMap((a) => ps.filter((b) => b.id !== a.id).map((b) => Math.abs(h2h[a.id][b.id].gd))))
  const bully = awards.biggestBully
  return (
    <>
      <PageTitle title="Head-to-head" sub="Row player's record against column player" />
      {bully && <p className="mb-4"><span className="label">Biggest Bully</span> <span className="font-semibold">{bully.name}</span> · +{bully.gd} v {bully.victim}</p>}
      <div className="space-y-4">
        <Card title="W-D-L" pad={false}><Grid players={ps} cell={(a, b) => { const c = h2h[a.id][b.id]; return c.mp ? `${c.w}-${c.d}-${c.l}` : '-' }} /></Card>
        <Card title="Goal difference" pad={false}><Grid players={ps} cell={(a, b) => { const c = h2h[a.id][b.id]; return c.mp ? (c.gd > 0 ? `+${c.gd}` : c.gd) : '-' }} style={(a, b) => gdStyle(h2h[a.id][b.id].gd, max)} /></Card>
      </div>
    </>
  )
}
