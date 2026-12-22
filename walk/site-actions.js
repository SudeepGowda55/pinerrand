import { page } from "./js/page.js";
import { planWalk } from "./js/plan.js";

export function registerActions(actions) {
  // On this site's own page the loop is also drawn.
  actions.register({ ...planWalk, execute: ({ stops }) => page.plan(stops) });
}
