// Protects the GitHub allowance (5,000 requests an hour) and the visitors.
import { createHash, randomBytes } from "node:crypto";

export const rules = {
  // New names a visitor may ask for in ten minutes, and requests of any kind.
  names: 30,
  requests: 200,
  // Requests to GitHub in a minute and in an hour, from all visitors.
  minute: 300,
  hour: 4500,
  // How many minutes the queue may grow.
  queue: 5,
};
const minutes = (n) => n * 60000;

export function createLimits(store, now) {
  // Addresses are only kept mixed with a random text that changes every day.
  async function visitor(address) {
    const day = Math.floor(now() / minutes(1440));
    const key = "salt:" + day;
    let salt = await store.get(key);
    if (!salt) {
      await store.set(key, randomBytes(16).toString("hex"), {
        seconds: 90000,
        fresh: true,
      });
      salt = await store.get(key);
    }
    return createHash("sha256")
      .update(salt + address)
      .digest("base64url")
      .slice(0, 22);
  }
  // Seconds to wait, or 0 when the visitor may go on.
  async function visit(kind, address) {
    const window = Math.floor(now() / minutes(10));
    const used = await store.count(
      `visit:${kind}:${window}:${await visitor(address)}`,
      600,
    );
    return used > rules[kind]
      ? Math.ceil((minutes(10) * (window + 1) - now()) / 1000)
      : 0;
  }
  async function pause(until) {
    const seconds = Math.min(3600, Math.max(1, (until - now()) / 1000));
    await store.set("pause", now() + seconds * 1000, { seconds });
  }
  // One request to GitHub outside the queue.
  const spend = () =>
    store.count("minute:" + Math.floor(now() / minutes(1)), 600);
  const waiting = async (name) => (await store.get("place:" + name)) !== null;
  // A place in the queue belongs to a name, so asking again keeps it.
  // Answers the seconds to wait: 0 is go, and null is a full queue.
  async function place(name) {
    const paused = await store.get("pause");
    if (paused > now()) {
      const seconds = Math.ceil((paused - now()) / 1000);
      return seconds > rules.queue * 60 ? null : seconds;
    }
    const mine = await store.get("place:" + name);
    if (mine !== null) {
      if (mine > now()) return Math.ceil((mine - now()) / 1000);
      await store.remove("place:" + name);
      return 0;
    }
    const hour = Math.floor(now() / minutes(60));
    if ((await store.count("hour:" + hour, 3700)) > rules.hour) return null;
    const minute = Math.floor(now() / minutes(1));
    for (let ahead = 0; ahead <= rules.queue; ahead++) {
      const n = await store.count("minute:" + (minute + ahead), 600);
      if (n > rules.minute) continue;
      if (!ahead) return 0;
      // Spread the minute, so the whole queue does not arrive at once.
      const at = minutes(minute + ahead + n / rules.minute);
      const seconds = (at - now()) / 1000;
      await store.set("place:" + name, at, { seconds: seconds + 600 });
      return Math.ceil(seconds);
    }
    return null;
  }
  return { visit, pause, spend, place, waiting };
}
