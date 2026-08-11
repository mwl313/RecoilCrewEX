import { test, expect, type Page, type BrowserContext, type Browser } from '@playwright/test';

/**
 * F7 qualification browser matrix. Real multi-page / multi-context clients
 * verify all eight fleet layouts plus live progression, reward selection
 * while fighting, XP shard ownership→neutral collection, rematch voting,
 * reconnect-during-reward, allied cannon, and high-speed collision.
 *
 * Layout servers:
 * - 8091 one-solo, 8092 three-solo, 8093 split-two-solo, 8095 two-solo
 *   (FLEET_DEV_PRESET test servers).
 * - 8094 lobby presets (sharedCrew / mixedCrew / twoCrews / fullSquadron).
 * - 8096 mainStage + ALLOW_TEST_DAMAGE for scenario hooks.
 */

const ONE_SOLO_URL = 'http://localhost:8091/?test=1';
const THREE_SOLO_URL = 'http://localhost:8092/?test=1';
const SPLIT_TWO_SOLO_URL = 'http://localhost:8093/?test=1';
const LOBBY_URL = 'http://localhost:8094/?test=1';
const TWO_SOLO_URL = 'http://localhost:8095/?test=1';
const QUAL_URL = 'http://localhost:8096/?test=1';

async function boot(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.click('#screen-boot');
  await page.locator('#screen-main').waitFor({ state: 'visible', timeout: 30000 });
}

async function openLobby(page: Page, mode: 'create' | 'join', code?: string): Promise<string | null> {
  await page.click('#screen-main [data-act="multiplayer"]');
  if (mode === 'create') {
    await page.click('#screen-main [data-act="create"]');
  } else {
    await page.click('#screen-main [data-act="join"]');
    await page.fill('#join-code', code ?? '');
    await page.click('#join-go');
  }
  await page.waitForFunction(() => {
    const w = window as unknown as { __recoil: { lobby: { state(): unknown } } };
    return w.__recoil.lobby.state() !== null;
  }, undefined, { timeout: 30000 });
  if (mode === 'create') {
    return page.evaluate(() => (window as unknown as { __recoil: { code(): string } }).__recoil.code());
  }
  return null;
}

async function applyPreset(page: Page, label: string, preset: string, tankCount: number): Promise<void> {
  await page.click(`button:has-text("${label}")`);
  await page.waitForFunction(
    ({ preset, tankCount }) => {
      const s = (window as unknown as {
        __recoil: { lobby: { state(): { fleet?: { preset: string; tanks: unknown[] } } } };
      }).__recoil.lobby.state();
      return s?.fleet?.preset === preset && s.fleet.tanks.length === tankCount;
    },
    { preset, tankCount },
    { timeout: 20000 },
  );
}

async function claim(page: Page, tankId: number, station: string): Promise<void> {
  // The preset row can overlap station cards in some viewports; dispatch the
  // click directly on the claim button (same UI action, no pointer overlay).
  await page.evaluate(
    ({ tankId, station }) => {
      const btn = document.getElementById(`claim-${tankId}-${station}`) as HTMLButtonElement | null;
      if (!btn) throw new Error(`claim button missing: ${tankId}:${station}`);
      btn.click();
    },
    { tankId, station },
  );
  await page.waitForFunction(
    ({ tankId, station }) => {
      const w = window as unknown as {
        __recoil: {
          lobby: {
            state(): { players: Array<{ playerId: string; tankId: number | null; station: string | null }> };
            playerId(): string;
          };
        };
      };
      const me = w.__recoil.lobby.playerId();
      return w.__recoil.lobby.state().players.some(
        (p) => p.playerId === me && p.tankId === tankId && p.station === station,
      );
    },
    { tankId, station },
    { timeout: 20000 },
  );
}

async function ready(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __recoil: { ready(): void } }).__recoil.ready());
}

