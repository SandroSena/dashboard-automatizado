import type { Meta, StoryObj } from '@storybook/react-vite';
import { AVATAR_BROKEN, AVATAR_PHOTO } from '@/stories/avatar-fixture';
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
      <Avatar displayName="Laura" member={2} />
      <Avatar displayName="Ana Souza" member={1} size="sm" />
      <Avatar displayName="Ana Souza" member={2} size="lg" />
    </div>
  ),
};

export const Escuro: Story = { globals: { theme: 'dark' }, render: Membros.render };

/** Foto no lugar das iniciais; a última URL não carrega e cai nas iniciais (fallback). */
export const ComFoto: Story = {
  name: 'Com foto (e fallback)',
  render: () => (
    <div className="flex items-center gap-3">
      <Avatar displayName="Sandro" member={1} src={AVATAR_PHOTO} size="sm" />
      <Avatar displayName="Sandro" member={1} src={AVATAR_PHOTO} />
      <Avatar displayName="Sandro" member={1} src={AVATAR_PHOTO} size="lg" />
      <Avatar displayName="Laura" member={2} src={AVATAR_BROKEN} />
    </div>
  ),
};

export const ComFotoEscuro: Story = {
  name: 'Com foto (escuro)',
  globals: { theme: 'dark' },
  render: ComFoto.render,
};
