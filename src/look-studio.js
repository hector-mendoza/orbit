/** Look studio — in-window panel for skin, tint, and accessory picks. */

import { TINT_PRESET_IDS } from "./cosmetics.js";
import { saveAccessory, saveTint } from "./cosmetics-config.js";
import { SKIN_ORDER, SKINS, skinLabel } from "./skins.js";

/** Locked skins shown in UI before Task 4 registers render assets. */
export const LOCKED_SKIN_SLOTS = Object.freeze([
  {
    id: "dino",
    label: "Dino",
    unlockId: "skin:dino",
    hint: "~2h active or 10 sessions",
  },
  {
    id: "drone",
    label: "Drone",
    unlockId: "skin:drone",
    hint: "5h active or 25 sessions",
  },
]);

export const ACCESSORY_SLOTS = Object.freeze([
  { id: null, label: "None", unlockId: null, hint: null },
  {
    id: "hat_starter",
    label: "Party hat",
    unlockId: "hat_starter",
    hint: "First session done",
  },
  {
    id: "hat_2",
    label: "Cap",
    unlockId: "hat_2",
    hint: "Try 3 skins",
  },
]);

const TINT_SWATCH = Object.freeze({
  rose: "#f2a8c4",
  mint: "#8fd9b4",
  gold: "#e8c56a",
  sky: "#7ec8f2",
  violet: "#b8a0f0",
});

/**
 * @param {object} opts
 * @param {HTMLElement} opts.attachTo
 * @param {((cmd: string, args?: object) => Promise<unknown>) | null} opts.invoke
 * @param {() => string} opts.getSkin
 * @param {(name: string) => void | Promise<void>} opts.onSkinPick
 * @param {() => { tint: string | null, accessory: string | null, unlocked: string[] }} opts.getCosmetics
 * @param {(cosmetics: { tint?: string | null, accessory?: string | null }) => void} opts.applyCosmetics
 */
