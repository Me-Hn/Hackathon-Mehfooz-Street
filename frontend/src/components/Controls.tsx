import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from './ui/button'
import { caseLink } from '@/lib/api'
import { uuidPattern } from '@/lib/trip'

export function Notice({ children }: { children: React.ReactNode }) {
  return children ? (
    <p className="notice" role="status">
      {children}
    </p>
  ) : null
}
export function Refresh({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <Button variant="outline" disabled={busy} onClick={onClick}>
      <RefreshCw size={15} />
      Refresh
    </Button>
  )
}
export function OpenCase({ role }: { role: string }) {
  const [id, setId] = useState('')
  return (
    <form
      className="form-card compact"
      onSubmit={(e) => {
        e.preventDefault()
        location.hash = caseLink(role, id.trim().toLowerCase())
      }}
    >
      <h2>Open an incident</h2>
      <label>
        Incident ID
        <input
          value={id}
          onChange={(e) => setId(e.target.value)}
          required
          pattern={uuidPattern}
          placeholder="Enter incident UUID"
        />
      </label>
      <Button variant="outline">Open incident</Button>
    </form>
  )
}
