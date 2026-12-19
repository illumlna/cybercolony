# Picture Fit Editor and Grid Switch Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the owner fit a building picture to its tiles in the game (saved on the device, numbers copyable) and switch the grid on permanently.

**Architecture:** A small pure module `src/art/fit.ts` holds per-design fits (k, ax, ay, sy) in localStorage and the step maths; `picOf` in `src/art/buildings.ts` returns the picture with its fit applied. A global `app.fitRev` counter goes into the render caches so changes redraw. A new `src/ui/fit.ts` shows the control panel; the colony menu gets a Grid switch.

**Tech Stack:** TypeScript (mostly `@ts-nocheck`), Vite, vitest, canvas.

**Spec:** `docs/superpowers/specs/2026-12-19-picture-fit-editor-design.md`

## Global Constraints

- Fits are stored on the device only (localStorage), never in saves.
- Buttons only, no finger dragging of the picture.
- Only picture designs can be fitted; "Classic"/drawn designs get no Fit button.
- Copy line format: `hangar painted: k=0.1176 ax=576 ay=432 sy=0.911` (k 4 decimals, ax/ay 1, sy 3).
- Grid shows when the switch is on, or while placing / in edit mode / while fitting.
- New storage keys: `cybercolony-fits`, `cybercolony-grid`. Existing `dustfall-*` keys stay.

## Review Focus

- Picture not loaded yet when fitting starts: panel still works, drawing appears once loaded.
- `navigator.clipboard` missing (phone on the PC's Wi-Fi uses plain http): Copy shows the text selected in a box instead.
- localStorage blocked or holding broken JSON: no crash, fits start empty.
- Building sold, moved or style switched while the panel is open: Done just closes; edits keep applying to the key chosen at start.
- HQ (drawn ×1.5 by HQK) and habitats/HQ design ids: the fit key uses the same style id the design menu uses.

---

### Task 1: Fit store and picOf hook

**Files:**
- Create: `src/art/fit.ts`, `src/art/fit.test.ts`
- Modify: `src/art/buildings.ts:411` (picOf), `src/render/scene.ts:41,51,87` (shapeOf key, bSig, groundKey)

**Interfaces:**
- Produces (`src/art/fit.ts`):
  - `type Fit={k:number,ax:number,ay:number,sy:number}`
  - `fits: Record<string,Fit>` loaded from `cybercolony-fits` (try/catch → `{}`)
  - `fitKey(type:string, style:string):string` → `type+' '+style`
  - `step(f:Fit, op:'left'|'right'|'up'|'down'|'bigger'|'smaller'|'flatter'|'steeper', fine:boolean):Fit` — move by d world px (fine .5, coarse 4): left `ax+=d/k`, right `ax-=d/k`, up `ay+=d/(k*sy)`, down `ay-=d/(k*sy)`; bigger `k*=1+s`, smaller `k/=1+s` (s fine .005, coarse .03); flatter `sy*=1-s`, steeper `sy/=1-s`.
  - `setFit(key, f|null)` writes/deletes, saves, bumps `app.fitRev`
  - `fitLine(key, f):string` per the copy format; `allLines():string` joins fitted keys with `\n`
- Produces (`src/art/buildings.ts`): `designId(b):string` (hq → `hqStyle(b)`, else `b.style||'painted'`); `basePic(b)` = today's picOf body; `picOf(b)` = basePic with `fits[fitKey(b.type,designId(b))]` spread over it.

- [ ] **Step 1: Write failing tests** in `src/art/fit.test.ts`:
  - `step({k:.1,ax:300,ay:300,sy:1},'left',false).ax === 340`
  - `step(f,'up',true).ay === 305` for `f={k:.1,ax:300,ay:300,sy:1}`
  - `step(f,'bigger',false).k` ≈ `.103`; `step(step(f,'bigger',true),'smaller',true).k` ≈ `.1`
  - `step(f,'flatter',false).sy` ≈ `.97`
  - `fitLine('hangar painted',{k:.117647,ax:576,ay:432,sy:.91148}) === 'hangar painted: k=0.1176 ax=576.0 ay=432.0 sy=0.911'`
- [ ] **Step 2:** `npx vitest run src/art/fit.test.ts` → FAIL (module missing)
- [ ] **Step 3:** Implement `fit.ts`; hook `picOf`; add `app.fitRev||0` to the shapeOf key, `bSig` and `groundKey`.
- [ ] **Step 4:** `npx vitest run` → all pass; `npm run build` → succeeds
- [ ] **Step 5:** Commit `Add picture fits stored on the device`

### Task 2: Grid switch

**Files:**
- Modify: `src/ui/menus.ts:40,57` (button + handler), `src/render/scene.ts:87,96` (key + condition)

**Interfaces:**
- Produces: `app.gridOn:boolean`, loaded from `cybercolony-grid` (`'1'` = on) where `app.saver` is loaded in `src/game/env.ts:17`; `GRID_KEY` exported there.

- [ ] **Step 1:** Add `<button class="b2 ghost" id="gridB" aria-pressed>Grid: on|off</button>` beside Sound, handler mirrors `saverB`.
- [ ] **Step 2:** Grid condition and groundKey use `app.gridOn||app.placing||app.editMode||app.fitting`.
- [ ] **Step 3:** `npm run build` passes; in the browser the switch toggles the grid and survives a reload.
- [ ] **Step 4:** Commit `Add a menu switch to keep the grid on`

### Task 3: Fit panel

**Files:**
- Create: `src/ui/fit.ts`
- Modify: `src/ui/sheets.ts:108-126` (Fit button after the Design picker, only when `picOf(b)`), the stylesheet holding `.b2` (panel position)

**Interfaces:**
- Consumes: `fits, fitKey, step, setFit, allLines` (Task 1), `designId, basePic` (Task 1), `centerOn`, `closeSheet`, `toast` from `src/game/env.ts`.
- Produces: `openFit(b)` / `app.fitting` (building or null).

- [ ] **Step 1:** `openFit(b)`: key fixed at start; current fit = stored fit or `{k,ax,ay,sy}` of `basePic(b)`; close sheet, `centerOn` the building's middle, zoom `app.cam.z=3`; fixed bottom panel with ◀ ▲ ▼ ▶, Smaller, Bigger, Flatter, Steeper, Fine/Coarse toggle, Reset (`setFit(key,null)`), Copy numbers, Done (removes panel, `app.fitting=null`, `makeThumbs()`).
- [ ] **Step 2:** Copy: `navigator.clipboard?.writeText(allLines())` → toast `Numbers copied`; if missing or rejected, show a read-only textarea in the panel with the text selected.
- [ ] **Step 3:** `npm run build` and `npm test` pass; in the browser: fit a Hangar, see every Hangar change, reload keeps it, Copy gives the line, Reset restores, no console errors.
- [ ] **Step 4:** Commit `Add the Fit picture panel`
