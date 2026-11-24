import { accentPresets, type AccentPresetId } from '@repo/tokens';
import type { Decorator, Preview } from '@storybook/react-vite';
import { useLayoutEffect, type ReactNode } from 'react';
import { ThemeProvider } from '../src/app/providers/theme-provider';
import { TooltipProvider } from '../src/components/ui/tooltip';
import { useUiStore, type ThemePreference } from '../src/stores/ui-store';
import '../src/styles/globals.css';

/** Sincroniza o toolbar (globals) com o store de UI — o ThemeProvider aplica no <html>. */
function ThemeSync({
  theme,
  accent,
  children,
}: {
  theme: ThemePreference;
  accent: AccentPresetId;
  children: ReactNode;
}) {
  useLayoutEffect(() => {
    useUiStore.setState({ theme, accent });
  }, [theme, accent]);
  return children;
}

const isTheme = (v: unknown): v is ThemePreference =>
  v === 'light' || v === 'dark' || v === 'system';
const isAccent = (v: unknown): v is AccentPresetId => accentPresets.some((p) => p.id === v);

const withTheme: Decorator = (Story, context) => {
  const theme = isTheme(context.globals.theme) ? context.globals.theme : 'light';
  const accent = isAccent(context.globals.accent) ? context.globals.accent : 'azul-tinta';
  return (
    <ThemeSync theme={theme} accent={accent}>
      <ThemeProvider>
        <TooltipProvider>
          <Story />
        </TooltipProvider>
      </ThemeProvider>
    </ThemeSync>
  );
};

const preview: Preview = {
  decorators: [withTheme],
  globalTypes: {
    theme: {
      description: 'Tema (data-theme no <html>)',
      toolbar: {
        title: 'Tema',
        icon: 'mirror',
        dynamicTitle: true,
        items: [
          { value: 'light', title: 'Claro', icon: 'sun' },
          { value: 'dark', title: 'Escuro', icon: 'moon' },
          { value: 'system', title: 'Automático', icon: 'browser' },
        ],
      },
    },
    accent: {
      description: 'Cor de destaque (deriveAccent)',
      toolbar: {
        title: 'Destaque',
        icon: 'paintbrush',
        dynamicTitle: true,
        items: accentPresets.map((p) => ({ value: p.id, title: p.label })),
      },
    },
  },
  initialGlobals: { theme: 'light', accent: 'azul-tinta' },
  parameters: {
    layout: 'padded',
    backgrounds: { disable: true },
    controls: { expanded: true },
    a11y: { test: 'error' },
    viewport: {
      options: {
        mobile360: {
          name: 'Mobile 360',
          styles: { width: '360px', height: '760px' },
          type: 'mobile',
        },
        tablet768: {
          name: 'Tablet 768',
          styles: { width: '768px', height: '1024px' },
          type: 'tablet',
        },
        desktop1440: {
          name: 'Desktop 1440',
          styles: { width: '1440px', height: '1000px' },
          type: 'desktop',
        },
      },
    },
  },
};

export default preview;
