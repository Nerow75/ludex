import type { CSSProperties, ReactNode } from "react";
import { DownloadIcon, ListIcon, LudexMark, PlayIcon, TvIcon } from "../src/components/Icons";
import { LauncherIcon } from "../src/components/LauncherIcon";
import { PLATFORM_LABEL, THEME_LABEL } from "../src/lib/api";
import { LAUNCHERS, THEMES } from "./app";
import { COUCH, END_SHELF, SHELF } from "./games";
import { Gather } from "./Gather";
import { LINKS, NEXT_VERSION } from "./links";
import { Pet } from "./Pet";
import { Shelf } from "./Shelf";
import { fill, TEXTS, type Item, type SiteLang } from "./texts";

function Items({ items, className = "" }: { items: readonly Item[]; className?: string }) {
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
  const say = (text: string) => fill(text, lang);
  const download = (label: string, className = "btn btn--main") => (
    <a className={className} href={LINKS.download} data-download>
      <DownloadIcon />
      {label}
    </a>
  );
  const attempt = (label: ReactNode, query = "") => <a className="btn is-roomy" href={`essai/${query}`} data-try>{label}</a>;
  const anchors = [["comment", x.nav.how], ["apercu", x.nav.tour], ["canape", x.nav.couch], ["themes", x.nav.themes], ["questions", x.nav.faq]];
  const pending = NEXT_VERSION && <p className="pending">{say(x.pending)}</p>;

  return (
    <>
      <a className="skip" href="#contenu">{x.skip}</a>
      <header className="top">
        <div className="wrap">
          <a className="brand" href={lang === "fr" ? "./" : "../en/"}>
            <LudexMark size={28} />
            Ludex
          </a>
          <nav aria-label={x.nav.label}>
            {anchors.map(([id, name]) => <a key={id} href={`#${id}`}>{name}</a>)}
          </nav>
          <a className="top__lang" href={lang === "fr" ? "./en/" : "../"} hrefLang={other} lang={other}>{x.otherLang}</a>
          {download(x.downloadShort, "btn btn--main btn--small")}
          <details className="menu" data-menu>
            <summary aria-label={x.nav.menu}><ListIcon /></summary>
            <nav aria-label={x.nav.label}>
              {anchors.map(([id, name]) => <a key={id} href={`#${id}`}>{name}</a>)}
              <a href={lang === "fr" ? "./en/" : "../"} hrefLang={other} lang={other}>{x.otherLang}</a>
            </nav>
          </details>
        </div>
      </header>

      <main id="contenu">
        <section className="hero">
          <div className="wrap hero__text">
            <h1>{x.hero.title}</h1>
            <div>
              <p className="lead">{x.hero.text}</p>
              <div className="acts">
                {download(x.download)}
                {attempt(x.demo.open)}
                <a className="btn is-narrow" href="#comment">{x.source}</a>
                <button className="btn" type="button" data-share hidden>{x.sendLink}</button>
              </div>
              <p className="note">{say(x.hero.note)}</p>
              {pending}
            </div>
          </div>
          <Shelf left={SHELF.left} right={SHELF.right} up={up} cat={<Pet />} label={x.hero.shelf}>
            {LAUNCHERS.map((p) => <LauncherIcon key={p} platform={p} size={20} />)}
          </Shelf>
        </section>

        <section className="wrap how" id="comment">
          <div className="intro">
            <h2>{x.how.title}</h2>
            <p>{x.how.text}</p>
          </div>
          <Gather up={up} label={x.how.figure} legend={x.how.legend} apart={x.how.apart} together={x.how.together} />
          <ol className="items items--three how__steps">
            {x.how.steps.map((step) => (
              <li key={step.title}><h3>{step.title}</h3><p>{step.text}</p></li>
            ))}
          </ol>
        </section>

        <section className="wrap tour" id="apercu">
          <div className="intro">
            <h2>{x.tour.title}</h2>
            <p>{x.tour.text}</p>
          </div>
          <fieldset className="tabs">
            <legend className="sr-only">{x.tour.legend}</legend>
            {x.tour.screens.map((screen, i) => (
              <label key={screen.id}>
                <input className="sr-only" type="radio" name="screen" value={screen.id} defaultChecked={i === 0} />
                <span>{screen.name}</span>
              </label>
            ))}
          </fieldset>
          <div className="tour__views">
            {x.tour.screens.map((screen) => (
              <article key={screen.id} data-screen={screen.id}>
                <div className="shot">
                  <img src={`${up}img/app/${lang}/${screen.id}.webp`} srcSet={`${up}img/app/${lang}/${screen.id}-petit.webp 1200w, ${up}img/app/${lang}/${screen.id}.webp 2400w`} sizes="(max-width: 620px) 400px, min(1240px, 92vw)" alt={screen.alt} width={2400} height={1500} loading="lazy" decoding="async" />
                </div>
                <Items items={screen.items} className="items--three" />
              </article>
            ))}
          </div>
          <div className="tour__try is-roomy">
            <p>{x.demo.tour}</p>
            {attempt(x.demo.open)}
          </div>
        </section>

        <section className="wrap launchers">
          <div className="intro">
            <h2>{say(x.launchers.title)}</h2>
            <p>{say(x.launchers.text)}</p>
          </div>
          <ul className="names">
            {LAUNCHERS.map((p) => (
              <li key={p}><LauncherIcon platform={p} size={24} />{PLATFORM_LABEL[p]}</li>
            ))}
          </ul>
          <Items items={x.launchers.items} className="items--three" />
        </section>

        <section className="couch" id="canape">
          <div className="wrap intro">
            <h2>{x.couch.title}</h2>
            <p>{x.couch.text}</p>
          </div>
          <div className="tv" data-couch data-started={x.couch.started} data-starting={x.couch.starting} data-running={x.couch.running} data-pad={x.couch.pad} style={{ "--box": COUCH[0].color } as CSSProperties}>
            <div className="tv__cat" aria-hidden="true"><Pet /></div>
            <div className="tv__screen">
              <img className="tv__back" src={`${up}img/heroes/${COUCH[0].id}.webp`} alt="" width={1600} height={517} loading="lazy" decoding="async" />
              <div className="tv__info">
                <img className="tv__logo" src={`${up}img/logos/${COUCH[0].id}.webp`} alt={COUCH[0].title} width={420} height={176} loading="lazy" decoding="async" />
                <span className="tv__play"><PlayIcon />{x.couch.play}</span>
              </div>
              <h3>{x.couch.row}</h3>
              <ul className="tv__row">
                {COUCH.map((game, i) => (
                  <li key={game.id}>
                    <button type="button" data-game={game.id} data-color={game.color} aria-label={game.title} aria-pressed={i === 0} tabIndex={i ? -1 : 0}>
                      <img src={`${up}img/covers/${game.id}.webp`} alt="" width={300} height={450} loading="lazy" decoding="async" />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="tv__launch" aria-hidden="true" data-launch />
            </div>
            <div className="tv__stand" aria-hidden="true" />
          </div>
          <p className="wrap couch__hint" role="status" data-hint>{x.couch.hint}</p>
          <p className="couch__try">{attempt(<><TvIcon />{x.demo.openCouch}</>, "?couch")}</p>
        </section>

        <section className="wrap watch">
          <div>
            <h2>{x.watch.title}</h2>
            <p className="lead">{x.watch.lead}</p>
            <p>{x.watch.text}</p>
          </div>
          <figure>
            <div className="watch__cat"><Pet /></div>
            <ul>
              {x.watch.messages.map((message) => (
                <li key={message.title}>
                  <span className="watch__from"><LudexMark size={18} />Ludex</span>
                  <strong>{message.title}</strong>
                  <p>{message.text}</p>
                </li>
              ))}
            </ul>
            <figcaption>{x.watch.note}</figcaption>
          </figure>
        </section>

        <section className="wrap share">
          <div className="intro">
            <h2>{x.share.title}</h2>
            <p>{x.share.text}</p>
          </div>
          <ul className="share__row" tabIndex={0} aria-label={x.share.title}>
            {x.share.cards.map((card) => (
              <li key={card.id}><img src={`${up}img/share/${lang}/${card.id}.webp`} alt={card.alt} width={720} height={1080} loading="lazy" decoding="async" /></li>
            ))}
          </ul>
        </section>

        <section className="band themes" id="themes">
          <div className="wrap">
            <div className="themes__text">
              <h2>{x.themes.title}</h2>
              <p>{say(x.themes.text)}</p>
              <fieldset>
                <legend className="sr-only">{x.themes.legend}</legend>
                {THEMES.map((theme) => (
                  <label key={theme}>
                    <input className="sr-only" type="radio" name="theme" value={theme} defaultChecked={theme === "dark"} />
                    <span className="swatch" data-theme={theme}><i /><i /><i />{THEME_LABEL[theme]}</span>
                  </label>
                ))}
              </fieldset>
            </div>
            <div className="shot themes__view">
              <img src={`${up}img/themes/${lang}/dark.webp`} alt={x.themes.alt} width={1400} height={875} loading="lazy" decoding="async" data-theme-view />
            </div>
          </div>
        </section>

        <section className="wrap privacy" id="confidentialite">
          <div className="intro">
            <h2>{x.privacy.title}</h2>
            <p>{x.privacy.text}</p>
          </div>
          <div className="flow">
            <div className="flow__home">
              <h3>{x.privacy.home}</h3>
              <ul>{x.privacy.homeItems.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
            <div className="flow__away">
              <h3>{x.privacy.away}</h3>
              <ul>{x.privacy.awayItems.map((item) => <li key={item.title}><strong>{item.title}</strong> {item.text}</li>)}</ul>
              <p>{x.privacy.note} <a href={LINKS.privacy[lang]}>{x.privacy.link}</a></p>
            </div>
          </div>
        </section>

        <section className="wrap install" id="installer">
          <div className="install__text">
            <h2>{x.install.title}</h2>
            <p>{x.install.text}</p>
            <ol>
              {x.install.steps.map((step) => (
                <li key={step.title}><h3>{step.title}</h3><p>{say(step.text)}</p></li>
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

        <section className="wrap faq" id="questions">
          <h2>{x.faq.title}</h2>
          <div>
            {x.faq.items.map((item, i) => (
              <details key={item.title} open={i === 0}>
                <summary><h3>{item.title}</h3></summary>
                <p>{item.text}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="end">
          <div className="wrap">
            <h2>{x.end.title}</h2>
            <div className="acts">
              {download(x.download)}
              <a className="btn" href={LINKS.notes}>{say(x.end.notes)}</a>
            </div>
            <p className="note">{say(x.hero.note)}</p>
            {pending}
          </div>
          <Shelf left={END_SHELF.slice(0, 3)} right={END_SHELF.slice(3)} up={up} cat={<Pet asleep />} />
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
