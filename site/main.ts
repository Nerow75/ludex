import "@fontsource-variable/sn-pro";
import { offerShare } from "./share";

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

function fonts() {
  const seen = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    seen.disconnect();
    void import("./fonts");
  }, { rootMargin: "900px" });
  seen.observe(one("#themes"));
}

function themes() {
  const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const view = one<HTMLImageElement>("[data-theme-view]");
  const show = (theme: string) => {
    root.dataset.theme = theme;
    for (const link of many<HTMLAnchorElement>("[data-try]")) {
      const address = new URL(link.href);
      address.searchParams.set("theme", theme);
      link.href = address.href;
    }
    color?.setAttribute("content", getComputedStyle(root).getPropertyValue("--lx-bg").trim());
    void swap(view, VIEWS[`./img/themes/${root.lang}/${theme}.webp`]);
  };
  for (const input of many<HTMLInputElement>('input[name="theme"]')) {
    if (input.checked && input.value !== root.dataset.theme) show(input.value);
    input.addEventListener("change", () => show(input.value));
  }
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

function gather() {
  const box = one("[data-gather]");
  const apart = one<HTMLInputElement>("[value=apart]", box);
  const together = one<HTMLInputElement>("[value=together]", box);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || box.getBoundingClientRect().top < innerHeight / 2) return;
  apart.checked = true;
  let touched = false;
  box.addEventListener("change", () => (touched = true));
  const seen = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      window.setTimeout(() => {
        if (!touched) together.checked = true;
      }, 1100);
    },
    { threshold: 0.6 },
  );
  seen.observe(one(".gather__stage", box));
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
  let ending = 0;
  const choose = (index: number, focus: boolean) => {
    window.clearTimeout(ending);
    tv.classList.remove("is-starting");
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
  const launch = one("[data-launch]", tv);
  const start = () => {
    window.clearTimeout(ending);
    tv.classList.add("is-starting");
    launch.textContent = tv.dataset.starting!;
    ending = window.setTimeout(() => {
      launch.textContent = tv.dataset.running!;
      ending = window.setTimeout(() => tv.classList.remove("is-starting"), 1700);
    }, 1600);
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
  offerShare(one<HTMLButtonElement>("[data-share]"));
}

function menu() {
  const box = one<HTMLDetailsElement>("[data-menu]");
  const close = () => (box.open = false);
  for (const link of many("a", box)) link.addEventListener("click", close);
  document.addEventListener("pointerdown", (event) => {
    if (!box.contains(event.target as Node)) close();
  });
  box.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    close();
    one("summary", box).focus();
  });
}

fonts();
themes();
gather();
pets();
couch();
shelves();
links();
menu();
