import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  discover,
  discoverPlan,
  discoverSkip,
  discoverSkipNone,
  openStorePage,
  setStoreWatch,
  wishlistAdd,
  wishlistRemove,
  type Discover,
  type DiscoverFind,
  type DiscoverPlan,
  type Game,
} from "../lib/api";
import { filterLabel, filtersFor, findLabel, heroOf, keeps, likesOf, priceOf, rankFinds, reasonText, reviewsText, rowsOf, sharedTags, withoutOwned, type DiscoverFilter, type Pick } from "../lib/discover";
import { freeChecked } from "../lib/freeGames";
import { formatNumber, t } from "../lib/i18n";
import { mergeOwned } from "../lib/notInstalled";
import type { SectionContext } from "../lib/sections";
import { readTaste, type Taste } from "../lib/taste";
import { endText } from "../lib/wishlist";
import { Cover } from "./Cover";
import { Shelf } from "./HomeView";
import { CloseIcon, HeartIcon } from "./Icons";
import { EmptyState } from "./States";
import { useOwnedLibraries } from "./useOwnedLibraries";

const DAY = 86_400;
const OWNED_WAIT_MS = 2500;
const GRID_STEP = 24;

interface Acts {
  store: (find: DiscoverFind) => void;
  wish: (find: DiscoverFind) => void;
  skip: (find: DiscoverFind, from: HTMLElement) => void;
}

export function DiscoverView(ctx: SectionContext) {
  const { games, cards } = ctx;
  const d = t.library.discover;
  const taste = useMemo(() => readTaste(cards), [cards]);
  const likes = likesOf(taste).join("\n");
  const [plan, setPlan] = useState<DiscoverPlan | null>(null);
  const [data, setData] = useState<Discover | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(0);

  const load = useCallback(() => {
    const turn = ++asked.current;
    setLoading(true);
    setError(null);
    discover(likes.split("\n"))
      .then((found) => turn === asked.current && setData(found))
      .catch((e) => turn === asked.current && setError(String(e)))
      .finally(() => turn === asked.current && setLoading(false));
  }, [likes]);

  useEffect(() => {
    if (!likes) return setPlan({ on: false, searches: [] });
    let alive = true;
    discoverPlan(likes.split("\n"))
      .then((p) => {
        if (!alive) return;
        setPlan(p);
        if (p.on && p.searches.length) load();
      })
      .catch((e) => alive && setError(String(e)));
    return () => {
      alive = false;
    };
  }, [likes, load]);

  const allow = (on: boolean) => {
    asked.current++;
    setLoading(false);
    setStoreWatch("discover", on)
      .then(() => {
        setPlan((p) => p && { ...p, on });
        setData(null);
        if (on) load();
      })
      .catch((e) => setError(String(e)));
  };

  return (
    <section className="discover" aria-label={t.common.sections.discover} aria-busy={loading} data-nav-2d>
      {error && (
        <p className="wishes__msg" role="alert">
          {error}
          {plan?.on && <button type="button" className="wish__source" data-nav onClick={load}>{d.retry}</button>}
        </p>
      )}
      {plan && !plan.searches.length && <EmptyState title={d.unknownTitle}>{d.unknownBody}</EmptyState>}
      {plan && plan.searches.length > 0 && !plan.on && <Ask plan={plan} onAllow={() => allow(true)} />}
      {plan?.on && loading && !data && <Loading />}
      {plan?.on && data && <Ideas ctx={ctx} games={games} taste={taste} data={data} onError={setError} onReload={load} onStop={() => allow(false)} />}
    </section>
  );
}

function Ask({ plan, onAllow }: { plan: DiscoverPlan; onAllow: () => void }) {
  const d = t.library.discover;
  const tags = [...new Set(plan.searches.flatMap((s) => s.tags))];
  return (
    <EmptyState
      awake
      title={d.askTitle}
      action={
        <>
          <div className="discover__sent">
            <span id="discover-sent">{d.sent}</span>
            <ul className="chips" aria-labelledby="discover-sent">
              {tags.map((tag) => <li key={tag}><span className="chip">{tag}</span></li>)}
            </ul>
          </div>
          <button type="button" className="btn-play" data-nav onClick={onAllow}>{d.allow}</button>
          <p className="discover__note">{d.askNote}</p>
        </>
      }
    >
      {d.askBody}
    </EmptyState>
  );
}

function Loading() {
  return (
    <div className="discover__wait" role="status" aria-label={t.library.discover.loading}>
      <div className="sk discover__sk-hero" />
      <div className="discover__grid">{Array.from({ length: 8 }, (_, i) => <div key={i} className="sk discover__sk-card" />)}</div>
    </div>
  );
}

interface IdeasProps {
  ctx: SectionContext;
  games: Game[];
  taste: Taste;
  data: Discover;
  onError: (error: string | null) => void;
  onReload: () => void;
  onStop: () => void;
}

