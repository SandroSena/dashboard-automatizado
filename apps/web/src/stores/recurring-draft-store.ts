import { create } from 'zustand';
import type { Bank, PaymentMethod, TransactionType } from '@repo/shared';

/**
 * O que já estava preenchido no "Lançar" quando a pessoa escolheu "Criar como recorrente":
 * o formulário do recorrente abre com isso (texto como digitado; nada é calculado aqui).
 */
export interface RecurringDraft {
  scope: 'personal' | 'couple';
  /** Receita só no pessoal (o formulário do recorrente garante despesa no casal). */
  type: TransactionType;
  description: string;
  /** Valor como digitado ("55,90"). */
  amount: string;
  categoryId: string;
  paymentMethod: PaymentMethod | null;
  bank: Bank | null;
  /** Dia da data escolhida no "Lançar" (sugestão para "Todo dia"). */
  dayOfMonth: number | null;
}

interface RecurringDraftState {
  draft: RecurringDraft | null;
  setDraft: (draft: RecurringDraft | null) => void;
}

/** Só UI: rascunho levado do "Lançar" para o "Novo recorrente". */
export const useRecurringDraftStore = create<RecurringDraftState>()((set) => ({
  draft: null,
  setDraft: (draft) => {
    set({ draft });
  },
}));
