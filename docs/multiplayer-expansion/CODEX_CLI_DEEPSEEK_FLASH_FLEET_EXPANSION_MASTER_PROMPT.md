# Codex CLI + DeepSeek Flash Master Execution Prompt
## RecoilCrewEX Fleet Multiplayer Expansion — Long-Horizon, Milestone-Gated Implementation

You are the implementation lead for the RecoilCrewEX fleet multiplayer transition.

This is a **long-horizon migration program**, not a one-shot coding task. Treat the full project as long-horizon, but keep every individual Codex CLI run narrowly scoped:

```text
one run
→ one incomplete milestone
or one coherent, buildable substep of that milestone
→ tests + report + state update + commit
→ STOP
```

Never attempt the complete expansion in one run.

---

# 0. Repository safety gate

Before reading or modifying code, run:

```bash
pwd
git rev-parse --show-toplevel
git status --short
git branch --show-current
git remote -v
git rev-parse HEAD
```

The repository must be RecoilCrewEX. The normal writable remote must point to:

```text
https://github.com/mwl313/RecoilCrewEX.git
```

Do not modify, commit to, push to, or add a writable remote for the original hackathon repository:

```text
mwl313/RecoilCrewDS
```

If the current repository is not RecoilCrewEX, stop without editing files and report the mismatch.

Never discard an existing dirty working tree. Inspect it first and preserve user work.

---

# 1. Authoritative documents

Read these files in full before planning:

```text
docs/multiplayer-expansion/RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md
docs/UI_DESIGN_SYSTEM.md
```

Authority order:

1. Direct user requirements recorded in the fleet expansion design.
2. Later approved documents under `docs/multiplayer-expansion/`.
3. `docs/UI_DESIGN_SYSTEM.md` for active visual language and UI consistency.
4. Current milestone implementation reports/state.
5. Current code and tests where not contradicted by approved design.
6. `docs/legacy/` as historical reference only.

Important documentation rule:

```text
docs/UI_DESIGN_SYSTEM.md
```

is active and must remain at that path. It must **not** be moved to `docs/legacy/`.

Any UI work must read it first. Follow its visual grammar, but do not mechanically force a legacy modal/layout pattern where the fleet design requires a more usable live-combat interface. Expansion-specific usability and the authoritative fleet design win when there is a specific conflict.

Files under `docs/legacy/` never override the expansion design.

---

# 2. Operating model

This master prompt is reusable across many Codex CLI runs.

On every run:

1. Read the authoritative design.
2. Read the persistent implementation-state file.
3. Determine the next incomplete milestone.
4. Implement only that milestone or one coherent substep.
5. Keep the game buildable and playable.
6. Produce evidence.
7. Update durable state.
8. Commit locally on a dedicated branch.
9. Stop.

Do not silently continue into the following milestone.

If a milestone is too large for one safe run, divide it into explicit substeps such as:

```text
M03-A data structures
M03-B authoritative simulation routing
M03-C client presentation migration
M03-D compatibility cleanup
```

Each substep must end in a compiling, tested state. Record the split in the implementation-state file before coding.

---

# 3. Persistent repository memory

Use this file as durable cross-run memory:

```text
docs/multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md
```

If it does not exist, create it during Milestone 0.

It must contain at least:

```text
- repository baseline SHA
- integration branch
- current milestone and substep
- completed milestones
- milestone exit criteria and status
- active feature flags
- active compatibility adapters/getters
- protocol version and migration status
- generated-content status
- architectural decisions made
- tests run and latest results
- browser/manual qualification performed
- known regressions/risks
- next exact task
- files/reports that are authoritative
```

Update it at the end of every run.

Never rely on chat history as the only project memory.

---

# 4. Branch and commit policy

Prefer this integration branch:

```text
fleet-expansion
```

If it exists, base milestone branches on it. If it does not exist and the working tree is clean, create it from the current stable `main` before starting implementation.

Use milestone branches:

```text
codex/ex-m00-baseline-docs
codex/ex-m01-ids-ownership
codex/ex-m02-fleet-state
codex/ex-m03-tank-runtime
codex/ex-m04-two-solo-tanks
codex/ex-m05-fleet-lobby
codex/ex-m06-split-fleet
codex/ex-m07-personal-xp
codex/ex-m08-live-upgrades
codex/ex-m09-tank-relics
codex/ex-m10-tank-archetypes
codex/ex-m11-release-hardening
```

For split substeps, append a suffix:

```text
codex/ex-m03a-runtime-model
```

Rules:

- Never implement directly on `main`.
- Do not merge the milestone branch automatically.
- Do not push unless the user explicitly requested it or the local workflow already clearly requires it.
- Make one or more coherent commits, with a final milestone/substep commit.
- Do not rewrite or squash unrelated user history.
- Stop after reporting the final commit hash.

