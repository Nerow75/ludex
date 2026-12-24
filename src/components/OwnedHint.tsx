import { useEffect, useMemo, useState } from "react";
import type { Game } from "../lib/api";
import { cleanTitle } from "../lib/format";
import { t } from "../lib/i18n";
import { mergeOwned, ownedMatch, storeName } from "../lib/notInstalled";
import { useOwnedLibraries } from "./useOwnedLibraries";

const CALM_MS = 400;

interface Props {
  query: string;
  games: readonly Game[];
  onOpen: (title: string) => void;
}

export function OwnedHint(props: Props) {
  const [calm, setCalm] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setCalm(true), CALM_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return calm ? <OwnedMatch {...props} /> : null;
}

function OwnedMatch({ query, games, onOpen }: Props) {
  const { libs } = useOwnedLibraries(games);
  const owned = useMemo(() => mergeOwned(libs), [libs]);
  const match = useMemo(() => ownedMatch(owned, query), [owned, query]);
  if (!match) return null;
  const title = cleanTitle(match.title);
  return (
    <button type="button" className="btn-play" onClick={() => onOpen(title)}>
      {t.app.noResults.owned(title, match.copies.map((c) => storeName(c.store)).join(", "))}
    </button>
  );
}
