import { useEffect, useMemo, useRef, useState } from "react";
import { retro as loadRetro, saveRetroImage, type Game, type Retro } from "../lib/api";
import { titleColor } from "../lib/color";
import { cleanTitle } from "../lib/format";
import { t, useLang } from "../lib/i18n";
import { remember, remembered } from "../lib/library";
import { gamesById, mergeVersions, RETRO_PAGE_MS, retroPages, spokenPage, type RetroSheet } from "../lib/retro";
import { canvasPng } from "./canvas";
import { forgetRetroArt, loadRetroArt, prepareRetroPage, retroTint, type RetroDrawing, type RetroGame, type RetroLookup } from "./retroImage";
import { CARD_FORMATS, CARD_SIZE, type CardFormat } from "./reviewImage";
import { StoryShell } from "./StoryShell";

const REVEAL_MS = 1500;

interface Props {
  back: number;
  year: string;
  games: readonly Game[];
  onClose: () => void;
}

interface CanvasProps {
  page: RetroSheet;
  next: RetroSheet | undefined;
  lookup: RetroLookup;
  tint: string;
  format: CardFormat;
  still: boolean;
  onReady: (draw: RetroDrawing | null) => void;
  onError: (error: string) => void;
}

function PageCanvas({ page, next, lookup, tint, format, still, onReady, onError }: CanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { width, height } = CARD_SIZE[format];

  useEffect(() => {
    let alive = true;
    let frame = 0;
    onReady(null);
    loadRetroArt(page, lookup, tint)
      .then((art) => {
        const ctx = ref.current?.getContext("2d");
        if (!alive || !ctx) return;
        const draw = prepareRetroPage(page, art, format);
        const start = performance.now();
        const tick = (now: number) => {
          const progress = still ? 1 : Math.min(1, Math.max(0, (now - start) / REVEAL_MS));
          draw(ctx, progress);
          if (progress < 1) frame = requestAnimationFrame(tick);
        };
        tick(start);
        onReady(draw);
        if (next) void loadRetroArt(next, lookup, tint);
      })
      .catch((e) => alive && onError(String(e)));
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
    };
  }, [page, next, lookup, tint, format, still, onReady, onError]);

  return <canvas ref={ref} className="retro__page" width={width} height={height} aria-hidden />;
}

export function RetroView({ back, year, games, onClose }: Props) {
  const [data, setData] = useState<Retro | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tint, setTint] = useState<string | null>(null);
  const [format, setFormat] = useState(() => remembered<CardFormat>("retroFormat", CARD_FORMATS, "story"));
  const [draw, setDraw] = useState<{ run: RetroDrawing } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const language = useLang();
  const x = t.activity.retro;
  const share = t.review.share;
  const byId = useMemo(() => gamesById(games), [games]);

  useEffect(() => {
    let alive = true;
    loadRetro(back)
      .then((r) => alive && setData(r))
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
      forgetRetroArt();
    };
  }, [back]);

  const lookup = useMemo<RetroLookup>(() => {
    const gone = new Map<string, RetroGame>((data?.gone ?? []).map((g) => [g.gameId, { title: g.title, coverUrl: g.coverUrl, heroUrl: null }]));
    return (id) => {
      const game = byId.get(id);
      return game ? { title: cleanTitle(game.title), coverUrl: game.coverUrl, heroUrl: game.heroUrl } : (gone.get(id) ?? null);
    };
  }, [byId, data]);

  const pages = useMemo(() => {
    if (!data) return [];
    const top = mergeVersions(data.recap.top, byId);
    return retroPages(
      { ...data, recap: { ...data.recap, top, games: top.length } },
      { title: (id) => lookup(id)?.title ?? t.activity.removedGame, known: (id) => lookup(id) !== null, genres: (id) => byId.get(id)?.details?.genres ?? [] },
    );
  }, [data, byId, lookup, language]);

  const first = data?.recap.top[0]?.gameId ?? data?.recap.achievementGames[0]?.gameId;
  useEffect(() => {
    if (!data) return;
    let alive = true;
    retroTint(first, lookup).then((color) => alive && setTint(color));
    return () => {
      alive = false;
    };
  }, [data, first, lookup]);

  const formatOf = (index: number): CardFormat => (pages[index]?.kind === "summary" ? format : "story");
  const onReady = useMemo(() => (run: RetroDrawing | null) => setDraw(run && { run }), []);

  const act = async (index: number, action: (canvas: HTMLCanvasElement) => Promise<string | null>, failed?: string) => {
    if (busy || !draw) return;
    setBusy(true);
    setMessage(null);
    try {
      const canvas = document.createElement("canvas");
      Object.assign(canvas, { width: CARD_SIZE[formatOf(index)].width, height: CARD_SIZE[formatOf(index)].height });
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error(share.canvasUnavailable);
      draw.run(ctx, 1);
      setMessage(await action(canvas));
    } catch (e) {
      setMessage(failed ?? t.activity.story.saveFailed(String(e)));
    } finally {
      setBusy(false);
    }
  };
  const copy = (canvas: HTMLCanvasElement) => navigator.clipboard.write([new ClipboardItem({ "image/png": canvasPng(canvas) })]).then(() => share.copied);
  const save = async (canvas: HTMLCanvasElement) => {
    const png = await canvasPng(canvas);
    const file = await saveRetroImage(new Uint8Array(await png.arrayBuffer()));
    return file && share.saved(file);
  };

  const color = tint ?? titleColor(year);
  const ready = tint !== null && pages.length > 0;
  const status = error ? x.unavailable(error) : !data || (pages.length > 0 && !ready) ? x.loading : pages.length === 0 ? x.empty : null;

  return (
    <StoryShell
      label={x.name(year)}
      count={ready ? pages.length : 0}
      pageMs={RETRO_PAGE_MS}
      tint={() => color}
      busy={busy || !draw}
      message={message ?? (data?.leftOut && ready ? x.leftOut : null)}
      onPage={() => setMessage(null)}
      onClose={onClose}
      backdrop={() => <div className="story__backdrop retro__backdrop" aria-hidden />}
      tools={(index) => (
        <>
          {pages[index].kind === "summary" && (
            <span className="retro__formats" role="group" aria-label={share.format}>
              {CARD_FORMATS.map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={f === format}
                  onClick={() => {
                    setFormat(f);
                    remember("retroFormat", f);
                  }}
                >
                  {share.formats[f]}
                </button>
              ))}
            </span>
          )}
          <button type="button" disabled={busy || !draw} onClick={() => act(index, copy, share.copyFailed)}>{share.copy}</button>
          <button type="button" disabled={busy || !draw} onClick={() => act(index, save)}>{share.save}</button>
        </>
      )}
    >
      {(index, reduced) =>
        ready ? (
          <>
            <p className="sr-only" aria-live="polite">{spokenPage(pages[index])}</p>
            <PageCanvas key={index} page={pages[index]} next={pages[index + 1]} lookup={lookup} tint={color} format={formatOf(index)} still={reduced} onReady={onReady} onError={setMessage} />
          </>
        ) : (
          <p className="retro__status" role="status">{status}</p>
        )
      }
    </StoryShell>
  );
}
