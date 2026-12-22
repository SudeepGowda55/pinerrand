// Builds both sites into out/<target>/<site>, each a self-contained folder to deploy.
//   node build.mjs local   uses the local ports in sites.json
//   node build.mjs live    uses the live URLs in sites.json
import { cp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import path from "node:path";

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

const openings = [];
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
  for (const agent of network.tools) if (agent.instructions) openings.push(agent.instructions.trim().slice(0, 90));
}
// The proxy only runs agents these two sites publish. See desk/api/llm/v1/chat/completions.js.
await writeFile(`out/${target}/desk/api/_lib/agents.js`, `export const OPENINGS = ${JSON.stringify(openings, null, 2)};\n`);
console.log(`Built out/${target}/desk and out/${target}/walk`);
