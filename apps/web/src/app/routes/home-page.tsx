import { useSuspenseQuery } from '@tanstack/react-query';
import { createLazyRoute, getRouteApi } from '@tanstack/react-router';
import { LoadingRegion } from '@/components/ui/skeleton';
import { CoupleSpace } from '@/features/couple/components/couple-space';
import { PersonalOverview } from '@/features/overview/components/personal-overview';
import { useNow } from '@/hooks/use-now';
import { activeHousehold } from '@/lib/finance-context';
import { civilDateOf, monthOf } from '@/lib/format';
import { meQueryOptions } from '@/lib/session';
import { MobileScopeTabs, useScope } from '../layouts/app-shell';

const route = getRouteApi('/_autenticado/');

/** Visão geral: pessoal ou espaço do casal (mesma rota, escopo na URL). */
function HomePage() {
  const { data: me } = useSuspenseQuery(meQueryOptions);
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { scope } = useScope();
  const now = useNow();
  const currentMonth = monthOf(civilDateOf(now));
  const month = search.mes ?? currentMonth;
  const household = activeHousehold(me);
  const onEditConsumed = () => {
    void navigate({ search: (prev) => ({ ...prev, editar: undefined }), replace: true });
  };
  const onMonthChange = (mes: string) => {
    void navigate({ search: (prev) => ({ ...prev, mes: mes === currentMonth ? undefined : mes }) });
  };

  if (scope === 'couple' && household) {
    return (
      // Um só "Carregando…" para a tela inteira (auditoria M4).
      <LoadingRegion label="Carregando o espaço do casal…">
        <title>Espaço do casal · Finanças</title>
        <CoupleSpace
          me={me}
          household={household}
          now={now}
          month={month}
          currentMonth={currentMonth}
          onMonthChange={onMonthChange}
          period={search.periodo ?? 1}
          onPeriodChange={(periodo) => {
            void navigate({
              search: (prev) => ({ ...prev, periodo: periodo === 1 ? undefined : periodo }),
            });
          }}
          categoryId={search.categoria}
          onCategoryChange={(categoria) => {
            void navigate({ search: (prev) => ({ ...prev, categoria }) });
          }}
          scopeTabs={<MobileScopeTabs />}
        />
      </LoadingRegion>
    );
  }

  return (
    <LoadingRegion label="Carregando o painel…">
      <title>Visão geral · Finanças</title>
      <PersonalOverview
        me={me}
        now={now}
        month={month}
        currentMonth={currentMonth}
        onMonthChange={onMonthChange}
        consolidated={search.consolidado === true}
        onConsolidatedChange={(on) => {
          void navigate({ search: (prev) => ({ ...prev, consolidado: on || undefined }) });
        }}
        scopeTabs={<MobileScopeTabs />}
        startEditing={search.editar === true}
        onStartEditingConsumed={onEditConsumed}
      />
    </LoadingRegion>
  );
}

export const Route = createLazyRoute('/_autenticado/')({ component: HomePage });
