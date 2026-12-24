// Reads public data from GitHub, one small request per person. The token has
// no permissions and never leaves the server.
import { readFileSync } from "node:fs";
import { pinmonGenes } from "./pinmon-core/index.mjs";

const table = new Map(
  Object.entries(
    JSON.parse(
      readFileSync(new URL("./languages.json", import.meta.url), "utf8"),
    ),
  ),
);
const personQuery = `query Person($login:String!,$after:String){
  user(login:$login){
    databaseId login createdAt
    repositories(first:100,after:$after,ownerAffiliations:OWNER,isFork:false,privacy:PUBLIC,orderBy:{field:PUSHED_AT,direction:DESC}){
      pageInfo{hasNextPage endCursor}
      nodes{pushedAt languages(first:50,orderBy:{field:SIZE,direction:DESC}){edges{size node{name}}}}
    }
  }
}`;
const bioQuery =
  "query Bio($login:String!){user(login:$login){databaseId bio}}";

export const validName = (login) =>
  typeof login === "string" &&
  /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(login);

export function githubClient(token, request = fetch, now = Date.now) {
  // Resolves to the person, or null when nobody has that name.
  async function ask(query, variables) {
    const response = await request("https://api.github.com/graphql", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "User-Agent": "Pingit-Incubator",
      },
      body: JSON.stringify({ query, variables }),
    });
    const body = response.ok ? await response.json() : null;
    const errors = body?.errors ?? [];
    const head = (name) => Number(response.headers.get(name));
    if (
      [403, 429].includes(response.status) ||
      errors.some((e) => e.type === "RATE_LIMITED")
    ) {
      const until =
        head("x-ratelimit-remaining") === 0 && head("x-ratelimit-reset")
          ? head("x-ratelimit-reset") * 1000
          : now() + (head("retry-after") || 60) * 1000;
      throw Object.assign(Error("GitHub asks us to wait"), { until });
    }
    if (
      body?.data?.user === null &&
      errors.every((e) => e.type === "NOT_FOUND")
    )
      return null;
    if (errors.length || !body?.data?.user) throw Error("GitHub failed");
    return body.data.user;
  }

  // Repositories come with the latest push first, so the first page nearly
  // always holds the language that gives the first element.
  async function person(login, spend = async () => {}) {
    const languages = new Map();
    let after = null,
      found = null;
    for (let page = 0; page < 3; page++) {
      if (page) await spend();
      const user = await ask(personQuery, { login, after });
      if (!user) return null;
      const created = Date.parse(user.createdAt);
      if (
        !Number.isSafeInteger(user.databaseId) ||
        !validName(user.login) ||
        !Number.isFinite(created) ||
        (found && found.id !== user.databaseId)
      )
        throw Error("GitHub sent an incomplete person");
      found = { id: user.databaseId, login: user.login, created };
      for (const repo of user.repositories.nodes) {
        const usedAt = Date.parse(repo?.pushedAt) || 0;
        for (const { size, node } of repo?.languages?.edges ?? []) {
          const known = table.get(node.name.toLowerCase());
          if (!known || !(size > 0)) continue;
          const row = languages.get(known.name) ?? {
            ...known,
            bytes: 0,
            usedAt: 0,
          };
          row.bytes += size;
          row.usedAt = Math.max(row.usedAt, usedAt);
          languages.set(known.name, row);
        }
      }
      const { hasNextPage, endCursor } = user.repositories.pageInfo;
      if (!hasNextPage || pinmonGenes.learn([...languages.values()]).length)
        break;
      after = endCursor;
    }
    return { ...found, languages: [...languages.values()] };
  }
  async function bio(login) {
    const user = await ask(bioQuery, { login });
    return user && { id: user.databaseId, bio: user.bio ?? "" };
  }
  return { person, bio };
}
