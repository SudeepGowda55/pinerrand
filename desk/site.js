// Starts the page, mounts the agent runtime, and connects the page's buttons.
import { page } from "./js/page.js";

const GREETING = "Give me a note's number and I will check it against the map as it is now. Or ask me to plan your walk.";
const $ = (selector) => document.querySelector(selector);

function show(tab) {
  for (const name of ["notes", "ask"]) {
    $(`#${name}`).hidden = name !== tab;
    $(`#tab-${name}`).setAttribute("aria-selected", String(name === tab));
  }
}

/** Ask the desk through its own chat, so the visitor sees every step. */
function ask(words) {
  show("ask");
  const input = $("#ns-input");
  if (!input) return;
  input.value = words;
  $("#ns-send").click();
}

function connectPage() {
  $("#tab-notes").addEventListener("click", () => show("notes"));
  $("#tab-ask").addEventListener("click", () => show("ask"));
  document.addEventListener("pinerrand:show", (event) => show(event.detail));
  $("#go").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = $("#place").value.trim();
    if (name) page.goTo(name);
  });
  $("#read-next").addEventListener("click", () => page.read(page.nextUnread(3)));
  $("#plan").addEventListener("click", () => {
    const ready = page.walkRequest();
    if (ready.ok) ask("Plan my walk with the stops I picked.");
    else page.say(ready.reason);
  });
  const wide = matchMedia("(min-width: 861px)");
  const pad = () => page.map.pad(wide.matches ? { right: 452, top: 40, left: 0, bottom: 0 } : { right: 0, top: 0, left: 0, bottom: 0 });
  wide.addEventListener("change", pad);
  pad();
}

/** Put the stops on the consent card, and remember that the visitor agreed to exactly those. */
function wrapConsent(engine) {
  const runtimeCard = engine.onConsent;
  engine.onConsent = async (info) => {
    const answer = runtimeCard(info);
    const card = [...document.querySelectorAll("#ns-msgs .ns-consent")].at(-1);
    const exact = page.asked?.request === info.requestText;
    const title = card?.querySelector(".ns-consent-title");
    if (card && title) {
      card.setAttribute("role", "group");
      card.setAttribute("aria-label", title.textContent);
      const list = document.createElement("ul");
      list.className = "shared-stops";
      const lines = exact
        ? [`Shares the positions of ${page.asked.stops.length} public notes: ${page.asked.stops.map((n) => n.id).join(", ")}.`, "Not shared: what the notes say, your questions, your name."]
        : ["Check the text: it is not the request this page prepared, so no walk will be drawn from it."];
      list.append(...lines.map((line) => Object.assign(document.createElement("li"), { textContent: line })));
      title.after(list);
      title.tabIndex = -1;
      if (!document.activeElement || document.activeElement === document.body || document.activeElement.closest("#agent-app")) title.focus({ preventScroll: true });
      // The added lines make the card taller, so bring its buttons back into view.
      card.scrollIntoView({ block: "end" });
    }
    const decision = await answer;
    if (exact) page.asked.allowed = decision !== "decline";
    if (document.activeElement === document.body) $("#ns-input")?.focus();
    return decision;
  };
}

async function startAssistant() {
  const status = $("#assistant-status");
  try {
    const base = new URL("./", import.meta.url).href;
    const { boot } = await import("./runtime/index.js");
    const { engine } = await boot("#agent-app", { originUrl: base, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href });
    wrapConsent(engine);
    page.engine = engine;
    const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === "demo");
    status.textContent = needsKey ? "Add your AI provider key in AI model settings below." : "";
    const first = $("#ns-msgs .ns-msg.bot");
    if (first && !needsKey) first.textContent = GREETING;
  } catch (error) {
    status.textContent = "The assistant could not load. You can still open pins and their notes.";
    console.error("Assistant startup failed", error);
  }
}

const started = page.start();
connectPage();
await Promise.all([started, startAssistant()]);
