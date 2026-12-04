import assert from "node:assert/strict";
import { describe, test, beforeEach } from "node:test";
import { createProgressStore } from "../src/progress.js";
import { saveUnlocked } from "../src/cosmetics-config.js";
import { applyUnlockLadder } from "../src/unlock-sync.js";

function memoryProgressStore() {
  let data = null;
  return createProgressStore({
    read: async () => data,
    write: async (body) => {
      data = body;
    },
  });
}

describe("applyUnlockLadder", () => {
  beforeEach(async () => {
    await saveUnlocked(null, []);
  });

  test("preview path grants once then idempotent on repeat", async () => {
    const progressStore = memoryProgressStore();
    await progressStore.load();
    await progressStore.incrementSessions();

    const first = await applyUnlockLadder(progressStore, null);
    assert.deepEqual(first.newlyGranted, ["hat_starter"]);

    const second = await applyUnlockLadder(progressStore, null);
    assert.deepEqual(second.newlyGranted, []);
    assert.deepEqual(second.unlocked, ["hat_starter"]);
  });
});