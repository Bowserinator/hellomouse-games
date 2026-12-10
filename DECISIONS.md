# The Dark Forest — Design Decisions

1. **Alternating Planning & Real-Time Phases**
   - Defaults to **90s Planning Phase** (with an `End Planning [Space]` ready-up button to advance immediately once all humans are ready) and **45s Real-Time Phase**; both timers are host-configurable in the lobby (`15–600s` / `15–300s`).
   - During Planning Phase the server only syncs on actions and phase transitions, keeping client inputs and dropdowns stable while the countdown runs smoothly locally.

2. **Configurable Square Galaxy & Halved Travel / Density**
   - Default galaxy is **18×18 sectors** (3× larger per dimension than the initial 6×4 layout) and host-configurable up to **100×100 sectors**, with host-configurable **Travel Speed Multiplier** and **System Sparsity Multiplier**.
   - Base ship speeds are halved and base average stars per sector is halved (`1.25` stars/sector at `1×` sparsity) so scouting, travel time, and stealth positioning carry real weight.
   - Star systems render as glowing pixel-art stars with 1–3 orbiting pixel-art planets and orbiting orbital stations; sector grids and minimaps are viewport-culled/cached for smooth performance up to `100×100`.

3. **Coreworld Resilience**
   - Coreworlds have **10× colony HP** (`4500` vs `450` base) and an integrated planetary defense battery dealing **5× Corvette damage** (`70` base, scaling with weapon technologies) within `175` units so lone raiding ships cannot snipe a homeworld.

4. **Floating Pannable Tech Tree & Interactive Map Pickers**
   - Tech Tree is a left-aligned floating window that can be dragged, resized, and panned across a unified node-graph with dashed horizontal section dividers (no tabs), persisting its layout in `localStorage`. Every tech and loyalty doctrine has a procedurally generated 24×24 pixel-art square icon.
   - Transmission target star, coordinate attachment, and Dead-Hand target star open an interactive galaxy map picker modal; Dead-Hand fleet selection opens a drag-box + `Shift`/`Ctrl` map picker modal; Research Data sharing reuses the pannable Tech Tree graph in pick mode.

5. **Unit Controls & UI Theme**
   - Right-clicking executes the sole applicable ship action immediately (e.g. Move Here) instead of opening a redundant menu; `Shift+Right-Click` queues multiple waypoints/targets, and `Shift+G` distributes selected ships across all queued targets (Spread Move).
   - Pure neutral-gray dark terminal theme (no dark blue) with 0px border-radius, custom square checkboxes, custom HTML color swatch dropdown, host-editable AI bot species, `localStorage` username/theme persistence, and a top-left `Rules` modal + `Other Games` navbar link.
