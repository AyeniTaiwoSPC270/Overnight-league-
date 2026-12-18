import { Trophy } from 'lucide-react'
import { useLeague } from '../lib/League.jsx'
import { cupChampion } from '../lib/cup.js'
import CupView, { cupBadge } from '../components/CupView.jsx'
import { Card, Empty, Loading, PageTitle } from '../components/ui.jsx'

export default function Events() {
  const { data, error, nameOf } = useLeague()
  if (!data) return <Loading error={error} />
  const cups = data.cups || []
  const current = cups[cups.length - 1]
  const past = cups.slice(0, -1).reverse()
  return (
    <>
      <PageTitle title="Events" sub={current ? current.name : 'Cups between seasons'} />
      {!current ? (
        <Card><Empty title="No cup running" icon="empty">When the admin starts a cup, the draw, the groups and the bracket show up here.</Empty></Card>
      ) : (
        <>
          <div className="mb-3 flex items-center gap-2">{cupBadge(current)}</div>
          <CupView cup={current} />
        </>
      )}
      {past.length > 0 && (
        <div className="mt-6">
          <Card title="Past cups" pad={false}>
            <ul className="divide-y divide-line">{past.map((c) => (
              <li key={c.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="font-semibold">{c.name}</span>
                <span className="inline-flex items-center gap-2 text-ink-muted"><Trophy size={16} className="text-lime" />{cupChampion(c) ? nameOf(cupChampion(c)) : 'Not finished'}</span>
              </li>))}</ul>
          </Card>
        </div>
      )}
    </>
  )
}
