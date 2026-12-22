import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import {
  chooseCover,
  cropImage,
  gameImages,
  gameScreenshots,
  pasteImage,
  proposeImages,
  resetCover,
  screenshotAsImage,
  useProposal as applyProposal,
  type ArtEvent,
  type ArtKind,
  type Game,
  type ImageProposals,
  type ImageSlot,
  type Screenshot,
} from "../lib/api";
import { titleColor } from "../lib/color";
import { areaOf, ART_KINDS, CENTERED, cropStyle, dragged, frameOf, framingOf, MAX_ZOOM, type Framing } from "../lib/gameImages";
import { t } from "../lib/i18n";
import { useDialog } from "./focus";
import { GridDbKey } from "./GridDbKey";
import { CloseIcon } from "./Icons";

interface Props {
  game: Game;
  kind: ArtKind;
  onKind: (kind: ArtKind) => void;
  onChanged: (event: ArtEvent) => void;
  onSeveral: () => Promise<void>;
  onClose: () => void;
}

const urlOf = (game: Game, kind: ArtKind) => (kind === "cover" ? game.coverUrl : kind === "hero" ? game.heroUrl : game.logoUrl);

function Preview({ game, kind }: { game: Game; kind: ArtKind }) {
  const [failed, setFailed] = useState<string | null>(null);
  const url = urlOf(game, kind);
  return (
    <span className={`gimg__frame gimg__frame--${kind}`} style={{ ["--art-tint" as string]: titleColor(game.title) }}>
      {url && failed !== url ? <img src={url} alt="" draggable={false} onError={() => setFailed(url)} /> : <span className="gimg__none">{t.fiche.images.none}</span>}
    </span>
  );
}

