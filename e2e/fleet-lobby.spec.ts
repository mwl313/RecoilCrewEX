import { test, expect, type Page } from '@playwright/test';

/**
 * M05: host applies a fleet preset, players claim solo stations, readiness
 * invalidates on layout changes, and the match starts with two tanks.
 */
test.use({ baseURL: 'http://localhost:8094' });

async function boot(page: Page) {
  await page.goto('/?test=1');
  await page.click('#screen-boot');
  await page.locator('#screen-main').waitFor({ state: 'visible', timeout: 30000 });
}

test('host preset + station claims launch a two-solo match', async ({ browser }) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();

  await boot(a);
  await boot(b);
  await a.click('#screen-main [data-act="multiplayer"]');
  await a.click('#screen-main [data-act="create"]');
  await a.waitForFunction(() => {
    const w = window as unknown as { __recoil: { code(): string; lobby: { state(): unknown } } };
    return w.__recoil.code().length === 6 && w.__recoil.lobby.state() !== null;
  }, undefined, { timeout: 30000 });
  const code = await a.evaluate(() => (window as unknown as { __recoil: { code(): string } }).__recoil.code());

  await b.click('#screen-main [data-act="multiplayer"]');
  await b.click('#screen-main [data-act="join"]');
  await b.fill('#join-code', code);
  await b.click('#join-go');
  await b.waitForFunction(() => {
    const w = window as unknown as { __recoil: { lobby: { state(): unknown } } };
    return w.__recoil.lobby.state() !== null;
  }, undefined, { timeout: 30000 });

  // Host switches to DUAL ASSAULT; both players become unassigned.
  await a.click('button:has-text("DUAL ASSAULT")');
  await a.waitForFunction(() => {
    const state = (window as unknown as { __recoil: { lobby: { state(): { fleet?: { preset: string; tanks: Array<{ controlMode: string }> } } } } }).__recoil.lobby.state();
    return state.fleet?.preset === 'dualAssault' && state.fleet.tanks.length === 2;
  }, undefined, { timeout: 20000 });

  // Both players claim a solo station.
  await a.click('#claim-0-solo');
  await b.click('#claim-1-solo');
  // Host (solo player) selects a SCOUT archetype for their tank (M10).
  await a.selectOption('.lobby-archetype__select', 'archetype.scout');
  await a.waitForFunction(() => {
    const me = (window as unknown as { __recoil: { lobby: { state(): { players: Array<{ playerId: string; station: string | null }> } } } }).__recoil.lobby.state().players;
    return me.some((p) => p.station === 'solo');
  }, undefined, { timeout: 20000 });

  // Ready both; the match starts with two solo tanks.
  await a.click('#lobby-ready');
  await b.click('#lobby-ready');
  await a.waitForFunction(() => {
    const r = (window as unknown as { __recoil: { state(): { phase: string } | null; tankId(): number; station(): string | null } }).__recoil;
    return r.state()?.phase === 'running' && r.tankId() === 0 && r.station() === 'solo';
  }, undefined, { timeout: 60000 });
  await b.waitForFunction(() => {
    const r = (window as unknown as { __recoil: { state(): { phase: string } | null; tankId(): number; station(): string | null } }).__recoil;
    return r.state()?.phase === 'running' && r.tankId() === 1 && r.station() === 'solo';
  }, undefined, { timeout: 60000 });
  expect(await a.evaluate(() => (window as unknown as { __recoil: { tankId(): number } }).__recoil.tankId())).toBe(0);
  expect(await b.evaluate(() => (window as unknown as { __recoil: { tankId(): number } }).__recoil.tankId())).toBe(1);

  await ctxA.close();
  await ctxB.close();
});
