// Runs the published note_reader agent on one note, through the same runtime the chat uses.
import { DeadlineClock, runAgent } from "../runtime/runner.js";
import { forModel } from "./look.js";

/**
 * Hand note_reader a note with its evidence already fetched, so one model call can file the verdict.
 * isFiled() says when the verdict is in; the loop then ends without paying for a closing sentence.
 */
export async function runReader(engine, evidence, isFiled) {
  const composition = { remoteCalls: 0, peerCalls: new Map(), maxRemoteCalls: 0, maxCallsPerPeer: 0, agentCalls: 0, maxAgentCalls: 1, deadline: Date.now() + 60_000 };
  composition.clock = new DeadlineClock(composition);
  const span = engine.trace.start("run", { input: `Read note ${evidence.note.id}` });
  try {
    const ctx = engine._makeCtx({ ...engine.top, slyData: {}, chain: [], composition, isTop: true, history: [] });
    const model = ctx.llm;
    ctx.llm = Object.create(model, { chat: { value: (call) => (isFiled() ? { content: "Filed.", toolCalls: [] } : model.chat(call)) } });
    ctx.maxSteps = 3;
    const answer = await runAgent(ctx, "note_reader", JSON.stringify(forModel(evidence)), span, []);
    engine.trace.end(span, { answerPreview: answer.text.slice(0, 200) });
    return answer.text;
  } catch (error) {
    engine.trace.fail(span, error);
    throw error;
  } finally {
    composition.clock.end();
  }
}
