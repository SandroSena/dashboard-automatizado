import { describe, expect, it } from 'vitest';
import { formatGreeting, greetingFor, hourInAppTimeZone, initialsOf } from './greeting';

/** Instante cuja hora local em São Paulo (UTC−3) é `hh:mm`. */
const sp = (hhmm: string) => new Date(`2026-11-24T${hhmm}:00-03:00`);

describe('greetingFor (America/Sao_Paulo)', () => {
  it.each([
    ['05:00', 'Bom dia'],
    ['09:30', 'Bom dia'],
    ['11:59', 'Bom dia'],
    ['12:00', 'Boa tarde'],
    ['17:59', 'Boa tarde'],
    ['18:00', 'Boa noite'],
    ['23:59', 'Boa noite'],
    ['00:00', 'Boa noite'],
    ['04:59', 'Boa noite'],
  ])('%s → %s', (hhmm, expected) => {
    expect(greetingFor(sp(hhmm))).toBe(expected);
  });

  it('usa o fuso de São Paulo, não o do ambiente', () => {
    // 14:00 UTC = 11:00 em São Paulo → ainda "Bom dia"
    const instant = new Date('2026-11-24T14:00:00Z');
    expect(hourInAppTimeZone(instant)).toBe(11);
    expect(greetingFor(instant)).toBe('Bom dia');
  });
});

describe('formatGreeting', () => {
  it('usa o nome recebido (nunca fixo)', () => {
    expect(formatGreeting('Marina', sp('15:00'))).toBe('Boa tarde, Marina');
    expect(formatGreeting('  Sandro ', sp('08:00'))).toBe('Bom dia, Sandro');
  });

  it('omite a vírgula sem nome', () => {
    expect(formatGreeting('', sp('20:00'))).toBe('Boa noite');
  });
});

describe('initialsOf', () => {
  it('pega a primeira e a última inicial', () => {
    expect(initialsOf('Sandro')).toBe('S');
    expect(initialsOf('ana maria souza')).toBe('AS');
    expect(initialsOf('')).toBe('');
  });
});