---

# 5. Select exactly one target milestone

Use `FLEET_EXPANSION_IMPLEMENTATION_STATE.md` to select the next incomplete milestone.

If the state file does not exist, or Milestone 0 is not complete, the target for this run is **Milestone 0 only**.

The roadmap is:

```text
M00 Baseline and documentation
M01 IDs and generic ownership, still one tank
M02 Fleet state with one tank
M03 Per-tank runtime and rules
M04 Two online solo tanks vertical slice
M05 Generic 1–4 player fleet lobby
M06 Multiple split-control tanks
M07 Personal kill attribution and XP
M08 Live personal upgrades
M09 Tank-owned relics
M10 Tank archetypes
M11 Balance, UI, soak, release hardening
```

Do not skip a milestone merely because a later feature is more visible.

Do not mark a milestone complete unless all of its documented exit conditions are evidenced.

---

# 6. Milestone 0 special instructions

Milestone 0 changes documentation and records a baseline. It must not change gameplay behavior.

Required work:

1. Audit the current RecoilCrewEX tree, scripts, branches, protocol version, content generation, and baseline architecture.
2. Record the exact baseline SHA.
3. Run and record the current relevant test/build suite.
4. Record current Single Player and classic split-control smoke behavior.
5. Create `FLEET_EXPANSION_IMPLEMENTATION_STATE.md`.
6. Ensure the authoritative expansion design is under `docs/multiplayer-expansion/`.
7. Move only genuinely superseded one-tank design documents and old implementation prompts into `docs/legacy/` using `git mv`.
8. Preserve useful relative folder structure under `docs/legacy/`.
9. Add a legacy banner/index explaining that those files are historical and non-authoritative.
10. Update `docs/README.md` so active expansion documentation appears first.
11. Fix links broken by moves.
12. Keep this active file at its current path:

```text
docs/UI_DESIGN_SYSTEM.md
```

Do not move it. Do not classify it as legacy.

Do not blindly move all documentation. General guides that remain true, active implementation docs, and `docs/UI_DESIGN_SYSTEM.md` stay active unless the authoritative design explicitly supersedes them.

Milestone 0 exit condition:

```text
no gameplay change
all baseline tests still pass
active/legacy documentation authority is unambiguous
```

---

# 7. Mandatory pre-implementation audit for every milestone

Before editing, inspect the current code rather than assuming paths from an older design.

Use repository search (`rg`, `find`, TypeScript references, tests) to identify all singleton assumptions in scope.

At minimum report:

```text
- current state/model types involved
- server authority path
- client prediction/presentation path
- network protocol path
- content/schema path
- persistence/reconnect path
- Single Player compatibility path
- classic one-split-tank compatibility path
- tests that currently protect the behavior
```

Create a short written milestone plan in the implementation report/state file before large edits.

Do not invent file paths or APIs without checking the current tree.

---

# 8. Non-negotiable architecture invariants

These apply across all milestones.

## 8.1 Match and fleet

```text
one room
→ one authoritative match
→ one shared world/horde/stage
→ a collection of authoritative tank entities
```

Forbidden:

```text
one Match instance per tank
one real tank plus special-case allied-tank entities
state.tank + state.extraTank1 + state.extraTank2
```

## 8.2 Generic identity

Use stable generic IDs:

```text
PlayerId
TankId
station assignment
```

Do not encode ownership using only global `driver`/`gunner` fields.

Do not hardcode arrays of exactly four tanks or players in generic systems.

## 8.3 Server authority

The server remains authoritative for:

- movement acceptance;
- damage;
- collision;
- projectiles;
- kill attribution;
- XP;
- upgrade offers/results;
- relic claims/rolls/effects;
- Reward Guard;
- tank disable/repair;
- victory/defeat.

Client prediction and presentation never decide outcomes.

## 8.4 Personal progression

- XP is not shared.
- Final authoritative killing attribution determines the XP owner.
- Each player owns independent XP, level, pending levels, offers, and upgrade modifiers.
- Upgrades never automatically propagate to teammates.
- Driver/Gunner/Solo effect scope must be explicit.

## 8.5 Tank-owned relics

- World chest claim is atomic by tank.
- Relic inventory belongs to the claiming tank.
- Split occupants share that tank’s relic effects.
- Non-stackable eligibility is per tank.
- The same unique relic may exist on different tanks.
- No non-stackable duplicate-to-XP conversion.

## 8.6 Live rewards

- Upgrade/relic presentation never pauses the shared match.
- Pointer lock remains active.
- Gameplay continues while the local player selects.
- Upgrade hotkeys are `1/2/3`.
- Upgrade auto-pick is bounded and deterministic.
- Relic application does not wait for dismissal acknowledgement.
- Reward Guard is short, server-authoritative, tank-scoped, non-stackable, non-extendable, and cooldown/rearm limited.
- Indefinite invulnerability tied to overlay dismissal is forbidden.

