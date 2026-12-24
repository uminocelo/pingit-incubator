// Invented people, for tests and for trying the page without GitHub.
import { createHash } from "node:crypto";
const languages = ["Java", "Haskell", "Go", "Elixir", "Prolog", "HTML"];
export function demoGithub() {
  const bios = new Map();
  const id = (login) =>
    (createHash("sha256").update(login.toLowerCase()).digest().readUInt32BE() %
      200000000) +
    1;
  const answer = (user) =>
    Response.json(
      user
        ? { data: { user } }
        : { data: { user: null }, errors: [{ type: "NOT_FOUND" }] },
    );
  const request = async (url, { body }) => {
    const { query, variables } = JSON.parse(body);
    const { login } = variables;
    if (/^nobody/i.test(login)) return answer(null);
    if (query.includes("bio"))
      return answer({ databaseId: id(login), bio: bios.get(login) ?? "" });
    const n = id(login);
    return answer({
      databaseId: n,
      login,
      createdAt: new Date(1.21e12 + n * 2500).toISOString(),
      repositories: {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [
          {
            pushedAt: "2026-12-01T00:00:00Z",
            languages: {
              edges: [
                { size: 5000, node: { name: languages[n % languages.length] } },
              ],
            },
          },
        ],
      },
    });
  };
  return { request, bios, id };
}
