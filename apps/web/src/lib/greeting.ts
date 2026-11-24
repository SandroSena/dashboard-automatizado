import { APP_TIME_ZONE } from './format/date';

export type Greeting = 'Bom dia' | 'Boa tarde' | 'Boa noite';

const hourFormat = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  hourCycle: 'h23',
  timeZone: APP_TIME_ZONE,
});

/** Hora (0–23) do instante no fuso America/Sao_Paulo. */
export function hourInAppTimeZone(instant: Date): number {
  const part = hourFormat.formatToParts(instant).find((p) => p.type === 'hour');
  return Number(part?.value ?? '0') % 24;
}

/**
 * Saudação por horário em America/Sao_Paulo (design-system-v0 §10):
 * Bom dia 5h–11h59 · Boa tarde 12h–17h59 · Boa noite 18h–4h59.
 */
export function greetingFor(instant: Date): Greeting {
  const hour = hourInAppTimeZone(instant);
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** "Boa tarde, Sandro" — o nome vem sempre do `display_name` da sessão, nunca fixo. */
export function formatGreeting(displayName: string, instant: Date): string {
  const name = displayName.trim();
  const greeting = greetingFor(instant);
  return name ? `${greeting}, ${name}` : greeting;
}

/** Iniciais para o avatar: "Sandro" → "S"; "Ana Maria Souza" → "AS". */
export function initialsOf(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toLocaleUpperCase('pt-BR');
}
