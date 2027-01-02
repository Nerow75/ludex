// Écran Paramètres (Ctrl+, ou bas de la barre latérale). Réglages gardés et appliqués côté Rust
// (`settings.rs`) : la page n'envoie que des valeurs fermées, des booléens et le texte d'un raccourci.
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { countryName, countryOptions, SYSTEM_COUNTRY } from "../lib/country";
import { splitSources } from "../lib/scan";
import { LauncherIcon } from "./LauncherIcon";
import { AccountsPanel } from "./AccountsPanel";
import { EmulationPanel } from "./EmulationPanel";
import { MapSavesPanel } from "./MapSavesPanel";
import { GameFoldersPanel } from "./GameFoldersPanel";
import { GgDealsKey } from "./GgDealsKey";
import {
  ACCENT_LABEL,
  ACCENTS,
  applyImport,
  cancelImport,
  checkUpdate,
  chooseSavesDir,
  exportData,
  importData,
  onSettingsChanged,
  openDataCopy,
  openRepository,
  openTranslationGuide,
  openSupport,
  pauseQuickShortcut,
  PLATFORM_LABEL,
  setAccent,
  setBetaUpdates,
  setCouchBackdrop,
  setCountry,
  COUCH_BACKDROPS,
  setAutoSaves,
  setDiscordHideName,
  setDiscordPresence,
  setKeepInTray,
  setLanguage,
  setLaunchAtStartup,
  setAskResume,
  setLaunchScreen,
  setVideoClips,
  setMotion,
  setTextSize,
  setNotification,
  setQuickShortcut,
  setSourceEnabled,
  setCustomTheme,
  setStoreWatch,
  setTheme,
  settings as getSettings,
  showAllHidden,
  THEME_LABEL,
  welcomeAgain,
  whatsNew,
  type ImportDone,
  type ImportMode,
  type ImportPreview,
  type Platform,
  type ScanResult,
  type Game,
  type SettingsInfo,
  type SourceReport,
  type UpdateInfo,
  type WelcomeInfo,
  type WhatsNewInfo,
} from "../lib/api";
import { activeCustomTheme, applyAccent, applyCustomTheme, applyTheme, hasOwnAccent, withThemeFade } from "../lib/theme";
import { MOTIONS, TEXT_SIZES } from "../lib/accessibility";
import { CustomThemes } from "./CustomThemes";
import { EditionsPanel } from "./EditionsPanel";
import { ThemeGallery } from "./ThemeGallery";
import { AccessibilityIcon, BellIcon, CheckIcon, GridIcon, InfoIcon, PaletteIcon, ReportIcon, SaveIcon, SlidersIcon, UserIcon } from "./Icons";
import { NOTIFICATION_ROWS } from "../lib/notifications";
import { discordHelp } from "../lib/discord";
import { ludexVersion } from "../lib/format";
import { DiagnosticPanel } from "./DiagnosticPanel";
import { DataCopies } from "./DataCopies";
import { DataPlace } from "./DataPlace";
import { PlayniteImport } from "./PlayniteImport";
import { knownSettingsPage, rememberSettingsPage, type SettingsPage } from "../lib/settingsPages";
import { previewOrigin, summaryText } from "../lib/transfer";
import { knownLanguageSetting, LANGUAGE_SETTINGS, LANGUAGES, t, translated, type LanguageSetting } from "../lib/i18n";

interface Props {
  spot: string | null;
  onSpotted: () => void;
  scan: ScanResult | null;
  onAddGames: () => void;
  /** Bibliothèque relue après l'activation ou la désactivation d'un launcher. */
  onScan: (scan: ScanResult) => void;
  /** Jeux ré-affichés par « Ré-afficher tous les jeux masqués ». */
  onShown: (ids: string[]) => void;
  /** « Revoir l'écran de premier lancement ». */
  onWelcome: (info: WelcomeInfo) => void;
  tips: boolean;
  onTips: (on: boolean) => void;
  /** « Quoi de neuf » de la version installée. */
  onWhatsNew: (info: WhatsNewInfo) => void;
  /** Mise à jour déjà trouvée (barre du haut), et son installation. */
  update: UpdateInfo | null;
  onInstallUpdate: (info: UpdateInfo) => void;
  /** Données importées : bibliothèque relue (collections, statuts, jeux manuels…). */
  onImported: (done: Pick<ImportDone, "scan">) => void;
  /** « Signaler un problème ». */
  onReport: () => void;
  onToast: (toast: { title: string; detail?: string; error?: boolean }) => void;
}

const SPOT_MS = 2000;

const SETTINGS_PAGES: readonly { id: SettingsPage; icon: () => ReactNode }[] = [
  { id: "look", icon: PaletteIcon },
  { id: "accessibility", icon: AccessibilityIcon },
  { id: "general", icon: SlidersIcon },
  { id: "library", icon: GridIcon },
  { id: "accounts", icon: UserIcon },
  { id: "notifications", icon: BellIcon },
  { id: "data", icon: SaveIcon },
  { id: "about", icon: InfoIcon },
];

