# 0013 — MCP remoto (Streamable HTTP) montado na API

**Status:** Aceito · 2026-11-24

## Contexto

O usuário quer lançar gastos pelo app do Claude no celular, o que exige um conector **remoto**.

## Decisão

- `packages/mcp` é uma biblioteca: define as tools (`add_transaction`, `list_transactions`,
  `get_summary`, `list_categories`, `set_budget`, `list_households`, `get_household_balance`,
  `register_settlement`) chamando os **casos de uso** da API (sem HTTP interno).
- A API monta o servidor em `POST /mcp` com transporte **Streamable HTTP em modo stateless**
  (compatível com funções serverless). Entrada stdio opcional para uso local.
- O Claude interpreta a frase em pt-BR; a tool recebe **campos estruturados** (centavos, data
  ISO, contexto `personal`/`household`, categoria). As descrições das tools orientam: sem
  menção ao casal → pessoal; ambiguidade → perguntar ao usuário antes de chamar.
- Respostas das tools trazem o lançamento formatado em pt-BR para confirmação.

## Consequências

- Uma única implementação de regras (casos de uso) para HTTP e MCP; o isolamento (ADR 0006)
  vale igual para os dois.