function Ideas({ ctx, games, taste, data, onError, onReload, onStop }: IdeasProps) {
  const d = t.library.discover;
  const { libs, busy } = useOwnedLibraries(games);
  const [waited, setWaited] = useState(false);
  const neighbours = useRef<string[] | null>(null);
  const [gone, setGone] = useState<ReadonlySet<number>>(new Set());
  const [wishes, setWishes] = useState<ReadonlyMap<number, boolean>>(new Map());
  const [filter, setFilter] = useState<DiscoverFilter>("all");
  const [shown, setShown] = useState(GRID_STEP);
  const now = Math.floor(Date.now() / 1000);

  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), OWNED_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    setGone(new Set());
    setWishes(new Map());
  }, [data]);

  useEffect(() => {
    const ids = neighbours.current;
    neighbours.current = null;
    if (!ids || document.activeElement !== document.body) return;
    const id = ids.find((i) => document.querySelector(`.discover [data-find="${i}"]`));
    document.querySelector<HTMLElement>(id ? `.discover [data-find="${id}"] [data-nav]` : ".discover [data-nav]")?.focus({ preventScroll: true });
  }, [gone]);

  const owned = useMemo(() => mergeOwned(libs), [libs]);
  const picks = useMemo(() => {
    const finds = withoutOwned(data.finds, owned)
      .filter((f) => !gone.has(f.appid))
      .map((f) => ({ ...f, wished: wishes.get(f.appid) ?? f.wished }));
    return rankFinds(finds, taste);
  }, [data, owned, gone, wishes, taste]);
  const [heroId, setHeroId] = useState<number | null>(null);
  const hero = picks.find((p) => p.find.appid === heroId) ?? heroOf(picks, Math.floor(now / DAY));
  const nextHero = hero?.find.appid ?? null;
  useEffect(() => setHeroId(nextHero), [nextHero]);
  const rows = useMemo(() => rowsOf(picks.filter((p) => p.find.appid !== nextHero), taste), [picks, nextHero, taste]);
  const filters = filtersFor(picks, now);
  const active = filters.some((f) => f.filter === filter) ? filter : "all";
  const kept = active === "all" ? [] : picks.filter((p) => keeps(active, p.find, now));

  if (!waited && Object.values(busy).some(Boolean)) return <Loading />;

  const failed = (e: unknown) => {
    onError(String(e));
    return false;
  };
  const setWish = (find: DiscoverFind, value: boolean) => {
    onError(null);
    return (value ? wishlistAdd(find.appid) : wishlistRemove(find.appid))
      .then(() => {
        setWishes((m) => new Map(m).set(find.appid, value));
        return true;
      })
      .catch(failed);
  };
  const setSkip = (find: DiscoverFind, value: boolean) => {
    onError(null);
    return discoverSkip(find.appid, value)
      .then(() => {
        setGone((g) => {
          const next = new Set(g);
          if (value) next.add(find.appid);
          else next.delete(find.appid);
          return next;
        });
        return true;
      })
      .catch(failed);
  };
  const acts: Acts = {
    store: (find) => void openStorePage(find.appid).catch((e) => onError(String(e))),
    wish: (find) => {
      const value = !find.wished;
      const w = t.library.wishlist;
      void setWish(find, value).then((done) => done && ctx.showUndo(value ? w.added(find.title) : w.removed(find.title), () => void setWish(find, !value)));
    },
    skip: (find, from) => {
      const item = from.closest("li");
      const items = [...(from.closest(".discover")?.querySelectorAll("li[data-find]") ?? [])];
      const at = item ? items.indexOf(item) : -1;
      void setSkip(find, true).then((done) => {
        if (!done) return;
        neighbours.current = at < 0 ? [] : [...items.slice(at + 1), ...items.slice(0, at).reverse()].map((el) => el.getAttribute("data-find")!);
        ctx.showUndo(d.skipped(find.title), () => void setSkip(find, false));
      });
    },
  };
  const skipped = data.skipped + gone.size;

  return (
    <>
      {data.partial && (
        <p className="wishes__note" role="status">
          {d.partial}
          <button type="button" className="wish__source" data-nav onClick={onReload}>{d.retry}</button>
        </p>
      )}
      {picks.length === 0 && <EmptyState title={d.noneTitle}>{d.noneBody}</EmptyState>}
      {hero && active === "all" && <Hero pick={hero} taste={taste} acts={acts} />}
      {filters.length > 1 && (
        <div className="chips discover__filters" role="group" aria-label={d.filter}>
          {filters.map((f) => (
            <button key={f.filter} type="button" className="chip" data-nav aria-pressed={f.filter === active} onClick={() => { setFilter(f.filter); setShown(GRID_STEP); }}>
              {filterLabel(f.filter, picks)}<em>{formatNumber(f.count)}</em>
            </button>
          ))}
        </div>
      )}
      {active === "all" &&
        rows.map((row) => (
          <Shelf
            key={row.because?.id ?? "taste"}
            title={row.because ? d.because(row.because.title) : d.taste}
            count={row.picks.length}
            lead={row.because && <Cover game={row.because} className="discover__lead" />}
          >
            {row.picks.map((p) => <Card key={p.find.appid} pick={p} taste={taste} acts={acts} />)}
          </Shelf>
        ))}
      {active !== "all" && (
        <>
          <ul className="discover__grid" aria-label={filterLabel(active, picks)}>
            {kept.slice(0, shown).map((p) => <Card key={p.find.appid} pick={p} taste={taste} acts={acts} why />)}
          </ul>
          {kept.length > shown && <button type="button" className="btn-ghost discover__more" data-nav onClick={() => setShown((n) => n + GRID_STEP)}>{d.more(Math.min(GRID_STEP, kept.length - shown))}</button>}
        </>
      )}
      <p className="discover__note">
        {d.source} {freeChecked(data.checked)}
        {skipped > 0 && (
          <button
            type="button"
            className="wish__source"
            data-nav
            onClick={() =>
              discoverSkipNone()
                .then(() => {
                  setGone(new Set());
                  onReload();
                })
                .catch((e) => onError(String(e)))
            }
          >
            {d.showSkipped(skipped)}
          </button>
        )}
        <button type="button" className="wish__source" data-nav onClick={onStop}>{d.stop}</button>
      </p>
    </>
  );
}

