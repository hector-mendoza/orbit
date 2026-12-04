import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  DEFAULT_PROGRESS,
  normalizeProgress,
  createProgressStore,
} from "../src/progress.js";

describe("normalizeProgress", () => {
  test("returns defaults for null", () => {
    assert.deepEqual(normalizeProgress(null), DEFAULT_PROGRESS);
  });

  test("coerces corrupt shapes safely", () => {
    const out = normalizeProgress({
      sessions_done: "bad",
      active_ms: -5,
      skins_tried: "planet",
      seen_unlocks: 1,
    });
    assert.equal(out.sessions_done, 0);
    assert.equal(out.active_ms, 0);
    assert.deepEqual(out.skins_tried, []);
    assert.deepEqual(out.seen_unlocks, []);
  });

  test("dedupes skins_tried preserving order", () => {
    const out = normalizeProgress({
      skins_tried: ["cat", "planet", "cat", "ghost"],
    });
    assert.deepEqual(out.skins_tried, ["cat", "planet", "ghost"]);
  });
});

describe("createProgressStore", () => {
  test("load uses defaults when missing", async () => {
    const store = createProgressStore({
      read: async () => null,
      write: async (_body) => {},
    });
    const p = await store.load();
    assert.deepEqual(p, DEFAULT_PROGRESS);
  });

  test("save normalizes then writes JSON", async () => {
    let written = null;
    const store = createProgressStore({
      read: async () => written,
      write: async (body) => {
        written = body;
      },
    });
    await store.save({
      sessions_done: 2,
      active_ms: 100,
      skins_tried: ["planet"],
      seen_unlocks: ["hat_starter"],
    });
    const loaded = await store.load();
    assert.equal(loaded.sessions_done, 2);
    assert.deepEqual(loaded.skins_tried, ["planet"]);
  });

  test("recordSkin adds unique skin id", async () => {
    let data = null;
    const store = createProgressStore({
      read: async () => data,
      write: async (body) => {
        data = body;
      },
    });
    await store.load();
    await store.recordSkin("planet");
    await store.recordSkin("cat");
    await store.recordSkin("planet");
    const p = await store.load();
    assert.deepEqual(p.skins_tried, ["planet", "cat"]);
  });

  test("tickActive adds milliseconds", async () => {
    let data = null;
    const store = createProgressStore({
      read: async () => data,
      write: async (body) => {
        data = body;
      },
    });
    await store.load();
    await store.tickActive(700);
    await store.tickActive(700);
    const p = await store.load();
    assert.equal(p.active_ms, 1400);
  });

  test("recordSessionDone bumps sessions_done and stores last_done_key", async () => {
    let data = null;
    const store = createProgressStore({
      read: async () => data,
      write: async (body) => {
        data = body;
      },
    });
    await store.load();
    await store.recordSessionDone("done|2026-01-01T00:00:00.000Z|sess-1");
    const p = await store.load();
    assert.equal(p.sessions_done, 1);
    assert.equal(p.last_done_key, "done|2026-01-01T00:00:00.000Z|sess-1");
    await store.recordSessionDone("done|2026-01-01T00:00:00.000Z|sess-1");
    const again = await store.load();
    assert.equal(again.sessions_done, 2);
  });

  test("incrementSessions bumps sessions_done", async () => {
    let data = null;
    const store = createProgressStore({
      read: async () => data,
      write: async (body) => {
        data = body;
      },
    });
    await store.load();
    await store.incrementSessions();
    const p = await store.load();
    assert.equal(p.sessions_done, 1);
  });

  test("markSeenUnlocks appends new ids only", async () => {
    let data = null;
    const store = createProgressStore({
      read: async () => data,
      write: async (body) => {
        data = body;
      },
    });
    await store.load();
    const added = await store.markSeenUnlocks(["hat_starter", "hat_2"]);
    assert.deepEqual(added, ["hat_starter", "hat_2"]);
    const again = await store.markSeenUnlocks(["hat_starter", "hat_2"]);
    assert.deepEqual(again, []);
    const p = await store.load();
    assert.deepEqual(p.seen_unlocks, ["hat_starter", "hat_2"]);
  });
});