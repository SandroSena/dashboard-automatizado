# 0010 — Dinheiro em centavos e datas civis

**Status:** Aceito · 2026-11-24

## Decisão

- **Dinheiro**: inteiro em centavos. Banco `bigint`; domínio `Money` (value object imutável com
  soma, subtração, divisão com regra de arredondamento explícita); JSON como `number` inteiro
  (limite seguro de 2^53 centavos é muito acima do necessário). Moeda única BRL no v1.
- **Datas de transação**: `date` (dia civil, sem fuso), interpretadas em `America/Sao_Paulo`
  ("ontem" = dia civil anterior em São Paulo). Auditoria (`created_at`, `updated_at`) em
  `timestamptz` UTC.
- **Exibição**: `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.

## Consequências

- Nunca há float no caminho do dinheiro; arredondamento só ocorre em pontos explícitos
  (ex.: divisão 50/50, ADR 0011).
