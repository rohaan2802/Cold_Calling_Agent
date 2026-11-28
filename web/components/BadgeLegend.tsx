import { BADGE_LEGEND_INTRO, RECORDING_BADGES, type BadgeCopy } from "@/lib/recordingBadges";

const ORDER = ["A", "P", "V"] as const;

function Item({ badge }: { badge: BadgeCopy }) {
  return (
    <li className="badge-legend-item">
      <span
        className={`badge source-badge source-${badge.letter.toLowerCase()}`}
        title={badge.title}
        aria-label={`(${badge.letter}) ${badge.short}`}
      >
        ({badge.letter})
      </span>
      <div>
        <strong>
          ({badge.letter}) {badge.short}
        </strong>
        <p>{badge.shows}</p>
        <p className="badge-legend-why">
          <span>Why it exists.</span> {badge.why}
        </p>
      </div>
    </li>
  );
}

/** Visible A / P / V legend for Call History and the call detail page. */
export default function BadgeLegend({ compact = false }: { compact?: boolean }) {
  return (
    <aside className={`badge-legend${compact ? " is-compact" : ""}`} aria-labelledby="badge-legend-title">
      <h3 id="badge-legend-title">What (A), (P) and (V) mean</h3>
      <p className="badge-legend-intro">{BADGE_LEGEND_INTRO}</p>
      <ul className="badge-legend-list">
        {ORDER.map((letter) => (
          <Item key={letter} badge={RECORDING_BADGES[letter]} />
        ))}
      </ul>
    </aside>
  );
}
