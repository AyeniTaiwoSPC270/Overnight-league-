import { Link } from 'react-router-dom'
import { useLeague } from '../lib/League.jsx'
import { Card, Loading, PageTitle } from '../components/ui.jsx'
import LeagueTable from '../components/LeagueTable.jsx'

export default function Table() {
  const { data, table, error, finals } = useLeague()
  if (!table) return <Loading error={error} />
  return (
    <>
      <PageTitle title="League table" sub={`${finals.length} of ${data.matches.length} played`} />
      <Card title="Standings" pad={false}><LeagueTable rows={table} full /></Card>
      <p className="mt-3"><Link to="/share?card=table" className="text-brand-bright inline-flex items-center">Make a share card</Link></p>
      <p className="text-ink-muted text-[13px] mt-3">Win 3, draw 1, loss 0. Order: points, goal difference, goals scored, head-to-head. Only approved results count.</p>
    </>
  )
}
