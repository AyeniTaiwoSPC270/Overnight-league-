import { Trophy } from 'lucide-react'
import { useLeague } from '../lib/League.jsx'
import { FORMATS, ROUND_NAMES, cupChampion, cupTies, groupTable, placeholder } from '../lib/cup.js'
import { Badge, Card } from './ui.jsx'

// One game in the bracket: both sides, the score, and a lime mark on whoever went through.
function TieCard({ t }) {
  const { nameOf } = useLeague()
  const side = (id, ph, goals, key) => (
    <div className={`flex items-center justify-between gap-3 px-3 py-2 ${id && t.winner === id ? 'bg-lime/10' : ''}`}>
      <span className={`truncate ${id ? 'font-semibold' : 'text-ink-muted italic'} ${id && t.winner === id ? 'text-lime' : ''}`}>{id ? nameOf(id) : ph}</span>
      <span className="display text-[20px] tabular-nums">{t.res ? goals : ''}{t.res?.pen === key ? <span className="label !text-lime ml-1">pens</span> : null}</span>
    </div>
  )
  return (
    <div className="border border-line rounded-[6px] bg-raised divide-y divide-line overflow-hidden">
      {side(t.a, placeholder(t.from[0]), t.res?.ga, 'a')}
      {side(t.b, placeholder(t.from[1]), t.res?.gb, 'b')}
    </div>
  )
}

function GroupTable({ cup, g }) {
  const { nameOf } = useLeague()
  const rows = groupTable(cup, g)
  return (
    <Card title={`Group ${g}`} pad={false}>
      <table className="w-full">
        <thead className="bg-raised"><tr><th className="label !text-ink px-3 py-2 text-left">Player</th>{['P', 'GD', 'Pts'].map((h) => <th key={h} className="label !text-ink px-3 py-2 text-right">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={r.id} className="border-t border-line">
            <td className="px-3 py-2 font-semibold"><span className={i < 2 ? 'text-lime' : ''}>{nameOf(r.id)}</span></td>
            <td className="px-3 py-2 text-right">{r.p}</td><td className="px-3 py-2 text-right">{r.gd > 0 ? `+${r.gd}` : r.gd}</td><td className="px-3 py-2 text-right font-semibold">{r.pts}</td>
          </tr>))}</tbody>
      </table>
      <p className="px-3 py-2 text-[13px] text-ink-muted border-t border-line">Top two go through to the semi-finals.</p>
    </Card>
  )
}

/** A whole cup: champion banner, group tables, then the bracket round by round. */
export default function CupView({ cup }) {
  const { nameOf } = useLeague()
  const ties = cupTies(cup)
  const champ = cupChampion(cup)
  const rounds = ['G', 'QF', 'SF', 'F'].filter((r) => ties.some((t) => t.round === r))
  return (
    <div className="space-y-4">
      {champ && (
        <div className="mo-card border border-lime rounded-[6px] bg-surface p-5 flex items-center gap-4">
          <Trophy size={40} className="text-lime shrink-0" strokeWidth={1.6} />
          <div><p className="label !text-lime">{cup.name} champion</p><p className="display text-[34px] leading-[38px]">{nameOf(champ)}</p></div>
        </div>
      )}
      {cup.format === 'groups' && <div className="grid gap-4 md:grid-cols-2"><GroupTable cup={cup} g="A" /><GroupTable cup={cup} g="B" /></div>}
      <div className={`grid gap-4 ${cup.format === 'groups' ? 'md:grid-cols-2' : 'lg:grid-cols-3'}`}>
        {rounds.filter((r) => r !== 'G').map((r) => (
          <Card key={r} title={ROUND_NAMES[r]}>
            <div className="space-y-3">{ties.filter((t) => t.round === r).map((t) => <TieCard key={t.id} t={t} />)}</div>
          </Card>
        ))}
      </div>
      {cup.format === 'groups' && (
        <Card title="Group games">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">{ties.filter((t) => t.round === 'G').map((t) => <TieCard key={t.id} t={t} />)}</div>
        </Card>
      )}
    </div>
  )
}

export const cupBadge = (cup) => <Badge kind={cupChampion(cup) ? 'ft' : 'approved'}>{cupChampion(cup) ? 'Finished' : FORMATS[cup.format]?.name}</Badge>