async function waitRunning(page: Page, tankId: number, station: string): Promise<void> {
  try {
    await page.waitForFunction(
      ({ tankId, station }) => {
        const r = window as unknown as {
          __recoil: {
            state(): { phase: string } | null;
            tankId(): number;
            station(): string | null;
          };
        };
        return r.__recoil.state()?.phase === 'running' && r.__recoil.tankId() === tankId && r.__recoil.station() === station;
      },
      { tankId, station },
      { timeout: 60000 },
    );
  } catch (error) {
    const diag = await page.evaluate(() => {
      const r = (window as unknown as {
        __recoil: {
          state(): { phase: string | null } | null;
          flow(): string;
          tankId(): number;
          station(): string | null;
          role(): string;
          lobby: { state(): { players?: Array<Record<string, unknown>>; fleet?: { tanks?: Array<Record<string, unknown>> } } | null };
        };
      }).__recoil;
      const lobby = r.lobby.state();
      return {
        phase: r.state()?.phase ?? null,
        flow: r.flow(),
        tankId: r.tankId(),
        station: r.station(),
        role: r.role(),
        lobbyPlayers: lobby?.players ?? null,
        lobbyTanks: lobby?.fleet?.tanks ?? null,
      };
    });
    throw new Error(
      `waitRunning(tankId=${tankId}, station=${station}) failed: ${JSON.stringify(diag)}`,
      { cause: error },
    );
  }
}

async function waitMarkers(page: Page, count: number, colorIds: string[]): Promise<void> {
  await page.waitForFunction(
    ({ count, colorIds }) => {
      const ms = (window as unknown as {
        __recoil: { markers(): Array<{ tankId: number; colorId: string }> };
      }).__recoil.markers();
      return ms.length === count && colorIds.every((id) => ms.some((m) => m.colorId === id));
    },
    { count, colorIds },
    { timeout: 60000 },
  );
}

async function tankPos(page: Page, tankId: number): Promise<{ x: number; y: number; z: number }> {
  return page.evaluate((tankId) => {
    const s = (window as unknown as { __recoil: { state(): { fleet: { tanks: Array<{ id: number; body: { x: number; y: number; z: number } }> } } } }).__recoil.state();
    const t = s?.fleet?.tanks?.find((e) => e.id === tankId);
    return t ? { x: t.body.x, y: t.body.y, z: t.body.z } : { x: NaN, y: NaN, z: NaN };
  }, tankId);
}

async function driveFor(page: Page, tankId: number, ms = 1200): Promise<{ x: number; z: number }> {
  await page.evaluate(() => {
    (window as unknown as { __recoil: { input(role: string, data: unknown): void } }).__recoil.input('driver', {
      throttle: 1,
      steer: 0,
      dashPressed: false,
      jumpPressed: false,
    });
  });
  await page.waitForTimeout(ms);
  await page.evaluate(() => {
    (window as unknown as { __recoil: { input(role: string, data: unknown): void } }).__recoil.input('driver', {
      throttle: 0,
      steer: 0,
      dashPressed: false,
      jumpPressed: false,
    });
  });
  const moved = await page.evaluate((tankId) => {
    const s = (window as unknown as { __recoil: { state(): { fleet: { tanks: Array<{ id: number; body: { x: number; z: number } }> } } } }).__recoil.state();
    const t = s?.fleet?.tanks?.find((e) => e.id === tankId);
    return t ? { x: t.body.x, z: t.body.z } : { x: NaN, z: NaN };
  }, tankId);
  return moved;
}

async function pages(browser: Browser, count: number, url: string): Promise<Array<{ ctx: BrowserContext; page: Page }>> {
  const out: Array<{ ctx: BrowserContext; page: Page }> = [];
  for (let i = 0; i < count; i++) {
    const ctx = await browser.newContext();
    out.push({ ctx, page: await ctx.newPage() });
  }
  for (const entry of out) await boot(entry.page, url);
  return out;
}

function closeAll(entries: Array<{ ctx: BrowserContext; page: Page }>): Promise<unknown> {
  return Promise.all(entries.map((e) => e.ctx.close().catch(() => undefined)));
}

