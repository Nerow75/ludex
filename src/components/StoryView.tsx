// Story du récap : jusqu'à 9 pages verticales (9:16, centrées dans la fenêtre, jamais de vrai plein
// écran) tirées du récap affiché. Pages et profil dans `src/lib/story.ts`, image exportée dans
// `storyImage.ts` (mêmes pages, mêmes proportions : 1 cqw ici = 10,8 px dans l'image).
import { useEffect, useMemo, useState } from "react";
import { recapRarest, saveStoryImage, type Game, type RareUnlock, type Recap } from "../lib/api";
import { titleColor } from "../lib/color";
import { t, useLang } from "../lib/i18n";
import { rarityText, STORY_PAGE_MS, storyPages, type StoryPage } from "../lib/story";
import { Logo } from "./Art";
import { Cover } from "./Cover";
import { LudexMark } from "./Icons";
import { drawStoryPage } from "./storyImage";
import { StoryShell } from "./StoryShell";

interface Props {
  recap: Recap;
  byId: Map<string, Game>;
  onClose: () => void;
}

/** Image de fond d'une page : image large du jeu, sinon sa jaquette (plus floutée), sinon une teinte. */
function backdrop(game: Game | undefined) {
  if (game?.heroUrl) return { url: game.heroUrl, kind: "hero" as const };
  if (game?.coverUrl) return { url: game.coverUrl, kind: "cover" as const };
  return { url: null, kind: "tint" as const };
}

function PageBody({ page, byId }: { page: StoryPage; byId: Map<string, Game> }) {
  const game = page.gameId ? byId.get(page.gameId) : undefined;
  return (
    <div className={`story__body story__body--${page.kind}`}>
      {page.logo && game && <Logo game={game} className="story__logo" />}
      <p className="story__eyebrow">{page.eyebrow}</p>
      {page.value && <p className="story__value">{page.value}</p>}
      <p className="story__title">{page.title}</p>
      {page.detail && <p className="story__detail">{page.detail}</p>}
      {page.items.length > 0 && (
        <ol className="story__items">
          {page.items.map((item, i) => {
            const g = byId.get(item.gameId);
            return (
              <li key={`${item.gameId}-${i}`}>
                {g ? <Cover game={g} className="story__cover" /> : <span className="story__cover story__cover--none" style={{ ["--art-tint" as string]: titleColor(item.label) }} />}
                <span className="story__item">
                  <span className="story__label">{item.label}</span>
                  {item.share > 0 && <span className="story__meter"><span style={{ width: `${Math.max(2, item.share * 100)}%` }} /></span>}
                </span>
                <span className="story__num">{item.value}</span>
              </li>
            );
          })}
        </ol>
      )}
      {page.bars.length > 0 && (
        <div className="story__bars" aria-hidden>
          {page.bars.map((b, i) => (
            <span key={i} className={b.active ? "is-on" : ""}>
              <i style={{ height: `${Math.max(3, b.share * 100)}%` }} />
              <b>{b.label}</b>
            </span>
          ))}
        </div>
      )}
      {page.achievement && <Rare rare={page.achievement} byId={byId} />}
    </div>
  );
}

function Rare({ rare, byId }: { rare: RareUnlock; byId: Map<string, Game> }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="story__rare">
      {rare.icon && !failed ? <img src={rare.icon} alt="" draggable={false} onError={() => setFailed(true)} /> : <span className="story__rare-icon" />}
      <span>
        <small>{t.activity.story.rarest}</small>
        <b>{rare.name}</b>
        <span>{rarityText(rare.percent, rare.store)}</span>
        {byId.get(rare.gameId) && <span>{byId.get(rare.gameId)!.title}</span>}
      </span>
    </div>
  );
}

export function StoryView({ recap, byId, onClose }: Props) {
  const [rarest, setRarest] = useState<RareUnlock | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [failedArt, setFailedArt] = useState<Set<string>>(() => new Set());
  // Pages refaites au changement de langue.
  const language = useLang();

  const pages = useMemo(
    () =>
      storyPages(recap, {
        title: (id) => byId.get(id)?.title ?? t.activity.removedGame,
        known: (id) => byId.has(id),
        rarest,
      }),
    [recap, byId, rarest, language],
  );

  // Succès le plus rare : lu à l'ouverture, depuis le cache des pourcentages seulement.
  useEffect(() => {
    if (recap.achievements === 0) return;
    let alive = true;
    recapRarest(recap.period, recap.back)
      .then((r) => alive && setRarest(r))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [recap.period, recap.back, recap.achievements]);

  const save = async (page: StoryPage) => {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    try {
      const png = await drawStoryPage(page, byId);
      const file = await saveStoryImage(png);
      if (file) setMessage(t.activity.story.saved(file));
    } catch (e) {
      setMessage(t.activity.story.saveFailed(String(e)));
    } finally {
      setSaving(false);
    }
  };

  if (pages.length === 0) return null;
  const gameOf = (index: number) => byId.get(pages[index].gameId ?? "");
  const artOf = (index: number) => {
    const art = backdrop(gameOf(index));
    return art.url && !failedArt.has(art.url) ? art : { url: null, kind: "tint" as const };
  };
  const artFailed = (url: string) => setFailedArt((s) => new Set(s).add(url));
  const ts = t.activity.story;

  return (
    <StoryShell
      label={ts.dialog}
      count={pages.length}
      pageMs={STORY_PAGE_MS}
      tint={(index) => titleColor(gameOf(index)?.title ?? recap.start)}
      busy={saving}
      message={message}
      onPage={() => setMessage(null)}
      onClose={onClose}
      backdrop={(index) => {
        const art = artOf(index);
        return (
          <div className={`story__backdrop story__backdrop--${art.kind}`} aria-hidden>
            {art.url && <img key={art.url} src={art.url} alt="" draggable={false} />}
          </div>
        );
      }}
      tools={(index) => (
        <button type="button" onClick={() => save(pages[index])} disabled={saving}>
          {saving ? ts.saving : ts.save}
        </button>
      )}
    >
      {(index) => {
        const art = artOf(index);
        return (
          <>
            <div className={`story__art story__art--${art.kind}`} aria-hidden>
              {art.url && <img key={art.url} src={art.url} alt="" draggable={false} onError={() => artFailed(art.url!)} />}
            </div>
            <div className="story__scrim" aria-hidden />
            <div className="story__brand" aria-hidden>
              <LudexMark size={28} />
              <span>Ludex</span>
              <small>{ts.brand}</small>
            </div>
            <div className="story__page" key={index} aria-live="polite" aria-label={ts.pageOf(index + 1, pages.length)}>
              <PageBody page={pages[index]} byId={byId} />
            </div>
          </>
        );
      }}
    </StoryShell>
  );
}
