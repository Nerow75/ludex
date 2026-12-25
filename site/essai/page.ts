import "@fontsource-variable/sn-pro";
import "../fonts";
import { offerShare } from "../share";

type News = { from?: string; ready?: boolean; did?: string; game?: string; theme?: string; leave?: boolean; full?: boolean };

const root = document.documentElement;
const one = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const app = one<HTMLIFrameElement>("[data-app]");
const guide = one("[data-guide]");
const cat = one("[data-pet]:not(.is-asleep)");
const full = one<HTMLButtonElement>("[data-full]");
const missions = [...document.querySelectorAll<HTMLElement>("[data-mission]")];
const done = new Set<string>();
let until = 0;

const asked = new URLSearchParams(location.search);
const dress = (theme: string | null | undefined) => {
  if (theme && /^[a-z]+$/.test(theme)) root.dataset.theme = theme;
};
dress(asked.get("theme"));

const next = () => {
  const mission = missions.find((one) => !done.has(one.dataset.mission!));
  guide.textContent = mission?.textContent ?? guide.dataset.done!;
  root.classList.toggle("is-done", !mission);
};

const jump = () => {
  if (cat.matches(".is-jump") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  cat.classList.add("is-jump");
  cat.addEventListener("animationend", () => cat.classList.remove("is-jump"), { once: true });
};

const finish = (mission: string, game: string | undefined) => {
  if (!done.has(mission)) jump();
  done.add(mission);
  one(`[data-step="${mission}"]`).classList.add("is-done");
  window.clearTimeout(until);
  if (game) guide.textContent = guide.dataset.started!.replace("{game}", game);
  else next();
  if (game) until = window.setTimeout(next, 6500);
};

const toggleFull = () => void (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => undefined);

addEventListener("message", ({ origin, source, data }: MessageEvent<News>) => {
  if (origin !== location.origin || source !== app.contentWindow || data?.from !== "ludex") return;
  if (data.ready) {
    root.classList.add("is-ready");
    app.contentWindow?.focus();
    next();
  }
  if (data.theme) dress(data.theme);
  if (data.did) finish(data.did, data.game);
  if (data.full) toggleFull();
  if (data.leave) location.href = new URL("../", location.href).href;
});

if (document.fullscreenEnabled) {
  full.hidden = false;
  full.addEventListener("click", toggleFull);
}
offerShare(one<HTMLButtonElement>("[data-share]"));

const wide = matchMedia("(min-width: 900px)");
const open = () => {
  if (!wide.matches || app.src) return;
  const address = new URL(app.dataset.app!, location.href);
  for (const key of ["theme", "couch"]) if (asked.has(key)) address.searchParams.set(key, asked.get(key)!);
  app.src = address.href;
};
wide.addEventListener("change", open);
open();
