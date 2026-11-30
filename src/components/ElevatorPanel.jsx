import { ArrowDown, ArrowUp, X } from 'lucide-react'

/* Real lift controls: a floor list with up/down direction, the current floor
 * lit, and a call button per landing. The same choices are available as
 * physical buttons inside the cab. */
export default function ElevatorPanel({ floors = [], currentFloorId, onSelect, onClose }) {
  if (floors.length < 2) return null
  const currentIndex = Math.max(0, floors.findIndex((floor) => floor.id === currentFloorId))
  return <div className="lift-panel" role="dialog" aria-label="Lift controls">
    <div className="lift-panel-head">
      <span className="eyebrow">GLASS LIFT</span>
      <b>{floors[currentIndex]?.name || 'Lift'}</b>
      {onClose && <button type="button" className="lift-panel-close" onClick={onClose} title="Close lift controls" aria-label="Close lift controls"><X size={13} /></button>}
    </div>
    <div className="lift-panel-grid">
      <div className="lift-call">
        {floors[currentIndex + 1] && <button type="button" onClick={() => onSelect(floors[currentIndex + 1].id)} title={`Ride up to ${floors[currentIndex + 1].name}`} aria-label={`Ride up to ${floors[currentIndex + 1].name}`}><ArrowUp size={14} /></button>}
        {floors[currentIndex - 1] && <button type="button" onClick={() => onSelect(floors[currentIndex - 1].id)} title={`Ride down to ${floors[currentIndex - 1].name}`} aria-label={`Ride down to ${floors[currentIndex - 1].name}`}><ArrowDown size={14} /></button>}
      </div>
      <div className="lift-floor-list">
        {[...floors].reverse().map((floor) => {
          const index = floors.indexOf(floor)
          return <button
          key={floor.id}
          type="button"
          className={`lift-floor${floor.id === currentFloorId ? ' lift-floor-active' : ''}`}
          aria-pressed={floor.id === currentFloorId}
          onClick={() => onSelect(floor.id)}
        >
          <span className="lift-floor-number">{index + 1}</span>
          <b>{floor.name}</b>
          <small>{index > currentIndex ? 'Up' : index < currentIndex ? 'Down' : 'Here'}</small>
        </button>
        })}
      </div>
    </div>
    <p className="lift-panel-note">Press a floor and the doors close automatically.</p>
  </div>
}
