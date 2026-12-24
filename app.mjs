// Answers /api/egg, /api/privacy and /card/<GitHub ID>.svg.
import { randomBytes } from "node:crypto";
import { validName } from "./github.mjs";
import { createLimits } from "./limits.mjs";
import { card, eggs, elementText, picture } from "./card.mjs";
import { pinmonGenes } from "./pinmon-core/index.mjs";

const day = 86400000;
const json = (status, body, headers = {}) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
const wait = (status, reason, seconds) =>
  json(status, { reason, wait: seconds }, { "Retry-After": String(seconds) });

// Every picture of one person that the page needs.
const drawings = (person) => ({
  eggs: eggs(person),
  poses: Object.fromEntries(
    ["idle", "blink", "jump"].map((pose) => [pose, picture(person, pose)]),
  ),
});

export function createApp({
  store,
  github,
  now = Date.now,
  draw = drawings,
  pingit = "https://github.com/uminocelo/pingit",
}) {
  const limits = createLimits(store, now);
  const hidden = async (id) => (await store.get("hidden:" + id)) !== null;

  const show = (person) =>
    json(200, {
      id: person.id,
      login: person.login,
      created: person.created,
      element: elementText(person.element),
      ...draw(person),
      card: `/card/${person.id}.svg`,
      pingit,
    });

  // The body never changes, and the first element stays once it is found.
  async function save(name, found) {
    const at = now();
    if (!found) {
      await store.set("name:" + name, { id: null, at }, { seconds: 600 });
      return null;
    }
    const { id, login, created, languages } = found;
    if (await hidden(id)) {
      await store.set("name:" + name, { id, at }, { seconds: day / 1000 });
      return { id, hidden: true };
    }
    const before = await store.get("person:" + id);
    const [element = null] = pinmonGenes.learn(
      languages,
      before?.element ? [before.element] : [],
    );
    const person = {
      id,
      login,
      created: before?.created ?? created,
      element,
    };
    await store.set("person:" + id, person);
    await store.set("name:" + name, { id, at });
    return person;
  }

  // Runs one request to GitHub, if the queue lets this name through.
  // Answers { value } or { response } with what the visitor should do.
  async function ask(name, work) {
    const seconds = await limits.place(name);
    if (seconds === null) return { response: wait(503, "full", 300) };
    if (seconds) return { response: wait(202, "queue", seconds) };
    // Many visitors with the same name share one request.
    const lock = "asking:" + name;
    if (!(await store.set(lock, 1, { seconds: 35, fresh: true })))
      return { response: wait(202, "queue", 2) };
    try {
      return { value: await work() };
    } catch (error) {
      if (error.until) await limits.pause(error.until);
      console.error("GitHub request failed:", error.message);
      return { response: wait(503, "github", 60) };
    } finally {
      await store.remove(lock);
    }
  }

  async function egg(name, address) {
    if (!validName(name)) return json(400, { reason: "name" });
    const key = name.toLowerCase();
    const known = await store.get("name:" + key);
    if (known?.id && (await hidden(known.id)))
      return json(403, { reason: "hidden" });
    const old = known?.id ? await store.get("person:" + known.id) : null;
    if (known && now() - known.at < (known.id ? day : 600000)) {
      if (!known.id) return json(404, { reason: "nobody" });
      if (old) return show(old);
    }
    // People who already wait in the queue were counted when they joined.
    const blocked =
      !(await limits.waiting(key)) && (await limits.visit("names", address));
    if (blocked) return old ? show(old) : wait(429, "visitor", blocked);
    const { value, response } = await ask(key, async () =>
      save(key, await github.person(name, limits.spend)),
    );
    // Old data is better than no pinmon.
    if (response) return old ? show(old) : response;
    if (!value) return json(404, { reason: "nobody" });
    return value.hidden ? json(403, { reason: "hidden" }) : show(value);
  }

  // Someone proves that an account is theirs with a short code in its bio.
  async function privacy(request, address) {
    if (!/^application\/json/.test(request.headers.get("content-type") ?? ""))
      return json(415, { reason: "name" });
    const text = await request.text();
    let input = null;
    try {
      input = text.length < 1000 ? JSON.parse(text) : null;
    } catch {}
    const { name, action, done } = input ?? {};
    if (!validName(name) || !["hide", "show"].includes(action))
      return json(400, { reason: "name" });
    const key = name.toLowerCase();
    const slot = `code:${action}:${key}`;
    if (!done) {
      const fresh = `pingit-${action}-${randomBytes(4).toString("hex")}`;
      await store.set(slot, fresh, { seconds: 1800, fresh: true });
      return json(200, { code: await store.get(slot) });
    }
    const code = await store.get(slot);
    if (!code) return json(410, { reason: "code" });
    const place = "bio:" + key;
    const blocked =
      !(await limits.waiting(place)) && (await limits.visit("names", address));
    if (blocked) return wait(429, "visitor", blocked);
    const { value, response } = await ask(place, () => github.bio(name));
    if (response) return response;
    if (!value) return json(404, { reason: "nobody" });
    if (!value.bio.includes(code)) return json(409, { reason: "bio" });
    if (action === "hide") {
      await store.set("hidden:" + value.id, 1);
      await store.remove("person:" + value.id, "name:" + key);
    } else await store.remove("hidden:" + value.id, "name:" + key);
    await store.remove(slot);
    return json(200, { done: action });
  }

  // A card never asks GitHub, so a popular README costs nothing. It only shows
  // people who visited the Incubator.
  async function readme(id) {
    const person = (await hidden(id)) ? null : await store.get("person:" + id);
    return new Response(card(person), {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": person
          ? "public, max-age=3600, s-maxage=3600, stale-if-error=604800"
          : "public, max-age=300, s-maxage=300",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return async function answer(request) {
    const { pathname, searchParams } = new URL(request.url);
    // Vercel writes this header itself and drops what a visitor sends.
    const address = request.headers.get("x-real-ip") ?? "unknown";
    const reading = ["GET", "HEAD"].includes(request.method);
    try {
      const [, id] = pathname.match(/^\/card\/([1-9]\d{0,14})\.svg$/) ?? [];
      if (id && reading) return await readme(id);
      const route =
        pathname === "/api/egg" && request.method === "GET"
          ? () => egg(searchParams.get("name"), address)
          : pathname === "/api/privacy" && request.method === "POST"
            ? () => privacy(request, address)
            : null;
      if (!route) return json(404, { reason: "route" });
      const blocked = await limits.visit("requests", address);
      return blocked ? wait(429, "visitor", blocked) : await route();
    } catch (error) {
      // Without the store nothing is counted, so nothing may reach GitHub.
      console.error("Incubator failed:", error.message);
      return wait(503, "down", 60);
    }
  };
}
