// Builds both sites into out/<target>/<site>, each a self-contained folder to deploy.
//   node build.mjs local   uses the local ports in sites.json
//   node build.mjs live    uses the live URLs in sites.json
import { cp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ActionRegistry } from "./vendor/agentify-website/runtime/actions.js";
import { AgentNetwork } from "./vendor/agentify-website/runtime/kernel.js";
import { buildToolTable } from "./vendor/agentify-website/runtime/runner.js";

const target = process.argv[2] || "local";
const config = JSON.parse(await readFile("sites.json", "utf8"));
const urls = config[target];
if (!urls) throw new Error(`Unknown target "${target}". Use local or live.`);
for (const site of ["desk", "walk"]) {
  if (!urls[site] || new URL(urls[site]).origin !== urls[site]) {
    throw new Error(`Set ${target}.${site} in sites.json to an origin such as https://example.org, with no path.`);
  }
}

const NETWORKS = { desk: "pin_errand", walk: "walk_desk" };
const SKILL = "vendor/agentify-website";
const TOKENS = {
  "@@DESK@@": urls.desk,
  "@@WALK@@": urls.walk,
  "@@WALK_HOST@@": new URL(urls.walk).host,
  "@@REPO@@": config.repo,
};

async function fillTokens(folder) {
  for (const entry of await readdir(folder, { withFileTypes: true, recursive: true })) {
    if (entry.parentPath.includes("vendor")) continue;
    if (!entry.isFile() || !/\.(html|js|json|hocon|xml|txt)$/.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    const text = await readFile(file, "utf8");
    if (!text.includes("@@")) continue;
    await writeFile(file, text.replace(/@@[A-Z_]+@@/g, (token) => TOKENS[token] ?? token));
  }
}

/** Each agent's name, whole instructions and tool list, put together by the runtime itself so they match what it sends. */
async function publishedAgents(site, out, network) {
  const load = (file) => import(pathToFileURL(path.resolve(out, file)));
  const isTop = site === "desk";
  const { getTown, fileVerdict, getWalkRequest, showWalk } = isTop ? await load("js/tools.js") : {};
  const tools = isTop ? [getTown, (await load("js/look.js")).lookAtNote, fileVerdict, getWalkRequest, showWalk] : [(await load("js/plan.js")).planWalk];
  const actions = new ActionRegistry();
  for (const tool of tools) actions.register({ base: urls[site], network: NETWORKS[site] }, { ...tool, availability: isTop ? "local-only" : "bridge" }, () => {});
  const manifest = JSON.parse(await readFile(`${out}/agent-manifest.json`, "utf8"));
  const ctx = { network: new AgentNetwork(network, NETWORKS[site]), actions, manifest, isTop, baseOrigin: urls[site], trace: { note() {} } };
  return Promise.all(network.tools.filter((a) => a.instructions).map(async (a) => ({ name: a.name, instructions: a.instructions.trim(), tools: (await buildToolTable(ctx, a, [])).toolSchemas })));
}

const agents = [];
for (const site of ["desk", "walk"]) {
  const out = path.join("out", target, site);
  await rm(out, { recursive: true, force: true });
  await cp(site, out, { recursive: true });
  await fillTokens(out);
  await cp(`${SKILL}/runtime`, `${out}/runtime`, { recursive: true });
  await cp("shared-static", out, { recursive: true });
  await cp("shared", `${out}/api/_lib`, { recursive: true });
  await writeFile(`${out}/package.json`, `${JSON.stringify({ private: true, type: "module", dependencies: site === "desk" ? { "@vercel/functions": "4.0.7" } : {} }, null, 2)}\n`);
  const name = NETWORKS[site];
  execFileSync("node", [`${SKILL}/scripts/build_network.mjs`, `${out}/${name}.hocon`, "--manifest", `${out}/agent-manifest.json`], { stdio: "inherit" });
  const network = JSON.parse(await readFile(`${out}/${name}.network.json`, "utf8"));
  agents.push(...(await publishedAgents(site, out, network)));
}
// The proxy only runs agents these two sites publish. See desk/api/llm/v1/chat/completions.js.
await writeFile(`out/${target}/desk/api/_lib/agents.js`, `export const AGENTS = ${JSON.stringify(agents, null, 2)};\n`);
console.log(`Built out/${target}/desk and out/${target}/walk`);