async function createJoin(entries: Array<{ ctx: BrowserContext; page: Page }>): Promise<string> {
  const host = entries[0].page;
  const code = await openLobby(host, 'create') ?? '';
  for (const entry of entries.slice(1)) {
    await openLobby(entry.page, 'join', code);
  }
  return code;
}

async function readyAll(entries: Array<{ ctx: BrowserContext; page: Page }>): Promise<void> {
  for (const entry of entries) await ready(entry.page);
}

/** Host applies a preset first so joiners auto-fill the open stations. */
async function createPresetJoin(
  entries: Array<{ ctx: BrowserContext; page: Page }>,
  label: string,
  preset: string,
  tankCount: number,
  hostClaim?: { tankId: number; station: string },
): Promise<void> {
  const host = entries[0].page;
  const code = await openLobby(host, 'create') ?? '';
  // Apply the preset before joiners arrive so every open station is filled
  // automatically in order (and the room never fills up under sharedCrew).
  await applyPreset(host, label, preset, tankCount);
  // When the host's station type changes (driver → solo), claim explicitly
  // before joiners take the first open slots.
  if (hostClaim) await claim(host, hostClaim.tankId, hostClaim.station);
  for (const entry of entries.slice(1)) {
    await openLobby(entry.page, 'join', code);
  }
  await readyAll(entries);
}

// ---------------------------------------------------------------------------
// Eight-layout matrix
// ---------------------------------------------------------------------------

test('matrix 1 Solo: one tank drives; no marker (single-tank multiplayer)', async ({ browser }) => {
  const entries = await pages(browser, 1, ONE_SOLO_URL);
  await openLobby(entries[0].page, 'create');
  await ready(entries[0].page);
  await waitRunning(entries[0].page, 0, 'solo');
  await waitMarkers(entries[0].page, 0, []);
  const moved = await driveFor(entries[0].page, 0);
  expect(Number.isFinite(moved.x)).toBe(true);
  await closeAll(entries);
});

test('matrix 1 Split: shared tank, driver + gunner; no marker (single-tank multiplayer)', async ({ browser }) => {
  const entries = await pages(browser, 2, LOBBY_URL);
  await createJoin(entries);
  await readyAll(entries);
  await waitRunning(entries[0].page, 0, 'driver');
  await waitRunning(entries[1].page, 0, 'gunner');
  await waitMarkers(entries[0].page, 0, []);
  await waitMarkers(entries[1].page, 0, []);
  await closeAll(entries);
});

test('matrix 2 Solo: two independent tanks, blue + violet markers', async ({ browser }) => {
  const entries = await pages(browser, 2, TWO_SOLO_URL);
  await createJoin(entries);
  await readyAll(entries);
  await waitRunning(entries[0].page, 0, 'solo');
  await waitRunning(entries[1].page, 1, 'solo');
  await waitMarkers(entries[0].page, 2, ['fleet-blue', 'fleet-violet']);
  await waitMarkers(entries[1].page, 2, ['fleet-blue', 'fleet-violet']);
  await closeAll(entries);
});

test('matrix Split + Solo: mixed crew with two markers', async ({ browser }) => {
  const entries = await pages(browser, 3, LOBBY_URL);
  await createPresetJoin(entries, 'MIXED CREW', 'mixedCrew', 2);
  await waitRunning(entries[0].page, 0, 'driver');
  await waitRunning(entries[1].page, 0, 'gunner');
  await waitRunning(entries[2].page, 1, 'solo');
  await waitMarkers(entries[0].page, 2, ['fleet-blue', 'fleet-violet']);
  await closeAll(entries);
});

test('matrix 3 Solo: three independent tanks, three markers', async ({ browser }) => {
  const entries = await pages(browser, 3, THREE_SOLO_URL);
  await createJoin(entries);
  await readyAll(entries);
  await waitRunning(entries[0].page, 0, 'solo');
  await waitRunning(entries[1].page, 1, 'solo');
  await waitRunning(entries[2].page, 2, 'solo');
  await waitMarkers(entries[0].page, 3, ['fleet-blue', 'fleet-violet', 'fleet-lime']);
  await closeAll(entries);
});

