import { formatNumber, t } from "../lib/i18n";
import { MinusIcon } from "./Icons";

interface Props {
  label: string;
  count?: number;
  kept: boolean;
  excluded: boolean;
  onKeep: () => void;
  onExclude: () => void;
}

/** Puce d'un critère : le nom garde les jeux qui ont cette valeur, le « − » les écarte (« Sauf … »). */
export function PickChip({ label, count, kept, excluded, onKeep, onExclude }: Props) {
  const except = t.common.understood.not(label);
  return (
    <span className={`chip chip--duo${kept ? " is-kept" : excluded ? " is-excluded" : ""}`}>
      <button type="button" className="chip__name" aria-pressed={kept} onClick={onKeep}>
        <span>{label}</span>{count !== undefined && <em>{formatNumber(count)}</em>}
      </button>
      <button type="button" className="chip__not" aria-pressed={excluded} aria-label={except} title={except} onClick={onExclude}>
        <MinusIcon />
      </button>
    </span>
  );
}
