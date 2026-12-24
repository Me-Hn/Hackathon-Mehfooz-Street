import { useEffect, useState } from 'react'
import type { API } from '@/lib/api'
import { useAction, useIntent, useResource } from '@/lib/hooks'
import { Notice, Refresh } from './Controls'
import { Button } from './ui/button'

const groups = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
const screening = 'Blood screening and cross-matching must be done by the hospital.'
const phonePattern = '[+]?[0-9]{7,15}'

type Response = {
  id: string
  kind: 'DONOR' | 'HOSPITAL'
  name: string
  unitsOffered: number
  contactPhone: string | null
  createdAt: string
}
type OwnRequest = {
  id: string
  bloodGroup: string
  units: number
  hospitalLocation: string
  city: string
  contactPhone: string
  status: 'OPEN' | 'FULFILLED' | 'CANCELLED'
  createdAt: string
  responses: Response[]
}
type OpenRequest = {
  id: string
  bloodGroup: string
  units: number
  hospitalLocation: string
  city: string
  createdAt: string
  responded: boolean
}
type DonorProfile = {
  bloodGroup: string
  city: string | null
  phone: string | null
  available: boolean
}

function useVisibleRefresh(refresh: () => Promise<void>) {
  useEffect(() => {
    const check = () => { if (!document.hidden) void refresh() }
    const timer = window.setInterval(check, 30000)
    window.addEventListener('focus', check)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [refresh])
}

function GroupSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label>
      Blood group
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {groups.map((group) => <option key={group}>{group}</option>)}
      </select>
    </label>
  )
}

export function BloodRequests({ api }: { api: API }) {
  const requests = useResource<OwnRequest[]>(api, '/blood/requests/mine')
  const action = useAction()
  const closeAction = useAction()
  const key = useIntent()
  const [bloodGroup, setBloodGroup] = useState('O+')
  const [units, setUnits] = useState('1')
  const [hospitalLocation, setHospitalLocation] = useState('')
  const [city, setCity] = useState('Karachi')
  const [contactPhone, setContactPhone] = useState('')
  useVisibleRefresh(requests.refresh)

  return (
    <>
      <p className="notice">{screening}</p>
      <div className="staff-columns mt-4">
        <form className="form-card" onSubmit={(event) => {
          event.preventDefault()
          void action.run(async () => {
            const body = {
              bloodGroup, units: Number(units), hospitalLocation: hospitalLocation.trim(),
              city: city.trim(), contactPhone: contactPhone.trim(),
            }
            await api.request('/blood/requests', 'POST', body, key(body))
            action.setMessage('Blood request sent.')
            setHospitalLocation('')
            await requests.refresh()
          })
        }}>
          <h2>Request blood</h2>
          <GroupSelect value={bloodGroup} onChange={setBloodGroup} />
          <label>
            Units needed
            <input type="number" min="1" step="1" required value={units}
              onChange={(event) => setUnits(event.target.value)} />
          </label>
          <label>
            Hospital or location
            <input required minLength={3} maxLength={160} value={hospitalLocation}
              onChange={(event) => setHospitalLocation(event.target.value)} />
          </label>
          <label>
            City
            <input required minLength={3} maxLength={40} value={city}
              onChange={(event) => setCity(event.target.value)} />
          </label>
          <label>
            Your contact number
            <input type="tel" required pattern={phonePattern} maxLength={16} value={contactPhone}
              onChange={(event) => setContactPhone(event.target.value)} placeholder="+923001234567" />
          </label>
          <Button disabled={action.busy}>{action.busy ? 'Sending…' : 'Send blood request'}</Button>
          <Notice>{action.message}</Notice>
        </form>

        <section className="list-panel" aria-label="Your blood requests">
          <header><h2>Your blood requests</h2><Refresh busy={requests.loading} onClick={requests.refresh} /></header>
          <Notice>{requests.error || (requests.loading && 'Loading requests…') || closeAction.message}</Notice>
          {requests.data?.length === 0 && <p>No blood requests yet.</p>}
          {requests.data?.map((item) => (
            <article key={item.id}>
              <div className="case-meta"><span className="tag">{item.status}</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></div>
              <h3>{item.bloodGroup} · {item.units} {item.units === 1 ? 'unit' : 'units'}</h3>
              <p>{item.hospitalLocation} · {item.city}</p>
              <p>Your contact: {item.contactPhone}</p>
              {item.responses.length === 0 ? <p>No responses yet.</p> : (
                <ul className="mt-3">
                  {item.responses.map((response) => (
                    <li key={response.id} className="border-t border-border py-3">
                      <strong>{response.kind === 'DONOR' ? 'Donor' : 'Hospital'} · {response.name}</strong>
                      <p>{response.unitsOffered} {response.unitsOffered === 1 ? 'unit' : 'units'} offered</p>
                      {response.contactPhone && <a href={'tel:' + response.contactPhone}>{response.contactPhone}</a>}
                    </li>
                  ))}
                </ul>
              )}
              {item.status === 'OPEN' && <div className="actions">
                {(['FULFILLED', 'CANCELLED'] as const).map((status) => (
                  <Button key={status} variant={status === 'FULFILLED' ? 'default' : 'outline'}
                    disabled={closeAction.busy} onClick={() => void closeAction.run(async () => {
                      await api.request('/blood/requests/' + item.id + '/close', 'POST', { status })
                      await requests.refresh()
                    }, requests.refresh)}>
                    {status === 'FULFILLED' ? 'Mark fulfilled' : 'Cancel request'}
                  </Button>
                ))}
              </div>}
            </article>
          ))}
        </section>
      </div>
    </>
  )
}

