import {
  SCHEDULE_STATUS_LABEL,
  type DiagramPoint,
} from '../vehicle-diagram'
import {
  serviceMapModelFor,
  type ServiceMapModelId,
} from '../service-map-models'

type Props = {
  points: DiagramPoint[]
  selectedId: string | null
  onSelect: (id: string) => void
  modelId: ServiceMapModelId
}

function Lc200Art() {
  return (
    <>
      <line className="diagram-ground" x1="38" y1="368" x2="762" y2="368" />
      <path
        className="diagram-body"
        d="M60 300 L62 170 Q64 158 78 152 L145 118 Q154 112 166 112 L505 112 Q518 112 530 120 L605 172 Q616 180 632 184 L724 198 Q744 202 750 218 L758 300 Z"
      />
      <g className="diagram-glass">
        <path d="M150 132 L248 132 L248 190 L140 190 Z" />
        <path d="M260 132 L376 132 L376 190 L260 190 Z" />
        <path d="M390 132 L490 132 L558 178 L390 190 Z" />
      </g>
      <g className="diagram-line">
        <path d="M258 132 L258 190" />
        <path d="M386 132 L386 190" />
        <path d="M258 190 L258 296" />
        <path d="M386 190 L386 296" />
        <path d="M300 216 L322 216" />
        <path d="M424 216 L446 216" />
        <path d="M570 164 L584 173 L577 180" />
        <path d="M86 240 L740 240" />
      </g>
      <g className="diagram-rack">
        <path d="M164 100 L502 100" />
        <path d="M173 100 L173 112" />
        <path d="M286 100 L286 112" />
        <path d="M399 100 L399 112" />
        <path d="M492 100 L492 112" />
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
        <rect x="692" y="198" width="50" height="24" rx="4" />
        <path d="M698 205 L736 205" />
        <path d="M698 212 L736 212" />
        <path d="M698 219 L736 219" />
        <path d="M76 220 L86 220" />
      </g>
      <g className="diagram-wheel">
        <circle cx="185" cy="310" r="54" />
        <circle cx="185" cy="310" r="30" />
        <circle cx="615" cy="310" r="54" />
        <circle cx="615" cy="310" r="30" />
      </g>
    </>
  )
}

function CivicArt() {
  return (
    <>
      <line className="diagram-ground" x1="38" y1="368" x2="762" y2="368" />
      <path
        className="diagram-body"
        d="M58 300 L60 238 Q61 224 74 218 L116 207 L174 156 Q184 146 198 146 L400 143 Q416 143 430 153 L498 197 Q510 204 526 207 L688 217 Q708 221 716 234 L724 300 Z"
      />
      <g className="diagram-glass">
        <path d="M184 160 L286 156 L286 198 L164 202 Z" />
        <path d="M300 156 L400 152 L468 191 L300 201 Z" />
      </g>
      <g className="diagram-line">
        <path d="M292 156 L292 198" />
        <path d="M420 154 L420 200" />
        <path d="M292 200 L292 296" />
        <path d="M420 200 L420 296" />
        <path d="M330 216 L352 216" />
        <path d="M444 216 L466 216" />
        <path d="M480 186 L494 195 L487 202" />
        <path d="M100 240 L690 240" />
      </g>
      <g className="diagram-component">
        <rect x="620" y="245" width="58" height="35" rx="6" />
        <path d="M628 254 L670 254" />
        <rect x="525" y="270" width="75" height="24" rx="7" />
        <circle cx="500" cy="292" r="16" />
        <rect x="330" y="270" width="70" height="26" rx="7" />
        <path d="M500 292 L240 292" />
        <path d="M205 312 L610 312" />
        <path d="M218 276 L232 300" />
        <path d="M596 276 L582 300" />
      </g>
      <g className="diagram-line">
        <path d="M60 292 L72 302" />
        <path d="M712 292 L730 300" />
        <circle cx="700" cy="216" r="5" />
        <path d="M62 220 L74 220" />
        <path d="M690 230 L720 230" />
      </g>
      <g className="diagram-wheel">
        <circle cx="205" cy="312" r="48" />
        <circle cx="205" cy="312" r="26" />
        <circle cx="610" cy="312" r="48" />
        <circle cx="610" cy="312" r="26" />
      </g>
    </>
  )
}

/** A flat side-view reference matching the selected 3D model. */
export function VehicleDiagram({
  points,
  selectedId,
  onSelect,
  modelId,
}: Props) {
  const model = serviceMapModelFor(modelId)
  return (
    <div className="vehicle-diagram">
      <div className="vehicle-diagram__frame">
        <svg
          className="vehicle-diagram__art"
          viewBox="0 0 800 420"
          role="img"
          aria-label={
            modelId === 'civic2000'
              ? 'Side-view line drawing of a 2000 Honda Civic sedan with service points'
              : 'Side-view line drawing of a Land Cruiser 200 SUV with service points'
          }
        >
          {modelId === 'civic2000' ? <CivicArt /> : <Lc200Art />}
        </svg>

        {points.map((point, index) => {
          const position = model.flatHotspots?.[point.serviceType] ?? point
          return (
            <button
              key={point.id}
              type="button"
              className={`diagram-hotspot diagram-hotspot--${point.tone}${point.id === selectedId ? ' is-selected' : ''}`}
              style={{ left: `${position.x}%`, top: `${position.y}%` }}
              aria-label={`${point.label} location, ${SCHEDULE_STATUS_LABEL[point.status]}`}
              aria-pressed={point.id === selectedId}
              onClick={() => onSelect(point.id)}
            >
              <span className="diagram-hotspot__dot">{index + 1}</span>
            </button>
          )
        })}
      </div>
      <p className="vehicle-diagram__caption">
        Flat side-view reference for the {model.label}. Not a workshop manual;
        confirm service locations for your vehicle in the owner’s manual.
      </p>
    </div>
  )
}
