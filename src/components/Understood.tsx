import type { SmartRules } from "../lib/api";
import { formatNumber, t } from "../lib/i18n";
import { rulesOf, withoutPart, type Found, type Offer } from "../lib/understand";
import { SparkIcon } from "./Icons";

interface Props {
  query: string;
  found: Found;
  offers: Offer[];
  completing: boolean;
  onQuery: (query: string) => void;
  onKeep: ((rules: SmartRules) => void) | null;
}

export function Understood({ query, found, offers, completing, onQuery, onKeep }: Props) {
  const { intent, relaxed } = found;
  if (!intent && !offers.length) return null;
  const text = t.app.understood;
  const rules = intent && onKeep && found.games.length ? rulesOf(intent) : null;
  return (
    <div className="understood">
      {intent && (
        <ul className="pills" aria-label={text.label}>
          <li className="understood__lead" aria-hidden="true"><SparkIcon />{text.lead}</li>
          {intent.parts.map((p) => (
            <li key={`${p.id}-${p.from}`} className="pill">
              {p.label}
              <button type="button" aria-label={text.remove(p.label)} title={text.removeTitle} onClick={() => onQuery(withoutPart(query, p))}>×</button>
            </li>
          ))}
          {intent.ignored && <li className="understood__ignored">{text.ignored(intent.ignored)}</li>}
          {rules && onKeep && (
            <li>
              <button type="button" className="chip chip--add" onClick={() => onKeep(rules)}><SparkIcon />{text.keep}</button>
            </li>
          )}
        </ul>
      )}
      {relaxed.length > 0 && (
        <ul className="pills" aria-label={text.relax}>
          <li className="understood__lead">{text.relax}</li>
          {relaxed.map(({ part, count }) => (
            <li key={`${part.id}-${part.from}`}>
              <button type="button" className="chip" onClick={() => onQuery(withoutPart(query, part))}>{text.without(part.label)}<em>{formatNumber(count)}</em></button>
            </li>
          ))}
        </ul>
      )}
      {offers.length > 0 && (
        <ul className="pills" aria-label={completing ? text.complete : text.refine}>
          <li className="understood__lead">{completing ? text.complete : text.refine}</li>
          {offers.map((o) => (
            <li key={o.query}>
              <button type="button" className="chip" onClick={() => onQuery(o.query)}>{o.text}<em>{formatNumber(o.count)}</em></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
