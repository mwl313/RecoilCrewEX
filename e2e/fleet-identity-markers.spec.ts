import { test, expect, type Page } from '@playwright/test';

/**
 * C5: every multiplayer tank renders one camera-facing identity-color
 * triangle. Covers 2 solo tanks and 4 solo tanks (FULL SQUADRON).
 */
test.use({ baseURL: 'http://localhost:8095' });

async function boot(page: Page) {
  await page.goto('/?test=1');
  await page.click('#screen-boot');
  await page.locator('#screen-main').waitFor({ state: 'visible', timeout: 30000 });
}

async function join(page: Page, code: string) {
  await page.click('#screen-main [data-act="multiplayer"]');
  await page.click('#screen-main [data-act="join"]');
  await page.fill('#join-code', code);
  await page.click('#join-go');
  await page.waitForFunction(() => {
    const w = window as unknown as { __recoil: { lobby: { state(): unknown } } };
    return w.__recoil.lobby.state() !== null;
  }, undefined, { timeout: 30000 });
}

async function waitForMarkers(
  page: Page,
  count: number,
  colorIds: string[],
): Promise<Array<{ tankId: number; colorId: string }>> {
  await page.waitForFunction(
    (want) => {
      const ms = (window as unknown as { __recoil: { markers(): Array<{ tankId: number; colorId: string }> } })
        .__recoil.markers();
      return (
        ms.length === want.count &&
        want.colorIds.every((id) => ms.some((m) => m.colorId === id))
      );
    },
    { count, colorIds },
    { timeout: 60000 },
  );
  return page.evaluate(() =>
    (window as unknown as { __recoil: { markers(): Array<{ tankId: number; colorId: string }> } })
      .__recoil.markers(),
  );
}

test('two solo tanks render two identity markers (blue + violet)', async ({ browser }) => {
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
  await join(b, code);
  await a.click('#lobby-ready');
  await b.click('#lobby-ready');

  await a.waitForFunction(() => {
    const r = (window as unknown as { __recoil: { state(): { phase: string } | null; tankId(): number } }).__recoil;
    return r.state()?.phase === 'running' && r.tankId() === 0;
  }, undefined, { timeout: 60000 });
  const markersA = await waitForMarkers(a, 2, ['fleet-blue', 'fleet-violet']);
  const markersB = await waitForMarkers(b, 2, ['fleet-blue', 'fleet-violet']);
  expect(markersA.map((m) => m.tankId).sort()).toEqual([0, 1]);
  expect(markersB.map((m) => m.tankId).sort()).toEqual([0, 1]);
  await ctxA.close();
  await ctxB.close();
});

test('four solo tanks render four identity markers with all palette colors', async ({ browser }) => {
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
  await join(b, code);
  await a.click('button:has-text("FULL SQUADRON")');
  await a.waitForFunction(() => {
    const s = (window as unknown as { __recoil: { lobby: { state(): { fleet?: { preset: string; tanks: unknown[] } } } } }).__recoil.lobby.state();
    return s.fleet?.preset === 'fullSquadron' && s.fleet.tanks.length === 4;
  }, undefined, { timeout: 20000 });
  // Re-claim host/B onto tanks 0/1 before C/D join (auto-assign fills 2/3).
  await a.waitForFunction(() => document.getElementById('claim-0-solo') !== null, undefined, { timeout: 10000 });
  await a.evaluate(() => (document.getElementById('claim-0-solo') as HTMLButtonElement | null)?.click());
  await b.waitForFunction(() => document.getElementById('claim-1-solo') !== null, undefined, { timeout: 10000 });
  await b.evaluate(() => (document.getElementById('claim-1-solo') as HTMLButtonElement | null)?.click());
  await join(c, code);
  await join(d, code);
  for (const page of pages) await page.click('#lobby-ready');

  const expectedColors = ['fleet-blue', 'fleet-violet', 'fleet-lime', 'fleet-magenta'];
  const markersA = await waitForMarkers(a, 4, expectedColors);
  expect(markersA.map((m) => m.tankId).sort()).toEqual([0, 1, 2, 3]);
  for (const page of pages) await page.close();
});
