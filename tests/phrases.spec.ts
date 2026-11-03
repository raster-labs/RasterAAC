import { test, expect, type Page } from '@playwright/test';

async function openPhrases(page: Page) {
  await page.getByRole('button', { name: 'Pictures', exact: true }).click();
  await page.getByRole('complementary', { name: 'Board navigation' }).getByRole('button', { name: 'My phrases', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Personal phrases' })).toBeVisible();
}
async function openFolderEditor(page: Page, label: string) {
  const details = page.locator('details').filter({ has: page.locator('summary').filter({ hasText: `Edit this folder: ${label}` }) });
  if (await details.getAttribute('open') === null) await details.locator('summary').click();
}

test('preferred phrase folders save from the strip and retain rename, move, delete, undo and reload', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message)); page.on('dialog', dialog => dialog.accept());
  await page.goto('/'); await page.getByRole('button', { name: 'Create my communication space' }).click();
  await expect(page.getByRole('button', { name: 'Edit board', exact: true })).toBeVisible();
  await openPhrases(page); await page.getByText('Manage phrase folders', { exact: true }).click();
  for (const name of ['Travel', 'Favorites']) {
    await page.getByLabel('Create empty phrase folder', { exact: true }).fill(name);
    await page.getByRole('button', { name: 'Create folder', exact: true }).click();
    await expect(page.getByLabel('Create empty phrase folder', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Phrase folder', { exact: true }).locator('option').filter({ hasText: `${name} (0)` })).toHaveCount(1);
  }
  await page.getByLabel('Preferred save folder', { exact: true }).selectOption({ label: 'Travel' });
  await expect(page.getByRole('status').filter({ hasText: 'Preferred save folder updated.' })).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.getByRole('button', { name: 'Keyboard', exact: true }).click();
  await page.getByRole('textbox', { name: 'Type your message' }).fill('I would like a break.');
  await page.getByRole('region', { name: 'Sentence strip' }).getByRole('button', { name: 'Save phrase', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved to your phrase library.' })).toBeVisible();
  await openPhrases(page);
  const folders = page.getByLabel('Phrase folder', { exact: true });
  await folders.selectOption({ label: 'Travel (1)' });
  await expect(page.getByRole('region', { name: 'Personal phrases' })).toContainText('I would like a break.');
  await openFolderEditor(page, 'Travel'); await page.getByLabel('Rename phrase folder', { exact: true }).fill('Requests');
  await page.getByRole('button', { name: 'Rename folder', exact: true }).click();
  await expect(folders.locator('option').filter({ hasText: 'Requests (1)' })).toHaveCount(1);
  await page.getByRole('checkbox', { name: 'Select phrase: I would like a break.', exact: true }).check();
  await page.getByLabel('Selected phrase destination', { exact: true }).selectOption({ label: 'Favorites' });
  await page.getByRole('button', { name: 'Move selected', exact: true }).click();
  await expect(folders.locator('option').filter({ hasText: 'Requests (0)' })).toHaveCount(1);
  await folders.selectOption({ label: 'Favorites (1)' }); await openFolderEditor(page, 'Favorites');
  await expect(page.getByLabel('When deleting this folder', { exact: true })).toHaveValue('unfiled');
  await page.getByRole('button', { name: 'Delete folder', exact: true }).click();
  await expect(folders.locator('option').filter({ hasText: 'Favorites' })).toHaveCount(0);
  await folders.selectOption('unfiled');
  await expect(page.getByRole('region', { name: 'Personal phrases' })).toContainText('I would like a break.');
  await page.getByRole('button', { name: 'Undo last phrase change', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Phrase change undone.' })).toBeVisible();
  await expect(folders.locator('option').filter({ hasText: 'Favorites (1)' })).toHaveCount(1);
  await page.reload(); await openPhrases(page);
  await expect(folders.locator('option').filter({ hasText: 'Requests (0)' })).toHaveCount(1);
  await folders.selectOption({ label: 'Favorites (1)' });
  await expect(page.getByRole('region', { name: 'Personal phrases' })).toContainText('I would like a break.');
  await page.getByText('Manage phrase folders', { exact: true }).click();
  await expect(page.getByLabel('Preferred save folder', { exact: true }).locator('option:checked')).toHaveText('Requests');
  expect(errors).toEqual([]);
});