test('matrix 2 Split: two crews, two shared builds, two markers', async ({ browser }) => {
  const entries = await pages(browser, 4, LOBBY_URL);
  await createPresetJoin(entries, 'TWO CREWS', 'twoCrews', 2);
  await waitRunning(entries[0].page, 0, 'driver');
  await waitRunning(entries[1].page, 0, 'gunner');
  await waitRunning(entries[2].page, 1, 'driver');
  await waitRunning(entries[3].page, 1, 'gunner');
  await waitMarkers(entries[0].page, 2, ['fleet-blue', 'fleet-violet']);
  await closeAll(entries);
});

test('matrix Split + 2 Solo: one crew plus two solo tanks, three markers', async ({ browser }) => {
  const entries = await pages(browser, 4, SPLIT_TWO_SOLO_URL);
  await createJoin(entries);
  await readyAll(entries);
  await waitRunning(entries[0].page, 0, 'driver');
  await waitRunning(entries[1].page, 0, 'gunner');
  await waitRunning(entries[2].page, 1, 'solo');
  await waitRunning(entries[3].page, 2, 'solo');
  await waitMarkers(entries[0].page, 3, ['fleet-blue', 'fleet-violet', 'fleet-lime']);
  await closeAll(entries);
});

test('matrix 4 Solo: full squadron, four markers', async ({ browser }) => {
  const entries = await pages(browser, 4, LOBBY_URL);
  await createPresetJoin(entries, 'FULL SQUADRON', 'fullSquadron', 4, { tankId: 0, station: 'solo' });
  await waitRunning(entries[0].page, 0, 'solo');
  await waitRunning(entries[1].page, 1, 'solo');
  await waitRunning(entries[2].page, 2, 'solo');
  await waitRunning(entries[3].page, 3, 'solo');
  await waitMarkers(entries[0].page, 4, ['fleet-blue', 'fleet-violet', 'fleet-lime', 'fleet-magenta']);
  await closeAll(entries);
});

// ---------------------------------------------------------------------------
// Scenario coverage (8096 mainStage + test damage hooks)
// ---------------------------------------------------------------------------

async function startDualSolo(entries: Array<{ ctx: BrowserContext; page: Page }>): Promise<void> {
  await createPresetJoin(entries, 'DUAL ASSAULT', 'dualAssault', 2, { tankId: 0, station: 'solo' });
  await waitRunning(entries[0].page, 0, 'solo');
  await waitRunning(entries[1].page, 1, 'solo');
}

