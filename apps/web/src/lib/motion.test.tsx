import { keepPreviousData, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { enter, useMonthSwap, useSessionEntrance } from './motion';

/** WAAPI falso: registra as animações e deixa o teste decidir quando a saída termina. */
function mockAnimate() {
  const calls: { el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] = [];
  let finish: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const animate = vi.fn(function (
    this: Element,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    calls.push({ el: this, keyframes, options });
    return { id: options.id ?? '', finished, cancel: vi.fn() } as unknown as Animation;
  });
  Object.assign(HTMLElement.prototype, { animate, getAnimations: () => [] });
  return {
    calls,
    finish: () => {
      finish();
    },
  };
}

afterEach(() => {
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations');
});

function Board({
  onChange,
  ready = false,
  client,
}: {
  onChange?: (m: string) => void;
  ready?: boolean;
  client: QueryClient;
}) {
  return (
    <QueryClientProvider client={client}>
      <BoardInner onChange={onChange} ready={ready} />
    </QueryClientProvider>
  );
}

function BoardInner({ onChange, ready }: { onChange?: (m: string) => void; ready: boolean }) {
  const [month, setMonth] = useState('2026-11');
  const ref = useRef<HTMLDivElement>(null);
  const { changeMonth } = useMonthSwap(
    ref,
    month,
    (m) => {
      onChange?.(m);
      setMonth(m);
    },
    ready,
  );
  return (
    <div ref={ref}>
      <p data-swap="">{month}</p>
      <button
        type="button"
        onClick={() => {
          changeMonth('2026-10');
        }}
      >
        anterior
      </button>
    </div>
  );
}

const held = (client: QueryClient): unknown =>
  client.getQueryDefaults(['dashboard', 'x']).placeholderData as unknown;

describe('useMonthSwap (troca de mês)', () => {
  it('sem WAAPI (jsdom), troca na hora', async () => {
    const user = userEvent.setup();
    render(<Board client={new QueryClient()} />);
    await user.click(screen.getByRole('button', { name: 'anterior' }));
    expect(screen.getByText('2026-10', { selector: 'p' })).toBeInTheDocument();
  });

  it('a URL muda na hora; sai em 120ms, guarda o mês anterior e entra quando os dados chegam', async () => {
    const { calls } = mockAnimate();
    const onChange = vi.fn();
    const client = new QueryClient();
    const user = userEvent.setup();
    const view = render(<Board client={client} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'anterior' }));
    // A busca começa junto com a saída.
    expect(onChange).toHaveBeenCalledWith('2026-10');
    const exit = calls[0];
    expect(exit?.options.duration).toBe(120);
    // Mês anterior: sai para a direita (+10px) e o novo entra da esquerda.
    expect(exit?.keyframes[0]).toMatchObject({
      opacity: 0,
      filter: 'blur(2px)',
      translate: '10px 0',
    });
    // Enquanto o mês novo não chega, as consultas do painel guardam o anterior.
    expect(held(client)).toBe(keepPreviousData);
    expect(calls).toHaveLength(1);
    // Os dados do mês novo chegaram: entra com desfoque em 220ms e solta a retenção.
    view.rerender(<Board client={client} onChange={onChange} ready />);
    const entry = calls[1];
    expect(entry?.options.duration).toBe(220);
    expect(entry?.keyframes[0]).toMatchObject({ opacity: 0, translate: '-10px 0' });
    expect(entry?.keyframes[1]).toMatchObject({ opacity: 1, filter: 'blur(0)' });
    expect(held(client)).toBeUndefined();
  });

  const fakeClock = () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'performance', 'Date'],
    });
  };

  it('demorou mais de 300ms: solta a retenção (skeletons) e entra; os números entram de novo', () => {
    fakeClock();
    const { calls } = mockAnimate();
    const client = new QueryClient();
    const view = render(<Board client={client} />);
    act(() => {
      screen.getByRole('button', { name: 'anterior' }).click();
    });
    expect(held(client)).toBe(keepPreviousData);
    act(() => {
      vi.advanceTimersByTime(310);
    });
    expect(held(client)).toBeUndefined();
    // Saída + entrada dos skeletons (armada no efeito de layout, antes do paint).
    expect(calls).toHaveLength(2);
    // Os números chegam depois de o skeleton cumprir os 300ms: entram na hora.
    act(() => {
      vi.advanceTimersByTime(320);
    });
    view.rerender(<Board client={client} ready />);
    expect(calls).toHaveLength(3);
    expect(calls[2]?.options.duration).toBe(220);
    expect(document.querySelector('[data-swap-skeleton]')).toBeNull();
    vi.useRealTimers();
  });

  it('skeleton na tela: fica pelo menos 300ms mesmo se os números chegarem antes (sem atrasar a rede)', () => {
    fakeClock();
    const { calls } = mockAnimate();
    const client = new QueryClient();
    const view = render(<Board client={client} />);
    act(() => {
      screen.getByRole('button', { name: 'anterior' }).click();
    });
    act(() => {
      vi.advanceTimersByTime(310);
    });
    expect(calls).toHaveLength(2);
    // Os dados chegam 100ms depois de o skeleton aparecer (já estão no cache): a cópia do
    // skeleton fica por cima e o conteúdo novo espera escondido, sem entrar ainda.
    act(() => {
      vi.advanceTimersByTime(100);
    });
    view.rerender(<Board client={client} ready />);
    const overlay = document.querySelector('[data-swap-skeleton]');
    expect(overlay).not.toBeNull();
    expect(overlay).toHaveAttribute('aria-hidden', 'true');
    // Inerte (fora da ordem do Tab e dos cliques) e com o pulso na mesma fase do original.
    expect((overlay as HTMLElement).inert).toBe(true);
    expect((overlay as HTMLElement).style.animationDelay).toBe('-100ms');
    expect(calls.at(-1)?.options.id).toBe('month-swap-hold');
    expect(calls.some((c) => c.options.duration === 220 && calls.indexOf(c) > 1)).toBe(false);
    // A janela fecha: a cópia sai e o mês novo entra.
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(document.querySelector('[data-swap-skeleton]')).toBeNull();
    expect(calls.at(-1)?.options.duration).toBe(220);
    expect(calls.at(-1)?.keyframes[1]).toMatchObject({ opacity: 1 });
    vi.useRealTimers();
  });

  it('menos movimento: só opacidade', async () => {
    const { calls } = mockAnimate();
    document.documentElement.setAttribute('data-reduced-motion', '');
    const user = userEvent.setup();
    render(<Board client={new QueryClient()} />);
    await user.click(screen.getByRole('button', { name: 'anterior' }));
    expect(calls[0]?.keyframes[0]).toMatchObject({
      opacity: 0,
      filter: 'none',
      translate: '0px 0',
    });
    document.documentElement.removeAttribute('data-reduced-motion');
  });
});

