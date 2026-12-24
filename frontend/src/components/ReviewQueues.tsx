import { useState } from 'react'
import { type API } from '@/lib/api'
import { useResource, useAction } from '@/lib/hooks'
import { human, shortId } from '@/lib/trip'
import { Button } from './ui/button'
import { Notice, Refresh } from './Controls'

type Suggestion = {
  id: string
  source_incident_id: string
  candidate_incident_id: string
  distance_metres: number
  category: string
  created_at: string
}
export function DuplicateQueue({ api }: { api: API }) {
  const queue = useResource<Suggestion[]>(api, '/duplicate-suggestions')
  const action = useAction()
  return (
    <section className="list-panel">
      <header>
        <h2>Nearby report review</h2>
        <Refresh busy={queue.loading} onClick={queue.refresh} />
      </header>
      <Notice>{queue.error || (queue.loading && 'Loading suggestions…')}</Notice>
      <Notice>{action.message}</Notice>
      {queue.data?.length === 0 && <p>No pending suggestions.</p>}
      {queue.data?.map((item) => (
        <article key={item.id}>
          <span className="tag critical">Possible duplicate</span>
          <h3>
            {human(item.category)} · {Math.round(item.distance_metres)} m apart
          </h3>
          <p>
            Report case {shortId(item.source_incident_id)} · Candidate {shortId(item.candidate_incident_id)}
          </p>
          <div className="actions">
            {[
              ['LINK', 'Link reports'],
              ['KEEP_SEPARATE', 'Keep separate'],
            ].map(([decision, label]) => (
              <Button
                key={decision}
                variant="outline"
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    await api.request('/duplicate-suggestions/' + item.id + '/review', 'POST', { decision })
                    action.setMessage(decision === 'LINK' ? 'Reports linked.' : 'Reports kept separate.')
                    await queue.refresh()
                  }, queue.refresh)
                }
              >
                {label}
              </Button>
            ))}
          </div>
        </article>
      ))}
    </section>
  )
}
type Flag = {
  id: string
  incident_id: string
  signal: string
  observed_count: number
  window_minutes: number
  state: string
  dispatch_status: string
}
function FlagReview({
  api,
  flag,
  refresh,
  notify,
}: {
  api: API
  flag: Flag
  refresh: () => Promise<void>
  notify: (s: string) => void
}) {
  const [reason, setReason] = useState(''),
    [decision, setDecision] = useState('INVESTIGATE')
  const action = useAction()
  return (
    <form
      className="form-card"
      onSubmit={(e) => {
        e.preventDefault()
        void action.run(async () => {
          if (!reason.trim()) throw new Error('Enter a review reason.')
          const result = await api.request<{ state: string }>(
            '/moderation/flags/' + flag.id + '/review',
            'POST',
            { decision, reason: reason.trim() },
          )
          notify('Review saved · ' + human(result.state))
          await refresh()
        }, refresh)
      }}
    >
      <h3>
        {human(flag.signal)} · {shortId(flag.incident_id)}
      </h3>
      <p>
        {flag.observed_count} reports in {flag.window_minutes} min · {human(flag.state)} · Dispatch{' '}
        {human(flag.dispatch_status)}
      </p>
      <label>
        Decision
        <select value={decision} onChange={(e) => setDecision(e.target.value)}>
          {['INVESTIGATE', 'DISMISS', 'REVIEWED'].map((v) => (
            <option key={v} value={v}>
              {human(v)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Review reason
        <textarea required maxLength={280} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <Button disabled={action.busy}>Save review</Button>
      <Notice>{action.message}</Notice>
    </form>
  )
}
export function Moderation({ api }: { api: API }) {
  const queue = useResource<Flag[]>(api, '/moderation/queue'),
    [message, setMessage] = useState('')
  return (
    <>
      <section className="list-panel">
        <header>
          <h2>Flagged reports</h2>
          <Refresh busy={queue.loading} onClick={queue.refresh} />
        </header>
        <Notice>{queue.error || (queue.loading && 'Loading flags…') || message}</Notice>
        {queue.data?.length === 0 && <p>No flags awaiting review.</p>}
        {queue.data?.map((flag) => (
          <FlagReview key={flag.id} api={api} flag={flag} refresh={queue.refresh} notify={setMessage} />
        ))}
      </section>
      <DuplicateQueue api={api} />
    </>
  )
}
