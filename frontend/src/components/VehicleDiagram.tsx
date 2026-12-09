import type { DiagramPoint } from '../vehicle-diagram'

type Props = {
  points: DiagramPoint[]
  selectedId: string | null
  onSelect: (id: string) => void
}

/** An original SUV side view with numbered, selectable service points. */
export function VehicleDiagram({ points, selectedId, onSelect }: Props) {
  return (
    <div className="vehicle-diagram">
      <div className="vehicle-diagram__frame">
        <svg
          className="vehicle-diagram__art"
          viewBox="0 0 800 420"
          role="img"
          aria-label="Original side-view line drawing of an SUV with service points"
        >
          <line
            className="diagram-ground"
            x1="38"
            y1="368"
            x2="762"
            y2="368"
          />

          <path
            className="diagram-body"
            d="M70 300 L72 214 Q73 202 84 195 L154 121 Q163 113 175 113 L510 113 Q524 113 536 121 L618 177 Q627 184 641 187 L726 200 Q744 204 750 218 L758 300 Z"
          />

          <g className="diagram-glass">
            <path d="M152 134 L252 134 L252 190 L136 190 Z" />
            <path d="M264 134 L378 134 L378 190 L264 190 Z" />
            <path d="M391 134 L494 134 L560 178 L391 190 Z" />
          </g>

          <g className="diagram-line">
            <path d="M258 134 L258 190" />
            <path d="M386 134 L386 190" />
            <path d="M258 190 L258 296" />
            <path d="M386 190 L386 296" />
            <path d="M300 216 L322 216" />
            <path d="M424 216 L446 216" />
            <path d="M572 165 L586 174 L579 181" />
          </g>

          <g className="diagram-rack">
            <path d="M172 101 L500 101" />
            <path d="M181 101 L181 113" />
            <path d="M294 101 L294 113" />
            <path d="M407 101 L407 113" />
            <path d="M490 101 L490 113" />
          </g>

          <g className="diagram-component">
            <rect x="646" y="238" width="68" height="40" rx="7" />
            <path d="M654 248 L706 248" />
            <path d="M654 258 L706 258" />
            <rect x="530" y="256" width="88" height="26" rx="8" />
            <circle cx="508" cy="282" r="14" />
            <rect x="310" y="258" width="82" height="30" rx="8" />
            <circle cx="225" cy="290" r="20" />
            <path d="M508 282 L245 290" />
            <path d="M185 310 L615 310" />
            <path d="M205 270 L220 300" />
            <path d="M595 270 L580 300" />
          </g>

          <g className="diagram-line">
            <path d="M62 292 L74 302" />
            <path d="M744 292 L764 300" />
            <circle cx="735" cy="208" r="6" />
            <path d="M76 220 L86 220" />
          </g>

          <g className="diagram-wheel">
            <circle cx="185" cy="310" r="54" />
            <circle cx="185" cy="310" r="30" />
            <circle cx="615" cy="310" r="54" />
            <circle cx="615" cy="310" r="30" />
          </g>
        </svg>

        {points.map((point, index) => (
          <button
            key={point.id}
            type="button"
            className={`diagram-hotspot diagram-hotspot--${point.status}${point.id === selectedId ? ' is-selected' : ''}`}
            style={{ left: `${point.x}%`, top: `${point.y}%` }}
            aria-label={`${point.label} location`}
            aria-pressed={point.id === selectedId}
            onClick={() => onSelect(point.id)}
          >
            <span className="diagram-hotspot__dot">{index + 1}</span>
          </button>
        ))}
      </div>
      <p className="vehicle-diagram__caption">
        Original prototype map, not a workshop manual. Confirm service
        locations for your vehicle in the owner’s manual.
      </p>
    </div>
  )
}
