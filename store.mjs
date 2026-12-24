// The shared memory of every server copy: a key-value store that speaks the
// Upstash Redis REST protocol. Values are JSON.
export function redisStore(url, token, request = fetch) {
  async function call(path, body) {
    const response = await request(url.replace(/\/$/, "") + path, {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw Error("The store answered " + response.status);
    const answer = await response.json();
    for (const { error } of [answer].flat()) if (error) throw Error("Store");
    return answer;
  }
  return {
    async get(key) {
      const { result } = await call("", ["GET", key]);
      return result === null ? null : JSON.parse(result);
    },
    // Answers whether the value was saved. `fresh` never replaces one.
    async set(key, value, { seconds, fresh } = {}) {
      const { result } = await call("", [
        ...["SET", key, JSON.stringify(value)],
        ...(seconds ? ["EX", Math.ceil(seconds)] : []),
        ...(fresh ? ["NX"] : []),
      ]);
      return result === "OK";
    },
    async remove(...keys) {
      await call("", ["DEL", ...keys]);
    },
    async count(key, seconds) {
      const [{ result }] = await call("/multi-exec", [
        ["INCR", key],
        ["EXPIRE", key, Math.ceil(seconds)],
      ]);
      return result;
    },
  };
}

// The same store inside one process, for tests and for trying it locally.
export function memoryStore(now = Date.now) {
  const rows = new Map();
  const live = (key) => {
    const row = rows.get(key);
    if (row && row.until <= now()) rows.delete(key);
    return rows.get(key);
  };
  const put = (key, value, seconds) =>
    rows.set(key, {
      value: JSON.stringify(value),
      until: seconds ? now() + seconds * 1000 : Infinity,
    });
  return {
    rows,
    async get(key) {
      const row = live(key);
      return row ? JSON.parse(row.value) : null;
    },
    async set(key, value, { seconds, fresh } = {}) {
      if (fresh && live(key)) return false;
      put(key, value, seconds);
      return true;
    },
    async remove(...keys) {
      for (const key of keys) rows.delete(key);
    },
    async count(key, seconds) {
      const row = live(key);
      const next = (row ? JSON.parse(row.value) : 0) + 1;
      put(key, next, seconds);
      return next;
    },
  };
}
