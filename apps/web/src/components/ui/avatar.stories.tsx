import type { Meta, StoryObj } from '@storybook/react-vite';
import { Avatar } from './avatar';

const meta = {
  title: 'UI/Avatar',
  component: Avatar,
  args: { displayName: 'Sandro', member: 1, size: 'md' },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Membros: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Avatar displayName="Sandro" member={1} />
      <Avatar displayName="Marina" member={2} />
      <Avatar displayName="Ana Souza" member={1} size="sm" />
    </div>
  ),
};

export const Escuro: Story = { globals: { theme: 'dark' }, render: Membros.render };
