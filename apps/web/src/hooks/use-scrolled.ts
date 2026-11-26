import { useSyncExternalStore } from 'react';

const subscribe = (onChange: () => void) => {
  if (typeof window === 'undefined') return () => undefined;
  window.addEventListener('scroll', onChange, { passive: true });
  return () => {
    window.removeEventListener('scroll', onChange);
  };
};

/** A página rolou além de `threshold` px (o fio do cabeçalho só aparece depois de rolar). */
export function useScrolled(threshold = 4): boolean {
  return useSyncExternalStore(
    subscribe,
    () => typeof window !== 'undefined' && window.scrollY > threshold,
    () => false,
  );
}
