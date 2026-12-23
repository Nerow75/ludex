import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ACCENT_LABEL,
  ACCENTS,
  onScanStep,
  PLATFORM_LABEL,
  saveProfile,
  setAccent,
  setTheme,
  settings as getSettings,
  type Accent,
  type Platform,
  type Profile,
  type ScanResult,
  type Theme,
  type WelcomeInfo,
} from "../lib/api";
import { positionText } from "../lib/a11y";
import { reducedMotion } from "../lib/accessibility";
import { formatNumber, t, useLang } from "../lib/i18n";
import { cleanName, sameProfile } from "../lib/profile";
import { applyAccent, applyTheme, hasOwnAccent } from "../lib/theme";
import { fillWall, foundSoFar, keepPlaces, scanSettled, shownCovers, stepAfter, STEPS, summarize, wallGames, type WelcomeStep } from "../lib/welcome";
import { CheckIcon, EyeOffIcon, LudexMark, SearchIcon, SlidersIcon } from "./Icons";
import { LauncherIcon } from "./LauncherIcon";
import { Avatar, ProfileForm } from "./ProfileForm";
import { ThemeGallery, ThemeMini } from "./ThemeGallery";

interface Props {
  scan: ScanResult;
  info: WelcomeInfo;
  profile: Profile;
  start: WelcomeStep;
  scanning: boolean;
  scanError: string | null;
  onProfile: (profile: Profile) => void;
  onSearch: () => void;
  onDone: () => void;
  onAdd: () => void;
  onShowHidden: () => void;
}

const LEAVE_MS = 160;
const TICK_MS = 260;

type Phase = "ask" | "looking" | "done";