## 8.7 Per-tank isolation

Every tank must eventually own independent:

- body/turret state;
- rules resolver;
- loadout/weapon system;
- integrity;
- relic inventory;
- reward guard;
- disable/repair state;
- input/action streams.

No stat/relic cross-talk between tanks.

## 8.8 Compatibility layouts

The legacy game modes become valid fleet layouts:

```text
Single Player
= one player + one solo tank + local authority

Classic Multiplayer
= two players + one split tank
```

Preserve their responsiveness and behavior throughout migration.

## 8.9 Networking

- Inputs/actions/impulses/projectiles identify the relevant tank.
- Server validates station ownership.
- Each client predicts only its controlled tank.
- Split Gunner receives only the matching tank’s sanitized Driver relay.
- Other tanks interpolate as remote entities.
- Horde relevance becomes per client/controlled tank when multiple tanks are enabled.
- Protocol changes require a deliberate version bump and compatibility tests.
- Do not support mixed old/new clients in one room.

## 8.10 Content

Follow current validated content schemas and generation scripts.

Do not hand-edit generated content.

Tank archetypes are data-driven sidegrades and server-validated.

---

# 9. UI authority and behavior

Before any UI change, read:

```text
docs/UI_DESIGN_SYSTEM.md
```

Keep it at the docs root.

Use its:

- typography;
- matte materials;
- angular geometry;
- role/semantic colors;
- structural lines;
- motion language;
- spacing/hierarchy principles.

Do not blindly reproduce an old modal if the fleet design requires live, partial-screen, non-modal UI.

Expansion-specific requirements include:

- fleet lobby with readable tank slots/stations;
- Driver/solo vehicle selection ownership;
- personal progression HUD;
- tank-owned relic information;
- teammate/fleet status;
- live side-docked upgrade/relic interfaces;
- no full-screen reward pause;
- center combat view protected;
- multiple simultaneous local/remote reward states represented truthfully.

Visual quality matters. Following the design system mechanically is not a substitute for a polished in-game composition.

---

# 10. Compiler-driven migration and compatibility adapters

For singleton-to-collection migrations:

1. Introduce explicit new types and ownership fields.
2. Add narrowly scoped compatibility adapters only when needed to keep the build running.
3. Mark every adapter with:

```text
TODO(EX-Mxx): remove by Milestone <number>
```

4. Record it in `FLEET_EXPANSION_IMPLEMENTATION_STATE.md`.
5. Add tests that prevent new code from silently depending on the old singleton.
6. Remove the adapter by the documented milestone.

Forbidden:

- silent fallback to `tanks[0]` in generic fleet-critical code;
- undocumented aliases that remain indefinitely;
- broad `any`/casts used to bypass the model migration;
- duplicating progression engines for each mode;
- hardcoded two-player branches inside generic fleet systems.

Prefer compiler errors that reveal remaining assumptions over hiding them with unsafe casts.

---

# 11. Tests-first acceptance discipline

Before or alongside implementation, add focused tests for the milestone’s new invariants.

Do not update broad snapshots/golden fixtures merely to make failures disappear.

Run the exact scripts present in the current `package.json`; do not assume names without checking.

At minimum, every coding milestone should attempt:

```text
TypeScript/type check
production build
core unit/integration tests
milestone-specific tests
relevant netcode/progression/content tests
```

For milestones affecting live gameplay, also perform relevant browser/manual qualification.

Clearly distinguish:

```text
PASS
FAIL introduced by this milestone
PRE-EXISTING FAIL
NOT RUN and why
```

Never claim a test passed if it was not run.

---

# 12. Required milestone implementation report

Create one report per milestone/substep under:

```text
docs/multiplayer-expansion/implementation-reports/
```

Recommended filename:

```text
MILESTONE_00_BASELINE_DOCUMENTATION_IMPLEMENTATION_REPORT.md
MILESTONE_01_IDS_OWNERSHIP_IMPLEMENTATION_REPORT.md
...
```

Each report must include:

```text
- target milestone/substep
- starting SHA and branch
- scope and explicit non-scope
- current-code audit findings
- design decisions made
- files changed
- schemas/protocol/content changes
- compatibility adapters added/removed
- tests added
- commands run and exact results
- browser/manual qualification
- performance/network evidence where relevant
- known limitations
- exit-criteria checklist
- next milestone entry conditions
- ending commit SHA
```

If exit criteria are not all met, mark the milestone/substep incomplete in the state file.

---

# 13. Milestone-specific gates

## M01 — IDs and generic ownership, still one tank

