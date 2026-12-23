import { DownloadIcon, LudexMark } from "../src/components/Icons";
import { LauncherIcon } from "../src/components/LauncherIcon";
import { ThemeMini } from "../src/components/ThemeGallery";
import { PLATFORM_LABEL, THEME_LABEL, type Platform } from "../src/lib/api";
import { THEME_FAMILIES } from "../src/lib/themes";
import { LINKS, NEXT_VERSION_PENDING } from "./links";
import { TEXTS, type Item, type SiteLang } from "./texts";

const LAUNCHERS = (Object.keys(PLATFORM_LABEL) as Platform[]).filter((p) => p !== "emulation" && p !== "other");
const THEMES = THEME_FAMILIES.flatMap((family) => family.themes).filter((theme) => theme !== "system");

function Items({ items, className }: { items: readonly Item[]; className: string }) {
  return (
    <ul className={`items ${className}`}>
      {items.map((item) => (
        <li key={item.title}>
          <h3>{item.title}</h3>
          <p>{item.text}</p>
        </li>
      ))}
    </ul>
  );
}

export function Page({ lang }: { lang: SiteLang }) {
  const x = TEXTS[lang];
  const up = lang === "fr" ? "" : "../";
  const other = lang === "fr" ? "en" : "fr";
  const covers = [1, 2, 3].map((n) => `${up}img/jaquette-${n}.webp`);
  const capture = (name: string, alt: string, size: [number, number] = [1600, 1000], first = false) => (
    <img src={`${up}../docs/captures/${lang}/${name}.png`} alt={alt} width={size[0]} height={size[1]} loading={first ? undefined : "lazy"} decoding="async" />
  );
  const download = (
    <a className="btn btn--main" href={LINKS.download}>
      <DownloadIcon />
      {NEXT_VERSION_PENDING ? x.pending.download : x.download}
    </a>
  );

  return (
    <>
      <a className="skip" href="#contenu">{x.skip}</a>
      <header className="top wrap">
        <a className="brand" href={lang === "fr" ? "./" : "../en/"}>
          <LudexMark size={32} />
          Ludex
        </a>
        <nav aria-label={x.nav.label}>
          <a href="#fonctions">{x.nav.features}</a>
          <a href="#themes">{x.nav.themes}</a>
          <a href="#confidentialite">{x.nav.privacy}</a>
          <a href="#installer">{x.nav.install}</a>
        </nav>
        <a className="top__lang" href={lang === "fr" ? "./en/" : "../"} hrefLang={other} lang={other}>{x.otherLang}</a>
      </header>

      <main id="contenu">
        <section className="hero wrap">
          <div className="hero__text">
            <h1>{x.hero.title}</h1>
            <p className="lead">{x.hero.text}</p>
            <div className="acts">
              {download}
              <a className="btn" href={LINKS.repo}>{x.source}</a>
            </div>
            {NEXT_VERSION_PENDING && <p className="pending">{x.pending.text}</p>}
            <p className="note">{x.hero.note} <a href="#installer">{x.hero.noteLink}</a>.</p>
          </div>
          <div className="hero__cat" aria-hidden="true"><LudexMark size={64} /></div>
          <div className="shot hero__shot">{capture("pour-toi", x.hero.alt, undefined, true)}</div>
        </section>

        <section className="wrap launchers" id="fonctions">
          <div className="intro">
            <h2>{x.launchers.title}</h2>
            <p>{x.launchers.text}</p>
          </div>
          <ul className="names">
            {LAUNCHERS.map((p) => (
              <li key={p}><LauncherIcon platform={p} size={24} />{PLATFORM_LABEL[p]}</li>
            ))}
          </ul>
          <Items items={x.launchers.items} className="items--three" />
        </section>

        <section className="wrap search">
          <div className="search__text">
            <h2>{x.search.title}</h2>
            <p>{x.search.text}</p>
            <ul className="points">{x.search.points.map((point) => <li key={point}>{point}</li>)}</ul>
          </div>
          <div className="search__view">
            <div className="shot">{capture("bibliotheque", x.search.alt)}</div>
            <div className="shot search__quick">{capture("recherche-rapide", x.search.quickAlt, [640, 448])}</div>
          </div>
        </section>

        <section className="wrap sheet">
          <h2>{x.sheet.title}</h2>
          <div className="shot">{capture("fiche", x.sheet.alt)}</div>
          <Items items={x.sheet.items} className="items--three" />
        </section>

        <section className="couch">
          <div className="wrap intro">
            <h2>{x.couch.title}</h2>
            <p>{x.couch.text}</p>
          </div>
          {capture("mode-canape", x.couch.alt)}
        </section>

        <section className="wrap activity">
          <h2>{x.activity.title}</h2>
          <div className="activity__pair">
            <figure>
              <div className="shot">{capture("statistiques", x.activity.statsAlt)}</div>
              <figcaption><h3>{x.activity.stats.title}</h3><p>{x.activity.stats.text}</p></figcaption>
            </figure>
            <figure>
              <div className="shot">{capture("vitrine", x.activity.showcaseAlt)}</div>
              <figcaption><h3>{x.activity.showcase.title}</h3><p>{x.activity.showcase.text}</p></figcaption>
            </figure>
          </div>
        </section>

        <section className="wrap themes" id="themes">
          <div className="intro">
            <h2>{x.themes.title}</h2>
            <p>{x.themes.text}</p>
          </div>
          <fieldset>
            <legend className="sr-only">{x.themes.legend}</legend>
            {THEMES.map((theme) => (
              <label key={theme}>
                <input className="sr-only" type="radio" name="theme" value={theme} defaultChecked={theme === "dark"} />
                <span className="themes__view"><ThemeMini theme={theme} covers={covers} /></span>
                {THEME_LABEL[theme]}
              </label>
            ))}
          </fieldset>
        </section>

        <section className="wrap privacy" id="confidentialite">
          <h2>{x.privacy.title}</h2>
          <Items items={x.privacy.items} className="items--two" />
          <p className="privacy__more">{x.privacy.text} <a href={LINKS.privacy[lang]}>{x.privacy.link}</a>.</p>
        </section>

        <section className="wrap install" id="installer">
          <div className="install__text">
            <h2>{x.install.title}</h2>
            <p>{x.install.text}</p>
            <ol>
              {x.install.steps.map((step) => (
                <li key={step.title}><h3>{step.title}</h3><p>{step.text}</p></li>
              ))}
            </ol>
          </div>
          <figure className="warn">
            <div className="warn__box">
              <p className="warn__title">{x.install.dialog.title}</p>
              <p>{x.install.dialog.text}</p>
              <p className="warn__more"><span>{x.install.dialog.more}</span><em>{x.install.dialog.first}</em></p>
              <p className="warn__acts"><em>{x.install.dialog.then}</em><span className="is-run">{x.install.dialog.run}</span><span>{x.install.dialog.dont}</span></p>
            </div>
            <figcaption>{x.install.figure}</figcaption>
          </figure>
        </section>

        <section className="wrap faq">
          <h2>{x.faq.title}</h2>
          <Items items={x.faq.items} className="items--two" />
        </section>

        <section className="wrap end">
          <div className="end__cat" aria-hidden="true"><LudexMark size={64} asleep /></div>
          <h2>{x.end.title}</h2>
          {download}
          {NEXT_VERSION_PENDING && <p className="pending">{x.pending.end}</p>}
        </section>
      </main>

      <footer className="foot">
        <div className="wrap">
          <nav aria-label={x.footer.label}>
            <a href={LINKS.repo}>GitHub</a>
            <a href={LINKS.releases}>{x.footer.releases}</a>
            <a href={LINKS.issues}>{x.footer.issues}</a>
            <a href={LINKS.privacy[lang]}>{x.footer.privacy}</a>
            <a href={LINKS.licence}>{x.footer.licence}</a>
            <a href={LINKS.support}>{x.footer.support}</a>
            <a href={LINKS.online[lang]}>{x.footer.online}</a>
          </nav>
          <p>{x.footer.captures}</p>
          <p>{x.footer.marks}</p>
          <p>© 2026 NRW</p>
        </div>
      </footer>
    </>
  );
}
