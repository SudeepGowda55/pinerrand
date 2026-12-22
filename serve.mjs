// Serves both built sites locally, with their api/ functions, the way Vercel does.
//   node build.mjs local && node --env-file=<file with GROQ_API_KEY> serve.mjs
import http from "node:http";
import { access, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Readable } from "node:stream";

const { local } = JSON.parse(await readFile("sites.json", "utf8"));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8" };

async function firstFile(...files) {
  for (const file of files) {
    try { if ((await stat(file)).isFile()) return file; } catch {}
  }
  return null;
}

async function toRequest(req, base) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const hasBody = !["GET", "HEAD"].includes(req.method);
  return new Request(new URL(req.url, base), { method: req.method, headers: req.headers, body: hasBody ? Buffer.concat(chunks) : undefined });
}

async function send(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) Readable.fromWeb(response.body).pipe(res);
  else res.end();
}

async function serve(site, base) {
  const root = path.resolve("out/local", site);
  await access(root);
  const rules = JSON.parse(await readFile(path.join(root, "vercel.json"), "utf8")).headers || [];
  http.createServer(async (req, res) => {
    const started = Date.now();
    const url = new URL(req.url, base);
    const clean = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
    try {
      if (clean.startsWith("/api/")) {
        const file = clean.includes("/_") ? null : await firstFile(path.join(root, `${clean}.js`));
        const handler = file && (await import(pathToFileURL(file)))[req.method];
        await send(res, handler ? await handler(await toRequest(req, base)) : new Response("Not found", { status: 404 }));
      } else {
        const file = await firstFile(path.join(root, clean), path.join(root, clean, "index.html"), path.join(root, `${clean}.html`));
        const headers = { "Content-Type": TYPES[path.extname(file || "")] || "application/octet-stream", "Cache-Control": "no-cache" };
        for (const rule of rules) if (new RegExp(`^${rule.source}$`).test(url.pathname)) for (const h of rule.headers) headers[h.key] = h.value;
        if (file) { res.writeHead(200, headers); res.end(req.method === "HEAD" ? undefined : await readFile(file)); }
        else { res.writeHead(404, headers); res.end("Not found"); }
      }
    } catch (error) {
      console.error(site, clean, error);
      if (!res.headersSent) res.writeHead(500);
      res.end("Server error");
    }
    if (clean.startsWith("/api/")) console.log(`${site} ${req.method} ${url.pathname}${url.search.slice(0, 90)} ${res.statusCode} ${Date.now() - started}ms`);
  }).listen(Number(new URL(base).port), "127.0.0.1", () => console.log(`${site}: ${base}/`));
}

await serve("desk", local.desk);
await serve("walk", local.walk);
