import { ggDealsKey, ggDealsKeyPage, ggDealsKeyRemove, ggDealsKeySave } from "../lib/api";
import { t } from "../lib/i18n";
import { PersonalKey, type KeyCalls } from "./PersonalKey";

const CALLS: KeyCalls = { read: ggDealsKey, save: ggDealsKeySave, remove: ggDealsKeyRemove, page: ggDealsKeyPage };

export function GgDealsKey() {
  return <PersonalKey texts={t.settings.stores.ggdeals} calls={CALLS} maxLength={128} />;
}
