# Picture fit editor and grid switch (short design)

## Why
The owner wants to fit new building pictures to their grid square themselves, instead of
sending each picture to Claude to measure. They also want the grid visible whenever they like.

## Goals
- Fit the picture of one building design (type + design, e.g. Hangar "New") so its platform
  sits on its tiles: move it, scale it, squash it flatter or steeper.
- See the result live on the map, on every building with that design.
- Keep the fits on this device; a "Copy numbers" button gives text to send to Claude, who
  writes them into the game for everyone.
- A menu switch "Grid: on/off", remembered on the device.

## Non-goals
- Fits do not go into saves or to other players.
- No dragging the picture with a finger (it would fight the map's own panning); buttons only.
- Drawn ("Classic") designs cannot be fitted, only pictures.

## Approaches
- **A. Saved on the device only** (picked): quick, works on the iPhone too, numbers go to
  Claude by copy and paste.
- B. Saved straight into the project through the dev server: no round trip, but PC/dev only.
- C. An editor for every player, saved in their game: players would fit pictures, not the owner.

## Design
- Building sheet, under **Design**: a **Fit picture** button when the design is a picture.
- It closes the sheet, centres and zooms on the building, turns the grid on, and shows a
  small panel: arrows to move (◀ ▲ ▼ ▶), **Smaller / Bigger**, **Flatter / Steeper**,
  a fine/coarse step toggle, **Reset**, **Copy numbers**, **Done**.
- A fit is stored as changes to the picture's numbers (k, ax, ay, sy) per type + design in
  localStorage, and applied wherever that picture is drawn, so its height, tap area and
  design-menu preview follow.
- "Copy numbers" copies one line per fitted design, e.g. `hangar painted: k=0.1176 ax=576 ay=432 sy=0.911`.
- Grid: `Grid: on/off` button next to Sound and Battery saver; the existing grid is drawn
  when the switch is on, or while placing or in edit mode as today.

## Left to the builder
Step sizes, panel styling (reuse the existing button styles), the storage key names.
