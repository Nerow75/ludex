import { useRef, useState } from "react";
import { MAX_RESUME, type Game, type ResumeEntry } from "../lib/api";
import { nameFrom, withPhrase } from "../lib/couch";
import { formatDuration, relativeTime } from "../lib/format";
import { lang, t, type Lang } from "../lib/i18n";
import { useCouchKeyboard } from "./CouchKeyboard";
import { CouchPanel, hint, type PanelItem } from "./CouchPanel";
import type { CouchActions, GamePanel, PanelBase } from "./CouchPanels";
import { CloseIcon, NoteIcon, SaveIcon } from "./Icons";

const SIGNS = ".,'!?-";
const ACCENTS: Partial<Record<Lang, string>> = { fr: "éèàêçù", de: "äöüß", es: "áéíóúñ", it: "àèéìòù", "pt-BR": "ãáéíóç" };

interface NoteProps extends GamePanel {
  drafts: Map<string, string>;
  onWrite: CouchActions["onWriteNote"];
}

interface WriterProps extends NoteProps {
  entry?: ResumeEntry;
  title: string;
  subtitle: string;
  more?: PanelItem[];
  onDone: () => void;
}

function CouchWriter({ base, game, drafts, entry, title, subtitle, more = [], onWrite, onDone }: WriterProps) {
  const draft = `${game.id}/${entry?.at ?? ""}`;
  const initial = entry?.text ?? "";
  const [typed, setTyped] = useState(() => drafts.get(draft) ?? initial);
  const busy = useRef(false);
  const text = t.extras.couch.panels;
  const value = nameFrom(typed);
  const ready = value !== "" && value !== initial;
  const change = (next: (typed: string) => string) =>
    setTyped((before) => {
      const after = next(before);
      drafts.set(draft, after);
      return after;
    });
  const save = () => {
    if (!ready || busy.current) return;
    busy.current = true;
    void onWrite(game, entry?.at ?? null, value).then((saved) => {
      busy.current = false;
      if (!saved) return;
      drafts.delete(draft);
      onDone();
    });
  };
  const keyboard = useCouchKeyboard(change, { max: MAX_RESUME, more: (ACCENTS[lang()] ?? "") + SIGNS, onEnter: save });
  return (
    <CouchPanel
      {...base}
      title={title}
      subtitle={subtitle}
      field={value}
      placeholder={t.fiche.resume.placeholder}
      longField
      sections={[
        { id: "save", items: [{ id: "save", label: text.saveNote, art: <SaveIcon />, disabled: !ready, onPress: save }] },
        {
          id: "phrases",
          layout: "phrases",
          items: text.phrases.map((phrase) => ({
            id: `p:${phrase}`,
            label: phrase,
            then: "save",
            onPress: () => change((now) => [...withPhrase(now, phrase)].slice(0, MAX_RESUME).join("")),
          })),
        },
        keyboard.section,
        { id: "more", items: more },
      ]}
      hints={[...keyboard.hints, ...(ready ? [hint(["RT"], [], t.fiche.resume.save)] : [])]}
      onAct={(a) => {
        if (keyboard.onAct(a)) return true;
        if (a !== "nextFilter") return false;
        save();
        return true;
      }}
      onKey={keyboard.onKey}
    />
  );
}

interface AskProps {
  base: PanelBase;
  game: Game;
  secs: number;
  drafts: Map<string, string>;
  onWrite: CouchActions["onWriteNote"];
  onDone: () => void;
  onQuiet: () => void;
}

export function CouchAsk({ secs, onDone, onQuiet, ...props }: AskProps) {
  const text = t.fiche.resume;
  return (
    <CouchWriter
      {...props}
      title={text.ask(props.game.title)}
      subtitle={text.askDetail(formatDuration(secs))}
      more={[
        { id: "skip", label: text.skip, art: <CloseIcon />, onPress: onDone },
        { id: "quiet", label: text.quiet, onPress: onQuiet },
      ]}
      onDone={onDone}
    />
  );
}

type View = { kind: "list" } | { kind: "write"; entry?: ResumeEntry } | { kind: "erase"; entry: ResumeEntry };

export function CouchNotes({ base, game, drafts, onWrite, onQuiet }: NoteProps & { onQuiet: CouchActions["onQuiet"] }) {
  const [view, setView] = useState<View>({ kind: "list" });
  const [first, setFirst] = useState(base.first);
  const text = t.fiche.resume;
  const own = t.extras.couch.panels;
  const back = () => setView({ kind: "list" });
  const open = (next: View, from: string) => {
    setFirst(from);
    setView(next);
  };
  const inside = { ...base, first: null, onFocusItem: () => {}, onBack: back };

  if (view.kind === "write") {
    return <CouchWriter base={inside} game={game} drafts={drafts} entry={view.entry} title={view.entry ? text.edit : text.again} subtitle={game.title} onWrite={onWrite} onDone={back} />;
  }
  if (view.kind === "erase") {
    return (
      <CouchPanel
        {...inside}
        key="erase"
        title={own.eraseTitle}
        subtitle={game.title}
        sections={[
          {
            id: "erase",
            note: view.entry.text,
            items: [
              { id: "keep", label: own.keepNote, onPress: back },
              { id: "erase", label: text.remove, onPress: () => void onWrite(game, view.entry.at, "").then((done) => done && back()) },
            ],
          },
        ]}
      />
    );
  }
  const entries = game.resume?.entries ?? [];
  return (
    <CouchPanel
      {...base}
      key="list"
      first={first}
      title={text.title}
      subtitle={game.title}
      sections={[
        { id: "new", note: entries.length ? null : text.empty, items: [{ id: "new", label: entries.length ? text.again : text.add, art: <NoteIcon />, more: true, onPress: () => open({ kind: "write" }, "new") }] },
        {
          id: "notes",
          items: entries.map((entry) => ({
            id: `n:${entry.at}`,
            label: entry.text,
            detail: relativeTime(entry.at),
            action: text.edit,
            onPress: () => open({ kind: "write", entry }, `n:${entry.at}`),
            extra: { label: text.remove, run: () => open({ kind: "erase", entry }, `n:${entry.at}`) },
          })),
        },
        { id: "quiet", items: game.resume?.quiet ? [{ id: "askAgain", label: text.askAgain, onPress: () => onQuiet(game, false) }] : [] },
      ]}
    />
  );
}
