import { test, expect, type Page } from '@playwright/test';

/**
 * M06: two split crews (4 players) launch in one match, and each Driver's
 * input moves only their own tank.
 */
test.use({ baseURL: 'http://localhost:8094' });

async function boot(page: Page) {
  await page.goto('/?test=1');
  await page.click('#screen-boot');
  await page.locator('#screen-main').waitFor({ state: 'visible', timeout: 30000 });
}

test('two split crews control independent tanks', async ({ browser }) => {
  const pages: Page[] = [];
  for (let i = 0; i < 4; i++) {
    const ctx = await browser.newContext();
    pages.push(await ctx.newPage());
  }
  const [a, b, c, d] = pages;
  for (const page of pages) await boot(page);

  await a.click('#screen-main [data-act="multiplayer"]');
  await a.click('#screen-main [data-act="create"]');
  await a.waitForFunction(() => {
    const w = window as unknown as { __recoil: { code(): string; lobby: { state(): unknown } } };
    return w.__recoil.code().length === 6 && w.__recoil.lobby.state() !== null;
  }, undefined, { timeout: 30000 });
  const code = await a.evaluate(() => (window as unknown as { __recoil: { code(): string } }).__recoil.code());

  const join = async (page: Page) => {
    await page.click('#screen-main [data-act="multiplayer"]');
    await page.click('#screen-main [data-act="join"]');
    await page.fill('#join-code', code);
    await page.click('#join-go');
    await page.waitForFunction(() => {
      const w = window as unknown as { __recoil: { lobby: { state(): unknown } } };
      return w.__recoil.lobby.state() !== null;
    }, undefined, { timeout: 30000 });
  };
  await join(b);

  await a.click('button:has-text("TWO CREWS")');
  await a.waitForFunction(() => {
    const s = (window as unknown as { __recoil: { lobby: { state(): { fleet?: { preset: string; tanks: unknown[] } } } } }).__recoil.lobby.state();
    return s.fleet?.preset === 'twoCrews' && s.fleet.tanks.length === 2;
  }, undefined, { timeout: 20000 });
  await join(c);
  await join(d);

  for (const page of pages) {
    await page.click('#lobby-ready');
  }

  const expected: Array<[Page, number, string]> = [
    [a, 0, 'driver'],
    [b, 0, 'gunner'],
    [c, 1, 'driver'],
    [d, 1, 'gunner'],
  ];
  for (const [page, tankId, station] of expected) {
    try {
      await page.waitForFunction(
        (want) => {
          const r = (window as unknown as {
            __recoil: { state(): { phase: string } | null; tankId(): number; station(): string | null };
          }).__recoil;
          return r.state()?.phase === 'running' && r.tankId() === want.tankId && r.station() === want.station;
        },
        { tankId, station },
        { timeout: 60000 },
      );
    } catch (error) {
      const diag = await page.evaluate(() => {
        const r = (window as unknown as {
          __recoil: {
            state(): { phase: string } | null;
            tankId(): number;
            station(): string | null;
            role(): string;
            flow(): string;
          };
        }).__recoil;
        return {
          phase: r.state()?.phase ?? null,
          tankId: r.tankId(),
          station: r.station(),
          role: r.role(),
          flow: r.flow(),
        };
      });
      console.log(`M06 identity mismatch want tank=${tankId} station=${station}`, diag);
      throw error;
    }
  }

  // Driver A drives tank 0; Driver C drives tank 1; neither affects the other.
  const aTank0Before = await a.evaluate(() => (window as unknown as { __recoil: { state(): { tank: { x: number; z: number } } } }).__recoil.state().tank);
  const cTank1Before = await c.evaluate(() => (window as unknown as { __recoil: { state(): { tank: { x: number; z: number } } } }).__recoil.state().tank);
  await a.evaluate(() =>
    (window as unknown as { __recoil: { input(r: string, d: unknown): void } }).__recoil.input(
      'driver',
      { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
    ),
  );
  await a.waitForTimeout(1200);
  const aTank0After = await a.evaluate(() => (window as unknown as { __recoil: { state(): { tank: { x: number; z: number } } } }).__recoil.state().tank);
  expect(Math.hypot(aTank0After.x - aTank0Before.x, aTank0After.z - aTank0Before.z)).toBeGreaterThan(0.5);
  await c.evaluate(() =>
    (window as unknown as { __recoil: { input(r: string, d: unknown): void } }).__recoil.input(
      'driver',
      { throttle: 1, steer: 0, dashPressed: false, jumpPressed: false },
    ),
  );
  await a.waitForTimeout(1200);
  const cTank1After = await c.evaluate(() => (window as unknown as { __recoil: { state(): { tank: { x: number; z: number } } } }).__recoil.state().tank);
  expect(Math.hypot(cTank1After.x - cTank1Before.x, cTank1After.z - cTank1Before.z)).toBeGreaterThan(0.5);

  for (const ctx of pages.map((p) => p.context())) await ctx.close();
});
