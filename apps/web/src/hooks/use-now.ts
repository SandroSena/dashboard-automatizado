import { useEffect, useState } from 'react';

/** Instante atual, renovado a cada `intervalMs` (padrão 1 min) — para a saudação por horário. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, intervalMs);
    return () => {
      window.clearInterval(id);
    };
  }, [intervalMs]);
  return now;
}
