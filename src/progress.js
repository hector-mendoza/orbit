/** Progress persistence (~/.claude-orb/progress.json) with injectable I/O for tests. */

export const DEFAULT_PROGRESS = Object.freeze({
  sessions_done: 0,
  active_ms: 0,
  skins_tried: [],
  seen_unlocks: [],
  last_done_key: "",
});

export function normalizeProgress(raw) {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_PROGRESS, skins_tried: [], seen_unlocks: [] };
  }
  const sessions = Number(raw.sessions_done);
  const active = Number(raw.active_ms);
  const skinsRaw = Array.isArray(raw.skins_tried) ? raw.skins_tried : [];
  const seenRaw = Array.isArray(raw.seen_unlocks) ? raw.seen_unlocks : [];

  const skins_tried = [];
  const seen = new Set();
  for (const item of skinsRaw) {
    if (typeof item !== "string" || !item) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    skins_tried.push(item);
  }

  const seen_unlocks = [];
  const seenUnlockSet = new Set();
  for (const item of seenRaw) {
    if (typeof item !== "string" || !item) continue;
    if (seenUnlockSet.has(item)) continue;
    seenUnlockSet.add(item);
    seen_unlocks.push(item);
  }

  const last_done_key =
    typeof raw.last_done_key === "string" ? raw.last_done_key : "";

  return {
    sessions_done: Number.isFinite(sessions) && sessions > 0 ? Math.floor(sessions) : 0,
    active_ms: Number.isFinite(active) && active > 0 ? Math.floor(active) : 0,
    skins_tried,
    seen_unlocks,
    last_done_key,
  };
}

/**
 * @param {{ read: () => Promise<unknown>, write: (body: object) => Promise<void> }} io
 */
export function createProgressStore(io) {
  let cache = null;

  async function load() {
    const raw = await io.read();
    cache = normalizeProgress(raw);
    return { ...cache, skins_tried: [...cache.skins_tried], seen_unlocks: [...cache.seen_unlocks] };
  }

  async function persist(next) {
    cache = normalizeProgress(next);
    const body = {
      ...cache,
      skins_tried: [...cache.skins_tried],
      seen_unlocks: [...cache.seen_unlocks],
    };
    await io.write(body);
    return body;
  }

  async function mutate(fn) {
    if (!cache) await load();
    const draft = {
      ...cache,
      skins_tried: [...cache.skins_tried],
      seen_unlocks: [...cache.seen_unlocks],
    };
    return persist(fn(draft));
  }

  return {
    load,
    save: (progress) => persist(progress),
    recordSkin(skinId) {
      if (typeof skinId !== "string" || !skinId) return load();
      return mutate((p) => {
        if (!p.skins_tried.includes(skinId)) p.skins_tried.push(skinId);
        return p;
      });
    },
    tickActive(ms) {
      const delta = Number(ms);
      if (!Number.isFinite(delta) || delta <= 0) return load();
      return mutate((p) => {
        p.active_ms += Math.floor(delta);
        return p;
      });
    },
    incrementSessions() {
      return mutate((p) => {
        p.sessions_done += 1;
        return p;
      });
    },
    /** Count one completed session and remember the status event key (no double-count on restart). */
    recordSessionDone(eventKey) {
      return mutate((p) => {
        p.sessions_done += 1;
        if (typeof eventKey === "string" && eventKey) {
          p.last_done_key = eventKey;
        }
        return p;
      });
    },
    markSeenUnlocks(ids) {
      const list = Array.isArray(ids) ? ids.filter((id) => typeof id === "string" && id) : [];
      if (!list.length) return Promise.resolve([]);
      const added = [];
      return mutate((p) => {
        for (const id of list) {
          if (p.seen_unlocks.includes(id)) continue;
          p.seen_unlocks.push(id);
          added.push(id);
        }
        return p;
      }).then(() => added);
    },
    getSnapshot() {
      if (!cache) return null;
      return {
        ...cache,
        skins_tried: [...cache.skins_tried],
        seen_unlocks: [...cache.seen_unlocks],
      };
    },
  };
}

/** Tauri-backed store in the app; in-memory no-op for browser preview. */
export function createAppProgressStore(invoke) {
  if (!invoke) {
    let memory = null;
    return createProgressStore({
      read: async () => memory,
      write: async (body) => {
        memory = body;
      },
    });
  }
  return createProgressStore({
    read: () => invoke("read_progress"),
    write: (body) => invoke("write_progress", { progress: body }),
  });
}