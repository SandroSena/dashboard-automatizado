import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Avatar } from './avatar';

const URL_A = '/api/users/0193a000-0000-7000-8000-000000000001/avatar?v=1';
const URL_B = '/api/users/0193a000-0000-7000-8000-000000000001/avatar?v=2';

describe('Avatar', () => {
  it('sem foto: iniciais na cor do membro, decorativo', () => {
    const { container } = render(<Avatar displayName="Laura Souza" member={2} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveAttribute('aria-hidden', 'true');
    expect(root).toHaveTextContent('LS');
    expect(root).toHaveClass('bg-member-b');
    expect(container.querySelector('img')).toBeNull();
  });

  it('com foto: a imagem só aparece depois de carregar; as iniciais ficam por baixo', () => {
    const { container } = render(<Avatar displayName="Sandro" src={URL_A} />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('src', URL_A);
    expect(img).toHaveClass('opacity-0');
    expect(container.firstElementChild).toHaveTextContent('S');

    fireEvent.load(img as HTMLImageElement);
    expect(img).toHaveClass('opacity-100');
    expect(img).toHaveAttribute('data-state', 'loaded');
  });

  it('se a foto falha ao carregar, some e ficam as iniciais', () => {
    const { container } = render(<Avatar displayName="Sandro" src={URL_A} />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(container.firstElementChild).toHaveTextContent('S');
  });

  it('foto nova (outra versão) tenta carregar de novo depois de uma falha', () => {
    const { container, rerender } = render(<Avatar displayName="Sandro" src={URL_A} />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    rerender(<Avatar displayName="Sandro" src={URL_B} />);
    expect(container.querySelector('img')).toHaveAttribute('src', URL_B);
  });

  it('src null volta às iniciais', () => {
    const { container, rerender } = render(<Avatar displayName="Sandro" src={URL_A} />);
    rerender(<Avatar displayName="Sandro" src={null} />);
    expect(container.querySelector('img')).toBeNull();
  });
});
