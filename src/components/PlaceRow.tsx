import { t } from "../lib/i18n";
import type { Place } from "../lib/places";
import { ChevronRightIcon } from "./Icons";

export function PlaceRow({ places, onOpen }: { places: readonly Place[]; onOpen: (place: Place) => void }) {
  if (!places.length) return null;
  return (
    <ul className="pills" data-tools aria-label={t.app.places.label}>
      <li className="understood__lead" aria-hidden="true">{t.app.places.label}</li>
      {places.map((place) => (
        <li key={place.id}>
          <button type="button" className="chip places__chip" onClick={() => onOpen(place)}>
            {place.parent && <><small>{place.parent}</small><ChevronRightIcon /></>}
            {place.label}
          </button>
        </li>
      ))}
    </ul>
  );
}
