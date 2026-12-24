import type { CSSProperties } from "react";
import { LudexMark } from "../src/components/Icons";
import { LauncherIcon } from "../src/components/LauncherIcon";
import { PLATFORM_LABEL } from "../src/lib/api";
import { PIECES, WINDOWS, type Frame, type Place } from "./layout";

const vars = (wide: Frame | Place, tall: Frame | Place, order: number) =>
  Object.fromEntries([
    ["--order", order],
    ...Object.entries(wide).map(([key, value]) => [`--w-${key}`, value]),
    ...Object.entries(tall).map(([key, value]) => [`--t-${key}`, value]),
  ]) as CSSProperties;

export function Gather({ up, label, legend, apart, together }: { up: string; label: string; legend: string; apart: string; together: string }) {
  return (
    <div className="gather" data-gather>
      <fieldset className="tabs">
        <legend className="sr-only">{legend}</legend>
        <label><input className="sr-only" type="radio" name="gather" value="apart" /><span>{apart}</span></label>
        <label><input className="sr-only" type="radio" name="gather" value="together" defaultChecked /><span>{together}</span></label>
      </fieldset>
      <div className="gather__stage" role="img" aria-label={label}>
        <div className="gather__home"><LudexMark size={28} /><b>Ludex</b></div>
        {WINDOWS.map(({ platform, wide, tall }, i) => (
          <div key={platform} className="gather__window" style={vars(wide, tall, i)}>
            <LauncherIcon platform={platform} size={16} />
            <b>{PLATFORM_LABEL[platform]}</b>
          </div>
        ))}
        {PIECES.map(({ game, wide, tall }, i) => (
          <div key={game.id} className="gather__piece" style={vars(wide, tall, i)}>
            <img src={`${up}img/covers/${game.id}.webp`} alt="" width={300} height={450} loading="lazy" decoding="async" />
            <span><LauncherIcon platform={game.platform} size={16} /></span>
          </div>
        ))}
      </div>
    </div>
  );
}
