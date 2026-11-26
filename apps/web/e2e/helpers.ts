import { expect, type Page } from '@playwright/test';

export const SANDRO = 'e2e/.auth/sandro.json';
export const LAURA = 'e2e/.auth/laura.json';

/** "−R$ 1.234,56" → -123456 (sem float: só dígitos). */
export function centsOf(text: string): number {
  const digits = text.replace(/[^\d]/g, '');
  const negative = /[−-]/.test(text);
  return (negative ? -1 : 1) * Number(digits);
}

/**
 * Valor de um KPI ("Gasto") na faixa de resumo, já carregado. O número tem a parte visual
 * (centavos menores) e o texto do leitor de tela; lê os centavos do `data-cents`.
 */
export async function kpiCents(page: Page, label: string): Promise<number> {
  const value = page
    .getByLabel('Resumo do mês')
    .locator('dl', { hasText: label })
    .locator('dd [data-cents]')
    .first();
  await expect(value).toContainText('R$');
  return Number(await value.getAttribute('data-cents'));
}

export async function openLaunch(page: Page) {
  await page.getByRole('button', { name: 'Lançar', exact: true }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Lançar' });
  await expect(dialog).toBeVisible();
  return dialog;
}

export async function pick(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

export const unique = (prefix: string) => `${prefix} ${String(Date.now()).slice(-7)}`;