function Price({ find }: { find: DiscoverFind }) {
  const p = priceOf(find.price);
  return (
    <span className="discover__price" title={endText(find.price) ?? undefined}>
      {p.discount && <span className="wish__discount">{p.discount}</span>}
      {p.was && <s className="wish__was">{p.was}</s>}
      <span className="wish__now">{p.now}</span>
    </span>
  );
}

function Hero({ pick, taste, acts }: { pick: Pick; taste: Taste; acts: Acts }) {
  const { find } = pick;
  const d = t.library.discover;
  const w = t.library.wishlist;
  const [failed, setFailed] = useState<string | null>(null);
  const url = find.heroUrl && failed !== find.heroUrl ? find.heroUrl : find.imageUrl;
  return (
    <section className="tonight discover__hero" aria-labelledby="discover-hero">
      <img key={url} className="discover__art" src={url} alt="" onError={() => setFailed(find.heroUrl)} />
      <div className="tonight__body">
        <p className="tonight__eyebrow">
          <span>{d.hero}</span>
          <span>{reasonText(pick)}</span>
        </p>
        <h3 id="discover-hero" className="discover__name">{find.title}</h3>
        {find.details.description && <p className="discover__about">{find.details.description}</p>}
        <Tags pick={pick} taste={taste} />
        <p className="tonight__facts discover__facts"><Price find={find} /><span>{reviewsText(find)}</span></p>
        <div className="tonight__acts">
          <button type="button" className="btn-play" data-nav onClick={() => acts.store(find)}>{w.viewInSteam}</button>
          <button type="button" className="btn-ghost" data-nav aria-pressed={find.wished} onClick={() => acts.wish(find)}>
            <HeartIcon /> {find.wished ? w.inList : d.wish}
          </button>
          <button type="button" className="btn-ghost" data-nav onClick={(e) => acts.skip(find, e.currentTarget)}>{d.skip}</button>
        </div>
      </div>
    </section>
  );
}

function Tags({ pick, taste }: { pick: Pick; taste: Taste }) {
  const tags = sharedTags(pick, taste);
  if (!tags.length) return null;
  return <span className="find__tags">{tags.join(" · ")}</span>;
}

function Card({ pick, taste, acts, why = false }: { pick: Pick; taste: Taste; acts: Acts; why?: boolean }) {
  const { find } = pick;
  const [failed, setFailed] = useState(false);
  const d = t.library.discover;
  const w = t.library.wishlist;
  const wish = find.wished ? w.removeLabel(find.title) : w.addLabel(find.title);
  return (
    <li className="find" data-find={find.appid}>
      <button type="button" className="find__hit" data-nav onClick={() => acts.store(find)} aria-label={d.openLabel(findLabel(pick))} title={find.details.description ?? w.viewInSteam}>
        {failed ? <span className="find__img" /> : <img className="find__img" src={find.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />}
        <span className="find__title">{find.title}</span>
        {why && <span className="find__why">{reasonText(pick)}</span>}
        <Tags pick={pick} taste={taste} />
        <span className="find__reviews">{reviewsText(find)}</span>
      </button>
      <div className="find__foot">
        <Price find={find} />
        <button type="button" className="btn-icon btn-icon--small" data-nav aria-pressed={find.wished} aria-label={wish} title={wish} onClick={() => acts.wish(find)}><HeartIcon /></button>
        <button type="button" className="btn-icon btn-icon--small" data-nav aria-label={d.skipLabel(find.title)} title={d.skip} onClick={(e: MouseEvent<HTMLButtonElement>) => acts.skip(find, e.currentTarget)}><CloseIcon /></button>
      </div>
    </li>
  );
}
