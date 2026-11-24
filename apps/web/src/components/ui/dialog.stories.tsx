import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Button } from './button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from './dialog';

interface DemoProps {
  defaultOpen?: boolean;
  onConfirm?: () => void;
}

function ConfirmDelete({ defaultOpen, onConfirm }: DemoProps) {
  return (
    <Dialog defaultOpen={defaultOpen}>
      <DialogTrigger asChild>
        <Button variant="danger">Excluir lançamento</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Excluir “Coco Bambu”?</DialogTitle>
          <DialogDescription>
            O lançamento de R$ 268,40 em 19 nov sai dos seus totais. Você pode desfazer logo em
            seguida.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Cancelar</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button variant="danger" onClick={onConfirm}>
              Excluir
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const meta = {
  title: 'UI/Dialog',
  component: ConfirmDelete,
  args: { onConfirm: fn() },
} satisfies Meta<typeof ConfirmDelete>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fechado: Story = {};

export const Aberto: Story = { args: { defaultOpen: true } };

export const AbertoEscuro: Story = {
  name: 'Aberto (escuro)',
  args: { defaultOpen: true },
  globals: { theme: 'dark' },
};

export const AbertoMobile: Story = {
  name: 'Aberto (mobile 360)',
  args: { defaultOpen: true },
  globals: { viewport: { value: 'mobile360', isRotated: false } },
};