test('split crew shares tank progression and selects while fighting', async ({ browser }) => {
  const entries = await pages(browser, 2, QUAL_URL);
  await createJoin(entries);
  await readyAll(entries);
  await waitRunning(entries[0].page, 0, 'driver');
  await waitRunning(entries[1].page, 0, 'gunner');

  await entries[0].page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { grantTankXp(v: number): void } } }).__recoil.fleetTest.grantTankXp(30),
  );
  const offerSeen = (page: Page) =>
    page.waitForFunction(() => {
      const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
      const tank = s?.fleet?.tanks?.[0];
      return tank?.progression?.totalXpCollected > 0 && tank.progression.activeLevelUp && s.matchFlow === 'playing' && s.phase === 'running';
    }, undefined, { timeout: 30000 });
  await offerSeen(entries[0].page);
  await offerSeen(entries[1].page);

  const dView = await entries[0].page.evaluate(() =>
    (window as unknown as { __recoil: { state(): any } }).__recoil.state().fleet.players[0].progression.totalXpCollected,
  );
  const gView = await entries[1].page.evaluate(() =>
    (window as unknown as { __recoil: { state(): any } }).__recoil.state().fleet.players[1].progression.totalXpCollected,
  );
  expect(gView).toBe(dView);

  await entries[0].page.evaluate(() =>
    (window as unknown as { __recoil: { testHealTank(): void } }).__recoil.testHealTank(),
  );
  const before = await tankPos(entries[0].page, 0);
  await driveFor(entries[0].page, 0, 1000);
  const after = await tankPos(entries[0].page, 0);
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.3);

  await entries[0].page.evaluate(() =>
    (window as unknown as { __recoil: { testHealTank(): void } }).__recoil.testHealTank(),
  );
  await entries[0].page.evaluate(() =>
    (window as unknown as { __recoil: { progression: { submitUpgrade(i: number): void } } }).__recoil.progression.submitUpgrade(0),
  );
  await entries[1].page.evaluate(() =>
    (window as unknown as { __recoil: { progression: { submitUpgrade(i: number): void } } }).__recoil.progression.submitUpgrade(0),
  );
  for (const entry of entries) {
    try {
      await entry.page.waitForFunction(() => {
        const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
        const tank = s?.fleet?.tanks?.[0];
        return tank?.progression?.levelUpOffersCompleted === 1 && !tank.progression.activeLevelUp;
      }, undefined, { timeout: 30000 });
    } catch (error) {
      const diag = await entry.page.evaluate(() => {
        const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
        return {
          tank0: s?.fleet?.tanks?.[0]?.progression ?? null,
          players: s?.fleet?.players?.map((p: { playerId: string; progression: unknown }) => ({
            playerId: p.playerId,
            progression: p.progression,
          })) ?? null,
          matchFlow: s?.matchFlow ?? null,
          phase: s?.phase ?? null,
        };
      });
      throw new Error(`split upgrade resolution failed: ${JSON.stringify(diag)}`, { cause: error });
    }
  }
  await closeAll(entries);
});

test('two solo tanks get concurrent offers, select, and keep driving', async ({ browser }) => {
  const entries = await pages(browser, 2, QUAL_URL);
  await startDualSolo(entries);
  const [a, b] = entries;
  await a.page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { grantTankXp(v: number): void } } }).__recoil.fleetTest.grantTankXp(100),
  );
  await b.page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { grantTankXp(v: number): void } } }).__recoil.fleetTest.grantTankXp(100),
  );
  const offerA = await a.page.waitForFunction(() => {
    const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
    return s?.fleet?.tanks?.[0]?.progression?.activeLevelUp?.offerId ?? null;
  }, undefined, { timeout: 30000 });
  const offerB = await b.page.waitForFunction(() => {
    const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
    return s?.fleet?.tanks?.[1]?.progression?.activeLevelUp?.offerId ?? null;
  }, undefined, { timeout: 30000 });
  expect(offerA).toBeTruthy();
  expect(offerB).toBeTruthy();
  expect(offerA).not.toBe(offerB);

  const beforeA = await tankPos(a.page, 0);
  const beforeB = await tankPos(b.page, 1);
  await driveFor(a.page, 0, 1000);
  await driveFor(b.page, 1, 1000);
  const afterA = await tankPos(a.page, 0);
  const afterB = await tankPos(b.page, 1);
  expect(Math.hypot(afterA.x - beforeA.x, afterA.z - beforeA.z)).toBeGreaterThan(0.3);
  expect(Math.hypot(afterB.x - beforeB.x, afterB.z - beforeB.z)).toBeGreaterThan(0.3);

  for (const entry of entries) {
    await entry.page.evaluate(() =>
      (window as unknown as { __recoil: { progression: { submitUpgrade(i: number): void } } }).__recoil.progression.submitUpgrade(0),
    );
  }
  for (const entry of entries) {
    await entry.page.waitForFunction(() => {
      const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
      return s?.fleet?.tanks?.every(
        (t: { progression: { levelUpOffersCompleted: number; activeLevelUp: unknown } }) =>
          t.progression.levelUpOffersCompleted >= 1 && !t.progression.activeLevelUp,
      );
    }, undefined, { timeout: 30000 });
  }
  await closeAll(entries);
});

