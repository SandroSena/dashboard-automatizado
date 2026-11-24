import { useSuspenseQuery } from '@tanstack/react-query';
import { createRoute } from '@tanstack/react-router';
import { ChartColumnBig, ShieldCheck } from 'lucide-react';
import { MobileScopeTabs } from '@/app/layouts/app-shell';
import { authenticatedRoute } from '@/app/routes/authenticated-route';
import { scopeFromParam } from '@/app/scope-search';
import { PageHeadline } from '@/components/layout/page-headline';
import { EmptyState } from '@/components/ui/empty-state';
import { SectionBlock } from '@/components/ui/section-header';
import { useNow } from '@/hooks/use-now';
import { civilDateOf, formatMonthTitle } from '@/lib/format';
import { formatGreeting } from '@/lib/greeting';
import { meQueryOptions } from '@/lib/session';

const PERSONAL_BLOCKS = [
  {
    title: 'Resumo do mês',
    subtitle: 'Saldo, gastos, receitas e quanto você guardou',
    shows: 'o saldo, os gastos e quanto você guardou',
  },
  {
    title: 'Para onde foi o dinheiro',
    subtitle: 'Gastos por categoria',
    shows: 'seus gastos por categoria',
  },
  {
    title: 'Como evoluiu',
    subtitle: 'Receitas e gastos mês a mês',
    shows: 'a evolução de receitas e gastos mês a mês',
  },
] as const;

const COUPLE_BLOCKS = [
  {
    title: 'Acerto entre vocês',
    subtitle: 'Quem deve quanto, desde o início',
    shows: 'quem deve quanto para quem',
  },
  {
    title: 'Gastos do casal',
    subtitle: 'Por categoria e por pessoa',
    shows: 'os gastos do casal por categoria e por pessoa',
  },
] as const;

/** Bloco provisório (design-system §15): fala do produto, sem jargão interno. */
function ComingSoon({
  title,
  subtitle,
  shows,
}: {
  title: string;
  subtitle: string;
  shows: string;
}) {
  return (
    <SectionBlock title={title} subtitle={subtitle}>
      <EmptyState
        icon={<ChartColumnBig />}
        title="Em breve por aqui"
        description={`Assim que houver lançamentos, você vai ver ${shows} neste espaço.`}
      />
    </SectionBlock>
  );
}

function capitalize(s: string): string {
  return s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
}

/** Visão geral: manchete com saudação real (nome da sessão) e blocos ainda sem dados. */
export function OverviewPage() {
  const { data: me } = useSuspenseQuery(meQueryOptions);
  const { escopo } = overviewRoute.useSearch();
  const now = useNow();
  const scope = scopeFromParam(escopo);
  const month = capitalize(formatMonthTitle(civilDateOf(now)));

  if (scope === 'couple') {
    return (
      <>
        <title>Espaço do casal · Finanças</title>
        <div>
          <p className="text-overline text-text-subtle uppercase">
            {formatGreeting(me.displayName, now)} · {month}
          </p>
          <h1 className="mt-1 font-display text-display text-text opsz-display">Espaço do casal</h1>
          <p className="mt-2 flex items-start gap-2 text-body text-text-subtle">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            Aqui aparecem só as despesas do casal. Seus lançamentos pessoais continuam só seus.
          </p>
        </div>
        <MobileScopeTabs />
        <div className="grid gap-8 desktop:grid-cols-2 desktop:gap-10">
          {COUPLE_BLOCKS.map((b) => (
            <ComingSoon key={b.title} {...b} />
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <title>Visão geral · Finanças</title>
      <PageHeadline
        displayName={me.displayName}
        now={now}
        overline={`${month} · Pessoal`}
        lead="Seu mês em números vai aparecer aqui."
      />
      <MobileScopeTabs />
      <div className="grid gap-8 desktop:grid-cols-3 desktop:gap-10">
        {PERSONAL_BLOCKS.map((b) => (
          <ComingSoon key={b.title} {...b} />
        ))}
      </div>
    </>
  );
}

export const overviewRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: '/',
  component: OverviewPage,
});
