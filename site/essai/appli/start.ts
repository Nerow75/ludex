import { opened } from "./bridge";

await import("ludex/main");
const waiting = window.setInterval(() => {
  if (!document.querySelector(".side")) return;
  window.clearInterval(waiting);
  opened();
}, 50);