test('XP shard locks to owner tank then neutralizes for any collector', async ({ browser }) => {
  const entries = await pages(browser, 2, QUAL_URL);
  await startDualSolo(entries);
  const [a, b] = entries;

  await a.page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { teleportTank(x: number, z: number): void } } }).__recoil.fleetTest.teleportTank(-18, 0),
  );
  await b.page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { teleportTank(x: number, z: number): void } } }).__recoil.fleetTest.teleportTank(10, 0),
  );
  await a.page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { spawnXpShard(v: number, x?: number, z?: number): void } } }).__recoil.fleetTest.spawnXpShard(1, 4, 0),
  );
  const anyShardSeen = (page: Page) =>
    page.waitForFunction(() => {
      const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
      return (s?.xpShards?.length ?? 0) > 0;
    }, undefined, { timeout: 30000 });
  await anyShardSeen(a.page);
  await anyShardSeen(b.page);
  const shardSeen = (page: Page) =>
    page.waitForFunction(() => {
      const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
      return s?.xpShards?.some((sh: { ownerTankId: number | null }) => sh.ownerTankId === 0);
    }, undefined, { timeout: 30000 });
  await shardSeen(a.page);
  await shardSeen(b.page);
  const shardStillThere = await b.page.evaluate(() => {
    const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
    return s.xpShards.some((sh: { ownerTankId: number | null }) => sh.ownerTankId === 0);
  });
  expect(shardStillThere).toBe(true);

  // Tank 1 cannot collect while locked.
  await b.page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { teleportTank(x: number, z: number): void } } }).__recoil.fleetTest.teleportTank(4, 0),
  );
  await b.page.waitForTimeout(1500);
  const stillLocked = await b.page.evaluate(() => {
    const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
    return s.xpShards.some((sh: { ownerTankId: number | null }) => sh.ownerTankId === 0);
  });
  expect(stillLocked).toBe(true);

  // Wait out the authored 8s lock while keeping the collector repaired and
  // standing on the shard; the instant it neutralizes the collector takes it.
  let collected = false;
  for (let i = 0; i < 20 && !collected; i++) {
    await b.page.evaluate(() => {
      const r = (window as unknown as {
        __recoil: { fleetTest: { repairTank(): void; teleportTank(x: number, z: number): void } };
      }).__recoil;
      r.fleetTest.repairTank();
      r.fleetTest.teleportTank(4, 0);
    });
    await b.page.waitForTimeout(1200);
    collected = await b.page.evaluate(() => {
      const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
      return s.fleet.tanks[1].progression.totalXpCollected > 0;
    });
  }
  const tank1Xp = await b.page.evaluate(() =>
    (window as unknown as { __recoil: { state(): any } }).__recoil.state().fleet.tanks[1].progression.totalXpCollected,
  );
  expect(tank1Xp).toBeGreaterThan(0);
  await closeAll(entries);
});

test('rematch requires every connected player vote', async ({ browser }) => {
  const entries = await pages(browser, 2, QUAL_URL);
  await startDualSolo(entries);
  const [a, b] = entries;
  await a.page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { forceResults(): void } } }).__recoil.fleetTest.forceResults(),
  );
  for (const entry of entries) {
    await entry.page.waitForFunction(() => {
      const s = (window as unknown as { __recoil: { state(): { phase: string } | null } }).__recoil.state();
      return s?.phase === 'results';
    }, undefined, { timeout: 30000 });
  }
  await a.page.evaluate(() => (window as unknown as { __recoil: { rematch(m: string): void } }).__recoil.rematch('none'));
  await a.page.waitForTimeout(1000);
  const phaseAfterOne = await a.page.evaluate(() =>
    (window as unknown as { __recoil: { state(): { phase: string } | null } }).__recoil.state()?.phase,
  );
  expect(phaseAfterOne).toBe('results');
  await b.page.evaluate(() => (window as unknown as { __recoil: { rematch(m: string): void } }).__recoil.rematch('none'));
  for (const entry of entries) {
    await entry.page.waitForFunction(() => {
      const r = (window as unknown as { __recoil: { flow(): string } }).__recoil;
      return r.flow() === 'lobby';
    }, undefined, { timeout: 30000 });
  }
  await closeAll(entries);
});

