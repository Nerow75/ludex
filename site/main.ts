import "@fontsource-variable/sn-pro";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/tektur";
import "@fontsource-variable/pixelify-sans";
import "@fontsource-variable/fredoka";
import "@fontsource-variable/bodoni-moda/opsz.css";
import { find } from "./find";
import type { SiteGame } from "./games";

const COVERS = import.meta.glob<string>("./img/covers/*.webp", { eager: true, query: "?url", import: "default" });
const HEROES = import.meta.glob<string>("./img/heroes/*.webp", { eager: true, query: "?url", import: "default" });
const LOGOS = import.meta.glob<string>("./img/logos/*.webp", { eager: true, query: "?url", import: "default" });
const VIEWS = import.meta.glob<string>("./img/themes/*/*.webp", { eager: true, query: "?url", import: "default" });

const root = document.documentElement;
const one = <T extends HTMLElement>(selector: string, from: ParentNode = document) => from.querySelector<T>(selector)!;
const many = <T extends HTMLElement>(selector: string, from: ParentNode = document) => [...from.querySelectorAll<T>(selector)];

async function swap(img: HTMLImageElement, src: string) {
  img.dataset.next = src;
  const next = new Image();
  next.src = src;
  await next.decode().catch(() => undefined);
  if (img.dataset.next === src) img.src = src;
}

function themes() {
  const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const view = one<HTMLImageElement>("[data-theme-view]");
  const show = (theme: string) => {
    root.dataset.theme = theme;
    color?.setAttribute("content", getComputedStyle(root).getPropertyValue("--lx-bg").trim());
    void swap(view, VIEWS[`./img/themes/${root.lang}/${theme}.webp`]);
  };
  for (const input of many<HTMLInputElement>('input[name="theme"]')) {
    if (input.checked && input.value !== root.dataset.theme) show(input.value);
    input.addEventListener("change", () => show(input.value));
  }
}

function search() {
  const box = one("[data-search]");
  const field = one<HTMLInputElement>("input", box);
  const list = one("ol", box);
  const status = one("[role=status]", box);
  const line = (game: SiteGame) => {
    const row = document.createElement("li");
    const cover = new Image(300, 450);
    cover.src = COVERS[`./img/covers/${game.id}.webp`];
    cover.alt = "";
    const title = document.createElement("strong");
    title.textContent = game.title;
    const about = document.createElement("span");
    about.textContent = `${game.studio}, ${game.year}`;
    const text = document.createElement("div");
    text.append(title, about);
    row.append(cover, text);
    return row;
  };
  const show = (announce: boolean) => {
    const games = find(field.value, 4);
    list.replaceChildren(...games.map(line));
    if (!games.length && field.value.trim()) {
      const none = document.createElement("li");
      none.className = "is-none";
      none.textContent = box.dataset.none!;
      list.append(none);
    }
    if (announce) status.textContent = games.length ? `${box.dataset.found} ${games.map((game) => game.title).join(", ")}` : box.dataset.none!;
  };
  field.addEventListener("input", () => show(true));
  let typing = 0;
  for (const button of many("[data-try]")) {
    button.addEventListener("click", () => {
      const word = button.dataset.try!;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      clearInterval(typing);
      let n = still ? word.length : 1;
      const type = () => {
        field.value = word.slice(0, n);
        show(n === word.length);
        if (n++ >= word.length) clearInterval(typing);
      };
      typing = window.setInterval(type, 90);
      type();
    });
  }
  show(false);
}

function act(pet: HTMLElement, scene: "is-hello" | "is-jump") {
  if (pet.matches(".is-hello, .is-jump") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  pet.classList.add(scene);
  pet.addEventListener("animationend", () => pet.classList.remove(scene), { once: true });
}

function pets() {
  for (const pet of many("[data-pet]:not(.is-asleep)")) {
    pet.addEventListener("pointerenter", () => act(pet, "is-hello"));
    pet.addEventListener("click", () => act(pet, "is-hello"));
  }
  window.setTimeout(() => act(one("[data-pet]"), "is-hello"), 1400);
}

function couch() {
  const tv = one("[data-couch]");
  const hint = one("[data-hint]");
  const buttons = many<HTMLButtonElement>("[data-game]", tv);
  const back = one<HTMLImageElement>(".tv__back", tv);
  const logo = one<HTMLImageElement>(".tv__logo", tv);
  const row = one(".tv__row", tv);
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let current = 0;
  const choose = (index: number, focus: boolean) => {
    current = Math.max(0, Math.min(buttons.length - 1, index));
    const button = buttons[current];
    buttons.forEach((other, i) => {
      other.setAttribute("aria-pressed", String(i === current));
      other.tabIndex = i === current ? 0 : -1;
    });
    tv.style.setProperty("--box", button.dataset.color!);
    void swap(back, HEROES[`./img/heroes/${button.dataset.game}.webp`]);
    void swap(logo, LOGOS[`./img/logos/${button.dataset.game}.webp`]);
    logo.alt = button.ariaLabel ?? "";
    if (focus) button.focus({ preventScroll: true });
    const item = button.parentElement!;
    row.scrollTo({ left: item.offsetLeft - row.clientWidth / 2 + item.clientWidth / 2, behavior: calm() ? "auto" : "smooth" });
  };
  const start = () => {
    hint.textContent = tv.dataset.started!.replace("{game}", buttons[current].ariaLabel ?? "");
    act(one("[data-pet]", tv.parentElement!), "is-jump");
  };
  buttons.forEach((button, i) =>
    button.addEventListener("click", () => {
      if (i === current) start();
      else choose(i, true);
    }),
  );
  row.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    choose(current + step, true);
  });

  let visible = false;
  let looping = false;
  let held = "";
  const poll = () => {
    const pad = navigator.getGamepads().find((p) => p?.connected);
    looping = visible && Boolean(pad);
    if (!pad || !visible) return;
    const x = pad.axes[0] ?? 0;
    const now = pad.buttons[15]?.pressed || x > 0.6 ? "right" : pad.buttons[14]?.pressed || x < -0.6 ? "left" : pad.buttons[0]?.pressed ? "play" : "";
    if (now !== held) {
      held = now;
      if (now === "right") choose(current + 1, false);
      if (now === "left") choose(current - 1, false);
      if (now === "play") start();
    }
    requestAnimationFrame(poll);
  };
  const wake = () => {
    if (!looping) poll();
  };
  addEventListener("gamepadconnected", () => {
    hint.textContent = tv.dataset.pad!;
    wake();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  }, { threshold: 0.4 }).observe(tv);
}

function shelves() {
  for (const row of many(".shelf__row")) row.scrollLeft = (row.scrollWidth - row.clientWidth) / 2;
}

function links() {
  for (const link of many("[data-download]")) {
    link.addEventListener("click", () => setTimeout(() => one("#installer").scrollIntoView(), 600));
  }
  const share = one<HTMLButtonElement>("[data-share]");
  if ("share" in navigator && matchMedia("(pointer: coarse)").matches && !/Windows/.test(navigator.userAgent)) {
    share.hidden = false;
    share.addEventListener("click", () => void navigator.share({ title: document.title, url: location.href }).catch(() => undefined));
  }
}

themes();
search();
pets();
couch();
shelves();
links();
