// The page's operations as tools for the agents. Rules live in js/page.js and js/verdict.js.
import { page } from "./js/page.js";
import { forModel, lookAtNote } from "./js/look.js";
import { fileVerdict, getTown, getWalkRequest, showWalk } from "./js/tools.js";

export function registerActions(actions) {
  actions.register({ ...getTown, execute: () => page.summary() });
  actions.register({
    ...lookAtNote,
    async execute({ note }) {
      try {
        return { ok: true, ...forModel(await page.look(note)) };
      } catch (error) {
        return { ok: false, reason: error.message };
      }
    },
  });
  actions.register({ ...fileVerdict, execute: (proposal) => page.fileVerdict(proposal) });
  actions.register({ ...getWalkRequest, execute: () => page.walkRequest() });
  actions.register({ ...showWalk, execute: ({ order }) => page.showWalk(order) });
}
