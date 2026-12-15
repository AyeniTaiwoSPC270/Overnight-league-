import { useMemo } from 'react'
import { useHistory } from '../lib/League.jsx'
import { computeHallOfFame } from '../lib/stats.js'
import { awardRows } from '../lib/awardList.js'
import { Badge, Card, Loading, PageTitle } from '../components/ui.jsx'

export default function HallOfFame() {
  const { history, error } = useHistory()
  const hof = useMemo(() => (history ? computeHallOfFame(history).reverse() : null), [history])
  if (!hof) return <Loading error={error} />
  return (
    <>
      <PageTitle title="Hall of fame" sub="Champions and award winners, season by season" />
      <div className="grid gap-4 lg:grid-cols-2">
        {hof.map(({ season, champion, awards, played }) => {
          const finished = season.status === 'finished'
          const won = awardRows(awards).filter((r) => r.name)
          return (
            <Card key={season.id} title={season.name} right={<Badge kind={finished ? 'ft' : 'approved'}>{finished ? 'Finished' : 'In progress'}</Badge>}>
              <p className="label">{finished ? 'Champion' : 'Leader'}</p>
              <p className="display text-[32px] leading-9 text-lime mb-3">{champion ? champion.name : 'Not decided'}{champion && <span className="text-ink-muted text-[16px]"> · {champion.pts} pts</span>}</p>
              {played === 0 ? <p className="text-ink-muted">No results yet.</p> : won.map((r) => (
                <div key={r.title} className="flex justify-between gap-3 py-1.5 border-t border-line">
                  <span className="label self-center">{r.title}</span>
                  <span className="text-right"><span className="font-semibold">{r.name}</span> <span className="text-[13px] text-ink-muted">{r.detail}</span></span>
                </div>))}
            </Card>
          )
        })}
      </div>
    </>
  )
}
