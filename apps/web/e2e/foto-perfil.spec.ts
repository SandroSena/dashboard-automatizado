import { expect, test, type Page } from '@playwright/test';
import { SANDRO } from './helpers';

test.use({ storageState: SANDRO });

const PHOTO = 'e2e/fixtures/foto-perfil.png';
const AVATAR_SRC = /^\/api\/users\/[0-9a-f-]{36}\/avatar\?v=\d+$/;

const accountButton = (page: Page) => page.getByRole('button', { name: 'Conta de Sandro' });

/** Item do menu da conta: `menuitem` no dropdown (desktop) ou botão na folha (celular). */
const accountItem = (page: Page, name: string) =>
  page
    .getByRole('menuitem', { name, exact: true })
    .or(page.getByRole('dialog', { name: 'Conta' }).getByRole('button', { name, exact: true }));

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

/** A foto do botão da conta veio da API, carregou e tem os 512px preparados no navegador. */
async function expectServedPhoto(page: Page) {
  const img = accountButton(page).locator('img');
  await expect(img).toHaveAttribute('src', AVATAR_SRC);
  await expect(img).toHaveAttribute('data-state', 'loaded');
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(512);
}

/**
 * Foto de perfil em Preferências: escolher um PNG fictício (320×240 — o navegador corta o
 * quadrado do centro e gera 512×512 WebP), ver a foto servida pela API no menu da conta e
 * remover (volta às iniciais). Termina sem foto, como o seed.
 */
test('trocar e remover a foto de perfil em Preferências', async ({ page }) => {
  await startWithoutPhoto(page);
  await expect(accountButton(page).locator('img')).toHaveCount(0);

  const put = page.waitForResponse(
    (r) => r.url().endsWith('/api/me/avatar') && r.request().method() === 'PUT',
  );
  await page.getByLabel('Escolher foto de perfil', { exact: true }).setInputFiles(PHOTO);
  const response = await put;
  expect(response.status()).toBe(200);
  const sent = JSON.parse(response.request().postData() ?? '{}') as { image: string };
  // WebP ("RIFF") no Edge; base64 puro, sem "data:".
  expect(sent.image.startsWith('UklGR')).toBe(true);

  await expect(page.getByText('Foto atualizada', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remover', exact: true })).toBeVisible();
  await expectServedPhoto(page);

  // Continua depois de recarregar (veio do servidor, não só do cache da tela).
  await page.reload();
  await expect(accountButton(page).locator('img')).toHaveAttribute('data-state', 'loaded');

  await page.getByRole('button', { name: 'Remover', exact: true }).click();
  await expect(page.getByText('Foto removida', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remover', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: /Adicionar foto/ })).toBeFocused();
  await expect(accountButton(page).locator('img')).toHaveCount(0);
});

/**
 * Atalho no menu da conta (dropdown no desktop, folha no celular): "Adicionar foto" abre o
 * seletor do sistema no próprio clique, envia e a foto aparece no botão; "Remover foto" volta às
 * iniciais — sem passar por Preferências.
 */
test('adicionar e remover a foto pelo menu da conta', async ({ page }) => {
  await startWithoutPhoto(page);
  await page.goto('/categorias');

  await accountButton(page).click();
  const chooser = page.waitForEvent('filechooser');
  await accountItem(page, 'Adicionar foto').click();
  await (await chooser).setFiles(PHOTO);

  await expect(page.getByText('Foto atualizada', { exact: true })).toBeVisible();
  await expectServedPhoto(page);

  await accountButton(page).click();
  await expect(accountItem(page, 'Trocar foto')).toBeVisible();
  await accountItem(page, 'Remover foto').click();
  await expect(page.getByText('Foto removida', { exact: true })).toBeVisible();
  await expect(accountButton(page).locator('img')).toHaveCount(0);
});

interface PrepareResult {
  inputBytes: number;
  bytes: number;
  mimeType: string;
  width: number;
  height: number;
}

/**
 * Foto grande de celular (4000×3000 JPEG com degradês, granulado e detalhes finos, gerada no
 * navegador): o preparo real (`prepareAvatarImage`, servido pelo Vite) entrega 512×512 WebP bem
 * abaixo dos 100 KB do servidor.
 */
test('foto grande de celular vira 512×512 WebP bem abaixo de 100 KB', async ({ page }) => {
  await page.goto('/preferencias');
  const result = await page.evaluate(async (): Promise<PrepareResult> => {
    const canvas = document.createElement('canvas');
    canvas.width = 4000;
    canvas.height = 3000;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('sem canvas');
    const sky = ctx.createLinearGradient(0, 0, 0, 3000);
    sky.addColorStop(0, '#3b6ea8');
    sky.addColorStop(0.6, '#e9b07a');
    sky.addColorStop(1, '#2f5a3a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 4000, 3000);
    const sun = ctx.createRadialGradient(2500, 1100, 50, 2500, 1100, 700);
    sun.addColorStop(0, '#fff3c4');
    sun.addColorStop(1, 'rgba(255, 220, 150, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, 4000, 3000);
    // Granulado de sensor (ruído leve em todos os pixels).
    const pixels = ctx.getImageData(0, 0, 4000, 3000);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 24;
      pixels.data[i] = (pixels.data[i] ?? 0) + n;
      pixels.data[i + 1] = (pixels.data[i + 1] ?? 0) + n;
      pixels.data[i + 2] = (pixels.data[i + 2] ?? 0) + n;
    }
    ctx.putImageData(pixels, 0, 0);
    // Detalhes finos (capim).
    ctx.strokeStyle = 'rgba(20, 30, 20, 0.6)';
    for (let x = 0; x < 4000; x += 9) {
      ctx.beginPath();
      ctx.moveTo(x, 3000);
      ctx.lineTo(x + 4, 2300 + Math.sin(x / 60) * 120);
      ctx.stroke();
    }
    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else reject(new Error('toBlob'));
        },
        'image/jpeg',
        0.9,
      );
    });
    const file = new File([jpeg], 'celular.jpg', { type: 'image/jpeg' });
    const url = `${location.origin}/src/lib/avatar-image.ts`;
    const mod = (await import(/* @vite-ignore */ url)) as {
      prepareAvatarImage: (f: File) => Promise<{ blob: Blob; mimeType: string }>;
    };
    const prepared = await mod.prepareAvatarImage(file);
    const bitmap = await createImageBitmap(prepared.blob);
    return {
      inputBytes: file.size,
      bytes: prepared.blob.size,
      mimeType: prepared.mimeType,
      width: bitmap.width,
      height: bitmap.height,
    };
  });
  test.info().annotations.push({
    type: 'tamanho',
    description: `4000×3000 (${String(Math.round(result.inputBytes / 1024))} KB) → ${String(result.width)}×${String(result.height)} ${result.mimeType}, ${String(Math.round(result.bytes / 1024))} KB`,
  });
  console.log(test.info().annotations.at(-1)?.description);
  expect(result.mimeType).toBe('image/webp');
  expect([result.width, result.height]).toEqual([512, 512]);
  expect(result.bytes).toBeLessThan(80 * 1024);
});
