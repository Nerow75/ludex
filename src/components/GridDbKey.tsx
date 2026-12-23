import { gridDbKey, gridDbKeyPage, gridDbKeyRemove, gridDbKeySave } from "../lib/api";
import { t } from "../lib/i18n";
import { PersonalKey, type KeyCalls } from "./PersonalKey";

const CALLS: KeyCalls = { read: gridDbKey, save: gridDbKeySave, remove: gridDbKeyRemove, page: gridDbKeyPage };

export function GridDbKey({ onSaved }: { onSaved: () => void }) {
  return <PersonalKey texts={t.fiche.images.griddb} calls={CALLS} maxLength={64} onSaved={onSaved} />;
}
