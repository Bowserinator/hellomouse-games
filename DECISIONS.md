# The Dark Forest - Design Decisions

## Rendering Backend
- Selected a spatial-culled Canvas 2D renderer with pre-baked offscreen high-resolution pixel-art sprite atlases (`imageSmoothingEnabled = false`) instead of WebGPU.
- Fleet sizes in The Dark Forest remain in the tens to low hundreds per match across 24 sectors; Canvas 2D keeps 60 FPS with crisp pixel edges across all desktop and mobile browsers without requiring WebGPU flags.

## Galaxy Layout & 2.5D Coordinates
- Sectors form a 6x4 2D macrogrid labeled `A1` through `F4` (columns `A`-`F`, rows `1`-`4`).
- Each star inside a sector has a 3D coordinate `(x, y, z)` rendered in 2.5D with vertical ecliptic stems and parallax depth cues. Unique star coordinates follow `<SECTOR>-<INDEX>` (e.g. `C2-3`).

## Turn / Real-Time Loop
- Each cycle alternates between a timed **Turn Phase** (default 35s) and a timed **Real-Time Phase** (default 25s).
- During Turn Phase, unused AP expires at phase end. Players spend AP on research, placing/progressing buildings and superweapons, coreworld relocation, AP donations, and queuing broadcasts/diplomacy. If all connected human players ready up, Turn Phase advances early.
- During Real-Time Phase, ships execute orders, factories produce units from Mass/Energy, weapons fire, superweapons travel, and players issue live unit orders (move, attack, reclaim, colonize, sabotage wormhole, IFF toggle, strategy launch).

## Coreworld & Dead-Hand
- Default setting is `self_destruct`: losing your designated Coreworld triggers any armed Dead-Hand strategy immediately, then eliminates the civilization.
- Host can switch to `debuff` in lobby settings, which applies a 50% AP/Mass/Energy penalty instead of instant elimination and allows designating a surviving colony.
- Coreworld relocation requires a target owned colony and 2 turns of AP investment before completing.

## Racial Traits & Loyalty Doctrines
- Lobby offers 4 selectable traits:
  - `Baseline`: Standard steady AP/Mass/Energy rates.
  - `Tech Explosion`: -20% base AP per turn, +115% burst AP every 3rd turn.
  - `Deep Listeners`: +30% telescope and gravitational wave sensor range.
  - `Void Forgers`: -15% building AP cost and +15% Mass extraction.
- Loyalty research unlocks one mutually exclusive doctrine:
  - `Radicalization`: Units cannot rebel and gain +15% weapon damage, but occasionally drift slightly off exact move waypoints.
  - `Honor`: +20% AP and resource income, with a small per-turn rebellion chance on distant low-garrison colonies.
  - `Pure Loyalty`: 100% loyalty with zero drift, at -10% Energy upkeep cost.

## Comms, Encryption, and Research Deception
- Each communication tech increases max broadcast character count (from 60 up to 240) and unlocks new transmission mediums (Targeted Radio, Solar Radio, Pulse Laser, Gravitational Wave, Neutrino).
- Private encrypted messages require a 2-step Key Exchange (`request` -> `accept`).
- Players may attach a truthful research share (35% AP discount on that tech) or a falsified share (appears identical until completion, then resets progress and reveals the deception).

## Lobby & Solo Play
- Lobby supports 1-8 human players plus optional AI bots so solo matches and multiplayer lobbies both work immediately.
- Host can start with at least 2 total civilizations (human + bots), or 1 player in sandbox mode if desired? Decision: require at least 2 total civilizations (human + bots) to start, and provide a one-click `Add Bot` button for the host.

## Experimental Page Migration
- Created `client/experimental.html` as a clone of `client/index.html`, moved `Datacenter Defense (WIP)` there, added `The Dark Forest` at the end, and added a top link to `experimental.html` on `client/index.html`.
