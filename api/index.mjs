import { createApp } from "../app.mjs";
import { githubClient } from "../github.mjs";
import { redisStore } from "../store.mjs";
const {
  KV_REST_API_URL,
  KV_REST_API_TOKEN,
  INCUBATOR_GITHUB_TOKEN,
  PINGIT_URL,
} = process.env;
const ready = KV_REST_API_URL && KV_REST_API_TOKEN && INCUBATOR_GITHUB_TOKEN;
const answer =
  ready &&
  createApp({
    store: redisStore(KV_REST_API_URL, KV_REST_API_TOKEN),
    github: githubClient(INCUBATOR_GITHUB_TOKEN),
    ...(PINGIT_URL ? { pingit: PINGIT_URL } : {}),
  });
export default {
  fetch(request) {
    if (answer) return answer(request);
    console.error("Set the store and GitHub token, as the README explains");
    return Response.json({ reason: "down", wait: 300 }, { status: 503 });
  },
};