test('reconnect during upgrade offer restores state without restarting deadline', async ({ browser }) => {
  const entries = await pages(browser, 2, QUAL_URL);
  await createJoin(entries);
  await readyAll(entries);
  await waitRunning(entries[0].page, 0, 'driver');
  await waitRunning(entries[1].page, 0, 'gunner');

  await entries[0].page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { grantTankXp(v: number): void } } }).__recoil.fleetTest.grantTankXp(100),
  );
  await entries[0].page.waitForFunction(() => {
    const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
    return s?.fleet?.tanks?.[0]?.progression?.activeLevelUp;
  }, undefined, { timeout: 30000 });
  const before = await entries[0].page.evaluate(() => {
    const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
    const tx = s.fleet.tanks[0].progression.activeLevelUp;
    return {
      offerId: tx.offerId,
      expiresAtWallMs: tx.expiresAtWallMs,
      level: s.fleet.tanks[0].progression.level,
      totalXp: s.fleet.tanks[0].progression.totalXpCollected,
    };
  });
  const code = await entries[0].page.evaluate(() =>
    (window as unknown as { __recoil: { code(): string } }).__recoil.code(),
  );
  const sid = await entries[0].page.evaluate(() =>
    (window as unknown as { __recoil: { sessionId(): string } }).__recoil.sessionId(),
  );

  await entries[0].page.reload();
  await entries[0].page.click('#screen-boot');
  await entries[0].page.locator('#screen-main').waitFor({ state: 'visible', timeout: 30000 });
  await entries[0].page.evaluate(
    ({ code, sid }) =>
      (window as unknown as { __recoil: { rejoin(c: string, s: string): void } }).__recoil.rejoin(code, sid),
    { code, sid },
  );
  await entries[0].page.waitForFunction(() => {
    const r = (window as unknown as { __recoil: { state(): { phase: string } | null; tankId(): number } }).__recoil;
    return r.state()?.phase === 'running' && r.tankId() === 0;
  }, undefined, { timeout: 60000 });
  const after = await entries[0].page.evaluate(() => {
    const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
    const tx = s.fleet.tanks[0].progression.activeLevelUp;
    return {
      offerId: tx?.offerId ?? null,
      expiresAtWallMs: tx?.expiresAtWallMs ?? null,
      level: s.fleet.tanks[0].progression.level,
      totalXp: s.fleet.tanks[0].progression.totalXpCollected,
    };
  });
  expect(after.offerId).toBe(before.offerId);
  expect(after.expiresAtWallMs).toBe(before.expiresAtWallMs);
  expect(after.level).toBe(before.level);
  expect(after.totalXp).toBe(before.totalXp);
  await closeAll(entries);
});

