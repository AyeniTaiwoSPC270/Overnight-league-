import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { Card, Loading, PageTitle } from '../components/ui.jsx'

export default function TitleRace() {
  const { data, titleRace, finals, error } = useLeague()
  if (!data || !titleRace) return <Loading error={error} />
  const left = data.matches.length - finals.length
  const alive = titleRace.filter((r) => r.canWin).length
  const th = 'label !text-ink px-2 py-2 text-right whitespace-nowrap'
  return (
    <>
      <PageTitle title="Title race" sub={`${left} matches left · ${alive} of ${titleRace.length} can still win`} />
      <p className="mb-3"><Link to="/share?card=titlerace" className="text-brand-bright">Make a share card</Link></p>
      <Card title="Who can still win" pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full sm:min-w-[520px]">
            <thead className="bg-raised"><tr>
              <th className={`${th} !text-left`}>Player</th><th className={th}>Pts</th><th className={`${th} hidden sm:table-cell`}>Left</th><th className={th}>Max pts</th><th className={th}>Behind</th><th className={`${th} !text-left`}>Status</th>
            </tr></thead>
            <tbody>
              {titleRace.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <td className="px-2 py-2 font-semibold whitespace-nowrap">{r.name}</td>
                  <td className="px-2 py-2 text-right">{r.pts}</td>
                  <td className="px-2 py-2 text-right hidden sm:table-cell">{r.remaining}</td>
                  <td className="px-2 py-2 text-right">{r.maxPts}</td>
                  <td className="px-2 py-2 text-right">{r.gapToLeader === 0 ? '-' : `-${r.gapToLeader}`}</td>
                  <td className="px-2 py-2">
                    <span className={`display text-[13px] tracking-[0.08em] ${r.status.startsWith('Champion') ? 'text-lime' : r.canWin ? 'text-ink' : 'text-live'}`}>{r.status}</span>
                    {r.pointsToClinch ? <span className="text-ink-muted text-[13px]"> · {r.pointsToClinch} pts to clinch</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="text-ink-muted text-[13px] mt-3">Max pts is points now plus 3 for every match left. A player is out when even winning everything cannot reach the leader's current points. Level on points is still alive: goal difference, goals scored and head-to-head decide.</p>
    </>
  )
}
