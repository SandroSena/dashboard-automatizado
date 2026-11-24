import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-a11y', '@storybook/addon-docs'],
  framework: { name: '@storybook/react-vite', options: {} },
  // Service Worker do MSW (API falsa das telas da Fase 3); fica fora do build do app.
  staticDirs: ['./public'],
  core: { disableTelemetry: true },
};

export default config;