export function DonorWorkspace({ api }: { api: API }) {
  const profile = useResource<DonorProfile>(api, '/blood/donor-profile')
  const matching = useResource<OpenRequest[]>(api, profile.data ? '/blood/requests/matching' : null)
  const action = useAction()
  const responseAction = useAction()
  const [bloodGroup, setBloodGroup] = useState('O+')
  const [city, setCity] = useState('Karachi')
  const [phone, setPhone] = useState('')
  const [available, setAvailable] = useState(true)
  const [consent, setConsent] = useState(false)
  useEffect(() => {
    if (!profile.data) return
    setBloodGroup(profile.data.bloodGroup)
    setCity(profile.data.city || 'Karachi')
    setPhone(profile.data.phone || '')
    setAvailable(profile.data.available)
  }, [profile.data])
  useVisibleRefresh(matching.refresh)

  return (
    <>
      <p className="notice">{screening}</p>
      <div className="staff-columns mt-4">
        <form className="form-card" onSubmit={(event) => {
          event.preventDefault()
          void action.run(async () => {
            await api.request('/blood/donor-profile', 'PUT', {
              bloodGroup, city: city.trim(), phone: phone.trim(), available, consent,
            })
            action.setMessage('Donor profile saved.')
            await profile.refresh()
          })
        }}>
          <h2>Donate blood</h2>
          <p>Your number is shown only to requesters after you offer to donate.</p>
          <GroupSelect value={bloodGroup} onChange={setBloodGroup} />
          <label>
            City
            <input required minLength={3} maxLength={40} value={city}
              onChange={(event) => setCity(event.target.value)} />
          </label>
          <label>
            Your contact number
            <input type="tel" required pattern={phonePattern} maxLength={16} value={phone}
              onChange={(event) => setPhone(event.target.value)} placeholder="+923001234567" />
          </label>
          <label className="check-row">
            <input type="checkbox" checked={available}
              onChange={(event) => setAvailable(event.target.checked)} />
            Available to donate
          </label>
          <label className="check-row">
            <input type="checkbox" required checked={consent}
              onChange={(event) => setConsent(event.target.checked)} />
            I agree to receive matching requests and share my number when I offer to donate.
          </label>
          <Button disabled={action.busy}>{action.busy ? 'Saving…' : 'Save donor profile'}</Button>
          <Notice>{profile.error || (profile.loading && 'Loading donor profile…') || action.message}</Notice>
        </form>

        <section className="list-panel" aria-label="Matching blood requests">
          <header><h2>Matching requests</h2><Refresh busy={matching.loading} onClick={matching.refresh} /></header>
          <Notice>{matching.error || (matching.loading && 'Loading matching requests…') || responseAction.message}</Notice>
          {!profile.data && !profile.loading && <p>Save your donor profile to see requests.</p>}
          {profile.data && !profile.data.available && <p>Set yourself available to see requests.</p>}
          {matching.data?.length === 0 && profile.data?.available && <p>No matching open requests.</p>}
          {matching.data?.map((item) => (
            <article key={item.id}>
              <div className="case-meta"><span className="tag">Open</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></div>
              <h3>{item.bloodGroup} · {item.units} {item.units === 1 ? 'unit needed' : 'units needed'}</h3>
              <p>{item.hospitalLocation} · {item.city}</p>
              {item.responded ? <p>Offer sent.</p> : <Button disabled={responseAction.busy} onClick={() => void responseAction.run(async () => {
                await api.request('/blood/requests/' + item.id + '/donor-response', 'POST')
                await matching.refresh()
              }, matching.refresh)}>I can donate</Button>}
            </article>
          ))}
        </section>
      </div>
    </>
  )
}

