import "@fontsource-variable/sn-pro";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/tektur";
import "@fontsource-variable/pixelify-sans";
import "@fontsource-variable/fredoka";
import "@fontsource-variable/bodoni-moda/opsz.css";

const root = document.documentElement;
const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

document.querySelectorAll<HTMLInputElement>('input[name="theme"]').forEach((input) => {
  input.checked = input.value === root.dataset.theme;
  input.addEventListener("change", () => {
    root.dataset.theme = input.value;
    color?.setAttribute("content", getComputedStyle(root).getPropertyValue("--lx-bg").trim());
  });
});
