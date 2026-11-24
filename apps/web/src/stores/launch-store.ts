import { create } from 'zustand';

/** Pré-seleção ao abrir o "Lançar" (ex.: vazio de gráfico pede uma despesa). */
export interface LaunchPreset {
  type?: 'expense' | 'income';
  scope?: 'personal' | 'couple';
}

/**
 * Estado de UI do diálogo "Lançar" (aberto pelo cabeçalho, pela barra mobile e pelos vazios
 * "Lançar o primeiro gasto"). Só UI — os dados do lançamento vivem no formulário/servidor.
 */
interface LaunchState {
  open: boolean;
  /** Já foi aberto nesta sessão (o formulário fica montado). */
  everOpened: boolean;
  preset: LaunchPreset;
  openLaunch: (preset?: LaunchPreset) => void;
  setOpen: (open: boolean) => void;
}

export const useLaunchStore = create<LaunchState>()((set) => ({
  open: false,
  everOpened: false,
  preset: {},
  openLaunch: (preset = {}) => {
    set({ open: true, everOpened: true, preset });
  },
  setOpen: (open) => {
    set(open ? { open, everOpened: true } : { open });
  },
}));

export const openLaunch = (preset?: LaunchPreset) => {
  useLaunchStore.getState().openLaunch(preset);
};
