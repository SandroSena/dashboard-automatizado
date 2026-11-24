import { accentPresets, defaultAccent, type AccentPresetId } from '@repo/tokens';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Preferência de tema do usuário; `system` segue `prefers-color-scheme`. */
export type ThemePreference = 'light' | 'dark' | 'system';

export const themePreferences: readonly ThemePreference[] = ['light', 'dark', 'system'];

export const UI_STORE_KEY = 'financas:ui';

/** Estado só de UI (nunca dados do servidor — skill react-patterns). */
export interface UiState {
  theme: ThemePreference;
  accent: AccentPresetId;
  setTheme: (theme: ThemePreference) => void;
  setAccent: (accent: AccentPresetId) => void;
}

const isTheme = (v: unknown): v is ThemePreference =>
  typeof v === 'string' && (themePreferences as readonly string[]).includes(v);

const isAccent = (v: unknown): v is AccentPresetId =>
  typeof v === 'string' && accentPresets.some((p) => p.id === v);

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      theme: 'system',
      accent: defaultAccent,
      setTheme: (theme) => {
        set({ theme });
      },
      setAccent: (accent) => {
        set({ accent });
      },
    }),
    {
      name: UI_STORE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ theme, accent }) => ({ theme, accent }),
      // Valores corrompidos/antigos no localStorage voltam ao padrão.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<UiState>;
        return {
          ...current,
          theme: isTheme(p.theme) ? p.theme : current.theme,
          accent: isAccent(p.accent) ? p.accent : current.accent,
        };
      },
    },
  ),
);
