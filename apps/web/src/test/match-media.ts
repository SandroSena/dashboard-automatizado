/**
 * `matchMedia` controlável para testes (jsdom não implementa).
 * `setMedia('(prefers-color-scheme: dark)', true)` dispara `change` nos ouvintes.
 */
type Listener = (event: MediaQueryListEvent) => void;

const state = new Map<string, boolean>();
const listeners = new Map<string, Set<Listener>>();

function evaluate(query: string): boolean {
  for (const [key, value] of state) {
    if (query.includes(key)) return value;
  }
  return false;
}

export function setMedia(feature: string, matches: boolean): void {
  state.set(feature, matches);
  for (const [query, set] of listeners) {
    if (!query.includes(feature)) continue;
    for (const fn of set) fn({ matches, media: query } as MediaQueryListEvent);
  }
}

export function resetMatchMedia(): void {
  state.clear();
  listeners.clear();
  window.matchMedia = (query: string): MediaQueryList => {
    const add = (_type: string, fn: Listener) => {
      const set = listeners.get(query) ?? new Set<Listener>();
      set.add(fn);
      listeners.set(query, set);
    };
    const remove = (_type: string, fn: Listener) => {
      listeners.get(query)?.delete(fn);
    };
    return {
      get matches() {
        return evaluate(query);
      },
      media: query,
      onchange: null,
      addEventListener: add,
      removeEventListener: remove,
      addListener: (fn: Listener) => {
        add('change', fn);
      },
      removeListener: (fn: Listener) => {
        remove('change', fn);
      },
      dispatchEvent: () => true,
    } as unknown as MediaQueryList;
  };
}
