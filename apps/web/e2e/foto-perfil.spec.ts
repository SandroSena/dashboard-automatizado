import { expect, test, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

test.use({ storageState: SANDRO });

const PHOTO = 'e2e/fixtures/foto-perfil.png';

/** Começa sem foto (uma execução anterior que falhou no meio pode ter deixado uma). */
async function startWithoutPhoto(page: Page) {
  await page.goto('/preferencias');
  await expect(page.getByRole('button', { name: /(Adicionar|Trocar) foto/ })).toBeVisible();
  const remove = page.getByRole('button', { name: 'Remover', exact: true });
  if (await remove.isVisible()) {
    await remove.click();
    await expect(remove).toBeHidden();
  }
}

/**
 * Foto de perfil em Preferências: escolher um PNG fictício (320×240 — o navegador corta o
 * quadrado do centro e reduz para 256×256 WebP), ver a foto servida pela API no menu da conta e
 * remover (volta às iniciais). Termina sem foto, como o seed.
 */
test('trocar e remover a foto de perfil', async ({ page }) => {
  await startWithoutPhoto(page);
  const trigger = page.getByRole('button', { name: 'Conta de Sandro' });
  await expect(trigger.locator('img')).toHaveCount(0);

  const put = page.waitForResponse(
    (r) => r.url().endsWith('/api/me/avatar') && r.request().method() === 'PUT',
  );
  await page.getByLabel('Escolher foto de perfil').setInputFiles(PHOTO);
  const response = await put;
  expect(response.status()).toBe(200);
  const sent = JSON.parse(response.request().postData() ?? '{}') as { image: string };
  // WebP ("RIFF") no Edge; base64 puro, sem "data:".
  expect(sent.image.startsWith('UklGR')).toBe(true);

  await expect(page.getByText('Foto atualizada', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remover', exact: true })).toBeVisible();

  // A imagem do cabeçalho vem da API (`/api/users/<id>/avatar?v=`) e carregou de verdade.
  const img = trigger.locator('img');
  await expect(img).toHaveAttribute('src', /^\/api\/users\/[0-9a-f-]{36}\/avatar\?v=\d+$/);
  await expect(img).toHaveAttribute('data-state', 'loaded');
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(256);

  // Continua depois de recarregar (veio do servidor, não só do cache da tela).
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Conta de Sandro' }).locator('img'),
  ).toHaveAttribute('data-state', 'loaded');

  await page.getByRole('button', { name: 'Remover', exact: true }).click();
  await expect(page.getByText('Foto removida', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remover', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: /Adicionar foto/ })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Conta de Sandro' }).locator('img')).toHaveCount(0);
});
