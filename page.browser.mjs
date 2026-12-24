// The whole page in a real browser, with invented people.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { createApp } from "./app.mjs";
import { demoGithub } from "./demo.mjs";
import { githubClient } from "./github.mjs";
import { serve } from "./server.mjs";
import { memoryStore } from "./store.mjs";

const shots = process.argv[2];
const demo = demoGithub();
const answer = createApp({
  store: memoryStore(),
  github: githubClient("demo", demo.request),
});
let queue = 0;
const server = serve(async (request) =>
  queue-- > 0
    ? Response.json({ reason: "queue", wait: 3 }, { status: 202 })
    : answer(request),
);
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch();
try {
  for (const [size, width, height] of [
    ["desktop", 1200, 900],
    ["phone", 360, 740],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const p = await context.newPage();
    const problems = [];
    p.on("pageerror", (error) => problems.push(error.message));
    p.on("console", (m) => {
      if (/Content Security|Refused/.test(m.text())) problems.push(m.text());
    });
    const shot = (name) =>
      shots &&
      p.screenshot({ path: `${shots}/${size}-${name}.png`, fullPage: true });
    const says = (text) => p.locator("#status", { hasText: text }).waitFor();
    await p.goto(origin);
    await shot("start");
    const search = async (name) => {
      await p.fill("#name", name);
      await p.click("text=Find the egg");
    };
    await search("a--b");
    await says("not a GitHub username");
    await search("nobody");
    await says("No person on GitHub");
    queue = 1;
    await search("@ada-" + size);
    await says("Many eggs are arriving");
    await says("is warm");
    await shot("egg");
    assert.equal(await p.locator("#actions").isVisible(), false);
    // The whole hatching works from the keyboard.
    for (let i = 0; i < 4; i++) await p.keyboard.press("Enter");
    await says("Hello, @ada-" + size);
    await p.locator("#actions").waitFor();
    await p.waitForFunction(() => {
      const card = document.querySelector("#card");
      return card.complete && card.naturalWidth > 0;
    });
    await p.waitForTimeout(1700);
    await shot("hatched");
    await p.click("text=Copy README card");
    const id = demo.id("ada-" + size);
    const copied = await p.evaluate(() => navigator.clipboard.readText());
    assert.equal(
      copied,
      `[![The pinmon of ada-${size}](${origin}/card/${id}.svg)](${origin}/)`,
    );
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.click("text=Download egg"),
    ]);
    assert.equal(download.suggestedFilename(), `pingit-egg-ada-${size}.json`);
    const egg = JSON.parse(readFileSync(await download.path(), "utf8"));
    assert.deepEqual(Object.keys(egg), ["version", "id", "created"]);
    assert.equal(egg.id, id);
    // Hide the card with a code in the bio.
    await p.click("summary");
    await p.fill("#mine", "ada-" + size);
    await p.click("text=Get my code");
    await p.waitForFunction(() => document.querySelector("#code").textContent);
    await p.click("text=I added it");
    await p.locator("#answer", { hasText: "does not have the code" }).waitFor();
    await shot("privacy");
    demo.bios.set("ada-" + size, await p.locator("#code").textContent());
    await p.click("text=I added it");
    await p.locator("#answer", { hasText: "is hidden" }).waitFor();
    await search("ada-" + size);
    await says("chose to hide");
    const wide = await p.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    );
    assert.equal(wide, false);
    assert.deepEqual(problems, []);
    await context.close();
  }
  console.log("Incubator browser checks passed");
} finally {
  await browser.close();
  server.close();
}