test('allied cannon damages and knocks back a friendly tank', async ({ browser }) => {
  const entries = await pages(browser, 2, QUAL_URL);
  await startDualSolo(entries);
  const [a, b] = entries;

  let damage = 0;
  let moved = 0;
  let sawShell = false;
  for (let attempt = 0; attempt < 3 && damage <= 0; attempt++) {
    // Repair both tanks (no shield: repair does not block damage), then
    // place the target close enough that the swept shell hits immediately.
    await a.page.evaluate(() =>
      (window as unknown as { __recoil: { fleetTest: { clearEnemies(): void } } }).__recoil.fleetTest.clearEnemies(),
    );
    await a.page.evaluate(() =>
      (window as unknown as { __recoil: { fleetTest: { repairTank(): void } } }).__recoil.fleetTest.repairTank(),
    );
    await b.page.evaluate(() =>
      (window as unknown as { __recoil: { fleetTest: { repairTank(): void } } }).__recoil.fleetTest.repairTank(),
    );
    await a.page.evaluate(() =>
      (window as unknown as { __recoil: { fleetTest: { teleportTank(x: number, z: number): void } } }).__recoil.fleetTest.teleportTank(0, 0),
    );
    await b.page.evaluate(() =>
      (window as unknown as { __recoil: { fleetTest: { teleportTank(x: number, z: number): void } } }).__recoil.fleetTest.teleportTank(3, 0),
    );
    await a.page.waitForTimeout(400);
    const posA = await tankPos(a.page, 0);
    const posB = await tankPos(b.page, 1);
    const bBefore = await b.page.evaluate(() => {
      const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
      const t = s.fleet.tanks[1].body;
      return { integrity: t.integrity, x: t.x, z: t.z };
    });
    const yaw = Math.atan2(posB.x - posA.x, posB.z - posA.z);
    await a.page.evaluate(
      async (yaw) => {
        const r = (window as unknown as { __recoil: { input(role: string, data: unknown): void } }).__recoil;
        for (let i = 0; i < 12; i++) {
          r.input('gunner', { aimYaw: yaw, aimPitch: 0, secondary: true });
          await new Promise((resolve) => setTimeout(resolve, 33));
        }
        r.input('gunner', { aimYaw: yaw, aimPitch: 0, secondary: false });
      },
      yaw,
    );
    sawShell =
      (await a.page
        .waitForFunction(() => {
          const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
          return (s?.shells?.length ?? 0) > 0;
      }, undefined, { timeout: 4000 })
        .then(() => true)
        .catch(() => false)) || sawShell;
    await a.page.waitForTimeout(900);
    const bNow = await b.page.evaluate(() => {
      const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
      const t = s.fleet.tanks[1].body;
      return { integrity: t.integrity, x: t.x, z: t.z };
    });
    damage = Math.max(damage, bBefore.integrity - bNow.integrity);
    moved = Math.max(moved, Math.hypot(bNow.x - bBefore.x, bNow.z - bBefore.z));
    if (damage > 0) break;
  }

  const bAfter = await b.page.evaluate(() => {
    const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
    const t = s.fleet.tanks[1].body;
    return { integrity: t.integrity, x: t.x, z: t.z };
  });
  if (damage <= 0) {
    const diag = {
      sawShell,
      bAfter,
      shellsOnA: await a.page.evaluate(() => {
        const s = (window as unknown as { __recoil: { state(): any } }).__recoil.state();
        return s?.shells?.length ?? -1;
      }),
    };
    throw new Error(`allied cannon did not damage target: ${JSON.stringify(diag)}`);
  }
  expect(damage).toBeGreaterThan(0);
  expect(moved).toBeGreaterThan(0.05);
  await closeAll(entries);
});

test('high-speed dash crossing resolves without overlap or NaN', async ({ browser }) => {
  const entries = await pages(browser, 2, QUAL_URL);
  await startDualSolo(entries);
  const [a, b] = entries;
  await a.page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { teleportTank(x: number, z: number): void } } }).__recoil.fleetTest.teleportTank(0, 0),
  );
  await b.page.evaluate(() =>
    (window as unknown as { __recoil: { fleetTest: { teleportTank(x: number, z: number): void } } }).__recoil.fleetTest.teleportTank(4, 0),
  );
  await a.page.evaluate(() => {
    (window as unknown as { __recoil: { input(role: string, data: unknown): void } }).__recoil.input('driver', {
      throttle: 1,
      steer: 0,
      dashPressed: true,
      jumpPressed: false,
    });
  });
  await a.page.waitForTimeout(900);
  await a.page.evaluate(() => {
    (window as unknown as { __recoil: { input(role: string, data: unknown): void } }).__recoil.input('driver', {
      throttle: 0,
      steer: 0,
      dashPressed: false,
      jumpPressed: false,
    });
  });
  await a.page.waitForTimeout(500);
  const [posA, posB] = await Promise.all([tankPos(a.page, 0), tankPos(b.page, 1)]);
  expect([posA.x, posA.y, posA.z, posB.x, posB.y, posB.z].every(Number.isFinite)).toBe(true);
  const distance = Math.hypot(posA.x - posB.x, posA.z - posB.z);
  expect(distance).toBeGreaterThan(0.4);
  await closeAll(entries);
});
