import { useEffect, useState } from 'react'
import { Clock3, Radio, ShieldCheck } from 'lucide-react'
import { Button } from './ui/button'
import { Notice, Refresh } from './Controls'
import { DuplicateQueue } from './ReviewQueues'
import { caseLink, type API } from '@/lib/api'
import { useAction, useResource } from '@/lib/hooks'
import { shortId, human, uuidPattern } from '@/lib/trip'

type Offer = {
  id: string
  incident_id: string
  provider_id: string
  ambulance_id: string
  category: string
  offer_expires_at: string
  status: string
}
function OfferRow({
  api,
  offer,
  refresh,
  notify,
}: {
  api: API
  offer: Offer
  refresh: () => Promise<void>
  notify: (s: string) => void
}) {
  const [driver, setDriver] = useState(''),
    action = useAction()
  const [now, setNow] = useState(Date.now)
  const expires = Date.parse(offer.offer_expires_at)
  const secondsLeft = Math.max(0, Math.ceil((expires - now) / 1000))
  useEffect(() => {
    if (offer.status !== 'PENDING') return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [offer.status])

  function respond(choice: string) {
    void action.run(async () => {
      if (choice === 'ACCEPT' && driver && !new RegExp('^' + uuidPattern + '$').test(driver))
        throw new Error('Enter a valid driver UUID.')
      const result = await api.request<{ outcome: string }>(
        '/incidents/' + offer.incident_id + '/offers/' + offer.id + '/respond',
        'POST',
        {
          action: choice,
          ...(choice === 'ACCEPT' && driver && { driverId: driver }),
        },
      )
      notify(human(result.outcome))
      await refresh()
      if (result.outcome === 'ACCEPTED') location.hash = caseLink('dispatcher', offer.incident_id)
    }, refresh)
  }
  return (
    <article className="offer-card">
      <div className="case-meta">
        <span className="tag" data-status={offer.status}>{human(offer.status)}</span>
        <span>Case {shortId(offer.incident_id)}</span>
      </div>
      <h3>{human(offer.category)}</h3>
      <p>Ambulance {shortId(offer.ambulance_id)} · Provider {shortId(offer.provider_id)}</p>
      {offer.status === 'ACCEPTED' ? (
        <a href={caseLink('dispatcher', offer.incident_id)}>Open assigned case →</a>
      ) : (
        <>
          <p className="offer-expiry"><Clock3 size={15} aria-hidden="true" />{secondsLeft ? `Decision due in ${secondsLeft} s` : 'Offer expired. Ask the citizen to retry dispatch.'}</p>
          <label>
            Assigned driver ID (optional)
            <input
              value={driver}
              onChange={(e) => setDriver(e.target.value.trim())}
              placeholder="Provider driver's UUID"
            />
          </label>
          {offer.provider_id === '10000000-0000-4000-8000-000000000002' && (
            <button className="text-link" onClick={() => setDriver('40000000-0000-4000-8000-000000000005')}>
              Use scenario driver
            </button>
          )}
          <div className="actions offer-actions">
            {['ACCEPT', 'BUSY', 'DECLINE'].map((choice) => (
              <Button
                key={choice}
                variant={choice === 'ACCEPT' ? 'default' : 'outline'}
                disabled={action.busy || secondsLeft === 0}
                onClick={() => respond(choice)}
              >
                {human(choice)}
              </Button>
            ))}
          </div>
        </>
      )}
      <Notice>{action.message}</Notice>
    </article>
  )
}
export function Dispatcher({ api }: { api: API }) {
  const queue = useResource<Offer[]>(api, '/dispatch/offers'),
    [message, setMessage] = useState('')
  const { loading, refresh } = queue

  useEffect(() => {
    if (loading) return
    const timer = window.setTimeout(() => void refresh(), 5000)
    return () => window.clearTimeout(timer)
  }, [loading, refresh])

  return (
    <div className="dispatcher-workspace">
      <div className="dispatcher-summary" aria-label="Dispatch queue summary">
        <div><Radio size={18} aria-hidden="true" /><span><strong>{queue.data?.filter((offer) => offer.status === 'PENDING').length ?? '—'}</strong> awaiting response</span></div>
        <p>Offers update automatically every 5 seconds.</p>
      </div>
      <div className="staff-columns dispatcher-columns">
      <section className="list-panel offer-panel">
        <header>
          <div><span className="section-kicker">Priority queue</span><h2>Provider decisions</h2></div>
          <Refresh busy={queue.loading} onClick={queue.refresh} />
        </header>
        <Notice>{queue.error || (!queue.data && queue.loading && 'Loading offers…') || message}</Notice>
        {queue.data?.length === 0 && <p className="empty-state"><ShieldCheck size={22} aria-hidden="true" /> No provider offers need attention right now.</p>}
        {queue.data?.map((offer) => (
          <OfferRow key={offer.id} api={api} offer={offer} refresh={queue.refresh} notify={setMessage} />
        ))}
      </section>
      <DuplicateQueue api={api} />
      </div>
    </div>
  )
}
