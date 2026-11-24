import type { Meta, StoryObj } from '@storybook/react-vite';
import { useStoryHeaderProps } from '@/stories/story-helpers';
import { AppHeader } from './app-header';

function HeaderDemo({ layout = 'auto' }: { layout?: 'auto' | 'desktop' | 'mobile' }) {
  const props = useStoryHeaderProps();
  return <AppHeader {...props} layout={layout} />;
}

const meta = {
  title: 'Layout/AppHeader',
  component: HeaderDemo,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="min-h-130">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof HeaderDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Desktop: Story = {
  args: { layout: 'desktop' },
  globals: { viewport: { value: 'desktop1440', isRotated: false } },
};

export const DesktopEscuro: Story = {
  name: 'Desktop (escuro)',
  args: { layout: 'desktop' },
  globals: { viewport: { value: 'desktop1440', isRotated: false }, theme: 'dark' },
};

export const Mobile: Story = {
  name: 'Mobile 360',
  globals: { viewport: { value: 'mobile360', isRotated: false } },
};

export const MobileEscuro: Story = {
  name: 'Mobile 360 (escuro)',
  globals: { viewport: { value: 'mobile360', isRotated: false }, theme: 'dark' },
};
