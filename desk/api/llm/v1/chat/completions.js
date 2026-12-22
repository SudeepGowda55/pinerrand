// The model this site pays for. It runs only the agents these two sites publish, on a fixed model,
// and never reads the browser's Authorization header.
import { AGENTS } from "../../../_lib/agents.js";
import { overLimit } from "../../../_lib/limit.js";

const MAX_BODY = 48_000;
const GROQ = { name: "groq", url: "https://api.groq.com/openai/v1/chat/completions", key: "GROQ_API_KEY", model: "openai/gpt-oss-120b", extra: { reasoning_effort: "low", max_completion_tokens: 1100 } };
const KIMI = { name: "bedrock", url: "https://bedrock-runtime.ap-southeast-2.amazonaws.com/openai/v1/chat/completions", key: "AWS_BEARER_TOKEN_BEDROCK", model: "global.moonshotai.kimi-k3.1", extra: { max_tokens: 2200 } };
const LAST_TRIES = [{ ...KIMI, wait: 2500 }, { ...KIMI, wait: 6000 }];
// Kimi judges the notes: on the reads Groq served, it answered without filing a verdict. Groq goes first in the chat because it is faster.
const ORDER = { note_reader: [KIMI, ...LAST_TRIES, GROQ] };

const say = (status, text) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

export async function POST(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) return say(413, "This conversation is too long for the free model. Press New chat and ask again.");
  let body;
  try { body = JSON.parse(text); } catch { return say(400, "The request is not JSON."); }
  const messages = Array.isArray(body.messages) ? body.messages : [];
  // The whole instructions must match, and nothing later may pose as instructions.
  const agent = AGENTS.find((a) => messages[0]?.role === "system" && a.instructions === messages[0].content);
  if (!agent || messages.slice(1).some((m) => !["user", "assistant", "tool"].includes(m?.role))) return say(403, "This model only runs Pin Errand's published agents.");
  const refusal = await overLimit(request);
  if (refusal) return say(429, refusal);

  // The note reader's first move is always a tool, so it cannot end in talk without a verdict.
  const tool_choice = agent.name === "note_reader" && messages.at(-1).role === "user" ? "required" : "auto";
  for (const provider of ORDER[agent.name] || [GROQ, KIMI, ...LAST_TRIES]) {
    if (provider.wait) await new Promise((done) => setTimeout(done, provider.wait));
    const key = process.env[provider.key];
    if (!key) continue;
    let upstream;
    try {
      upstream = await fetch(provider.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model: provider.model, messages, stream: true, tools: agent.tools, tool_choice, ...provider.extra }),
        signal: AbortSignal.timeout(40_000),
      });
    } catch (error) {
      console.error(`${provider.name}: ${error.name}`);
      continue;
    }
    if (upstream.ok) {
      console.log(`model: ${provider.name}, ${agent.name}, ${text.length} chars in`);
      return new Response(upstream.body, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Model": provider.model } });
    }
    console.error(`${provider.name}: ${upstream.status} ${(await upstream.text()).slice(0, 200)}`);
  }
  return say(503, "The model is busy. Wait a minute and try again, or add your own key in AI model settings.");
}