function HospitalOffer({ api, hospitalId, item, refresh }: {
  api: API; hospitalId: string; item: OpenRequest; refresh: () => Promise<void>
}) {
  const action = useAction()
  const [units, setUnits] = useState('1')
  const [contactPhone, setContactPhone] = useState('')
  if (item.responded) return <p>Hospital response sent.</p>
  return (
    <form className="mt-3 grid gap-3" onSubmit={(event) => {
      event.preventDefault()
      void action.run(async () => {
        await api.request('/hospitals/' + hospitalId + '/family-blood-requests/' + item.id + '/responses', 'POST', {
          units: Number(units), contactPhone: contactPhone.trim(),
        })
        await refresh()
      }, refresh)
    }}>
      <div className="fields">
        <label>
          Units available
          <input type="number" min="1" step="1" required value={units}
            onChange={(event) => setUnits(event.target.value)} />
        </label>
        <label>
          Hospital contact number
          <input type="tel" required pattern={phonePattern} maxLength={16} value={contactPhone}
            onChange={(event) => setContactPhone(event.target.value)} placeholder="03001234567" />
        </label>
      </div>
      <Button disabled={action.busy}>{action.busy ? 'Sending…' : 'Offer units'}</Button>
      <Notice>{action.message}</Notice>
    </form>
  )
}

export function HospitalBloodRequests({ api, hospitalId }: { api: API; hospitalId: string }) {
  const requests = useResource<OpenRequest[]>(api, '/hospitals/' + hospitalId + '/family-blood-requests')
  useVisibleRefresh(requests.refresh)
  return (
    <section className="list-panel" aria-label="Open family blood requests">
      <header><h2>Open blood requests</h2><Refresh busy={requests.loading} onClick={requests.refresh} /></header>
      <Notice>{requests.error || (requests.loading && 'Loading blood requests…')}</Notice>
      {requests.data?.length === 0 && <p>No open blood requests.</p>}
      {requests.data?.map((item) => (
        <article key={item.id}>
          <div className="case-meta"><span className="tag">Open</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></div>
          <h3>{item.bloodGroup} · {item.units} {item.units === 1 ? 'unit needed' : 'units needed'}</h3>
          <p>{item.hospitalLocation} · {item.city}</p>
          <HospitalOffer api={api} hospitalId={hospitalId} item={item} refresh={requests.refresh} />
        </article>
      ))}
    </section>
  )
}