function Cropper({ slot, busy, onSave, onCancel }: { slot: ImageSlot; busy: boolean; onSave: (area: ReturnType<typeof areaOf>) => void; onCancel: () => void }) {
  const [ratio, setRatio] = useState<number | null>(null);
  const [framing, setFraming] = useState<Framing>(CENTERED);
  const last = useRef<{ x: number; y: number } | null>(null);
  const tx = t.fiche.images;
  const frame = frameOf(slot.kind) ?? 1;
  const area = areaOf(framing, ratio ?? frame, frame);

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const from = last.current;
    if (!from || !ratio) return;
    const box = e.currentTarget.getBoundingClientRect();
    const [dx, dy] = [(e.clientX - from.x) / box.width, (e.clientY - from.y) / box.height];
    last.current = { x: e.clientX, y: e.clientY };
    setFraming((f) => dragged(f, ratio, frame, dx, dy));
  };
  const slider = (key: keyof Framing, label: string, min: number, max: number) => (
    <label className="gimg__slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={0.01} value={framing[key]} onChange={(e) => setFraming({ ...framing, [key]: Number(e.target.value) })} />
    </label>
  );

  return (
    <section className="gimg__crop" aria-label={tx.crop}>
      <div
        className={`gimg__stage gimg__stage--${slot.kind}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          last.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerMove={move}
        onPointerUp={() => (last.current = null)}
        onPointerCancel={() => (last.current = null)}
      >
        <img
          src={slot.sourceUrl!}
          alt=""
          draggable={false}
          style={ratio ? cropStyle(area) : undefined}
          onLoad={(e) => {
            const natural = e.currentTarget.naturalWidth / e.currentTarget.naturalHeight;
            setRatio(natural);
            setFraming(framingOf(slot.area, natural, frame));
          }}
        />
      </div>
      <div className="gimg__controls">
        <p className="set__note">{tx.cropHelp}</p>
        {slider("zoom", tx.zoom, 1, MAX_ZOOM)}
        {slider("x", tx.horizontal, 0, 1)}
        {slider("y", tx.vertical, 0, 1)}
        <div className="gimg__acts">
          <button type="button" className="btn-ghost set__small is-primary" disabled={busy || !ratio} onClick={() => onSave(area)}>{tx.cropSave}</button>
          <button type="button" className="btn-ghost set__small" disabled={busy} onClick={onCancel}>{tx.cancel}</button>
        </div>
      </div>
    </section>
  );
}

export function GameImages({ game, kind, onKind, onChanged, onSeveral, onClose }: Props) {
  const [slots, setSlots] = useState<ImageSlot[]>([]);
  const [shots, setShots] = useState<Screenshot[]>([]);
  const [text, setText] = useState(game.title);
  const [found, setFound] = useState<{ kind: ArtKind; list: ImageProposals } | null>(null);
  const [searching, setSearching] = useState(false);
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());
  const [cropping, setCropping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error: boolean } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchId = useRef(0);
  const tx = t.fiche.images;
  const { id } = game;
  const url = urlOf(game, kind);
  const slot = slots.find((s) => s.kind === kind);
  const custom = game.customArt.includes(kind);

  useDialog(rootRef, () => (cropping ? setCropping(false) : onClose()));

  useEffect(() => {
    let alive = true;
    gameImages(id).then((list) => alive && setSlots(list)).catch(() => alive && setSlots([]));
    return () => {
      alive = false;
    };
  }, [id, game.coverUrl, game.heroUrl, game.logoUrl]);

  useEffect(() => {
    let alive = true;
    gameScreenshots(id).then((list) => alive && setShots(list.filter((s) => !s.video))).catch(() => {});
    return () => {
      alive = false;
    };
  }, [id]);

  const search = useCallback((query: string, wanted: ArtKind) => {
    const mine = ++searchId.current;
    if (!query.trim()) return;
    setSearching(true);
    proposeImages(id, wanted, query)
      .then((list) => mine === searchId.current && setFound({ kind: wanted, list }))
      .catch((e) => mine === searchId.current && setFound({ kind: wanted, list: { images: [], errors: [String(e)] } }))
      .finally(() => mine === searchId.current && setSearching(false));
  }, [id]);

  const query = useRef(text);
  query.current = text;
  useEffect(() => {
    setCropping(false);
    setMsg(null);
    search(query.current, kind);
  }, [search, kind]);

  const run = useCallback((task: () => Promise<ArtEvent | null>, done: string) => {
    setBusy(true);
    setMsg(null);
    task()
      .then((event) => {
        if (!event) return;
        onChanged(event);
        setCropping(false);
        setMsg({ text: done, error: false });
      })
      .catch((e) => setMsg({ text: String(e), error: true }))
      .finally(() => setBusy(false));
  }, [onChanged]);

  const paste = useCallback(() => run(() => pasteImage(id, kind), tx.changed[kind]), [run, id, kind, tx]);
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input[type='text'], input[type='search'], input[type='password']")) return;
      e.preventDefault();
      paste();
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [paste]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    search(text, kind);
  };
  const several = () => onSeveral().catch((e) => setMsg({ text: String(e), error: true }));
  const list = found?.kind === kind ? found.list : null;
  const images = list?.images.filter((p) => !broken.has(p.key)) ?? [];

  return createPortal(
    <div
      className="report"
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="report__box gimg" ref={rootRef} role="dialog" aria-modal="true" aria-labelledby="gimg-title" data-art-dialog={kind}>
        <header className="report__head">
          <h2 id="gimg-title">{tx.title(game.title)}</h2>
          <button type="button" className="btn-icon" aria-label={tx.close} title={tx.closeTitle} onClick={onClose}>
            <CloseIcon />
          </button>
        </header>

        <div className="gimg__slots" role="group" aria-label={tx.which}>
          {ART_KINDS.map((k) => (
            <button key={k} type="button" className="gimg__slot" aria-pressed={k === kind} data-art-slot={k} onClick={() => onKind(k)}>
              <Preview game={game} kind={k} />
              <span className="gimg__name">
                {tx.kinds[k]}
                {game.customArt.includes(k) && <small>{tx.custom}</small>}
              </span>
            </button>
          ))}
        </div>

        {cropping && slot?.sourceUrl ? (
          <Cropper key={slot.sourceUrl} slot={slot} busy={busy} onSave={(area) => run(() => cropImage(id, kind, area), tx.cropped)} onCancel={() => setCropping(false)} />
        ) : (
          <>
            <div className="gimg__acts">
              <button type="button" className="btn-ghost set__small is-primary" disabled={busy} onClick={() => run(() => chooseCover(id, kind), tx.changed[kind])}>{tx.file}</button>
              <button type="button" className="btn-ghost set__small" disabled={busy} title={tx.pasteTitle} onClick={paste}>{tx.paste}</button>
              {frameOf(kind) && (
                <button type="button" className="btn-ghost set__small" disabled={busy || !url || !slot?.sourceUrl} onClick={() => setCropping(true)}>{tx.crop}</button>
              )}
              {custom && (
                <button type="button" className="btn-ghost set__small" disabled={busy} onClick={() => run(() => resetCover(id, kind), tx.restored)}>{tx.reset}</button>
              )}
              <span className="gimg__hint">{tx.dropHint}</span>
            </div>
            <p className={`set__msg gimg__msg ${msg?.error ? "is-error" : ""}`} role="status">{busy ? tx.working : msg?.text}</p>

            <section className="report__way" aria-labelledby="gimg-found">
              <h3 id="gimg-found">{tx.found}</h3>
              <form className="gimg__search" onSubmit={submit}>
                <input type="search" className="inline-input" value={text} maxLength={100} aria-label={tx.searchLabel} onChange={(e) => setText(e.target.value)} />
                <button type="submit" className="btn-ghost set__small" disabled={searching || !text.trim()}>{searching ? tx.searching : tx.search}</button>
              </form>
              {images.length > 0 && (
                <ul className={`gimg__list gimg__list--${kind}`} aria-busy={searching}>
                  {images.map((p) => (
                    <li key={p.key}>
                      <button type="button" className="gimg__pick" disabled={busy} title={p.label} aria-label={tx.use(p.label)} onClick={() => run(() => applyProposal(id, kind, p.key), tx.changed[kind])}>
                        <span className={`gimg__frame gimg__frame--${kind}`}>
                          <img src={p.thumb} alt="" loading="lazy" draggable={false} onError={() => setBroken((keys) => new Set(keys).add(p.key))} />
                        </span>
                        <span className="gimg__from">{tx.origin[p.origin]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {list && !searching && images.length === 0 && list.errors.length === 0 && <p>{tx.nothing}</p>}
              {!searching && list?.errors.map((e) => <p key={e} className="set__msg is-error">{e}</p>)}
              <GridDbKey onSaved={() => search(text, kind)} />
            </section>

            {kind !== "logo" && shots.length > 0 && (
              <section className="report__way" aria-labelledby="gimg-shots">
                <h3 id="gimg-shots">{tx.shots}</h3>
                <ul className="gimg__list gimg__list--hero">
                  {shots.slice(0, 24).map((s, i) => (
                    <li key={s.key}>
                      <button type="button" className="gimg__pick" disabled={busy} aria-label={t.fiche.shots.label(i + 1, game.title)} onClick={() => run(() => screenshotAsImage(id, kind, s.key), tx.changed[kind])}>
                        <span className="gimg__frame gimg__frame--hero"><img src={s.thumbUrl} alt="" loading="lazy" draggable={false} /></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="report__way adds__way" aria-labelledby="gimg-several">
              <div>
                <h3 id="gimg-several">{tx.several}</h3>
                <p>{tx.severalHelp}</p>
              </div>
              <button type="button" className="btn-ghost set__small" disabled={busy} onClick={several}>{tx.severalBtn}</button>
            </section>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
