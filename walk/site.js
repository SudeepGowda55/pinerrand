import { page } from "./js/page.js";

const $ = (selector) => document.querySelector(selector);

$("#form").addEventListener("submit", (event) => {
  event.preventDefault();
  page.plan($("#stops").value.trim().split(/\n+/).join(";"));
});

async function startAssistant() {
  const status = $("#assistant-status");
  try {
    const base = new URL("./", import.meta.url).href;
    const { boot } = await import("./runtime/index.js");
    const { engine } = await boot("#agent-app", { originUrl: base, sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href });
    const needsKey = !engine.byokKey || engine.byokKey === "demo";
    status.textContent = needsKey ? "Add your AI provider key in AI model settings to chat. The form above needs none." : "";
  } catch (error) {
    status.textContent = "The assistant could not load. The form above still works.";
    console.error("Assistant startup failed", error);
  }
}

await Promise.all([page.plan($("#stops").value.trim().split(/\n+/).join(";")), startAssistant()]);
$("#why").append(" These first stops are an example in Leeds.");
