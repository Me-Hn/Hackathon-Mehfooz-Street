import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'

export function MobileSheet({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  const [expanded, setExpanded] = useState(true)
  const handle = useRef<HTMLButtonElement>(null)
  const startY = useRef(0)
  const dragged = useRef(false)
  const Icon = expanded ? ChevronDown : ChevronUp
  useLayoutEffect(() => {
    if (!expanded) handle.current?.scrollIntoView({ block: 'nearest' })
  }, [expanded])
  return (
    <div className="mobile-sheet" data-expanded={expanded}>
      <button
        ref={handle}
        type="button"
        className="sheet-handle"
        aria-expanded={expanded}
        aria-controls={id}
        onPointerDown={(event) => {
          startY.current = event.clientY
          dragged.current = false
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerUp={(event) => {
          const distance = event.clientY - startY.current
          if (Math.abs(distance) > 24) {
            dragged.current = true
            setExpanded(distance < 0)
          }
        }}
        onClick={(event) => {
          if (!dragged.current || event.detail === 0) setExpanded((value) => !value)
          dragged.current = false
        }}
      >
        {label}
        <Icon size={16} aria-hidden="true" />
      </button>
      <div className="sheet-content" id={id}>
        {children}
      </div>
    </div>
  )
}
