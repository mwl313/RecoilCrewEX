import { test, expect, type Page } from '@playwright/test';

/**
 * M04 vertical slice: two connected players drive two authoritative Solo
 * tanks in one shared match (development preset, no lobby UI yet).
 */
test.use({ baseURL: 'http://localhost:8095' });

async function joinCrew(page: Page, code: string) {
  await page.goto('/?test=1');
  await page.click('#screen-boot');
  await page.evaluate(
    (c) => (window as unknown as { __recoil: { join(c: string): void } }).__recoil.join(c),
    code,
  );
}

test('two online solo tanks control independently and render the allied tank', async ({ browser }) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const a = await ctxA.newPage();
  const b = await ctxB.newPage();

  await a.goto('/?test=1');
  await a.click('#screen-boot');
  await a.evaluate(() => (window as unknown as { __recoil: { create(): void } }).__recoil.create());
  await a.waitForFunction(() => {
    const code = (window as unknown as { __recoil: { code(): string } }).__recoil.code();
    return /^[A-Z0-9]{6}$/.test(code);
  }, undefined, { timeout: 30000 });
  const code = await a.evaluate(() => (window as unknown as { __recoil: { code(): string } }).__recoil.code());
  expect(code).toMatch(/^[A-Z0-9]{6}$/);

  await joinCrew(b, code);
  await a.evaluate(() => (window as unknown as { __recoil: { ready(): void } }).__recoil.ready());
  await b.evaluate(() => (window as unknown as { __recoil: { ready(): void } }).__recoil.ready());

  // Both clients must reach the running match with their own tank ids.
  await a.waitForFunction(() => {
    const r = (window as unknown as {
      __recoil: { state(): { phase: string } | null; tankId(): number; station(): string | null };
    }).__recoil;
    return r.state()?.phase === 'running' && r.tankId() === 0 && r.station() === 'solo';
  }, undefined, { timeout: 60000 });
  await b.waitForFunction(() => {
    const r = (window as unknown as {
      __recoil: { state(): { phase: string } | null; tankId(): number; station(): string | null };
    }).__recoil;
    return r.state()?.phase === 'running' && r.tankId() === 1 && r.station() === 'solo';
  }, undefined, { timeout: 60000 });

  // Each client's snapshot projects its own tank as the local authority.
  const aTank0 = await a.evaluate(
    () => (window as unknown as { __recoil: { state(): { tank: { x: number; z: number } } } }).__recoil.state().tank,
  );
  const bTank1 = await b.evaluate(
    () => (window as unknown as { __recoil: { state(): { tank: { x: number; z: number } } } }).__recoil.state().tank,
  );
  expect(Math.hypot(aTank0.x - bTank1.x, aTank0.z - bTank1.z)).toBeGreaterThan(1);

  // Drive both tanks forward for a second and a half.
  await a.evaluate(() =>
    (window as unknown as { __recoil: { input(r: string, d: unknown): void } }).__recoil.input(
      'driver',
      { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
    ),
  );
  await b.evaluate(() =>
    (window as unknown as { __recoil: { input(r: string, d: unknown): void } }).__recoil.input(
      'driver',
      { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
    ),
  );
  await a.waitForTimeout(1500);

  const aAfter = await a.evaluate(
    () => (window as unknown as { __recoil: { state(): { tank: { x: number; z: number } } } }).__recoil.state().tank,
  );
  const bAfter = await b.evaluate(
    () => (window as unknown as { __recoil: { state(): { tank: { x: number; z: number } } } }).__recoil.state().tank,
  );
  expect(Math.hypot(aAfter.x - aTank0.x, aAfter.z - aTank0.z)).toBeGreaterThan(0.5);
  expect(Math.hypot(bAfter.x - bTank1.x, bAfter.z - bTank1.z)).toBeGreaterThan(0.5);

  // Each client renders the allied remote tank.
  await a.waitForFunction(() => {
    const views = (window as unknown as { __recoil: { fleetViews(): Array<{ tankId: number }> } }).__recoil.fleetViews();
    return views.length === 1 && views[0].tankId === 1;
  }, undefined, { timeout: 30000 });
  await b.waitForFunction(() => {
    const views = (window as unknown as { __recoil: { fleetViews(): Array<{ tankId: number }> } }).__recoil.fleetViews();
    return views.length === 1 && views[0].tankId === 0;
  }, undefined, { timeout: 30000 });

  await ctxA.close();
  await ctxB.close();
});
