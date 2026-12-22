// What other sites' agents may run here: one read, from public routing and weather data.
import { planWalk } from "../js/plan.js";

export function registerActions(actions) {
  actions.register({ ...planWalk, availability: "bridge", callerOrigins: ["*"] });
}
