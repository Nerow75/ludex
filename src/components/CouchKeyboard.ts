import { useRef } from "react";
import type { CouchAction } from "../lib/couch";
import { COUCH_LETTERS, COUCH_QUERY_MAX, couchSearchKey, eraseText, typeText } from "../lib/couchSearch";
import { t } from "../lib/i18n";
import { hint, type PanelSection } from "./CouchPanel";

interface Options {
  max?: number;
  more?: string;
  onEnter?: () => void;
}

export function useCouchKeyboard(change: (next: (typed: string) => string) => void, { max = COUCH_QUERY_MAX, more = "", onEnter }: Options = {}) {
  const fromKeys = useRef(false);
  const text = t.extras.couch.search;
  const erase = () => change(eraseText);
  const write = (letters: string) => change((typed) => typeText(typed, letters, max));
  const section: PanelSection = {
    id: "letters",
    layout: "letters",
    items: [
      ...[...COUCH_LETTERS, ...more].map((l) => ({ id: `k:${l}`, label: l.toUpperCase(), onPress: () => write(l) })),
      { id: "k:space", label: text.space, onPress: () => write(" ") },
      { id: "k:erase", label: text.erase, onPress: erase },
      { id: "k:clear", label: text.clear, onPress: () => change(() => "") },
    ],
  };
  return {
    section,
    hints: [hint(["X"], [], text.erase), hint(["Y"], [], text.space)],
    onAct: (a: CouchAction): boolean => {
      fromKeys.current = false;
      if (a === "fiche") erase();
      else if (a === "favorite") write(" ");
      else return false;
      return true;
    },
    onKey: (e: KeyboardEvent): boolean => {
      if (e.key === "Enter" && fromKeys.current && onEnter) {
        onEnter();
        return true;
      }
      const input = couchSearchKey(e, false);
      if (!input) return false;
      if ("text" in input) write(input.text);
      else if (input.action === "erase") erase();
      else return false;
      fromKeys.current = true;
      return true;
    },
  };
}
