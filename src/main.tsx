import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/figtree/wght-italic.css";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource-variable/newsreader/opsz-italic.css";
import "./index.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { TipProvider } from "./components/ui";
import { ready } from "./lib/backend";
import { applyLook } from "./lib/look";
import { WorkshopWindow } from "./WorkshopWindow";

// Without this, a file dropped outside the text makes WebKit navigate away to it.
for (const type of ["dragover", "drop"] as const) {
  window.addEventListener(type, (e) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); });
}

applyLook();

const workshop = new URLSearchParams(location.search).get("workshop");
void ready.then(() => {
  createRoot(document.getElementById("root")!).render(<TipProvider>{workshop ? <WorkshopWindow id={workshop} /> : <App />}</TipProvider>);
});
