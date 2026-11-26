import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { ReducedMotion } from '@/stories/story-helpers';
import { MorphButton, type MorphState } from './morph-button';

function Demo() {
  const [state, setState] = useState<MorphState>('idle');
  return (
    <div className="w-80">
      <MorphButton
        size="lg"
        className="w-full"
        state={state}
        labels={{ idle: 'Entrar', loading: 'Entrando', done: 'Pronto' }}
        onClick={() => {
          setState('loading');
          window.setTimeout(() => {
            setState('done');
          }, 1100);
          window.setTimeout(() => {
            setState('idle');
          }, 2600);
        }}
      />
    </div>
  );
}

/** Botão com troca de estado (Entrar): texto → girando → "Pronto", crossfade com desfoque. */
const meta = {
  title: 'UI/MorphButton',
  component: Demo,
} satisfies Meta<typeof Demo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Padrao: Story = { name: 'Padrão' };
export const Escuro: Story = { globals: { theme: 'dark' } };
export const MenosMovimento: Story = {
  name: 'Menos movimento',
  decorators: [
    (Story) => (
      <ReducedMotion>
        <Story />
      </ReducedMotion>
    ),
  ],
};
