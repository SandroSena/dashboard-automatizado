/**
 * Dados fictícios para as stories (reproduzem a página 3 do PDF Tinta & Papel v2).
 * Em produção tudo isto vem da API (totais, razões e saldos prontos); aqui são constantes.
 */
import type { CategoryBarItem } from '@/components/charts/category-bars';
import type { NavItem } from '@/components/layout/app-header';
import type { SearchResults } from '@/components/layout/search-field';
import type { ChartColorIndex } from '@/components/ui/data-table';

export const sessionUser = {
  displayName: 'Sandro',
  email: 'sandro@exemplo.com',
  partnerName: 'Laura',
  member: 1 as const,
};

/** 24/11/2026 15:00 em São Paulo → "Boa tarde". */
export const storyNow = new Date('2026-11-24T15:00:00-03:00');
/** "atualizado hoje, 09:12" */
export const updatedAt = new Date('2026-11-24T09:12:00-03:00');

export const navItems: readonly NavItem[] = [
  { label: 'Visão geral', href: '#visao-geral', current: true },
  { label: 'Lançamentos', href: '#lancamentos' },
  { label: 'Orçamentos', href: '#orcamentos' },
  { label: 'Categorias', href: '#categorias' },
];

export const kpis = {
  balance: { cents: 356_653, delta: -0.194 },
  spent: { cents: 891_347, delta: 0.042 },
  received: { cents: 1_248_000, delta: -0.039 },
  savingsRate: { ratio: 0.286, deltaPoints: -5.5 },
  comparison: 'vs out/26',
};

/** Evolução mensal (centavos). */
export const monthlyEvolution = [
  { month: '2025-12', received: 1_180_000, spent: 1_000_000 },
  { month: '2026-01', received: 1_260_000, spent: 920_000 },
  { month: '2026-02', received: 1_190_000, spent: 850_000 },
  { month: '2026-03', received: 1_210_000, spent: 880_000 },
  { month: '2026-04', received: 1_330_000, spent: 920_000 },
  { month: '2026-05', received: 1_220_000, spent: 870_000 },
  { month: '2026-06', received: 1_300_000, spent: 1_030_000 },
  { month: '2026-07', received: 1_350_000, spent: 870_000 },
  { month: '2026-08', received: 1_400_000, spent: 950_000 },
  { month: '2026-09', received: 1_240_000, spent: 860_000 },
  { month: '2026-10', received: 1_300_000, spent: 855_000 },
  { month: '2026-11', received: 1_248_000, spent: 891_347 },
] as const;

/** Fluxo de caixa dos últimos 6 meses (gasto negativo; saldo vem pronto da API). */
export const cashFlow = [
  { month: '2026-06', received: 1_300_000, spent: -1_030_000, balance: 270_000 },
  { month: '2026-07', received: 1_350_000, spent: -870_000, balance: 480_000 },
  { month: '2026-08', received: 1_400_000, spent: -950_000, balance: 450_000 },
  { month: '2026-09', received: 1_240_000, spent: -860_000, balance: 380_000 },
  { month: '2026-10', received: 1_300_000, spent: -855_000, balance: 445_000 },
  { month: '2026-11', received: 1_248_000, spent: -891_347, balance: 356_653 },
] as const;

export const categories: readonly CategoryBarItem[] = [
  { id: 'moradia', name: 'Moradia', color: 1, cents: 285_000, share: 0.32 },
  // Fase 5, opção 3: "Outros" é neutra (vazada); a cor 8 é de "Contas da casa".
  { id: 'outros', name: 'Outros', color: 'other', cents: 159_574, share: 0.179 },
  { id: 'mercado', name: 'Mercado', color: 2, cents: 134_218, share: 0.151 },
  { id: 'restaurantes', name: 'Restaurantes', color: 3, cents: 91_235, share: 0.102 },
  { id: 'transporte', name: 'Transporte', color: 4, cents: 78_490, share: 0.088 },
  { id: 'saude', name: 'Saúde', color: 5, cents: 64_000, share: 0.072 },
  { id: 'lazer', name: 'Lazer', color: 6, cents: 49_870, share: 0.056 },
  { id: 'assinaturas', name: 'Assinaturas', color: 7, cents: 28_960, share: 0.032 },
];

export interface TopExpense {
  id: string;
  date: string;
  description: string;
  category: string;
  color: ChartColorIndex;
  payment: string;
  cents: number;
}

export const topExpenses: readonly TopExpense[] = [
  {
    id: 't1',
    date: '2026-11-05',
    description: 'Aluguel',
    category: 'Moradia',
    color: 1,
    payment: 'Pix',
    cents: -240_000,
  },
  {
    id: 't2',
    date: '2026-11-12',
    description: 'Pão de Açúcar',
    category: 'Mercado',
    color: 2,
    payment: 'Crédito',
    cents: -48_632,
  },
  {
    id: 't3',
    date: '2026-11-08',
    description: 'Seguro do carro (3/10)',
    category: 'Transporte',
    color: 4,
    payment: 'Crédito',
    cents: -31_290,
  },
  {
    id: 't4',
    date: '2026-11-19',
    description: 'Coco Bambu',
    category: 'Restaurantes',
    color: 3,
    payment: 'Crédito',
    cents: -26_840,
  },
  {
    id: 't5',
    date: '2026-11-14',
    description: 'Drogasil',
    category: 'Saúde',
    color: 5,
    payment: 'Débito',
    cents: -21_455,
  },
];

export const budgets = [
  {
    id: 'b1',
    label: 'Restaurantes',
    spentCents: 91_235,
    budgetCents: 70_000,
    ratio: 1.303,
    remainingCents: -21_235,
  },
  {
    id: 'b2',
    label: 'Assinaturas',
    spentCents: 28_960,
    budgetCents: 30_000,
    ratio: 0.965,
    remainingCents: 1_040,
  },
  {
    id: 'b3',
    label: 'Mercado',
    spentCents: 134_218,
    budgetCents: 150_000,
    ratio: 0.895,
    remainingCents: 15_782,
  },
  {
    id: 'b4',
    label: 'Transporte',
    spentCents: 78_490,
    budgetCents: 110_000,
    ratio: 0.714,
    remainingCents: 31_510,
  },
] as const;

export const searchResults: SearchResults = {
  personal: [
    {
      id: 's1',
      date: '2026-11-23',
      description: 'iFood',
      categoryName: 'Restaurantes',
      categoryColor: 3,
      amountCents: -4_590,
      scope: 'personal',
    },
    {
      id: 's2',
      date: '2026-11-16',
      description: 'iFood',
      categoryName: 'Restaurantes',
      categoryColor: 3,
      amountCents: -6_230,
      scope: 'personal',
    },
    {
      id: 's3',
      date: '2026-11-02',
      description: 'iFood Mercado',
      categoryName: 'Mercado',
      categoryColor: 2,
      amountCents: -3_800,
      scope: 'personal',
    },
  ],
  couple: [
    {
      id: 's4',
      date: '2026-11-09',
      description: 'iFood — jantar',
      categoryName: 'Restaurantes',
      categoryColor: 3,
      amountCents: -8_840,
      scope: 'couple',
      paidBy: { label: 'Laura pagou', member: 2 },
    },
  ],
  total: 7,
};

export const emptySearch: SearchResults = { personal: [], couple: [], total: 0 };
