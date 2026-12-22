// What other sites' agents may run here: one read of public map data.
import { lookAtNote } from "../js/look.js";

export function registerActions(actions) {
  actions.register({ ...lookAtNote, availability: "bridge", callerOrigins: ["*"] });
}
