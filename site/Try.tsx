import { DownloadIcon, LudexMark } from "../src/components/Icons";
import { LINKS } from "./links";
import { Pet } from "./Pet";
import { fill, TEXTS, type SiteLang } from "./texts";

export function Try({ lang }: { lang: SiteLang }) {
  const x = TEXTS[lang];
  const up = lang === "fr" ? "../" : "../../";

  return (
    <div className="trial">
      <header className="trial__bar">
        <a className="brand" href="../" aria-label={x.demo.back} title={x.demo.back}>
          <LudexMark size={28} />
        </a>
        <h1>{fill(x.demo.name, lang)}</h1>
        <div className="trial__guide">
          <Pet />
          <ol aria-hidden="true">
            {x.demo.missions.map((mission) => <li key={mission.id} data-step={mission.id} />)}
          </ol>
          <p role="status" data-guide data-done={x.demo.done} data-started={x.demo.started}>{x.demo.loading}</p>
          {x.demo.missions.map((mission) => <span key={mission.id} hidden data-mission={mission.id}>{mission.text}</span>)}
        </div>
        <button className="btn btn--small" type="button" data-full hidden>{x.demo.full}</button>
        <a className="btn btn--main btn--small" href={LINKS.download} data-installer>
          <DownloadIcon />
          {x.downloadShort}
        </a>
      </header>
      <main className="trial__main">
        <iframe className="trial__app" title={x.demo.frame} data-app={`${up}essai/appli/?lang=${lang}`} allow="fullscreen; gamepad" />
        <div className="trial__small">
          <Pet asleep />
          <h2>{x.demo.small.title}</h2>
          <p>{x.demo.small.text}</p>
          <div className="acts">
            <button className="btn btn--main" type="button" data-share hidden>{x.sendLink}</button>
            <a className="btn" href="../">{x.demo.back}</a>
          </div>
        </div>
      </main>
      <footer className="trial__note">{x.demo.note}</footer>
    </div>
  );
}
