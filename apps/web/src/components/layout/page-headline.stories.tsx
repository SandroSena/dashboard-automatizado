import { CalendarDays } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Select } from '@/components/ui/select';
import { formatTime } from '@/lib/format';
import { sessionUser, storyNow, updatedAt } from '@/stories/fixtures';
import { EditorialNote, PageHeadline } from './page-headline';

const meta = {
  title: 'Layout/PageHeadline',
  component: PageHeadline,
  args: {
    displayName: sessionUser.displayName,
    now: storyNow,
    overline: 'Novembro de 2026 · Pessoal',
    lead: (
      <>
        Você guardou <strong className="font-semibold">R$ 3.566,53</strong> —{' '}
        <strong className="font-semibold">28,6%</strong> do que recebeu. Restaurantes passou do
        orçamento.
      </>
    ),
    aside: (
      <>
        <Select
          label="Mês"
          labelHidden
          options={[{ value: '2026-11', label: 'novembro de 2026' }]}
          defaultValue="2026-11"
          icon={<CalendarDays className="size-4" />}
          className="w-56"
        />
        <EditorialNote>atualizado hoje, {formatTime(updatedAt)}</EditorialNote>
      </>
    ),
  },
  argTypes: { now: { control: 'date' } },
} satisfies Meta<typeof PageHeadline>;

export default meta;
type Story = StoryObj<typeof meta>;

export const BoaTarde: Story = { name: 'Boa tarde (15h em São Paulo)' };

export const BomDia: Story = {
  name: 'Bom dia (8h)',
  args: { now: new Date('2026-11-24T08:00:00-03:00') },
};

export const BoaNoite: Story = {
  name: 'Boa noite (outro usuário, 21h)',
  args: { displayName: 'Marina', now: new Date('2026-11-24T21:00:00-03:00') },
};

export const Escuro: Story = { globals: { theme: 'dark' } };

export const Mobile: Story = {
  name: 'Mobile 360 (itálico)',
  args: { lead: undefined, aside: undefined },
  globals: { viewport: { value: 'mobile360', isRotated: false } },
};
