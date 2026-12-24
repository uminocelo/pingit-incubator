import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./app.mjs";
import { demoGithub } from "./demo.mjs";
import { githubClient } from "./github.mjs";
import { rules } from "./limits.mjs";
import { memoryStore, redisStore } from "./store.mjs";
import { pinmonGenes, pinmonPicture } from "./pinmon-core/index.mjs";

console.error = () => {};
const day = 86400000;
function setup(change = (request) => request, options = {}) {
  const clock = { now: Date.UTC(2026, 11, 24, 12) };
  const now = () => clock.now;
  const demo = demoGithub();
  const calls = [];
  const state = { respond: null };
  const request = change(async (url, options) => {
    assert.equal(url, "https://api.github.com/graphql");
    calls.push(clock.now);
    return state.respond ? state.respond(options) : demo.request(url, options);
  });
  const store = memoryStore(now);
  const answer = createApp({
    store,
    now,
    ...options,
    github: githubClient("secret-token", request, now),
  });
  const get = (path, ip = "1.1.1.1") =>
    answer(new Request("http://test" + path, { headers: { "x-real-ip": ip } }));
  const egg = async (name, ip) => {
    const response = await get("/api/egg?name=" + encodeURIComponent(name), ip);
    return { status: response.status, ...(await response.json()) };
  };
  const post = async (body, ip = "1.1.1.1") => {
    const response = await answer(
      new Request("http://test/api/privacy", {
        method: "POST",
        headers: { "x-real-ip": ip, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    return { status: response.status, ...(await response.json()) };
  };
  return { clock, demo, calls, state, store, get, egg, post };
}
const user = (change, repos = [], page = {}) =>
  Response.json({
    data: {
      user: {
        databaseId: 7,
        login: "Seven",
        createdAt: "2011-01-25T18:44:36Z",
        repositories: {
          pageInfo: { hasNextPage: false, endCursor: null, ...page },
          nodes: repos.map(([pushedAt, sizes]) => ({
            pushedAt,
            languages: {
              edges: Object.entries(sizes).map(([name, size]) => ({
                size,
                node: { name },
              })),
            },
          })),
        },
        ...change,
      },
    },
  });

test("a username gives an egg, a pinmon and a card, with one request", async () => {
  const t = setup();
  const person = await t.egg("Ada");
  assert.equal(person.status, 200);
  assert.equal(person.login, "Ada");
  const genes = pinmonGenes.create({ id: person.id, created: person.created });
  assert.deepEqual(
    person.eggs,
    [0, 1, 2, 3].map((n) => pinmonPicture.egg(genes, n)),
  );
  const card = await t.get(person.card);
  assert.equal(card.status, 200);
  assert.match(card.headers.get("content-type"), /svg/);
  const text = await card.text();
  assert(text.includes("@Ada"));
  // The card holds the same drawing as the page.
  const inner = (svg) => svg.slice(svg.indexOf("<path"));
  assert(text.includes(inner(person.poses.idle)));
  // Capital letters do not make another person.
  assert.equal((await t.egg("aDA")).id, person.id);
  assert.equal(t.calls.length, 1);
});
test("only names that GitHub allows reach GitHub", async () => {
  const t = setup();
  for (const name of ["", "a--b", "-a", "a b", '"><svg>', "a".repeat(40)])
    assert.equal((await t.egg(name)).status, 400, name);
  assert.equal(t.calls.length, 0);
  assert.equal((await t.egg("nobody")).status, 404);
  assert.equal((await t.egg("nobody")).reason, "nobody");
  assert.equal(t.calls.length, 1);
  for (const path of ["/api/x", "/card/0.svg", "/card/1.svg.x", "/card/a.svg"])
    assert.equal((await t.get(path)).status, 404, path);
});
test("the first element is the latest language that teaches one, and stays", async () => {
  const t = setup();
  t.state.respond = () =>
    user({}, [
      ["2026-12-03T00:00:00Z", { HTML: 9000 }],
      ["2026-12-02T00:00:00Z", { Haskell: 10 }],
      ["2026-12-01T00:00:00Z", { Java: 90000 }],
    ]);
  assert.equal((await t.egg("seven")).element, "Water element");
  t.clock.now += day + 1;
  t.state.respond = () => user({}, [["2026-12-25T00:00:00Z", { Java: 1 }]]);
  assert.equal((await t.egg("seven")).element, "Water element");
  assert.equal(t.calls.length, 2);
});
test("more repositories are read only while there is no element", async () => {
  const t = setup();
  const seen = [];
  t.state.respond = ({ body }) => {
    const { after } = JSON.parse(body).variables;
    seen.push(after);
    return after === "b"
      ? user({}, [["2020-01-01T00:00:00Z", { C: 5 }]], { hasNextPage: true })
      : user({}, [["2021-01-01T00:00:00Z", { HTML: 5 }]], {
          hasNextPage: true,
          endCursor: "b",
        });
  };
  assert.equal((await t.egg("seven")).element, "Earth element");
  assert.deepEqual(seen, [null, "b"]);
  const empty = setup();
  empty.state.respond = () => user({}, [[null, {}]]);
  const person = await empty.egg("seven");
  assert.equal(person.element, "No element yet");
});
test("old data stays when GitHub fails, and a card never asks GitHub", async () => {
  const t = setup();
  const before = await t.egg("Ada");
  t.clock.now += 30 * day;
  t.state.respond = () => new Response("no", { status: 502 });
  assert.deepEqual(await t.egg("Ada"), before);
  assert.equal(t.calls.length, 2);
  assert((await (await t.get(before.card)).text()).includes("@Ada"));
  assert.equal(t.calls.length, 2);
  const stranger = await (await t.get("/card/99.svg")).text();
  assert(stranger.includes("An egg is waiting"));
  assert.equal(t.calls.length, 2);
  const { status, reason } = await t.egg("Bob");
  assert.deepEqual([status, reason], [503, "github"]);
});
test("a new username keeps the card and the pinmon", async () => {
  const t = setup();
  t.state.respond = () => user({ login: "Old-Name" });
  const before = await t.egg("old-name");
  t.state.respond = () => user({ login: "New-Name" });
  const after = await t.egg("new-name");
  assert.equal(after.card, before.card);
  assert.deepEqual(after.poses, before.poses);
  assert((await (await t.get(before.card)).text()).includes("@New-Name"));
});
test("when GitHub asks us to wait, nobody asks it until then", async () => {
  const t = setup();
  t.state.respond = () =>
    new Response("", { status: 403, headers: { "retry-after": "120" } });
  assert.equal((await t.egg("a")).status, 503);
  t.state.respond = null;
  const queued = await t.egg("b", "2.2.2.2");
  assert.deepEqual([queued.status, queued.wait], [202, 120]);
  assert.equal(t.calls.length, 1);
  t.clock.now += 121000;
  assert.equal((await t.egg("b", "2.2.2.2")).status, 200);
});
test("one visitor cannot use the whole allowance", async () => {
  const t = setup();
  for (let i = 0; i < rules.names; i++)
    assert.equal((await t.egg("name" + i)).status, 200);
  const last = await t.egg("one-more");
  assert.deepEqual([last.status, last.reason], [429, "visitor"]);
  assert(last.wait > 0 && last.wait <= 600);
  assert.equal(t.calls.length, rules.names);
  // Known names still work, and so do other visitors.
  assert.equal((await t.egg("name1")).status, 200);
  assert.equal((await t.egg("one-more", "2.2.2.2")).status, 200);
  // The address itself is never stored.
  assert(![...t.store.rows.keys()].some((key) => key.includes("1.1.1.1")));
});
test("1,000 people at once all get their pinmon, inside GitHub's limits", async () => {
  // Drawing is the slow part, and it is not what this test measures.
  const t = setup(undefined, { draw: () => ({}) });
  const start = t.clock.now;
  let waiting = Array.from({ length: 1000 }, (_, i) => ({ i, at: start }));
  let longest = 0;
  while (waiting.length) {
    t.clock.now = Math.min(...waiting.map(({ at }) => at));
    const next = [];
    for (const one of waiting) {
      if (one.at > t.clock.now) {
        next.push(one);
        continue;
      }
      const answer = await t.egg("p" + one.i, "10.0.0." + one.i);
      assert([200, 202].includes(answer.status), JSON.stringify(answer));
      if (answer.status === 202)
        next.push({ ...one, at: t.clock.now + answer.wait * 1000 });
      else longest = t.clock.now - start;
    }
    waiting = next;
  }
  assert.equal(t.calls.length, 1000);
  for (const at of t.calls) {
    const near = t.calls.filter((c) => c >= at && c < at + 60000).length;
    assert(near <= rules.minute + 10, `${near} in a minute`);
  }
  assert(longest < 5 * 60000, `${longest} ms`);
});
test("visitors with the same new name share one request", async () => {
  const t = setup();
  const answers = await Promise.all(
    Array.from({ length: 20 }, (_, i) => t.egg("star", "10.0.0." + i)),
  );
  assert.equal(t.calls.length, 1);
  assert.equal(answers.filter(({ status }) => status === 200).length, 1);
  assert(answers.every(({ status }) => [200, 202].includes(status)));
  assert.equal((await t.egg("star", "10.0.0.5")).status, 200);
});
test("only the owner can hide a pinmon, and show it again", async () => {
  const t = setup();
  const { id, card } = await t.egg("Ada");
  const { code } = await t.post({ name: "Ada", action: "hide" });
  assert.match(code, /^pingit-hide-[0-9a-f]{8}$/);
  // Another visitor cannot replace the code.
  assert.equal(
    (await t.post({ name: "ada", action: "hide" }, "2.2.2.2")).code,
    code,
  );
  const done = { name: "Ada", action: "hide", done: true };
  assert.equal((await t.post(done)).reason, "bio");
  assert.equal((await t.egg("Ada")).status, 200);
  t.demo.bios.set("Ada", "Hello! " + code);
  assert.equal((await t.post(done)).done, "hide");
  assert.equal((await t.egg("Ada")).status, 403);
  assert(!(await (await t.get(card)).text()).includes("Ada"));
  assert(!t.store.rows.has("person:" + id));
  // Looking again later does not save anything about the person.
  t.clock.now += 2 * day;
  assert.equal((await t.egg("Ada")).status, 403);
  assert(!t.store.rows.has("person:" + id));
  // The old code does not work twice, nor for the other action.
  assert.equal((await t.post(done)).status, 410);
  const show = await t.post({ name: "Ada", action: "show" });
  assert.equal((await t.post({ ...done, action: "show" })).reason, "bio");
  t.demo.bios.set("Ada", show.code);
  assert.equal((await t.post({ ...done, action: "show" })).done, "show");
  assert.equal((await t.egg("Ada")).status, 200);
});
test("without the store, nothing reaches GitHub", async () => {
  let calls = 0;
  const broken = async () => {
    throw Error("down");
  };
  const answer = createApp({
    store: { get: broken, set: broken, count: broken, remove: broken },
    github: { person: () => calls++, bio: () => calls++ },
  });
  for (const path of ["/api/egg?name=ada", "/card/5.svg"]) {
    const response = await answer(new Request("http://test" + path));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  assert.equal(calls, 0);
});
test("the token stays in the request to GitHub", async () => {
  const t = setup((request) => async (url, options) => {
    assert.equal(options.headers.Authorization, "Bearer secret-token");
    return request(url, options);
  });
  assert(!JSON.stringify(await t.egg("Ada")).includes("secret-token"));
});
test("both stores behave the same", async () => {
  const rows = memoryStore();
  // A small server that speaks the REST protocol, on top of the other store.
  const run = async ([name, key, value, ...rest]) => {
    if (name === "GET") {
      const found = await rows.get(key);
      return found === null ? null : JSON.stringify(found);
    }
    if (name === "DEL") return rows.remove(key, value, ...rest);
    if (name === "INCR") return rows.count(key, 60);
    if (name === "EXPIRE") return 1;
    const fresh = rest.includes("NX");
    return (await rows.set(key, JSON.parse(value), { fresh })) ? "OK" : null;
  };
  const redis = redisStore("https://store.test/", "key", async (url, o) => {
    assert.equal(o.headers.Authorization, "Bearer key");
    const body = JSON.parse(o.body);
    if (url === "https://store.test/multi-exec") {
      const list = [];
      for (const command of body) list.push({ result: await run(command) });
      return Response.json(list);
    }
    assert.equal(url, "https://store.test");
    return Response.json({ result: (await run(body)) ?? null });
  });
  for (const store of [memoryStore(), redis]) {
    assert.equal(await store.get("a"), null);
    assert.equal(await store.set("a", { b: 1 }, { seconds: 5 }), true);
    assert.equal(await store.set("a", 2, { fresh: true }), false);
    assert.deepEqual(await store.get("a"), { b: 1 });
    await store.remove("a");
    assert.equal(await store.get("a"), null);
    assert.equal(await store.count("n", 60), 1);
    assert.equal(await store.count("n", 60), 2);
  }
});
