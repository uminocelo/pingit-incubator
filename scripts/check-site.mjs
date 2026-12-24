// Checks a running Incubator, with GitHub's own example account:
// node scripts/check-site.mjs https://your-site.example
import assert from "node:assert/strict";
import { card, eggs, picture } from "../card.mjs";
import { pinmonGenes } from "../pinmon-core/index.mjs";

const site = process.argv[2]?.replace(/\/$/, "");
assert.match(site ?? "", /^https?:\/\//, "Give the address of the site");
const get = (path) =>
  fetch(site + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
  });
const step = async (name, work) => {
  await work();
  console.log("ok  " + name);
};

await step("the page and its files, with safe headers", async () => {
  const page = await get("/");
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Pingit Incubator/);
  assert.match(
    page.headers.get("content-security-policy") ?? "",
    /default-src 'self'/,
  );
  for (const file of ["/app.js", "/style.css", "/egg.svg"])
    assert.equal((await get(file)).status, 200, file);
});
await step("the server's own files are not public", async () => {
  for (const file of ["/app.mjs", "/api/index.mjs", "/package.json", "/.env"])
    assert.equal((await get(file)).status, 404, file);
});
await step("a card for someone who never came is a waiting egg", async () => {
  const response = await get("/card/999999999999.svg");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /image\/svg\+xml/);
  assert.equal(await response.text(), card(null));
});
await step("a wrong username is refused", async () => {
  assert.equal((await get("/api/egg?name=a--b")).status, 400);
});
let person;
await step("a real username gives the right pinmon", async () => {
  const response = await get("/api/egg?name=octocat");
  assert.equal(response.status, 200, await response.clone().text());
  person = await response.json();
  assert.equal(person.id, 583231);
  assert.equal(person.created, Date.parse("2011-01-25T18:44:36Z"));
  const element = person.element.split(" ")[0].toLowerCase();
  person.first = pinmonGenes.elements.includes(element) ? element : null;
  const drawn = { ...person, element: person.first };
  assert.deepEqual(person.eggs, eggs(drawn));
  assert.equal(person.poses.idle, picture(drawn));
});
await step("the README card shows the same pinmon", async () => {
  const response = await get(person.card);
  assert.equal(response.status, 200);
  assert.equal(
    await response.text(),
    card({ ...person, element: person.first }),
  );
});
await step("the store remembers the person", async () => {
  const again = await (await get("/api/egg?name=OctoCat")).json();
  assert.deepEqual(again.poses, person.poses);
});
await step("hiding needs a code that every server copy knows", async () => {
  const ask = async () => {
    const response = await fetch(site + "/api/privacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "octocat", action: "hide" }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).code;
  };
  const code = await ask();
  assert.match(code, /^pingit-hide-[0-9a-f]{8}$/);
  assert.equal(await ask(), code);
});
console.log("The Incubator works at " + site);
