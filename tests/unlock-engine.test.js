import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  evaluate,
  freshUnlocks,
  ALL_UNLOCK_IDS,
} from "../src/unlock-engine.js";

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;

function progress(overrides = {}) {
  return {
    sessions_done: 0,
    active_ms: 0,
    skins_tried: [],
    seen_unlocks: [],
    ...overrides,
  };
}

describe("evaluate", () => {
  test("empty progress earns nothing", () => {
    assert.deepEqual(evaluate(progress()), []);
  });

  test("first session done grants hat_starter", () => {
    const earned = evaluate(progress({ sessions_done: 1 }));
    assert.ok(earned.includes("hat_starter"));
  });

  test("three distinct skins grants hat_2", () => {
    const earned = evaluate(
      progress({ skins_tried: ["planet", "cat", "ghost"] }),
    );
    assert.ok(earned.includes("hat_2"));
  });

  test("two skins does not grant hat_2", () => {
    const earned = evaluate(progress({ skins_tried: ["planet", "cat"] }));
    assert.ok(!earned.includes("hat_2"));
  });

  test("skin:dino via active time", () => {
    const earned = evaluate(progress({ active_ms: TWO_HOURS_MS }));
    assert.ok(earned.includes("skin:dino"));
  });

  test("skin:dino via session count", () => {
    const earned = evaluate(progress({ sessions_done: 10 }));
    assert.ok(earned.includes("skin:dino"));
  });

  test("skin:drone via active time", () => {
    const earned = evaluate(progress({ active_ms: FIVE_HOURS_MS }));
    assert.ok(earned.includes("skin:drone"));
  });

  test("skin:drone via session count", () => {
    const earned = evaluate(progress({ sessions_done: 25 }));
    assert.ok(earned.includes("skin:drone"));
  });

  test("high progress earns cumulative unlocks", () => {
    const earned = evaluate(
      progress({
        sessions_done: 25,
        active_ms: FIVE_HOURS_MS,
        skins_tried: ["planet", "cat", "ghost"],
      }),
    );
    for (const id of ALL_UNLOCK_IDS) {
      assert.ok(earned.includes(id), `missing ${id}`);
    }
  });
});

describe("freshUnlocks", () => {
  test("returns ids not in already unlocked", () => {
    const p = progress({ sessions_done: 1 });
    const fresh = freshUnlocks(p, []);
    assert.deepEqual(fresh, ["hat_starter"]);
  });

  test("idempotent when already unlocked", () => {
    const p = progress({ sessions_done: 1 });
    assert.deepEqual(freshUnlocks(p, ["hat_starter"]), []);
  });

  test("only new ids when some already owned", () => {
    const p = progress({
      sessions_done: 10,
      skins_tried: ["a", "b", "c"],
    });
    const fresh = freshUnlocks(p, ["hat_starter"]);
    assert.ok(fresh.includes("hat_2"));
    assert.ok(fresh.includes("skin:dino"));
    assert.ok(!fresh.includes("hat_starter"));
  });
});