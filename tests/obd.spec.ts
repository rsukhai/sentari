import { expect, test } from '@playwright/test';

import type { AnalyzeResponse } from '../src/obd-analyze';

// Відповідь API підмінено: тест перевіряє сторінку, а не модель, і не ходить у мережу.
const report: AnalyzeResponse = {
  kind: 'report',
  report: {
    status: 'diagnosed',
    faults: ['misfire'],
    urgency: 'stop',
    explanation: 'Engine misfires detected.',
    citations: [{ id: 'catalytic#0018', title: 'Catalytic converter', url: 'https://en.wikipedia.org/wiki/Catalytic_converter' }],
  },
  stats: { model: 'fake', profile: 'local', steps: 3, inputTokens: 10, outputTokens: 5, seconds: 1.2, tools: [{ name: 'read_log_summary', outcome: 'ok', ms: 1 }] },
};

test('головна веде на демо курсової', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /Sentari OBD/ }).click();
  await expect(page).toHaveURL(/\/obd$/);
  await expect(page.getByRole('heading', { name: 'Sentari OBD' })).toBeVisible();
});

test('аналіз прикладу показує терміновість, несправність і джерело', async ({ page }, testInfo) => {
  let sent: unknown;
  await page.route('**/api/obd-analyze', async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: report });
  });
  await page.goto('/obd');
  await page.getByLabel('Приклад логу').selectOption('dev-misfire');
  await page.getByRole('button', { name: 'Проаналізувати' }).click();

  await expect(page.getByText('СТОП — не їдьте далі')).toBeVisible();
  await expect(page.getByText('misfire', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Catalytic converter' })).toHaveAttribute('href', /wikipedia/);
  expect(sent).toMatchObject({ sample: 'dev-misfire', profile: 'local' });

  const path = testInfo.outputPath('obd.png');
  await page.screenshot({ path, fullPage: true });
  await testInfo.attach('obd', { path, contentType: 'image/png' });
});

test('помилка сервера показується користувачу', async ({ page }) => {
  await page.route('**/api/obd-analyze', (route) => route.fulfill({ status: 502, json: { kind: 'error', message: 'Ollama не запущена' } }));
  await page.goto('/obd');
  await page.getByRole('button', { name: 'Проаналізувати' }).click();
  await expect(page.locator('.obd-error[role=alert]')).toContainText('Ollama не запущена');
});
