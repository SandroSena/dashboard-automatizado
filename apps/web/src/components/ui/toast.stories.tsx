import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect } from 'react';
import { fn } from 'storybook/test';
import { Button } from './button';
import { toast, Toaster, useToastStore, type ToastOptions } from './toast';

function ToastDemo({ initial }: { initial?: ToastOptions[] }) {
  useEffect(() => {
    useToastStore.setState({ toasts: [] });
    initial?.forEach((t) => toast({ duration: Number.POSITIVE_INFINITY, ...t }));
  }, [initial]);
  return (
    <>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          onClick={() =>
            toast({
              title: 'Lançamento excluído',
              description: 'Coco Bambu · R$ 268,40',
              action: { label: 'Desfazer', altText: 'Desfazer exclusão', onClick: fn() },
            })
          }
        >
          Com ação
        </Button>
        <Button
          variant="secondary"
          onClick={() => toast({ title: 'Preferências salvas', tone: 'success' })}
        >
          Sucesso
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            toast({
              title: 'Não foi possível salvar',
              description: 'Tente de novo em instantes.',
              tone: 'error',
            })
          }
        >
          Erro
        </Button>
      </div>
      <Toaster />
    </>
  );
}

const meta = {
  title: 'UI/Toast',
  component: ToastDemo,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="min-h-dvh p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ToastDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interativo: Story = {};

const visible: ToastOptions[] = [
  {
    title: 'Lançamento excluído',
    description: 'Coco Bambu · R$ 268,40',
    action: { label: 'Desfazer', altText: 'Desfazer exclusão', onClick: () => undefined },
  },
  { title: 'Preferências salvas', tone: 'success' },
  { title: 'Não foi possível salvar', description: 'Tente de novo em instantes.', tone: 'error' },
];

export const Visiveis: Story = { name: 'Visíveis', args: { initial: visible } };

export const VisiveisEscuro: Story = {
  name: 'Visíveis (escuro)',
  args: { initial: visible },
  globals: { theme: 'dark' },
};

export const VisiveisMobile: Story = {
  name: 'Visíveis (mobile, topo)',
  args: { initial: visible.slice(0, 1) },
  globals: { viewport: { value: 'mobile360', isRotated: false } },
};