export function createLookStudio(opts) {
  const { attachTo, invoke, getSkin, onSkinPick, getCosmetics, applyCosmetics } = opts;

  const root = document.createElement("div");
  root.id = "look-studio";
  root.className = "look-studio";
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Look studio");
  root.innerHTML = `
    <button type="button" class="look-studio__backdrop" aria-label="Close look studio"></button>
    <div class="look-studio__panel">
      <header class="look-studio__head">
        <span class="look-studio__title">Look studio</span>
      </header>
      <div class="look-studio__body">
        <section class="look-studio__section" aria-labelledby="look-studio-skins">
          <h2 id="look-studio-skins" class="look-studio__label">Skin</h2>
          <div class="look-studio__skin-grid" data-skin-grid></div>
        </section>
        <section class="look-studio__section" aria-labelledby="look-studio-tint">
          <h2 id="look-studio-tint" class="look-studio__label">Tint</h2>
          <div class="look-studio__chip-row" data-tint-row></div>
        </section>
        <section class="look-studio__section" aria-labelledby="look-studio-acc">
          <h2 id="look-studio-acc" class="look-studio__label">Accessory</h2>
          <div class="look-studio__chip-row look-studio__acc-row" data-acc-row></div>
        </section>
      </div>
      <footer class="look-studio__foot">
        <button type="button" class="look-studio__done" data-done>Done</button>
      </footer>
    </div>
  `;
  attachTo.appendChild(root);

  const skinGrid = root.querySelector("[data-skin-grid]");
  const tintRow = root.querySelector("[data-tint-row]");
  const accRow = root.querySelector("[data-acc-row]");
  const backdrop = root.querySelector(".look-studio__backdrop");
  const doneBtn = root.querySelector("[data-done]");

  let open = false;
  let onKeydown = null;

  function unlockedSet() {
    return new Set(getCosmetics().unlocked ?? []);
  }

  function isAccessoryUnlocked(slot) {
    if (!slot.unlockId) return true;
    return unlockedSet().has(slot.unlockId);
  }

  function syncDockLayout() {
    const docked = window.OrbitDock?.isDocked?.();
    const edge = window.OrbitDock?.dockEdge?.() ?? "none";
    root.dataset.dock = docked ? edge : "none";
  }

  function setSelectedSkin(name) {
    skinGrid?.querySelectorAll("[data-skin-id]").forEach((btn) => {
      const id = btn.getAttribute("data-skin-id");
      btn.setAttribute("aria-pressed", id === name ? "true" : "false");
      btn.classList.toggle("look-studio__skin--active", id === name);
    });
  }

  function setSelectedTint(tint) {
    tintRow?.querySelectorAll("[data-tint-id]").forEach((btn) => {
      const id = btn.getAttribute("data-tint-id");
      const active = (id === "none" && !tint) || id === tint;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.classList.toggle("look-studio__chip--active", active);
    });
  }

  function setSelectedAccessory(accessory) {
    accRow?.querySelectorAll("[data-acc-id]").forEach((btn) => {
      const raw = btn.getAttribute("data-acc-id");
      const id = raw === "none" ? null : raw;
      const active = id === accessory;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.classList.toggle("look-studio__chip--active", active);
    });
  }

  function buildSkinButtons() {
    if (!skinGrid) return;
    skinGrid.replaceChildren();
    const unlocked = unlockedSet();

    for (const id of SKIN_ORDER) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "look-studio__skin";
      btn.setAttribute("data-skin-id", id);
      btn.setAttribute("aria-pressed", "false");
      btn.textContent = skinLabel(id);
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        void pickSkin(id);
      });
      skinGrid.appendChild(btn);
    }

    for (const slot of LOCKED_SKIN_SLOTS) {
      const renderable = Boolean(SKINS[slot.id]);
      const locked = !renderable || !unlocked.has(slot.unlockId);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "look-studio__skin look-studio__skin--locked";
      btn.setAttribute("data-skin-id", slot.id);
      btn.setAttribute("aria-pressed", "false");
      btn.disabled = locked;
      btn.title = locked ? slot.hint : "";
      const label = slot.label ?? slot.id;
      btn.textContent = locked ? `${label} · ${slot.hint}` : label;
      if (!locked) {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          void pickSkin(slot.id);
        });
      }
      skinGrid.appendChild(btn);
    }
  }

  function buildTintButtons() {
    if (!tintRow) return;
    tintRow.replaceChildren();

    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "look-studio__chip look-studio__chip--reset";
    reset.setAttribute("data-tint-id", "none");
    reset.setAttribute("aria-pressed", "false");
    reset.textContent = "Reset";
    reset.addEventListener("click", (e) => {
      e.stopPropagation();
      void pickTint(null);
    });
    tintRow.appendChild(reset);

    for (const id of TINT_PRESET_IDS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "look-studio__chip look-studio__chip--swatch";
      btn.setAttribute("data-tint-id", id);
      btn.setAttribute("aria-pressed", "false");
      btn.setAttribute("aria-label", id);
      btn.style.setProperty("--swatch", TINT_SWATCH[id] ?? "#ccc");
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        void pickTint(id);
      });
      tintRow.appendChild(btn);
    }
  }

  function buildAccessoryButtons() {
    if (!accRow) return;
    accRow.replaceChildren();

    for (const slot of ACCESSORY_SLOTS) {
      const locked = !isAccessoryUnlocked(slot);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "look-studio__chip look-studio__acc";
      if (locked) btn.classList.add("look-studio__chip--locked");
      btn.setAttribute("data-acc-id", slot.id ?? "none");
      btn.setAttribute("aria-pressed", "false");
      btn.disabled = locked;
      btn.textContent = locked && slot.hint ? `${slot.label} · ${slot.hint}` : slot.label;
      if (!locked) {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          void pickAccessory(slot.id);
        });
      }
      accRow.appendChild(btn);
    }
  }

  function rebuildControls() {
    buildSkinButtons();
    buildTintButtons();
    buildAccessoryButtons();
    const { tint, accessory } = getCosmetics();
    setSelectedSkin(getSkin());
    setSelectedTint(tint);
    setSelectedAccessory(accessory);
  }

  async function pickSkin(name) {
    await onSkinPick(name);
    setSelectedSkin(name);
  }

  async function pickTint(tint) {
    applyCosmetics({ tint });
    await saveTint(invoke, tint);
    setSelectedTint(tint);
  }

  async function pickAccessory(accessory) {
    applyCosmetics({ accessory });
    await saveAccessory(invoke, accessory);
    setSelectedAccessory(accessory);
  }

  function closeStudio() {
    if (!open) return;
    open = false;
    root.hidden = true;
    root.classList.remove("look-studio--open");
    if (onKeydown) {
      document.removeEventListener("keydown", onKeydown);
      onKeydown = null;
    }
  }

  function openStudio() {
    if (open) {
      syncDockLayout();
      return;
    }
    open = true;
    rebuildControls();
    syncDockLayout();
    root.hidden = false;
    root.classList.add("look-studio--open");
    doneBtn?.focus({ preventScroll: true });

    onKeydown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeStudio();
      }
    };
    document.addEventListener("keydown", onKeydown);
  }

  backdrop?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeStudio();
  });

  root.querySelector(".look-studio__panel")?.addEventListener("click", (e) => {
    e.stopPropagation();
  });

  doneBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeStudio();
  });

  return {
    openStudio,
    closeStudio,
    isOpen: () => open,
    refresh: rebuildControls,
    syncDockLayout,
  };
}