function Page({ ready }: { ready: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useSessionEntrance(ref, ready);
  return (
    <div ref={ref} data-testid="page">
      <h1 {...enter('rise', 0)}>Boa tarde</h1>
      <p {...enter('figure', 60)}>R$ 3.566,53</p>
    </div>
  );
}

describe('useSessionEntrance (1º carregamento da sessão)', () => {
  it('marca a entrada quando o topo tem dados, só uma vez por sessão', () => {
    vi.useFakeTimers();
    const first = render(<Page ready={false} />);
    expect(screen.getByTestId('page')).not.toHaveAttribute('data-entering');
    first.rerender(<Page ready />);
    expect(screen.getByTestId('page')).toHaveAttribute('data-entering');
    // Atrasos curtos e não uniformes por contêiner.
    expect(screen.getByText('R$ 3.566,53')).toHaveAttribute('data-enter', 'figure');
    expect(screen.getByText('R$ 3.566,53').style.getPropertyValue('--enter-delay')).toBe('60ms');
    act(() => {
      vi.advanceTimersByTime(1300);
    });
    expect(screen.getByTestId('page')).not.toHaveAttribute('data-entering');
    first.unmount();
    // Voltar ao painel na mesma sessão (outra rota e volta): não anima de novo.
    render(<Page ready />);
    expect(screen.getByTestId('page')).not.toHaveAttribute('data-entering');
    vi.useRealTimers();
  });
});
