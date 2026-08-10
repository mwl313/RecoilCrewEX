# RecoilCrewEX — Documentation Index

## Authoritative expansion documents

RecoilCrewEX is transitioning from the original one-tank architecture to the
Fleet Multiplayer architecture. These documents are authoritative and take
priority over everything in `docs/legacy/`:

- [Fleet Multiplayer Expansion Design](multiplayer-expansion/RECOILCREW_EX_FLEET_MULTIPLAYER_EXPANSION_DESIGN.md) — authoritative product and architecture specification (1–4 players, 1–4 tanks, solo/split control, personal progression, tank-owned relics, live rewards).
- [Fleet Expansion Master Execution Prompt](multiplayer-expansion/CODEX_CLI_DEEPSEEK_FLASH_FLEET_EXPANSION_MASTER_PROMPT.md) — authoritative engineering methodology and milestone gates.
- [Fleet Expansion Implementation State](multiplayer-expansion/FLEET_EXPANSION_IMPLEMENTATION_STATE.md) — durable cross-run memory: current milestone, compatibility adapters, tests, qualification, and next task.
- [Milestone Implementation Reports](multiplayer-expansion/implementation-reports/) — one report per completed milestone/substep.

## Active design systems and guides

- [UI Design System](UI_DESIGN_SYSTEM.md) — active visual-format contract. This file must remain at `docs/UI_DESIGN_SYSTEM.md`; it is not legacy.
- [Architecture overview](guides/ARCHITECTURE.md)
- [Content authoring guide](guides/CONTENT_AUTHORING_GUIDE.md)
- [Network rules](guides/NETWORK_RULES.md)
- [Single Player mode guide](guides/SINGLE_PLAYER_MODE_GUIDE.md)
- [Deployment guide](guides/DEPLOYMENT.md)
- [Smoke test](guides/SMOKE_TEST.md)
- [Asset guide](guides/ASSET_GUIDE.md)
- [Tank rig and weapon socket guide](guides/TANK_RIG_AND_WEAPON_SOCKET_GUIDE.md)
- [Adding an enemy](guides/ADDING_AN_ENEMY.md), [adding a weapon](guides/ADDING_A_WEAPON.md), [adding an item/effect](guides/ADDING_AN_ITEM_OR_EFFECT.md), [adding a game mode](guides/ADDING_A_GAME_MODE.md)
- [Cannon charge authoring guide](guides/CANNON_CHARGE_AUTHORING_GUIDE.md)
- [Combat contact rules](guides/COMBAT_CONTACT_RULES.md)
- [Dramatic terrain profile authoring](guides/DRAMATIC_TERRAIN_PROFILE_AUTHORING.md)
- [UI visual rework design](ui/RECOIL_CREW_UI_VISUAL_REWORK_DESIGN.md) and [UI workflow](ui/RECOIL_CREW_UI_WORKFLOW.md)

## Legacy archive

Pre-RecoilCrewEX one-tank design documents, milestone reports, and old
implementation prompts are retained for historical reference under
[`docs/legacy/`](legacy/README.md). They do not override documents in
`docs/multiplayer-expansion/`.
