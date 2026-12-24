// Runs the Incubator on this computer, at http://localhost:4850. Without
// INCUBATOR_GITHUB_TOKEN it shows invented people and never calls GitHub.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { createApp } from "./app.mjs";
import { demoGithub } from "./demo.mjs";
import { githubClient } from "./github.mjs";
import { memoryStore } from "./store.mjs";

const files = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
  "/egg.svg": ["egg.svg", "image/svg+xml"],
};
const config = JSON.parse(
  readFileSync(new URL("./vercel.json", import.meta.url), "utf8"),
);
export function serve(answer) {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://" + req.headers.host);
      const file = files[url.pathname];
      if (file) {
        for (const { source, headers } of config.headers)
          if (source === url.pathname)
            for (const { key, value } of headers) res.setHeader(key, value);
        res.setHeader("Content-Type", file[1]);
        return res.end(
          await readFile(new URL("./public/" + file[0], import.meta.url)),
        );
      }
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const response = await answer(
        new Request(url, {
          method: req.method,
          headers: { ...req.headers, "x-real-ip": req.socket.remoteAddress },
          ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
        }),
      );
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}
if (import.meta.main) {
  const token = process.env.INCUBATOR_GITHUB_TOKEN;
  const github = token
    ? githubClient(token)
    : githubClient("demo", demoGithub().request);
  serve(createApp({ store: memoryStore(), github })).listen(
    4850,
    "127.0.0.1",
    () =>
      console.log(
        `http://localhost:4850 (${token ? "real GitHub" : "invented people"})`,
      ),
  );
}
