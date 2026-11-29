import type { Bank } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Info } from 'lucide-react';
import {
  BankBars,
  ShareText,
  sortBankItems,
  type BankBarItem,
} from '@/components/charts/bank-bars';
import { ChartFrame } from '@/components/charts/chart-frame';
import { DataTable } from '@/components/ui/data-table';
import { MoneyText } from '@/components/ui/money-text';
import { textLinkClass } from '@/components/ui/text-link';
import { formatMoney, formatMonthName, formatPercent } from '@/lib/format';
import { BANK_LABEL, BANK_NONE_LABEL, BANKS, bankUrlValue } from '@/lib/labels';
import { spendingByBankQueryOptions } from '../api/dashboard';
import { LaunchFirst } from './personal-blocks';

const list = new Intl.ListFormat('pt-BR', { style: 'long', type: 'conjunction' });

const nameOf = (bank: Bank | null) => (bank ? BANK_LABEL[bank] : BANK_NONE_LABEL);

/** % para o leitor de tela/resumo ("menos de 0,1%" em vez de "0,0%"). */
const shareText = (share: number) =>
  share > 0 && share < 0.001 ? 'menos de 0,1%' : formatPercent(share);

/** Resumo textual (aria-describedby): o banco que mais pesou, o 2º e a parte sem banco. */
function summaryOf(items: readonly BankBarItem[], month: string): string {
  const banks = items.filter((i) => i.bank !== null);
  const none = items.find((i) => i.bank === null);
  if (items.length === 0) return `Gastos por banco em ${month}.`;
  if (banks.length === 0) return `Todos os gastos de ${month} estão sem banco.`;
  const [top, second] = banks;
  const head = top
    ? `${nameOf(top.bank)} concentra ${shareText(top.share)} dos gastos de ${month}${second ? `, seguido de ${nameOf(second.bank)} (${shareText(second.share)})` : ''}.`
    : '';
  return none ? `${head} ${shareText(none.share)} estão sem banco.` : head;
}

/**
 * "Gastos por banco" (opção A, §22): despesas **pessoais** do mês por banco, da API
 * (`spending-by-bank`, sempre `context=personal`). Só no painel pessoal; com a parte do casal
 * ligada continua pessoal e o subtítulo começa com "Só gastos pessoais". Cada linha leva à lista
 * filtrada por banco e mês; "Sem banco" (lançamentos antigos) vem por último, com o link para
 * completá-los. Sem animação de desenho das barras (ADR 0026).
 */
export function BanksBlock({ month, consolidated }: { month: string; consolidated: boolean }) {
  const q = useQuery(spendingByBankQueryOptions(month));
  const monthName = formatMonthName(month);
  const items = sortBankItems(
    (q.data?.items ?? []).map((i) => ({ bank: i.bank, cents: i.totalCents, share: i.share })),
  );
  const future = q.data?.monthStatus === 'future';
  const none = items.find((i) => i.bank === null);
  const onlyNone = items.length > 0 && items.every((i) => i.bank === null);
  const present = new Set(items.map((i) => i.bank));
  const missing = BANKS.filter((b) => !present.has(b));
  const total = q.data?.totalCents;
  const state = q.isPending
    ? 'loading'
    : q.isError
      ? 'error'
      : items.length === 0
        ? 'empty'
        : 'ready';

  const totalText =
    total === undefined || items.length === 0
      ? monthName
      : future
        ? `Já lançado: ${formatMoney(total)}`
        : consolidated
          ? `${formatMoney(total)} em ${monthName}`
          : `${formatMoney(total)} gastos em ${monthName}`;

  return (
    <ChartFrame
      title="Gastos por banco"
      subtitle={consolidated ? `Só gastos pessoais · ${totalText}` : totalText}
      summary={summaryOf(items, monthName)}
      skeleton="hbars"
      state={state}
      onRetry={() => void q.refetch()}
      errorMessage="Não foi possível carregar os gastos por banco."
      empty={{
        title: future ? `Nada lançado em ${monthName} ainda` : `Nenhum gasto em ${monthName}`,
        description: future
          ? 'Parcelas e lançamentos com data neste mês aparecem aqui, separados pelo banco.'
          : 'Quando você lançar uma despesa, ela aparece aqui separada pelo banco.',
        action: <LaunchFirst />,
      }}
      table={
        <DataTable
          caption="Gasto por banco"
          captionHidden
          rows={items}
          getRowId={(i) => i.bank ?? 'sem-banco'}
          columns={[
            { id: 'bank', header: 'Banco', cell: (i) => nameOf(i.bank), mobile: 'primary' },
            {
              id: 'share',
              header: '%',
              align: 'right',
              cell: (i) => <ShareText share={i.share} />,
              mobile: 'secondary',
            },
            {
              id: 'value',
              header: 'Valor',
              align: 'right',
              cell: (i) => <MoneyText cents={i.cents} />,
              mobile: 'value',
            },
          ]}
        />
      }
    >
      <BankBars items={items} month={month} />
      {missing.length > 0 && !onlyNone ? (
        <p className="mt-2 text-body-sm text-text-subtle">
          Nada em {monthName}: {list.format(missing.map((b) => BANK_LABEL[b]))}.
        </p>
      ) : null}
      {none ? (
        <p className="mt-3 flex items-start gap-2 text-body-sm text-text-subtle">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            {onlyNone ? (
              `Os gastos de ${monthName} foram lançados antes de o app pedir o banco. Abra um lançamento e escolha o banco para ele aparecer aqui.`
            ) : (
              <>
                <strong className="font-semibold text-text">{BANK_NONE_LABEL}</strong> são
                lançamentos de antes de o app pedir o banco.
              </>
            )}{' '}
            <Link
              to="/lancamentos"
              search={{ mes: month, banco: bankUrlValue(null) }}
              className={textLinkClass}
            >
              Ver lançamentos sem banco
            </Link>
          </span>
        </p>
      ) : null}
    </ChartFrame>
  );
}
