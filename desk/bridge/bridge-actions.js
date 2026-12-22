// What other sites' agents may run here: read a note, and have a verdict on it checked. Neither touches the page.
import { api, lookAtNote } from "../js/look.js";
import { fileVerdict } from "../js/tools.js";
import { proveVerdict } from "../js/verdict.js";

export function registerActions(actions) {
  const shared = { effect: "read", availability: "bridge", callerOrigins: ["*"] };
  actions.register({ ...lookAtNote, ...shared });
  actions.register({
    ...fileVerdict,
    ...shared,
    description: "Have your verdict on one note checked against the evidence and the object's history. Returns the checked verdict, or refuses with a reason. Changes nothing.",
    async execute(proposal) {
      try {
        return await proveVerdict(proposal, await api("evidence", { note: proposal.note }));
      } catch (error) {
        return { ok: false, reason: error.message };
      }
    },
  });
}
