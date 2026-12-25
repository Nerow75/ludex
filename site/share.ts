export function offerShare(button: HTMLButtonElement) {
  if (!("share" in navigator) || !matchMedia("(pointer: coarse)").matches || /Windows/.test(navigator.userAgent)) return;
  button.hidden = false;
  button.addEventListener("click", () => void navigator.share({ title: document.title, url: location.href }).catch(() => undefined));
}
