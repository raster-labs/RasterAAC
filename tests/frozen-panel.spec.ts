import { test, expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { createStarterProfile, exportBackup, type Board, type Card } from '@avaz/domain';

// Synthetic raw rows exercise recovered frozen-set semantics, not a private device backup.
function frozenFixture(): Board {
  const board = createStarterProfile('Synthetic frozen source');
  const home = board.homeId;
  for (const [id, card] of Object.entries(board.placements)) if (card.grid === 40 && id !== home) delete board.placements[id];
  const add = (id: string, label: string, parentId: string | null, row = 0, col = 0, extra: Partial<Card> = {}) => {
    board.placements[id] = { id, label, parentId, row, col, grid: 40, kind: 'word', symbol: '⭐', ...extra };
  };
  add('origin-target', 'Origin target', home, 0, 0, { kind: 'folder' });
  add('origin-alias', 'Origin alias', home, 0, 1, { kind: 'folder', pointer: 'origin-target' });
  add('origin-word', 'Origin word', 'origin-target');
  add('pin-word', 'Pinned phrase', home, 2, 0, { color: 'adjective', extra: { tagNameFemale: 'Pinned feminine' } });
  add('pin-hidden', 'Hidden pin', home, 3, 0, { hidden: true });
  add('pin-a', 'Pinned A', home, 4, 0, { kind: 'folder' });
  add('pin-b', 'Pinned B', home, 5, 0, { kind: 'folder', pointer: 'b-target' });
  add('b-target', 'B target', null, 0, 0, { kind: 'folder' });
  add('a-word', 'A word', 'pin-a');
  add('a-child', 'Branch child', 'pin-a', 0, 1, { kind: 'folder' });
  add('deep-word', 'Deep word', 'a-child');
  add('b-word', 'B word', 'b-target');
  add('last-page-word', 'Last-page word', home, 7);
  board.overrides = [
    { ZPAGESET_ID: 'deep-word', ZLINKED_PAGESET_ID: 'origin-target', ZCOLUMN_INDEX: 4 },
    { ZPAGESET_ID: 'b-word', ZLINKED_PAGESET_ID: 'origin-target', ZCOLUMN_INDEX: 3 },
    { ZPAGESET_ID: 'deep-word', ZLINKED_PAGESET_ID: 'origin-alias', ZCOLUMN_INDEX: 6 },
    { ZPAGESET_ID: 'b-word', ZLINKED_PAGESET_ID: 'pin-b', ZCOLUMN_INDEX: 7 },
  ];
  board.settings.frozen_panel = true;
  board.source = { kind: 'web', notice: 'Synthetic source-derived frozen-panel fixture.' };
  board.raw = { tables: { ZFROZENPAGESET: ['pin-word', 'pin-hidden', 'pin-a', 'pin-b'].map((cardId, index) => ({ ZID: `frozen-${index}`, ZPAGESET_ID: cardId, ZGRID_SIZE: 40, ZUNRECOGNIZED: 'preserved' })) }, settings: {} };
  return board;
}
async function start(page: Page) {
  await page.addInitScript(() => Object.defineProperty(window, 'speechSynthesis', { value: {
    getVoices: () => [], addEventListener() {}, removeEventListener() {}, cancel() {},
    speak(utterance: SpeechSynthesisUtterance) { setTimeout(() => utterance.onend?.({} as SpeechSynthesisEvent), 10); },
  }, configurable: true }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Create my communication space' }).click();
  await expect(page.getByRole('button', { name: 'Edit board', exact: true })).toBeVisible();
}
async function stageBackup(page: Page, backup: string) {
  await page.getByRole('button', { name: 'Open library', exact: true }).click();
  await page.getByRole('tab', { name: 'Import & backup' }).click();
  await page.getByLabel('AAC backup (.aac.json)', { exact: true }).setInputFiles({ name: 'synthetic-frozen.aac.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  await page.getByRole('button', { name: 'Check backup', exact: true }).click();
}
async function importFixture(page: Page, board = frozenFixture()) {
  await start(page);
  await stageBackup(page, await exportBackup(board));
  await expect(page.getByRole('heading', { name: `Ready to import: ${board.name}` })).toBeVisible();
  await page.getByRole('button', { name: 'Import as new profile' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Imported' })).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
}
async function saveSettings(page: Page) {
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByRole('dialog')).toContainText('Settings saved.');
  await page.getByRole('button', { name: 'Close dialog' }).click();
}
const frozenRegion = (page: Page) => page.getByRole('region', { name: 'Frozen communication cards', exact: true });
const mainGrid = (page: Page) => page.locator('.communication-grid');

test('Raster Voice branding covers onboarding, install metadata, help and import without rewriting legacy starter data', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Raster Voice — AAC · Speech & Communication');
  await expect(page.locator('body')).toContainText('speech therapy practice');
  await expect(page.locator('body')).toContainText('Raster');
  await expect(page.locator('body')).not.toContainText(/avaz|pixie/i);
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest.name).toBe('Raster Voice — AAC · Speech & Communication'); expect(manifest.short_name).toBe('Raster Voice');
  expect(manifest.icons.some((icon: { src: string; sizes: string }) => icon.src === '/icon-192.png' && icon.sizes === '192x192')).toBe(true);
  expect(manifest.icons.some((icon: { src: string; sizes: string }) => icon.src === '/icon-512.png' && icon.sizes === '512x512')).toBe(true);
  expect(await (await page.request.get('/icon.svg')).text()).toContain('Raster Voice — AAC · Speech &amp; Communication');
  expect((await page.request.get('/icon-192.png')).status()).toBe(200);
  expect((await page.request.get('/apple-touch-icon.png')).status()).toBe(200);
  const legacy = createStarterProfile('Existing starter profile');
  legacy.source!.notice = 'Starter pack: original example vocabulary using emoji. This is not Avaz vocabulary or its proprietary symbol library.';
  await importFixture(page, legacy);
  await expect(page.getByRole('link', { name: 'Raster Voice — AAC · Speech & Communication', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'More tools and help', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'About Raster Voice', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('speech therapy practice');
  await expect(page.locator('body')).not.toContainText(/avaz|pixie/i);
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.getByRole('button', { name: 'Open library', exact: true }).click();
  await page.getByRole('tab', { name: 'Import & backup', exact: true }).click();
  await expect(page.getByLabel('Android AAC backup (.avrt)', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Optional Android AAC settings (.json)', { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/avaz|pixie/i);
  const downloaded = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download complete backup', exact: true }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/^raster-voice-.*\.aac\.json$/);
  await page.getByRole('tab', { name: 'Storage', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Raster Voice starter pack');
  await expect(page.locator('body')).not.toContainText(/avaz|pixie/i);
  const storedNotice = await page.evaluate(() => new Promise<string | undefined>((resolve, reject) => {
    const request = indexedDB.open('aac-local-v1'); request.onerror = () => reject(request.error);
    request.onsuccess = () => { const db = request.result, tx = db.transaction('profiles', 'readonly'), all = tx.objectStore('profiles').getAll(); tx.oncomplete = () => { db.close(); resolve(all.result.find(board => board.name === 'Existing starter profile')?.source?.notice); }; tx.onabort = () => reject(tx.error); };
  }));
  expect(storedNotice).toBe(legacy.source!.notice);
});

test('source frozen slots keep hidden holes, page geometry, sentence and resolved-origin folder navigation', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await importFixture(page);
  const frozen = frozenRegion(page);
  await expect(frozen.getByRole('button', { name: 'Pinned phrase', exact: true }).locator('..')).toHaveCSS('grid-column-start', '1');
  await expect(frozen.locator('.frozen-empty-slot')).toHaveCSS('grid-column-start', '2');
  await expect(frozen.getByRole('button', { name: 'Pinned A, folder', exact: true }).locator('..')).toHaveCSS('grid-column-start', '3');
  await expect(frozen.getByRole('button', { name: 'Hidden pin', exact: true })).toHaveCount(0);
  await expect(mainGrid(page).getByRole('button', { name: 'Pinned phrase', exact: true })).toHaveCount(0);
  const mainBox = await mainGrid(page).boundingBox(), frozenBox = await frozen.boundingBox();
  expect(mainBox).not.toBeNull(); expect(frozenBox).not.toBeNull();
  expect(frozenBox!.y).toBeGreaterThanOrEqual(mainBox!.y + mainBox!.height);
  await frozen.getByRole('button', { name: 'Pinned phrase', exact: true }).click();
  const message = page.getByRole('region', { name: 'Current message' });
  await expect(message).toContainText('Pinned phrase');
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expect(mainGrid(page).getByRole('button', { name: 'Last-page word', exact: true }).locator('..')).toHaveCSS('grid-row-start', '4');
  await expect(frozen.getByRole('button', { name: 'Pinned B, folder', exact: true }).locator('..')).toHaveCSS('grid-column-start', '4');
  await page.getByRole('button', { name: 'Previous page', exact: true }).click();
  await mainGrid(page).getByRole('button', { name: 'Origin alias, folder', exact: true }).click();
  await frozen.getByRole('button', { name: 'Pinned A, folder', exact: true }).click();
  await mainGrid(page).getByRole('button', { name: 'Branch child, folder', exact: true }).click();
  await expect(mainGrid(page).getByRole('button', { name: 'Deep word', exact: true }).locator('..')).toHaveCSS('grid-column-start', '5');
  await frozen.getByRole('button', { name: 'Pinned B, folder', exact: true }).click();
  await expect(mainGrid(page).getByRole('button', { name: 'B word', exact: true }).locator('..')).toHaveCSS('grid-column-start', '4');
  await page.getByRole('complementary', { name: 'Board navigation' }).getByRole('button', { name: 'Back', exact: true }).click();
  await expect(mainGrid(page).getByRole('button', { name: 'Origin word', exact: true })).toBeVisible();
  await expect(message.getByRole('button')).toHaveCount(1);
  await expect(message).toContainText('Pinned phrase');
  expect(errors).toEqual([]);
});

test('freeze, hide, show, unfreeze and undo preserve the original folder position', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Edit board', exact: true }).click();
  const original = mainGrid(page).getByRole('button', { name: 'Feelings, folder', exact: true });
  await expect(original.locator('..')).toHaveCSS('grid-column-start', '2');
  await page.getByRole('checkbox', { name: 'Select Feelings', exact: true }).check();
  await page.getByRole('button', { name: 'Freeze selected', exact: true }).click();
  await expect(frozenRegion(page).getByRole('button', { name: 'Feelings, folder', exact: true })).toBeVisible();
  await expect(original).toHaveCount(0);
  await frozenRegion(page).getByRole('checkbox', { name: 'Select Feelings', exact: true }).check();
  await page.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(frozenRegion(page).getByRole('checkbox', { name: 'Select Feelings', exact: true })).not.toBeChecked();
  await page.getByRole('button', { name: 'Done editing', exact: true }).click();
  await expect(frozenRegion(page).locator('.frozen-empty-slot')).toHaveCount(1);
  await page.getByRole('button', { name: 'Edit board', exact: true }).click();
  await frozenRegion(page).getByRole('checkbox', { name: 'Select Feelings', exact: true }).check();
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(frozenRegion(page).getByRole('checkbox', { name: 'Select Feelings', exact: true })).not.toBeChecked();
  await frozenRegion(page).getByRole('checkbox', { name: 'Select Feelings', exact: true }).check();
  await page.getByRole('button', { name: 'Unfreeze selected', exact: true }).click();
  await expect(frozenRegion(page)).toHaveCount(0);
  await expect(original.locator('..')).toHaveCSS('grid-column-start', '2');
  await expect(original.locator('..')).toHaveCSS('grid-row-start', '1');
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(frozenRegion(page).getByRole('button', { name: 'Feelings, folder', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Done editing', exact: true }).click();
  await page.reload();
  await frozenRegion(page).getByRole('button', { name: 'Feelings, folder', exact: true }).click();
  await expect(mainGrid(page).getByRole('button', { name: 'happy', exact: true })).toBeVisible();
});

test('toggle, preset and removal survive reload without resurrecting raw source memberships', async ({ page }) => {
  await importFixture(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('switch', { name: /^Show frozen panel/ }).uncheck();
  await saveSettings(page); await page.reload();
  await expect(frozenRegion(page)).toHaveCount(0);
  await expect(mainGrid(page).getByRole('button', { name: 'Pinned phrase', exact: true }).locator('..')).toHaveCSS('grid-row-start', '3');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('switch', { name: /^Show frozen panel/ }).check();
  await page.getByRole('combobox', { name: 'Pictures per screen', exact: true }).selectOption('8');
  await saveSettings(page); await expect(frozenRegion(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('combobox', { name: 'Pictures per screen', exact: true }).selectOption('40');
  await saveSettings(page);
  await expect(frozenRegion(page).getByRole('button', { name: 'Pinned phrase', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit board', exact: true }).click();
  await page.getByRole('button', { name: 'Manage frozen cards', exact: true }).click();
  for (const label of ['Pinned phrase', 'Hidden pin', 'Pinned A', 'Pinned B']) {
    const remove = page.getByRole('button', { name: `Unfreeze ${label}`, exact: true });
    await remove.click(); await expect(remove).toHaveCount(0);
  }
  await expect(page.getByRole('dialog')).toContainText('No frozen cards in this preset yet.');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.reload(); await expect(frozenRegion(page)).toHaveCount(0);
  await expect(mainGrid(page).getByRole('button', { name: 'Pinned phrase', exact: true })).toBeVisible();
});

test('editing a frozen gender caption retains the stored base label', async ({ page }) => {
  const board = frozenFixture(); board.settings.child_gender = 'female';
  await importFixture(page, board);
  await expect(frozenRegion(page).getByRole('button', { name: 'Pinned feminine', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit board', exact: true }).click();
  await frozenRegion(page).getByRole('button', { name: 'Pinned phrase', exact: true }).dblclick();
  await expect(page.getByRole('textbox', { name: 'Caption', exact: true })).toHaveValue('Pinned phrase');
  await page.getByRole('textbox', { name: 'Symbol', exact: true }).fill('🌻');
  await page.getByRole('button', { name: 'Save card', exact: true }).click();
  await page.getByRole('button', { name: 'Done editing', exact: true }).click();
  await expect(frozenRegion(page).getByRole('button', { name: 'Pinned feminine', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Edit board', exact: true }).click();
  await frozenRegion(page).getByRole('button', { name: 'Pinned phrase', exact: true }).dblclick();
  await expect(page.getByRole('textbox', { name: 'Caption', exact: true })).toHaveValue('Pinned phrase');
});

test('mixed selection in a linked folder edits frozen visibility globally and ordinary visibility only in that occurrence', async ({ page }) => {
  await importFixture(page);
  await mainGrid(page).getByRole('button', { name: 'Origin alias, folder', exact: true }).click();
  await page.getByRole('button', { name: 'Edit board', exact: true }).click();
  await mainGrid(page).getByRole('checkbox', { name: 'Select Origin word', exact: true }).check();
  await frozenRegion(page).getByRole('checkbox', { name: 'Select Pinned phrase', exact: true }).check();
  await page.getByRole('button', { name: 'Hide', exact: true }).click();
  await expect(frozenRegion(page).getByRole('checkbox', { name: 'Select Pinned phrase', exact: true })).not.toBeChecked();
  await page.getByRole('button', { name: 'Done editing', exact: true }).click();
  await expect(mainGrid(page).getByRole('button', { name: 'Origin word', exact: true })).toHaveCount(0);
  await expect(frozenRegion(page).getByRole('button', { name: 'Pinned phrase', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Go Home', exact: true }).click();
  await mainGrid(page).getByRole('button', { name: 'Origin target, folder', exact: true }).click();
  await expect(mainGrid(page).getByRole('button', { name: 'Origin word', exact: true })).toBeVisible();
  await expect(frozenRegion(page).locator('.frozen-empty-slot')).toHaveCount(2);
  await page.reload();
  await expect(frozenRegion(page).locator('.frozen-empty-slot')).toHaveCount(2);
  await mainGrid(page).getByRole('button', { name: 'Origin alias, folder', exact: true }).click();
  await expect(mainGrid(page).getByRole('button', { name: 'Origin word', exact: true })).toHaveCount(0);
});

test('a checksum-valid dangling normalized frozen reference is rejected before profile replacement', async ({ page }) => {
  await importFixture(page);
  const bad = JSON.parse(await exportBackup(frozenFixture()));
  bad.profile.name = 'Rejected frozen profile';
  bad.profile.frozenPanels = [{ id: 'bad-pin', cardId: 'missing-card', grid: 40 }];
  const { sha256: ignored, ...payload } = bad;
  bad.sha256 = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  await stageBackup(page, JSON.stringify(bad));
  await expect(page.getByRole('alert')).toContainText(/frozen/i);
  await expect(page.getByRole('button', { name: 'Import as new profile' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close dialog' }).click(); await page.reload();
  await expect(page.locator('.profile-switch')).toContainText('Synthetic frozen source');
  await expect(frozenRegion(page).getByRole('button', { name: 'Pinned phrase', exact: true })).toBeVisible();
});

test('an imported structural-root pin can be edited and removed without deleting its folder', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  const board = createStarterProfile('Synthetic root pin');
  board.frozenPanels = [{ id: 'imported-root-pin', cardId: board.homeId, grid: 40 }];
  await importFixture(page, board);
  await page.getByRole('button', { name: 'Edit board', exact: true }).click();
  await page.getByRole('button', { name: 'Manage frozen cards', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Caption', exact: true })).toHaveValue('Home');
  await page.getByRole('textbox', { name: 'Symbol', exact: true }).fill('🔰');
  await page.getByRole('button', { name: 'Save card', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Manage frozen cards', exact: true }).click();
  await page.getByRole('button', { name: 'Unfreeze Home', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('No frozen cards in this preset yet.');
  await page.getByRole('button', { name: 'Close dialog' }).click(); await page.reload();
  await expect(frozenRegion(page)).toHaveCount(0);
  await mainGrid(page).getByRole('button', { name: 'Feelings, folder', exact: true }).click();
  await expect(mainGrid(page).getByRole('button', { name: 'happy', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('short landscape communication', () => {
  // Measured Samsung Chrome CSS viewport/DPR; emulation is not physical touch acceptance.
  test.use({ viewport: { width: 961, height: 433 }, deviceScaleFactor: 1.33125 });
  test('sentence, forty stable slots, frozen row and every navigation action fit without page scrolling', async ({ page }) => {
    const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
    const board = frozenFixture(); board.settings.mistake_on = true; board.settings.alert_on = true;
    board.placements['bottom-right'] = { id: 'bottom-right', label: 'Bottom right', kind: 'word', parentId: board.homeId, grid: 40, row: 3, col: 7, symbol: '⭐' };
    await importFixture(page, board);
    await expect(page.getByRole('link', { name: 'Raster Voice — AAC · Speech & Communication', exact: true })).toBeVisible();
    await expect(page).toHaveTitle('Raster Voice — AAC · Speech & Communication');
    if (await page.getByRole('button', { name: 'Dismiss notification' }).count()) await page.getByRole('button', { name: 'Dismiss notification' }).click();
    const sentence = page.getByRole('region', { name: 'Sentence strip', exact: true });
    const frozen = frozenRegion(page);
    const navigation = page.getByRole('complementary', { name: 'Board navigation' });
    const fit = async () => {
      for (const region of [sentence, mainGrid(page), frozen, navigation, page.locator('.board-footer')]) {
        const bounds = await region.boundingBox(); expect(bounds).not.toBeNull();
        expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.y).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(962); expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(434);
      }
      expect(await page.evaluate(() => ({ scroll: window.scrollY, height: document.documentElement.scrollHeight, width: document.documentElement.scrollWidth }))).toEqual({ scroll: 0, height: 433, width: 961 });
      const targets = page.locator('.communication-card,.board-sidebar button,.topbar button,.sentence-area button,.board-toolbar button,.board-footer button');
      for (const target of await targets.all()) {
        const bounds = await target.boundingBox(); expect(bounds).not.toBeNull();
        expect(bounds!.height).toBeGreaterThanOrEqual(47.9); expect(bounds!.width).toBeGreaterThanOrEqual(47.9);
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(434);
      }
    };
    await expect(navigation.getByRole('button')).toHaveCount(9);
    await expect(mainGrid(page).getByRole('button', { name: 'Bottom right', exact: true }).locator('..')).toHaveCSS('grid-row-start', '4');
    await expect(mainGrid(page).getByRole('button', { name: 'Bottom right', exact: true }).locator('..')).toHaveCSS('grid-column-start', '8');
    await expect(frozen.locator('.frozen-empty-slot')).toHaveCSS('grid-column-start', '2');
    expect(await mainGrid(page).evaluate(element => ({ rows: getComputedStyle(element).gridTemplateRows.split(' ').length, columns: getComputedStyle(element).gridTemplateColumns.split(' ').length }))).toEqual({ rows: 4, columns: 8 });
    expect(await frozen.evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(8);
    await fit();
    await test.info().attach('short-landscape-961x433', { body: await page.screenshot(), contentType: 'image/png' });
    const pinBounds = await frozen.getByRole('button', { name: 'Pinned phrase', exact: true }).boundingBox();
    await frozen.getByRole('button', { name: 'Pinned phrase', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Current message' })).toContainText('Pinned phrase');
    await page.getByRole('button', { name: 'Next page', exact: true }).click();
    await expect(mainGrid(page).getByRole('button', { name: 'Last-page word', exact: true }).locator('..')).toHaveCSS('grid-row-start', '4');
    expect(await frozen.getByRole('button', { name: 'Pinned phrase', exact: true }).boundingBox()).toEqual(pinBounds);
    await fit();
    for (const name of ['Save phrase', 'Share message', 'Clear message', 'Remove last word', 'Cloud account', 'Settings', 'Open library']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Edit board', exact: true }).click();
    await page.getByRole('button', { name: 'Manage frozen cards', exact: true }).click();
    const dialogBounds = await page.getByRole('dialog').boundingBox();
    expect(dialogBounds!.y).toBeGreaterThanOrEqual(0); expect(dialogBounds!.y + dialogBounds!.height).toBeLessThanOrEqual(434);
    await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
    await page.getByRole('button', { name: 'Done editing', exact: true }).click();
    await fit();
    await page.setViewportSize({ width: 961, height: 768 });
    await expect(page.locator('.topbar')).toHaveCSS('height', '80px');
    expect((await page.locator('.picture-panels').boundingBox())!.height).toBeGreaterThanOrEqual(465);
    expect(errors).toEqual([]);
  });
});