const DEFAULT_SHORTCUT = "Alt+Space";
const NO_GAMES: readonly Game[] = [];
/** Services en ligne listés dans « À propos », dans cet ordre (textes dans `settings.about.services`). */
const ABOUT_SERVICES = ["updates", "steam", "store", "hltb", "saves", "maps", "retro", "retroInfo", "wikipedia", "epic", "giveaways", "ggDeals", "gridDb", "hub", "images", "accounts"] as const;
const MODIFIER_CODES = new Set(["ControlLeft", "ControlRight", "AltLeft", "AltRight", "ShiftLeft", "ShiftRight", "MetaLeft", "MetaRight", "OSLeft", "OSRight"]);

/** Modificateurs tenus, pour l'aperçu pendant la saisie. */
const heldLabel = (e: KeyboardEvent) =>
  [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && t.settings.quick.shift, e.metaKey && "Windows"].filter(Boolean).join("+");

/** Combinaison au format du plugin (`Ctrl+Shift+KeyL`), validée ensuite côté Rust. */
const comboText = (e: KeyboardEvent) =>
  [e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super", e.code].filter(Boolean).join("+");

function shortcutRows(): { label: string; keys: string[][] }[] {
  const text = t.settings.accessibility.actions;
  const key = t.app.key;
  return [
    { label: text.move, keys: [["↑", "↓", "←", "→"]] },
    { label: text.play, keys: [[key.enter]] },
    { label: text.sheet, keys: [[key.space]] },
    { label: text.actions, keys: [[key.shift, "F10"]] },
    { label: text.favorite, keys: [["Ctrl", "D"]] },
    { label: text.pick, keys: [["Ctrl", key.space]] },
    { label: text.pickAll, keys: [["Ctrl", "A"]] },
    { label: text.search, keys: [["Ctrl", "K"], ["/"]] },
    { label: text.section, keys: [["Ctrl", "1…9"]] },
    { label: text.sidebar, keys: [["Ctrl", "B"]] },
    { label: text.trail, keys: [["Alt", "←"], ["Alt", "→"]] },
    { label: text.text, keys: [["Ctrl", "+"], ["Ctrl", "-"], ["Ctrl", "0"]] },
    { label: text.add, keys: [["Ctrl", "N"]] },
    { label: text.rescan, keys: [["F5"]] },
    { label: text.couch, keys: [["F11"]] },
    { label: text.settings, keys: [["Ctrl", ","]] },
    { label: text.undo, keys: [["Ctrl", "Z"]] },
    { label: text.close, keys: [[key.escape]] },
  ];
}

/** État d'un launcher, en une ligne. */
function sourceState(s: SourceReport): string {
  const text = t.settings.sources;
  if (s.disabled) return s.count ? text.disabledCount(s.count) : text.disabled;
  if (s.error) return text.unreadable(s.error);
  if (!s.installed) return text.absent;
  return s.count ? text.games(s.count) : text.empty;
}

/** Interrupteur : un bouton `switch`, navigable comme le reste (`data-nav`). */
export function Switch({ label, icon, detail, checked, disabled, onChange }: { label: string; icon?: ReactNode; detail?: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) {
  // Le texte d'aide sous le libellé est lu après le nom de l'interrupteur.
  const detailId = useId();
  return (
    <div className="set__row">
      <span className="set__text">
        <span className={icon ? "with-icon" : undefined}>{icon}{label}</span>
        {detail && <small id={detailId}>{detail}</small>}
      </span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} aria-describedby={detail ? detailId : undefined} className="switch" data-nav disabled={disabled} onClick={() => onChange(!checked)}>
        <span />
      </button>
    </div>
  );
}

export function SettingsView({ scan, onScan, onShown, onWelcome, tips, onTips, onWhatsNew, update, onInstallUpdate, onImported, onReport, onAddGames, onToast, spot, onSpotted }: Props) {
  const [info, setInfo] = useState<SettingsInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<SettingsPage>(knownSettingsPage);
  const top = useRef<HTMLElement>(null);
  const ready = info !== null;
  useEffect(() => {
    if (!ready || !spot) return;
    onSpotted();
    const names = [...(top.current?.querySelectorAll<HTMLElement>(".set__group:not([hidden]) :is(h3, .set__text > :first-child)") ?? [])];
    const name = names.find((el) => el.textContent?.trim() === spot);
    const target = name?.closest<HTMLElement>(".set__row") ?? name;
    if (!target) return;
    target.scrollIntoView({ block: target.offsetHeight > window.innerHeight / 2 ? "start" : "center" });
    target.classList.add("is-spotted");
    (target.querySelector<HTMLElement>("[data-nav]") ?? target.closest(".set__group")?.querySelector<HTMLElement>("[data-nav]"))?.focus({ preventScroll: true });
    window.setTimeout(() => target.classList.remove("is-spotted"), SPOT_MS);
  }, [ready, spot, onSpotted]);
  const choosePage = (next: SettingsPage) => {
    setPage(next);
    rememberSettingsPage(next);
    top.current?.closest(".scroll")?.scrollTo({ top: 0 });
  };
  // Saisie du raccourci : `null` hors saisie, sinon les modificateurs tenus.
  const [capture, setCapture] = useState<string | null>(null);
  const [shortcutMsg, setShortcutMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [busySource, setBusySource] = useState<Platform | null>(null);
  const [confirmShow, setConfirmShow] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [showDiag, setShowDiag] = useState(false);
  const captureBtn = useRef<HTMLButtonElement>(null);
  // Export et import : opération en cours, archive vérifiée qui attend sa confirmation.
  const [transfer, setTransfer] = useState<"export" | "import" | "apply" | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [transferMsg, setTransferMsg] = useState<{ text: string; error: boolean } | null>(null);
  const importBtn = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  pending.current = preview !== null;
  // Page quittée avant de confirmer : l'archive gardée côté Rust est oubliée.
  useEffect(
    () => () => {
      if (pending.current) cancelImport().catch(() => {});
    },
    [],
  );

  const fail = (e: unknown) => setError(String(e));
  const reload = useCallback(() => {
    getSettings().then(setInfo).catch(fail);
  }, []);

  useEffect(() => {
    reload();
    // Changements venus du menu de la zone de notification.
    const off = onSettingsChanged(setInfo);
    return () => void off.then((f) => f()).catch(() => {});
  }, [reload]);

  // Saisie d'un raccourci : toutes les touches s'arrêtent ici (phase de capture), le raccourci
  // actuel est coupé côté Rust pour arriver jusqu'à la page. Échap annule, un clic ailleurs aussi.
  const capturing = capture !== null;
  useEffect(() => {
    if (!capturing) return;
    let done = false;
    const finish = (text: string | null) => {
      if (done) return;
      done = true;
      setCapture(null);
      const save = text === null ? Promise.resolve() : setQuickShortcut(text).then((s) => {
        setInfo(s);
        setShortcutMsg({ text: s.quickShortcut ? t.settings.quick.saved(s.quickShortcutLabel) : t.settings.quick.disabled, error: false });
      });
      save
        .catch((e) => setShortcutMsg({ text: String(e), error: true }))
        .finally(() => {
          pauseQuickShortcut(false).catch(() => {});
          captureBtn.current?.focus();
        });
    };
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.type === "keyup") return void setCapture(heldLabel(e));
      if (e.key === "Escape" && !e.ctrlKey && !e.altKey && !e.metaKey) return finish(null);
      if (MODIFIER_CODES.has(e.code) || e.key === "Dead") return void setCapture(heldLabel(e));
      if (!e.ctrlKey && !e.altKey && !e.metaKey) {
        setShortcutMsg({ text: t.settings.quick.needsModifier, error: true });
        return;
      }
      finish(comboText(e));
    };
    const cancel = () => finish(null);
    pauseQuickShortcut(true).catch(() => {});
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("blur", cancel);
    window.addEventListener("pointerdown", cancel, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pointerdown", cancel, true);
      if (!done) pauseQuickShortcut(false).catch(() => {});
    };
  }, [capturing]);

  const changeShortcut = (text: string) => {
    setShortcutMsg(null);
    setQuickShortcut(text)
      .then((s) => {
        setInfo(s);
        setShortcutMsg({ text: s.quickShortcut ? t.settings.quick.saved(s.quickShortcutLabel) : t.settings.quick.disabled, error: false });
      })
      .catch((e) => setShortcutMsg({ text: String(e), error: true }));
  };

  const changeTheme = (theme: SettingsInfo["theme"]) => {
    withThemeFade(() => {
      applyCustomTheme(null); // un thème de base quitte le thème perso
      applyTheme(theme); // tout de suite, sans attendre Rust
    });
    setInfo((i) => i && { ...i, theme, customTheme: null });
    return setTheme(theme).then(setInfo).catch(fail);
  };

  const beforeContrast = useRef<Pick<SettingsInfo, "theme" | "customTheme"> | null>(null);
  const contrastOn = info?.theme === "contrast" && !info.customTheme;
  const toggleContrast = (on: boolean) => {
    if (on) {
      beforeContrast.current = info && { theme: info.theme, customTheme: info.customTheme };
      return void changeTheme("contrast");
    }
    const previous = beforeContrast.current;
    beforeContrast.current = null;
    const back = changeTheme(previous && previous.theme !== "contrast" ? previous.theme : "dark");
    const custom = previous?.customTheme;
    if (!custom) return;
    back.then(() => setCustomTheme(custom)).then((s) => {
      setInfo(s);
      withThemeFade(() => applyCustomTheme(activeCustomTheme(s)));
    }).catch(fail);
  };

  const changeAccent = (accent: SettingsInfo["accent"]) => {
    applyAccent(accent); // tout de suite, sans attendre Rust
    setInfo((i) => i && { ...i, accent });
    setAccent(accent).then(setInfo).catch(fail);
  };

  // Langue : l'interface suit `settings-changed` (language.ts) ; le rescan renvoie la bibliothèque
  // relue dans la nouvelle langue (raisons d'écart, textes posés par Rust). Un seul changement à la fois.
  const languageBusy = useRef(false);
  const changeLanguage = (language: LanguageSetting) => {
    if (languageBusy.current || info?.language === language) return;
    languageBusy.current = true;
    setInfo((i) => i && { ...i, language });
    setLanguage(language)
      .then((s) => {
        onScan(s);
        reload();
      })
      .catch((e) => {
        fail(e);
        reload();
      })
      .finally(() => {
        languageBusy.current = false;
      });
  };

  const toggle = (patch: Partial<SettingsInfo>, run: () => Promise<SettingsInfo | void>) => {
    setInfo((i) => i && { ...i, ...patch });
    run()
      .then((s) => (s ? setInfo(s) : reload()))
      .catch((e) => {
        fail(e);
        reload();
      });
  };

  const chooseDir = () => {
    chooseSavesDir()
      .then((dir) => dir && setInfo((i) => i && { ...i, savesDir: dir }))
      .catch(fail);
  };

  const toggleSource = (platform: Platform, value: boolean) => {
    setBusySource(platform);
    setSourceEnabled(platform, value)
      .then((s) => {
        onScan(s);
        reload();
      })
      .catch(fail)
      .finally(() => setBusySource(null));
  };

  const unhide = () => {
    setConfirmShow(false);
    showAllHidden()
      .then((ids) => {
        onShown(ids);
        reload();
      })
      .catch(fail);
  };

  const searchUpdate = () => {
    setChecking(true);
    setUpdateMsg(null);
    checkUpdate()
      .then((u) => setUpdateMsg(u ? null : t.settings.about.upToDate))
      .catch((e) => setUpdateMsg(String(e)))
      .finally(() => setChecking(false));
  };

  const openPage = (open: () => Promise<void>) => {
    setRepoError(null);
    open().catch((e) => setRepoError(String(e)));
  };

  const exportNow = () => {
    setTransfer("export");
    setTransferMsg(null);
    exportData()
      .then((info) => {
        if (!info) return;
        setTransferMsg({ text: t.settings.data.exported(info.file, summaryText(info.summary)), error: false });
        onToast({ title: t.settings.data.exportedToast, detail: info.file });
      })
      .catch((e) => setTransferMsg({ text: String(e), error: true }))
      .finally(() => setTransfer(null));
  };

  // Archive choisie dans le sélecteur ou copie automatique d'un jour : même aperçu à confirmer.
  const openImport = (open: () => Promise<ImportPreview | null>) => {
    setTransfer("import");
    setTransferMsg(null);
    setConfirmReplace(false);
    // Aperçu et fin de lecture dans le même rendu : « Fusionner » naît actif et prend le focus.
    open()
      .then((found) => {
        setPreview(found);
        setTransfer(null);
      })
      .catch((e) => {
        setPreview(null);
        setTransferMsg({ text: String(e), error: true });
        setTransfer(null);
      });
  };

  const closeImport = () => {
    setPreview(null);
    setConfirmReplace(false);
    // Le bouton « Importer » revient à la place des choix : le focus le suit.
    requestAnimationFrame(() => importBtn.current?.focus());
  };

  const dropImport = () => {
    cancelImport().catch(() => {});
    closeImport();
  };

  const runImport = (mode: ImportMode) => {
    setTransfer("apply");
    setTransferMsg(null);
    applyImport(mode)
      .then((done) => {
        onImported(done);
        reload();
        const data = t.settings.data;
        setTransferMsg({ text: data.imported(summaryText(done.summary), done.backup), error: false });
        onToast({ title: mode === "merge" ? data.mergedToast : data.replacedToast, detail: data.contents(summaryText(done.summary)) });
      })
      .catch((e) => {
        setTransferMsg({ text: String(e), error: true });
        cancelImport().catch(() => {});
      })
      .finally(() => {
        setTransfer(null);
        closeImport();
      });
  };

  const sources = scan?.sources ?? [];
  const split = splitSources(sources);
  const tx = t.settings;
  const sourceSwitch = (s: SourceReport) => (
    <Switch
      key={s.platform}
      label={s.platform === "other" ? tx.sources.other : PLATFORM_LABEL[s.platform]}
      icon={<LauncherIcon platform={s.platform} size={16} />}
      detail={busySource === s.platform ? tx.sources.readingLibrary : sourceState(s)}
      checked={!s.disabled}
      disabled={busySource !== null}
      onChange={(v) => toggleSource(s.platform, v)}
    />
  );
  const customTheme = info ? activeCustomTheme(info) : null;
  const games = scan?.games ?? NO_GAMES;

  return (
    <section className="set" aria-label={tx.title} data-nav-2d ref={top}>
      {error && <p className="set__msg is-error" role="alert">{error}</p>}
      {!info ? (
        <p className="set__note">{tx.loading}</p>
      ) : (
        <div className="set__body">
          <nav className="set__nav" aria-label={tx.pagesLabel}>
            {SETTINGS_PAGES.map(({ id, icon }) => (
              <button key={id} type="button" className="set__tab" data-nav aria-current={page === id ? "page" : undefined} onClick={() => choosePage(id)}>
                {icon()}
                <span>{tx.pages[id]}</span>
              </button>
            ))}
            <button type="button" className="set__tab set__report" data-nav onClick={onReport}><ReportIcon /><span>{tx.report.title}</span></button>
          </nav>
          <div className="set__page">
          <section className="set__group" aria-labelledby="set-look" hidden={page !== "look"}>
            <h3 id="set-look">{tx.look.title}</h3>
            <div className="set__row set__row--stack">
              <span className="set__text">
                <span id="set-theme">{tx.look.theme}</span>
                <small>{tx.look.themeHelp}</small>
              </span>
              <ThemeGallery value={info.customTheme ? null : info.theme} accent={info.accent} games={games} onChange={changeTheme} labelledBy="set-theme" />
            </div>
            {info.editions && <EditionsPanel info={info} editions={info.editions} setInfo={setInfo} games={games} />}
            <div className="set__row">
              <span className="set__text">
                <span id="set-accent">{tx.look.accent}</span>
                <small>
                  {customTheme
                    ? tx.look.accentFromTheme(customTheme.name)
                    : hasOwnAccent(info.theme)
                      ? tx.look.accentFromTheme(THEME_LABEL[info.theme])
                      : tx.look.accentHelp}
                </small>
              </span>
              <div className="swatches" role="radiogroup" aria-labelledby="set-accent">
                {ACCENTS.map((a) => (
                  <button
                    key={a}
                    type="button"
                    className="swatch"
                    role="radio"
                    aria-checked={info.accent === a}
                    aria-label={ACCENT_LABEL[a]}
                    title={ACCENT_LABEL[a]}
                    data-accent={a}
                    data-nav
                    disabled={!!customTheme || hasOwnAccent(info.theme)}
                    onClick={() => changeAccent(a)}
                  >
                    <span>{info.accent === a && <CheckIcon />}</span>
                  </button>
                ))}
              </div>
            </div>
            <CustomThemes info={info} setInfo={setInfo} onToast={onToast} games={games} />
            <div className="set__row set__row--stack">
              <span className="set__text">
                <span id="set-language">{tx.look.language}</span>
                <small id="set-language-help">{tx.look.languageHelp}</small>
              </span>
              <select
                className="pick set__pick"
                aria-labelledby="set-language"
                aria-describedby="set-language-help"
                data-nav-pad
                value={info.language}
                onChange={(e) => changeLanguage(knownLanguageSetting(e.target.value))}
              >
                {LANGUAGE_SETTINGS.map((l) => (
                  <option key={l} value={l} lang={l === "system" ? undefined : l}>
                    {l === "system" ? t.common.language.system : LANGUAGES[l].name}
                  </option>
                ))}
              </select>
              {translated(info.languageResolved) && (
                <small className="set__translated">
                  {tx.look.translated}{" "}
                  <button type="button" className="fiche__link" data-nav onClick={() => openTranslationGuide().catch((e) => onToast({ title: String(e) }))}>
                    {tx.look.improveTranslation}
                  </button>
                </small>
              )}
            </div>
            <Switch
              label={tx.look.launchScreen}
              detail={tx.look.launchScreenHelp}
              checked={info.launchScreen}
              onChange={(v) => toggle({ launchScreen: v }, () => setLaunchScreen(v))}
            />
            <Switch
              label={tx.look.videoClips}
              detail={tx.look.videoClipsHelp}
              checked={info.videoClips}
              onChange={(v) => toggle({ videoClips: v }, () => setVideoClips(v))}
            />
            <div className="set__row set__row--stack">
              <span className="set__text">
                <span id="set-backdrop">{tx.look.couchBackdrop}</span>
                <small id="set-backdrop-help">{tx.look.couchBackdropHelp}</small>
              </span>
              <div className="seg" role="radiogroup" aria-labelledby="set-backdrop" aria-describedby="set-backdrop-help">
                {COUCH_BACKDROPS.map((b) => (
                  <button key={b} type="button" role="radio" aria-checked={info.couchBackdrop === b} data-nav onClick={() => toggle({ couchBackdrop: b }, () => setCouchBackdrop(b))}>
                    {tx.look.backdrops[b]}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="set__group" aria-labelledby="set-access" hidden={page !== "accessibility"}>
            <h3 id="set-access">{tx.accessibility.title}</h3>
            <div className="set__row set__row--stack">
              <span className="set__text">
                <span id="set-text-size">{tx.accessibility.textSize}</span>
                <small id="set-text-size-help">{tx.accessibility.textSizeHelp}</small>
              </span>
              <div className="seg" role="radiogroup" aria-labelledby="set-text-size" aria-describedby="set-text-size-help">
                {TEXT_SIZES.map((size) => (
                  <button key={size} type="button" role="radio" aria-checked={info.textSize === size} data-nav onClick={() => toggle({ textSize: size }, () => setTextSize(size))}>
                    {tx.accessibility.percent(size)}
                  </button>
                ))}
              </div>
            </div>
            <div className="set__row set__row--stack">
              <span className="set__text">
                <span id="set-motion">{tx.accessibility.motion}</span>
                <small id="set-motion-help">{tx.accessibility.motionHelp}</small>
              </span>
              <div className="seg" role="radiogroup" aria-labelledby="set-motion" aria-describedby="set-motion-help">
                {MOTIONS.map((motion) => (
                  <button key={motion} type="button" role="radio" aria-checked={info.motion === motion} data-nav onClick={() => toggle({ motion }, () => setMotion(motion))}>
                    {tx.accessibility.motions[motion]}
                  </button>
                ))}
              </div>
            </div>
            <Switch label={THEME_LABEL.contrast} detail={tx.accessibility.contrastHelp} checked={contrastOn} onChange={toggleContrast} />
          </section>

          <section className="set__group" aria-labelledby="set-keys" hidden={page !== "accessibility"}>
            <h3 id="set-keys">{tx.accessibility.keys}</h3>
            <p className="set__note">{tx.accessibility.keysNote}</p>
            <dl className="set__keys">
              {shortcutRows().map(({ label, keys }) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {keys.map((combo, i) => (
                      <span key={combo.join("+")}>
                        {i > 0 && <span className="sr-only">, </span>}
                        {combo.map((key) => <kbd key={key}>{key}</kbd>)}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="set__group" aria-labelledby="set-quick" hidden={page !== "general"}>
            <h3 id="set-quick">{tx.quick.title}</h3>
            <div className="set__row">
              <span className="set__text">
                <span>{tx.quick.shortcut}</span>
                <small>{tx.quick.shortcutHelp}</small>
              </span>
              <div className="set__acts">
                <button
                  ref={captureBtn}
                  type="button"
                  className={`set__key ${capturing ? "is-capturing" : ""}`}
                  data-nav
                  aria-label={capturing ? tx.quick.capturingLabel : tx.quick.changeLabel(info.quickShortcutLabel)}
                  onClick={() => {
                    setShortcutMsg(null);
                    setCapture("");
                  }}
                >
                  {capturing ? (capture ? `${capture}+…` : tx.quick.pressCombo) : info.quickShortcut ? <kbd>{info.quickShortcutLabel}</kbd> : tx.quick.off}
                </button>
                {info.quickShortcut && !capturing && (
                  <button type="button" className="btn-ghost set__small" data-nav onClick={() => changeShortcut("")}>{tx.quick.disable}</button>
                )}
                {info.quickShortcut !== DEFAULT_SHORTCUT && !capturing && (
                  <button type="button" className="btn-ghost set__small" data-nav onClick={() => changeShortcut(DEFAULT_SHORTCUT)}>{tx.quick.defaultKey}</button>
                )}
              </div>
            </div>
            {capturing && <p className="set__note">{tx.quick.capturingNote}</p>}
            {shortcutMsg && <p className={`set__msg ${shortcutMsg.error ? "is-error" : ""}`} role="status">{shortcutMsg.text}</p>}
          </section>

          <section className="set__group" aria-labelledby="set-start" hidden={page !== "general"}>
            <h3 id="set-start">{tx.startup.title}</h3>
            <Switch
              label={tx.startup.launchAtStartup}
              detail={tx.startup.launchAtStartupHelp}
              checked={info.launchAtStartup}
              onChange={(v) => toggle({ launchAtStartup: v }, () => setLaunchAtStartup(v))}
            />
            <Switch
              label={tx.startup.keepInTray}
              detail={tx.startup.keepInTrayHelp}
              checked={info.keepInTray}
              onChange={(v) => toggle({ keepInTray: v }, () => setKeepInTray(v))}
            />
          </section>

          <section className="set__group" aria-labelledby="set-saves" hidden={page !== "data"}>
            <h3 id="set-saves">{tx.saves.title}</h3>
            <div className="set__row">
              <span className="set__text">
                <span>{tx.saves.folder}</span>
                <small className="path" title={info.savesDir}>{info.savesDir}</small>
              </span>
              <button type="button" className="btn-ghost set__small" data-nav onClick={chooseDir}>{tx.saves.changeFolder}</button>
            </div>
            <Switch
              label={tx.saves.auto}
              detail={tx.saves.autoHelp}
              checked={info.autoSaves}
              onChange={(v) => toggle({ autoSaves: v }, () => setAutoSaves(v))}
            />
          </section>

          <section className="set__group" aria-labelledby="set-place" hidden={page !== "data"}>
            <h3 id="set-place">{tx.storage.title}</h3>
            <p className="set__note">{tx.storage.note}</p>
            <DataPlace
              explainKept
              onMoved={(done) => {
                onScan(done.scan);
                reload();
                onToast({ title: t.settings.storage.movedToast, detail: done.location.root || t.settings.storage.original });
              }}
            />
          </section>

          <section className="set__group" aria-labelledby="set-notes" hidden={page !== "notifications"}>
            <h3 id="set-notes">{tx.notifications.title}</h3>
            <p className="set__note">{tx.notifications.note}</p>
            {info.notificationsBlocked && (
              <p className="set__msg" role="status">{tx.notifications.blocked}</p>
            )}
            {NOTIFICATION_ROWS.map((row) => (
              <Switch
                key={row.kind}
                label={row.label}
                detail={row.detail}
                checked={info.notifications[row.kind]}
                onChange={(v) => toggle({ notifications: { ...info.notifications, [row.kind]: v } }, () => setNotification(row.kind, v))}
              />
            ))}
          </section>

          <section className="set__group" aria-labelledby="set-discord" hidden={page !== "accounts"}>
            <h3 id="set-discord">{tx.discord.title}</h3>
            <Switch
              label={tx.discord.show}
              detail={discordHelp(info.discordAvailable, info.discordHideName)}
              checked={info.discordAvailable && info.discordPresence}
              disabled={!info.discordAvailable}
              onChange={(v) => toggle({ discordPresence: v }, () => setDiscordPresence(v))}
            />
            {info.discordAvailable && info.discordPresence && (
              <Switch
                label={tx.discord.hideName}
                detail={tx.discord.hideNameDetail}
                checked={info.discordHideName}
                onChange={(v) => toggle({ discordHideName: v }, () => setDiscordHideName(v))}
              />
            )}
          </section>

          <section className="set__group" aria-labelledby="set-stores" hidden={page !== "accounts"}>
            <h3 id="set-stores">{tx.stores.title}</h3>
            <p className="set__note">{tx.stores.note}</p>
            <div className="set__row set__row--stack">
              <span className="set__text">
                <span id="set-country">{tx.stores.country}</span>
                <small id="set-country-help">{tx.stores.countryHelp}</small>
              </span>
              <select
                className="pick set__pick"
                aria-labelledby="set-country"
                aria-describedby="set-country-help"
                data-nav-pad
                value={info.country}
                onChange={(e) => toggle({ country: e.target.value }, () => setCountry(e.target.value))}
              >
                <option value={SYSTEM_COUNTRY}>
                  {info.country === SYSTEM_COUNTRY ? tx.stores.countrySystemNow(countryName(info.countryResolved)) : tx.stores.countrySystem}
                </option>
                {page === "accounts" && countryOptions(info.countries).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </div>
            <Switch
              label={tx.stores.giveaways}
              detail={tx.stores.giveawaysHelp}
              checked={info.watchGiveaways}
              onChange={(v) => toggle({ watchGiveaways: v }, () => setStoreWatch("giveaways", v))}
            />
            <Switch
              label={tx.stores.prices}
              detail={tx.stores.pricesHelp}
              checked={info.watchPrices}
              onChange={(v) => toggle({ watchPrices: v }, () => setStoreWatch("prices", v))}
            />
            {info.watchPrices && (
              <Switch
                label={tx.stores.keyshops}
                detail={tx.stores.keyshopsHelp}
                checked={info.showKeyshops}
                onChange={(v) => toggle({ showKeyshops: v }, () => setStoreWatch("keyshops", v))}
              />
            )}
            <Switch
              label={tx.stores.discover}
              detail={tx.stores.discoverHelp}
              checked={info.discover}
              onChange={(v) => toggle({ discover: v }, () => setStoreWatch("discover", v))}
            />
            {page === "accounts" && info.watchPrices && <div className="set__row"><GgDealsKey /></div>}
            {info.watchPrices && !info.pricesCompared && <p className="set__note">{tx.stores.notCompared}</p>}
          </section>

          {page === "accounts" && <AccountsPanel onToast={(title) => onToast({ title })} />}

          <section className="set__group" aria-labelledby="set-sources" hidden={page !== "library"}>
            <h3 id="set-sources">{tx.sources.title}</h3>
            <p className="set__note">{tx.sources.note}</p>
            {sources.length === 0 && <p className="set__note">{tx.sources.reading}</p>}
            <div className="set__tiles">{split.here.map(sourceSwitch)}</div>
            {split.absent.length > 0 && (
              <details className="disk__list">
                <summary data-nav>{tx.sources.absentCount(split.absent.length)}</summary>
                {split.absent.map(sourceSwitch)}
              </details>
            )}
          </section>

          {page === "library" && <GameFoldersPanel scan={scan} onScan={onScan} onToast={onToast} onMore={onAddGames} />}

          {page === "library" && <MapSavesPanel scan={scan} />}

          {page === "library" && <EmulationPanel scan={scan} onScan={onScan} onToast={(title) => onToast({ title })} />}

          <section className="set__group" aria-labelledby="set-library" hidden={page !== "library"}>
            <h3 id="set-library">{tx.library.title}</h3>
            <div className="set__row">
              <span className="set__text">
                <span>{tx.library.hidden}</span>
                <small>
                  {info.hiddenGames ? tx.library.hiddenByYou(info.hiddenGames) : tx.library.noneHidden} {tx.library.hiddenNote}
                </small>
              </span>
              {confirmShow ? (
                <div className="set__acts">
                  <button type="button" className="btn-ghost set__small is-primary" data-nav autoFocus onClick={unhide}>
                    {tx.library.unhide(info.hiddenGames)}
                  </button>
                  <button type="button" className="btn-ghost set__small" data-nav onClick={() => setConfirmShow(false)}>{tx.cancel}</button>
                </div>
              ) : (
                <button type="button" className="btn-ghost set__small" data-nav disabled={!info.hiddenGames} onClick={() => setConfirmShow(true)}>
                  {tx.library.unhideAll}
                </button>
              )}
            </div>
            <div className="set__row">
              <span className="set__text">
                <span>{tx.library.welcome}</span>
                <small>{tx.library.welcomeAbout}</small>
              </span>
              <button type="button" className="btn-ghost set__small" data-nav onClick={() => welcomeAgain().then(onWelcome).catch(fail)}>{tx.library.again}</button>
            </div>
            <Switch label={tx.library.askResume} detail={tx.library.askResumeHelp} checked={info.askResume} onChange={(v) => toggle({ askResume: v }, () => setAskResume(v))} />
            <Switch label={t.welcome.tour.settings} detail={t.welcome.tour.settingsHelp} checked={tips} onChange={onTips} />
          </section>

          <section className="set__group" aria-labelledby="set-data" hidden={page !== "data"}>
            <h3 id="set-data">{tx.data.title}</h3>
            <div className="set__row">
              <span className="set__text">
                <span>{tx.data.export}</span>
                <small>{tx.data.exportHelp}</small>
              </span>
              <button type="button" className="btn-ghost set__small" data-nav disabled={transfer !== null || preview !== null} onClick={exportNow}>
                {transfer === "export" ? tx.data.exporting : tx.data.exportBtn}
              </button>
            </div>
            <DataCopies disabled={transfer !== null || preview !== null} onPick={(day) => openImport(() => openDataCopy(day))} />
            <div className="set__row">
              <span className="set__text">
                <span>{tx.data.import}</span>
                <small>
                  {preview ? tx.data.preview(previewOrigin(preview), preview.file, summaryText(preview.summary)) : tx.data.importHelp}
                </small>
              </span>
              {!preview ? (
                <button ref={importBtn} type="button" className="btn-ghost set__small" data-nav disabled={transfer !== null} onClick={() => openImport(importData)}>
                  {transfer === "import" ? tx.data.reading : tx.data.importBtn}
                </button>
              ) : confirmReplace ? (
                <div className="set__acts">
                  <button type="button" className="btn-ghost btn-ghost--danger set__small" data-nav autoFocus disabled={transfer !== null} onClick={() => runImport("replace")}>
                    {transfer === "apply" ? tx.data.importing : tx.data.replaceAll}
                  </button>
                  <button type="button" className="btn-ghost set__small" data-nav disabled={transfer !== null} onClick={() => setConfirmReplace(false)}>{tx.data.back}</button>
                </div>
              ) : (
                <div className="set__acts">
                  <button type="button" className="btn-ghost set__small is-primary" data-nav autoFocus disabled={transfer !== null} onClick={() => runImport("merge")}>
                    {transfer === "apply" ? tx.data.importing : tx.data.merge}
                  </button>
                  <button type="button" className="btn-ghost set__small" data-nav disabled={transfer !== null} onClick={() => setConfirmReplace(true)}>{tx.data.replace}</button>
                  <button type="button" className="btn-ghost set__small" data-nav disabled={transfer !== null} onClick={dropImport}>{tx.cancel}</button>
                </div>
              )}
            </div>
            {preview && <p className="set__note">{confirmReplace ? tx.data.replaceNote : tx.data.mergeNote}</p>}
            {transferMsg && <p className={`set__msg ${transferMsg.error ? "is-error" : ""}`} role="status">{transferMsg.text}</p>}
            <PlayniteImport onImported={onImported} onToast={onToast} />
          </section>

          <section className="set__group" aria-labelledby="set-about" hidden={page !== "about"}>
            <h3 id="set-about">{tx.about.title}</h3>
            <div className="set__row">
              <span className="set__text">
                <span>Ludex {ludexVersion(info.version)}</span>
                <small aria-live="polite">
                  {update ? tx.about.available(ludexVersion(update.version)) : checking ? tx.about.checking : updateMsg ?? tx.about.schedule}
                </small>
              </span>
              {update ? (
                <button type="button" className="btn-ghost set__small is-primary" data-nav onClick={() => onInstallUpdate(update)}>{tx.about.install}</button>
              ) : (
                <button type="button" className="btn-ghost set__small" data-nav disabled={checking} onClick={searchUpdate}>{tx.about.check}</button>
              )}
            </div>
            <Switch
              label={tx.about.beta}
              detail={tx.about.betaHelp}
              checked={info.betaUpdates}
              onChange={(v) => {
                setUpdateMsg(null);
                toggle({ betaUpdates: v }, () => setBetaUpdates(v));
              }}
            />
            <div className="set__row">
              <span className="set__text">
                <span>{tx.about.whatsNew}</span>
                <small>{tx.about.whatsNewHelp}</small>
              </span>
              <button type="button" className="btn-ghost set__small" data-nav onClick={() => whatsNew().then(onWhatsNew).catch(fail)}>{tx.about.show}</button>
            </div>
            <div className="set__row">
              <span className="set__text">
                <span>{tx.about.repo}</span>
                <small>{tx.about.repoHelp}</small>
              </span>
              <button type="button" className="btn-ghost set__small" data-nav onClick={() => openPage(openRepository)}>{tx.about.openRepo}</button>
            </div>
            <div className="set__row">
              <span className="set__text">
                <span>{tx.about.support}</span>
                <small>{tx.about.supportHelp}</small>
              </span>
              <button type="button" className="btn-ghost set__small" data-nav onClick={() => openPage(openSupport)}>{tx.about.openSupport}</button>
            </div>
            {repoError && <p className="set__msg is-error" role="alert">{repoError}</p>}
            <h4 className="set__sub" id="set-services">{tx.about.servicesTitle}</h4>
            <ul className="set__services" aria-labelledby="set-services">
              {ABOUT_SERVICES.map((key) => (
                <li key={key}>
                  <span>{tx.about.services[key].name}</span>
                  <small>{tx.about.services[key].sent}</small>
                </li>
              ))}
            </ul>
            <p className="set__note">{tx.about.servicesNote}</p>
            <p className="set__note">{tx.about.notAffiliated}</p>
          </section>

          <section className="set__group" aria-labelledby="set-diag" hidden={page !== "about"}>
            <h3 id="set-diag">{tx.diagSection.title}</h3>
            {showDiag ? (
              <DiagnosticPanel scan={scan} onScan={onScan} />
            ) : (
              <div className="set__row">
                <span className="set__text">
                  <span>{tx.diagSection.label}</span>
                  <small>{tx.diagSection.help}</small>
                </span>
                <button type="button" className="btn-ghost set__small" data-nav onClick={() => setShowDiag(true)}>{tx.diagSection.show}</button>
              </div>
            )}
          </section>
          </div>
        </div>
      )}
    </section>
  );
}
