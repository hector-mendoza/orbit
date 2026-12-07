/** Color studio — primary / secondary / accent for the skin that is on screen. */

import { saveSkinColors } from "./color-store.js";
import { PALETTE_ROLES, PALETTE_ROLE_LABEL, normalizeHex, swatchHex } from "./palette.js";
import { SKINS, skinLabel } from "./skins.js";

/**
 * @param {object} opts
 * @param {HTMLElement} opts.attachTo
 * @param {((cmd: string, args?: object) => Promise<unknown>) | null} opts.invoke
 * @param {() => string} opts.getSkin
 * @param {() => Record<string, string>} opts.getOverrides
 * @param {(overrides: Record<string, string>) => void} opts.onPreview
 */
export function createColorStudio(opts) {
  const { attachTo, invoke, getSkin, getOverrides, onPreview } = opts;

  const root = document.createElement("div");
  root.id = "color-studio";
  root.className = "color-studio";
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "false");
  root.setAttribute("aria-label", "Color studio");
  root.innerHTML = `
    <div class="color-studio__head">
      <span class="color-studio__title">Color studio</span>
      <span class="color-studio__skin" data-skin-name></span>
    </div>
    <div class="color-studio__rows" data-rows></div>
    <div class="color-studio__foot">
      <button type="button" class="color-studio__btn" data-reset>Reset</button>
      <button type="button" class="color-studio__btn color-studio__btn--done" data-done>Done</button>
    </div>
  `;
  attachTo.appendChild(root);

  const rows = root.querySelector("[data-rows]");
  const nameEl = root.querySelector("[data-skin-name]");
  const resetBtn = root.querySelector("[data-reset]");
  const doneBtn = root.querySelector("[data-done]");

  let open = false;
  /** @type {((event: KeyboardEvent) => void) | null} */
  let onKeydown = null;

  function paletteFor(skinId) {
    return SKINS[skinId]?.palette ?? {};
  }

  function anchorOf(skinId, role) {
    return swatchHex(paletteFor(skinId), {}, role);
  }

  /** Roles that differ from the catalogue anchor. Those are the ones we persist. */
  function overridesFromInputs() {
    const skinId = getSkin();
    const next = {};
    for (const role of PALETTE_ROLES) {
      const input = rows?.querySelector(`[data-role="${role}"]`);
      const hex = normalizeHex(input instanceof HTMLInputElement ? input.value : "");
      const anchor = anchorOf(skinId, role);
      if (hex && anchor && hex !== anchor) next[role] = hex;
    }
    return next;
  }

  function syncReset() {
    const dirty = Object.keys(overridesFromInputs()).length > 0;
    if (resetBtn instanceof HTMLButtonElement) resetBtn.disabled = !dirty;
  }

  function paintInputs({ force = false } = {}) {
    const skinId = getSkin();
    if (nameEl) nameEl.textContent = skinLabel(skinId);
    const overrides = getOverrides() ?? {};
    for (const role of PALETTE_ROLES) {
      const input = rows?.querySelector(`[data-role="${role}"]`);
      const hexEl = rows?.querySelector(`[data-hex="${role}"]`);
      const hex = swatchHex(paletteFor(skinId), overrides, role) ?? "#000000";
      if (input instanceof HTMLInputElement && (force || document.activeElement !== input)) {
        input.value = hex;
      }
      if (hexEl) hexEl.textContent = (input instanceof HTMLInputElement ? input.value : hex).toLowerCase();
    }
    syncReset();
  }

  function buildRows() {
    if (!rows) return;
    rows.replaceChildren();
    for (const role of PALETTE_ROLES) {
      const row = document.createElement("div");
      row.className = "color-studio__row";

      const label = document.createElement("label");
      const inputId = `color-studio-${role}`;
      label.htmlFor = inputId;
      label.textContent = PALETTE_ROLE_LABEL[role];

      const input = document.createElement("input");
      input.type = "color";
      input.id = inputId;
      input.className = "color-studio__swatch";
      input.setAttribute("data-role", role);
      input.setAttribute("aria-label", `${PALETTE_ROLE_LABEL[role]} color`);

      const hex = document.createElement("span");
      hex.className = "color-studio__hex";
      hex.setAttribute("data-hex", role);

      input.addEventListener("input", () => {
        hex.textContent = input.value.toLowerCase();
        syncReset();
        onPreview(overridesFromInputs());
      });
      input.addEventListener("change", () => {
        hex.textContent = input.value.toLowerCase();
        syncReset();
        const next = overridesFromInputs();
        onPreview(next);
        void saveSkinColors(invoke, getSkin(), next);
      });

      row.append(label, input, hex);
      rows.appendChild(row);
    }
    paintInputs();
  }

  function closeStudio({ commit = true } = {}) {
    if (!open) return;
    if (commit) {
      const next = overridesFromInputs();
      onPreview(next);
      void saveSkinColors(invoke, getSkin(), next);
    }
    open = false;
    root.hidden = true;
    document.documentElement.classList.remove("color-studio-open");
    void window.OrbitDock?.setStudioOpen?.(false);
    if (onKeydown) {
      document.removeEventListener("keydown", onKeydown);
      onKeydown = null;
    }
  }

  function openStudio() {
    if (open) {
      paintInputs();
      return;
    }
    open = true;
    buildRows();
    root.hidden = false;
    document.documentElement.classList.add("color-studio-open");
    void window.OrbitDock?.setStudioOpen?.(true);
    doneBtn?.focus({ preventScroll: true });
    onKeydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeStudio();
      }
    };
    document.addEventListener("keydown", onKeydown);
  }

  function toggleStudio() {
    if (open) closeStudio();
    else openStudio();
  }

  resetBtn?.addEventListener("click", (event) => {
    event.stopPropagation();
    const skinId = getSkin();
    for (const role of PALETTE_ROLES) {
      const input = rows?.querySelector(`[data-role="${role}"]`);
      const hexEl = rows?.querySelector(`[data-hex="${role}"]`);
      const anchor = anchorOf(skinId, role) ?? "#000000";
      if (input instanceof HTMLInputElement) input.value = anchor;
      if (hexEl) hexEl.textContent = anchor;
    }
    syncReset();
    onPreview({});
    void saveSkinColors(invoke, skinId, {});
  });

  doneBtn?.addEventListener("click", (event) => {
    event.stopPropagation();
    closeStudio();
  });

  root.addEventListener("mousedown", (event) => {
    event.stopPropagation();
  });

  buildRows();

  return {
    open: openStudio,
    close: closeStudio,
    toggle: toggleStudio,
    isOpen: () => open,
    /** Skin changed underneath an open studio — show that skin's colors. */
    syncSkin() {
      if (!open) return;
      paintInputs({ force: true });
    },
  };
}
