import type { Meta, StoryObj } from '@storybook/react-vite';
import { ReducedMotion } from '@/stories/story-helpers';
import { Button } from './button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from './sheet';

function SheetDemo({ defaultOpen }: { defaultOpen?: boolean }) {
  return (
    <Sheet defaultOpen={defaultOpen}>
      <SheetTrigger asChild>
        <Button variant="secondary">Abrir folha</Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Filtros</SheetTitle>
          <SheetDescription>Refine os lançamentos do mês.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3 px-4 pb-6">
          <p className="text-body text-text-subtle">Conteúdo da folha (foco preso; Esc fecha).</p>
          <SheetClose asChild>
            <Button size="lg" className="w-full">
              Aplicar
            </Button>
          </SheetClose>
        </div>
      </SheetContent>
    </Sheet>
  );
}

const meta = {
  title: 'UI/Sheet',
  component: SheetDemo,
  globals: { viewport: { value: 'mobile360', isRotated: false } },
} satisfies Meta<typeof SheetDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Fechada: Story = {};

export const Aberta: Story = { args: { defaultOpen: true } };

export const AbertaEscuro: Story = {
  name: 'Aberta (escuro)',
  args: { defaultOpen: true },
  globals: { theme: 'dark' },
};

export const MovimentoReduzido: Story = {
  name: 'Movimento reduzido (abre sem deslizar)',
  args: { defaultOpen: true },
  decorators: [
    (Story) => (
      <ReducedMotion>
        <Story />
      </ReducedMotion>
    ),
  ],
};