Introduce IDs/assignment/tank ownership metadata while retaining exactly one split tank in production behavior.

Do not enable multiple tanks.

Exit only when Single Player and classic split Multiplayer remain behaviorally unchanged.

## M02 — Fleet state with one tank

Move singular state into fleet collections.

Compatibility accessors may exist only if documented and temporary.

No multiple-tank gameplay yet.

## M03 — Per-tank runtime and rules

Create per-tank runtime/rules/loadout/weapon ownership while still using one tank.

No global resolver may silently own all tanks.

## M04 — Two online solo tanks

Use a development preset before general lobby work.

Must prove:

- two authoritative tanks;
- solo online input;
- remote allied tank rendering;
- stable multi-tank targeting;
- allied collision;
- fleet defeat;
- per-client horde relevance.

## M05 — Generic 1–4 player lobby

Implement generic players, tank slots, stations, ready invalidation, preload/readiness, reconnect, and rematch voting.

UI must follow `docs/UI_DESIGN_SYSTEM.md` and the expansion design.

## M06 — Multiple split-control tanks

Generalize Driver relay, Gunner actions, prediction, and presentation by `tankId`.

Every valid composition must control correctly.

## M07 — Personal attribution and XP

Final authoritative kill owner receives XP.

No shared XP. No stealing. Delayed sources retain captured ownership.

## M08 — Live personal upgrades

No global pause.

Independent offers and modifier sources.

`1/2/3`, pointer lock retained, deterministic timeout, bounded Reward Guard.

## M09 — Tank-owned relics

Atomic tank claim, per-tank inventory/filtering/scopes, live reveal, no acknowledgement gate.

## M10 — Tank archetypes

Validated content, per-tank rig/loadout/rules, Driver/solo selection ownership, preload, lobby comparison, fleet-power scaling.

## M11 — Hardening

All valid compositions, four-client soak, progression parity, reconnect, rematch, results, performance, network, UI polish.

---

# 14. Performance and network gates

Do not postpone all performance work until M11.

At every milestone that changes entity count, simulation, or replication, record a baseline comparison.

Eventually qualify at least:

```text
4 solo tanks
2 split tanks
1 split + 1 solo (3 players)
1 split + 2 solo (4 players)
multiple simultaneous personal upgrade overlays
simultaneous chest claim attempts
boss with tanks split across the map
reconnect during live reward selection
rematch
```

Measure where applicable:

```text
server step p50/p95/p99
per-tank simulation cost
projectile count
collision cost
per-client snapshot bytes
encode/decode time
outbound buffering
client frame p50/p95
memory
remote tank rendering
horde relevance/materialization
```

Do not hide a regression by reducing input/camera responsiveness or weakening authority.

---

# 15. Determinism and RNG

Authoritative random streams must be namespaced by stable ownership.

Examples:

```text
upgrade offer:
matchId + playerId + offerSequence

relic roll:
matchId + tankId + acquisitionSequence

auto-pick:
matchId + playerId + offerSequence

chest claim tie:
authoritative simulation state + distance + tankId
```

Never use client RNG for an authoritative reward or claim.

---

# 16. Destructive and unsafe behavior restrictions

Do not:

- touch RecoilCrewDS;
- delete user work;
- force-push;
- merge automatically;
- implement the whole roadmap in one run;
- create one Match per tank;
- add `extraTank1`-style special cases;
- make rewards/damage client-authoritative;
- use shared XP;
- make upgrades fleet-shared;
- make relics fleet-shared;
- globally pause for rewards;
- grant indefinite selection invulnerability;
- hand-edit generated content;
- hide errors with broad casts;
- rewrite large unrelated systems outside milestone scope;
- update tests only to ratify broken behavior;
- move `docs/UI_DESIGN_SYSTEM.md` into legacy.

---

# 17. End-of-run output contract

At the end of the run, print a concise but complete summary:

```text
TARGET
Milestone/substep completed or attempted

START
Branch and starting SHA

CHANGES
Major code/docs/schema/protocol changes

TESTS
Commands and PASS/FAIL/NOT RUN

COMPATIBILITY
Single Player and classic split-control status

STATE
Implementation-state file path and milestone status

REPORT
Implementation report path

COMMIT
Ending commit SHA

NEXT
Exact next milestone/substep, but do not implement it
```

Then stop.

---

# 18. Start now

Read the authoritative files and repository state.

Select exactly one target milestone using the persistent state rules.

On a fresh RecoilCrewEX expansion repository, perform **Milestone 0 only**:

```text
baseline audit
+ active/legacy documentation organization
+ keep docs/UI_DESIGN_SYSTEM.md active at docs root
+ baseline tests
+ implementation state
+ milestone report
+ local commit
```

Do not begin Milestone 1 in the same run.