function WallCard({ title, url }: { title: string; url: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  return (
    <div className="welcome__card">
      <span>{title}</span>
      {url && failed !== url && <img key={url} className={loaded === url ? "is-loaded" : ""} src={url} alt="" draggable={false} onLoad={() => setLoaded(url)} onError={() => setFailed(url)} />}
    </div>
  );
}

export default function WelcomeScreen({ scan, info, profile, start, scanning, scanError, onProfile, onSearch, onDone, onAdd, onShowHidden }: Props) {
  const language = useLang();
  const w = t.settings.welcome;
  const tx = t.welcome;
  const root = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [step, setStep] = useState<WelcomeStep>(start);
  const [leaving, setLeaving] = useState(false);
  const [me, setMe] = useState(profile);
  const [look, setLook] = useState<{ theme: Theme; accent: Accent } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("ask");
  const [ticks, setTicks] = useState(0);
  const [read, setRead] = useState<readonly Platform[]>([]);
  const [reading, setReading] = useState<Platform | null>(null);
  const before = useRef<ScanResult | null>(null);
  const live = useRef({ onDone, leaving });
  live.current = { onDone, leaving };

  const leave = (then: () => void) => {
    if (live.current.leaving) return;
    setLeaving(true);
    window.setTimeout(then, LEAVE_MS);
  };
  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  useEffect(() => {
    getSettings()
      .then((s) => setLook({ theme: s.theme, accent: s.accent }))
      .catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    const unlisten = onScanStep(({ platform, installed }) => {
      if (installed === null) setReading(platform);
      else if (installed) setRead((list) => (list.includes(platform) ? list : [...list, platform]));
    });
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, []);

  useEffect(() => {
    setError(null);
    const target = step === "profile" ? root.current?.querySelector<HTMLElement>(".profile__name") : next.current;
    target?.focus({ preventScroll: true });
    root.current?.scrollTo({ top: 0 });
  }, [step, phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      const items = [...(root.current?.querySelectorAll<HTMLElement>("[data-nav]:not(:disabled)") ?? [])];
      const current = document.activeElement as HTMLElement | null;
      const i = current ? items.indexOf(current) : -1;
      const typing = current instanceof HTMLInputElement;
      const settledChoice = e.key === "Enter" && current?.getAttribute("aria-checked") === "true";
      if (e.key === "Enter" || (e.key === " " && i >= 0 && !typing)) {
        e.preventDefault();
        if (!e.repeat) (i >= 0 && !typing && !settledChoice ? items[i] : next.current)?.click();
      } else if (e.key === "Escape") {
        e.preventDefault();
        leaveRef.current(live.current.onDone);
      } else if (typing && e.isTrusted && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        return;
      } else if (e.key === "Tab" || e.key.startsWith("Arrow")) {
        e.preventDefault();
        const back = e.key === "ArrowUp" || e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey);
        const to = i < 0 ? Math.max(0, items.indexOf(next.current!)) : (i + (back ? -1 : 1) + items.length) % items.length;
        items[to]?.focus();
      } else if (e.key === "F5" || (!typing && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const fresh = phase !== "ask" && scan !== before.current && !scan.waiting;
  const complete = fresh && !scan.partial && !scanning;
  const pool = useMemo(
    () => (fresh ? scan.games : phase === "ask" ? [] : (before.current?.games ?? []).filter((g) => read.includes(g.platform))),
    [scan, fresh, phase, read],
  );
  const ranked = useMemo(() => wallGames(pool), [pool]);
  const placed = useRef<readonly string[]>([]);
  const visible = keepPlaces(placed.current, pool, ranked);
  const summary = useMemo(() => summarize(scan), [scan, language]);
  const installed = complete ? summary.found.map((f) => f.platform) : read;
  const progress = { ticks, complete, installed: installed.length, covers: visible.length };
  const settled = scanSettled(progress);

  const posed = phase === "done" ? visible.length : shownCovers(progress);
  useEffect(() => {
    placed.current = visible.slice(0, posed).map((g) => g.id);
  });

  useEffect(() => {
    if (phase !== "looking") return;
    if (settled) {
      setPhase("done");
      return;
    }
    if (reducedMotion() && complete) {
      setPhase("done");
      return;
    }
    const timer = window.setTimeout(() => setTicks((n) => n + 1), TICK_MS);
    return () => window.clearTimeout(timer);
  }, [phase, ticks, settled, complete]);

  const search = () => {
    before.current = scan;
    placed.current = [];
    setTicks(0);
    setRead([]);
    setReading(null);
    setPhase("looking");
    onSearch();
  };

  const forward = () => {
    const to = stepAfter(step, 1);
    if (to) setStep(to);
    else leave(onDone);
  };
  const back = () => {
    const to = stepAfter(step, -1);
    if (to) setStep(to);
  };

  const keepProfile = () => {
    if (info.preview || sameProfile(me, profile)) return forward();
    saveProfile(cleanName(me.name), me.avatar)
      .then((saved) => {
        onProfile(saved);
        setMe(saved);
        forward();
      })
      .catch((e) => setError(String(e)));
  };

  const changeTheme = (theme: Theme) => {
    setLook((l) => l && { ...l, theme });
    applyTheme(theme);
    if (!info.preview) setTheme(theme).catch((e) => setError(String(e)));
  };
  const changeAccent = (accent: Accent) => {
    setLook((l) => l && { ...l, accent });
    applyAccent(accent);
    if (!info.preview) setAccent(accent).catch((e) => setError(String(e)));
  };

  const found = foundSoFar(pool, installed.slice(0, phase === "done" ? undefined : ticks));
  const total = phase === "done" ? summary.total : found.reduce((n, f) => n + f.count, 0);
  const slots = fillWall(visible.slice(0, posed));

  const facts = [
    summary.empty.length > 0 && w.empty(summary.empty.join(", ")),
    summary.failed.length > 0 && w.failed(summary.failed.join(", ")),
  ].filter(Boolean) as string[];

  let main: ReactNode;
  let stage: ReactNode;
  let action: { label: string; run: () => void } | null = { label: tx.next, run: forward };
  let aside: { label: string; run: () => void } | null = { label: tx.skip, run: forward };

  if (step === "profile") {
    action = { label: tx.next, run: keepProfile };
    main = (
      <>
        <header className="welcome__head">
          <h1 id="welcome-title">{tx.profile.title}</h1>
          <p className="welcome__lead">{tx.profile.lead}</p>
        </header>
        <ProfileForm value={me} onChange={setMe} onError={setError} photo={!info.preview} />
        <p className="set__note">{tx.profile.note}</p>
      </>
    );
    stage = (
      <div className="welcome__me">
        <Avatar key={me.avatar} profile={me} size={280} />
        <b>{cleanName(me.name) || tx.profile.player}</b>
      </div>
    );
  } else if (step === "theme") {
    main = (
      <>
        <header className="welcome__head">
          <h1 id="welcome-title">{tx.theme.title}</h1>
          <p className="welcome__lead">{tx.theme.lead}</p>
        </header>
        {look && (
          <>
            <div className="welcome__themes">
              <ThemeGallery value={look.theme} accent={look.accent} games={scan.games} onChange={changeTheme} labelledBy="welcome-title" />
            </div>
            <div className="welcome__accent">
              <span id="welcome-accent">{tx.theme.accent}</span>
              <div className="swatches" role="radiogroup" aria-labelledby="welcome-accent">
                {ACCENTS.map((a) => (
                  <button key={a} type="button" className="swatch" role="radio" aria-checked={look.accent === a} aria-label={ACCENT_LABEL[a]} title={ACCENT_LABEL[a]} data-accent={a} data-nav disabled={hasOwnAccent(look.theme)} onClick={() => changeAccent(a)}>
                    <span>{look.accent === a && <CheckIcon />}</span>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </>
    );
    stage = <div className="welcome__mini"><ThemeMini covers={[]} /></div>;
  } else if (phase === "ask") {
    action = { label: tx.games.start, run: search };
    aside = { label: tx.games.later, run: () => leave(onDone) };
    main = (
      <>
        <header className="welcome__head">
          <h1 id="welcome-title">{tx.games.title}</h1>
          <p className="welcome__lead">{tx.games.lead}</p>
        </header>
        <ul className="welcome__promises">
          <li><SearchIcon /><b>{tx.games.readOnly}</b><small>{tx.games.readOnlyWhy}</small></li>
          <li><EyeOffIcon /><b>{tx.games.local}</b><small>{tx.games.localWhy}</small></li>
          <li><SlidersIcon /><b>{tx.games.control}</b><small>{tx.games.controlWhy}</small></li>
        </ul>
      </>
    );
  } else {
    const done = phase === "done";
    if (done) {
      action = { label: tx.games.open, run: () => leave(onDone) };
      aside = { label: tx.games.add, run: () => leave(onAdd) };
    } else if (scanError) {
      action = { label: tx.games.retry, run: search };
      aside = { label: tx.games.later, run: () => leave(onDone) };
    } else {
      action = null;
      aside = { label: tx.games.background, run: () => leave(onDone) };
    }
    main = (
      <>
        <header className="welcome__head welcome__count">
          <h1 id="welcome-title">
            {done ? total === 0 ? w.none : <><b>{w.games(total)}</b> {summary.where}</> : <><b>{formatNumber(total)}</b> {tx.games.found(total)}</>}
          </h1>
          <p className="welcome__lead" role="status">
            {done ? total === 0 && w.noneLead : scanError ? tx.games.failed(scanError) : reading && !complete ? tx.games.reading(PLATFORM_LABEL[reading]) : complete ? tx.games.gathering : tx.games.looking}
          </p>
        </header>
        <ul className="welcome__sources" aria-label={w.bySource}>
          {found.map((f) => (
            <li key={f.platform}><LauncherIcon platform={f.platform} />{f.label}<span>{formatNumber(f.count)}</span></li>
          ))}
        </ul>
        {done && (
          <div className="welcome__facts">
            {facts.map((line) => <p key={line}>{line}</p>)}
            {summary.tools > 0 && (
              <p>
                {w.tools(summary.tools)}{" "}
                <button type="button" className="welcome__link" data-nav onClick={() => leave(onShowHidden)}>{w.seeThem(summary.tools)}</button>
              </p>
            )}
            {info.folders.length > 0 && (
              <p>{w.folders(info.folders.length)} {info.folders.map((f, i) => <span key={f}>{i > 0 && ", "}<code>{f}</code></span>)}</p>
            )}
          </div>
        )}
      </>
    );
  }
  if (step === "games") {
    stage = (
      <ul className={`welcome__wall is-${phase}`}>
        {slots.map((game, i) => <li key={i}>{game && <WallCard key={game.id} title={game.title} url={game.coverUrl} />}</li>)}
      </ul>
    );
  }

  return createPortal(
    <div
      ref={root}
      className={`welcome welcome--start ${leaving ? "is-leaving" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="welcome__panel">
        <div className="welcome__top">
          <span className="welcome__brand"><LudexMark size={32} />Ludex</span>
          <ol className="welcome__steps" aria-label={w.stepsLabel}>
            {STEPS.map((s, i) => (
              <li key={s} className={s === step ? "is-current" : i < STEPS.indexOf(step) ? "is-done" : ""} aria-current={s === step ? "step" : undefined}>
                <span aria-hidden="true">{i < STEPS.indexOf(step) ? <CheckIcon /> : i + 1}</span>{tx.steps[s]}
              </li>
            ))}
          </ol>
        </div>
        <p className="sr-only" aria-live="polite">{positionText(w.step, STEPS.indexOf(step), STEPS.length)}{w.stepSep}{tx.steps[step]}</p>
        <div className="welcome__step" key={step === "games" ? phase : step}>{main}</div>
        {error && <p className="place__msg is-error" role="alert">{error}</p>}
        {info.preview && step !== "games" && <p className="welcome__preview">{w.preview}</p>}
        <div className="welcome__go">
          {action && <button ref={next} type="button" className="btn-play" data-nav onClick={action.run}>{action.label}</button>}
          {aside && <button type="button" className="btn-ghost welcome__side" data-nav onClick={aside.run}>{aside.label}</button>}
          {STEPS.indexOf(step) > 0 && phase === "ask" && <button type="button" className="welcome__link" data-nav onClick={back}>{w.back}</button>}
          {step !== "games" && <button type="button" className="welcome__link welcome__skip" data-nav onClick={() => leave(onDone)}>{tx.skipAll}</button>}
        </div>
      </div>
      <div className="welcome__stage" aria-hidden="true">{stage}</div>
    </div>,
    document.body,
  );
}
