import {
  categorical,
  categoryColorNames,
  categoryColorWarnings,
  categoryColorWarningText,
  CUSTOM_CATEGORY_COLOR_LABEL,
  deriveCategoryColor,
  formatOklch,
  resolveCategoryColor,
  semanticColor,
  type CategoryColorRef,
  type CategoryPaletteIndex,
  type Theme,
} from '@repo/tokens';
import { Pipette, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { categoryBarClass, chartDotClass, type ChartColorIndex } from '@/components/ui/data-table';
import { isCustomColor, isPaletteColor } from '@/lib/category-marks';
import { cn } from '@/lib/utils';

/** Rótulo da opção neutra (sem `colorIndex` nem `customColor`). */
export const NO_COLOR_LABEL = 'Sem cor';

/** Cor livre sugerida quando a pessoa abre "Personalizada" pela primeira vez. */
export const DEFAULT_CUSTOM_COLOR = '#7a5af8';

/** Valor do campo: cor pronta, cor livre ou nenhuma (exclusivos, como no contrato). */
export interface CategoryColorValue {
  colorIndex: ChartColorIndex | null;
  customColor: string | null;
}

/** Outra categoria do mesmo tipo e contexto (para o aviso de cor parecida). */
export interface ColorNeighbor {
  name: string;
  colorIndex: number | null;
  customColor: string | null;
}

/** Nome da cor pronta (rótulo visível e do leitor de tela — nunca só a cor). */
export const colorName = (index: ChartColorIndex): string => categoryColorNames[index - 1] ?? '';

/**
 * Ordem de **exibição** das 16 cores, agrupadas por matiz (do vermelho ao roxo; o cinza por
 * último). O índice salvo não muda: só a posição na grade.
 */
const DISPLAY_ORDER: readonly ChartColorIndex[] = categorical.light
  .map((c, i) => ({ index: (i + 1) as ChartColorIndex, chroma: c[1], hue: c[2] }))
  .sort((a, b) => (a.chroma < 0.05 ? 999 : a.hue) - (b.chroma < 0.05 ? 999 : b.hue))
  .map((c) => c.index);

function refOf(c: {
  colorIndex: number | null;
  customColor: string | null;
}): CategoryColorRef | null {
  if (isPaletteColor(c.colorIndex)) return { index: c.colorIndex satisfies CategoryPaletteIndex };
  if (isCustomColor(c.customColor)) return { custom: c.customColor };
  return null;
}

const listFormat = new Intl.ListFormat('pt-BR', { style: 'long', type: 'conjunction' });

/**
 * Aviso de cor **repetida** (§16: no mesmo gráfico ou lista, duas categorias nunca dividem a cor;
 * uma delas fica vazada). Sem ele, escolher uma cor pronta já usada parece defeito ("escolhi a cor
 * e ela não aparece"). `color` = nome da cor pronta ou `null` para a mesma cor livre.
 */
export function takenColorText(
  names: readonly string[],
  color: string | null,
  free: readonly string[],
): string {
  const who = listFormat.format(names);
  const uses = names.length > 1 ? 'já usam' : 'já usa';
  const what = color ?? 'essa cor';
  const hint = free.length > 0 ? ` Ainda livres: ${listFormat.format(free)}.` : '';
  return `${who} ${uses} ${what}. Quando aparecem no mesmo gráfico ou lista, só uma fica colorida; a outra fica vazada (sem cor).${hint}`;
}

/** Valor que acalma depois de `ms` (o seletor nativo dispara a cada movimento). */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => {
      setSettled(value);
    }, ms);
    return () => {
      clearTimeout(id);
    };
  }, [value, ms]);
  return settled;
}

const swatchLabelClass = cn(
  'inline-flex size-10 cursor-pointer items-center justify-center rounded-full',
  'has-focus-visible:outline-(length:--size-focus-ring-width) has-focus-visible:outline-offset-(--size-focus-ring-offset) has-focus-visible:outline-focus has-focus-visible:outline-solid',
);
const checkedRing = 'ring-2 ring-text ring-offset-2 ring-offset-surface-overlay';

export interface CategoryColorFieldProps {
  value: CategoryColorValue;
  onChange: (value: CategoryColorValue) => void;
  /** Outras categorias do mesmo tipo e contexto (sem a que está sendo editada). */
  neighbors: readonly ColorNeighbor[];
  error?: string;
}

/**
 * "Cor nos gráficos" (Fase 5, opção C): 16 cores prontas (agrupadas por matiz), "Sem cor" e
 * "Personalizada" (seletor nativo). O nome da cor fica em texto, há prévia nos dois temas e,
 * para a cor livre, avisos que **não** impedem salvar.
 */
export function CategoryColorField({ value, onChange, neighbors, error }: CategoryColorFieldProps) {
  const id = useId();
  const pickerRef = useRef<HTMLInputElement>(null);
  /** A última cor livre escolhida fica guardada ao passar por uma cor pronta e voltar. */
  const [draft, setDraft] = useState(value.customColor ?? DEFAULT_CUSTOM_COLOR);
  /** Escolheu "Personalizada" com o ponteiro: abre o seletor nativo em seguida. */
  const openPickerOnSelect = useRef(false);
  const mode = value.customColor !== null ? 'custom' : value.colorIndex !== null ? 'index' : 'none';

  useEffect(() => {
    if (mode !== 'custom' || !openPickerOnSelect.current) return;
    openPickerOnSelect.current = false;
    const picker = pickerRef.current;
    picker?.focus();
    try {
      picker?.showPicker();
    } catch {
      // Sem `showPicker` (navegador antigo/jsdom): o campo ganha foco e abre com Enter/clique.
    }
  }, [mode]);

  const chosenName =
    mode === 'custom'
      ? `${CUSTOM_CATEGORY_COLOR_LABEL} (${value.customColor ?? ''})`
      : value.colorIndex !== null
        ? colorName(value.colorIndex)
        : NO_COLOR_LABEL;

  /** Cor pronta → categorias vizinhas que já a usam (marca na amostra + aviso de repetida). */
  const usedBy = useMemo(() => {
    const map = new Map<ChartColorIndex, string[]>();
    for (const n of neighbors) {
      if (!isPaletteColor(n.colorIndex)) continue;
      map.set(n.colorIndex, [...(map.get(n.colorIndex) ?? []), n.name]);
    }
    return map;
  }, [neighbors]);
  const freeNames = useMemo(
    () => DISPLAY_ORDER.filter((i) => !usedBy.has(i)).map(colorName),
    [usedBy],
  );

  const settledCustom = useSettled(value.customColor, 250);
  const warnings = useMemo(() => {
    if (mode === 'index' && value.colorIndex !== null) {
      const names = usedBy.get(value.colorIndex);
      return names ? [takenColorText(names, colorName(value.colorIndex), freeNames)] : [];
    }
    if (mode !== 'custom' || !isCustomColor(settledCustom)) return [];
    const hex = settledCustom.toLowerCase();
    const sameHex = neighbors
      .filter((n) => !isPaletteColor(n.colorIndex) && n.customColor?.toLowerCase() === hex)
      .map((n) => n.name);
    const others = neighbors.flatMap((n) => {
      const ref = refOf(n);
      return ref ? [{ name: n.name, ref }] : [];
    });
    try {
      const found = categoryColorWarnings(hex, others)
        // Mesma cor livre: o aviso certo é o de repetida (uma delas fica vazada), não "parecida".
        .filter((w) => !(w.kind === 'similar' && sameHex.includes(w.name)))
        .map(categoryColorWarningText);
      return sameHex.length > 0 ? [takenColorText(sameHex, null, freeNames), ...found] : found;
    } catch {
      return [];
    }
  }, [mode, value.colorIndex, settledCustom, neighbors, usedBy, freeNames]);

  const selectCustom = (hex: string) => {
    setDraft(hex);
    onChange({ colorIndex: null, customColor: hex.toLowerCase() });
  };

  return (
    <fieldset
      className="flex flex-col gap-3"
      aria-describedby={`${id}-nome ${id}-dica`}
      aria-invalid={error ? true : undefined}
    >
      <legend className="mb-1.5 text-label text-text">Cor nos gráficos</legend>
      {/* 2 linhas de 8 (quentes em cima, frias embaixo): cabe em 320px com alvos de 40px. */}
      <div className="grid w-fit grid-cols-8">
        {DISPLAY_ORDER.map((index) => {
          const checked = mode === 'index' && value.colorIndex === index;
          const users = usedBy.get(index);
          const usedText = users ? `Já usada por ${listFormat.format(users)}` : undefined;
          return (
            <label
              key={index}
              className={swatchLabelClass}
              title={usedText ? `${colorName(index)} — ${usedText}` : colorName(index)}
            >
              <input
                type="radio"
                name={`${id}-cor`}
                value={String(index)}
                checked={checked}
                onChange={() => {
                  onChange({ colorIndex: index, customColor: null });
                }}
                aria-label={colorName(index)}
                aria-describedby={usedText ? `${id}-uso-${String(index)}` : undefined}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                data-em-uso={users ? '' : undefined}
                className={cn(
                  'flex size-6 items-center justify-center rounded-full',
                  chartDotClass[index],
                  checked && checkedRing,
                )}
              >
                {/* Ponto da cor da janela: toda cor pronta tem ≥ 3:1 contra ela (§17). */}
                {users ? <span className="block size-2 rounded-full bg-surface-overlay" /> : null}
              </span>
              {usedText ? (
                <span id={`${id}-uso-${String(index)}`} className="sr-only">
                  {usedText}
                </span>
              ) : null}
            </label>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <label className="inline-flex cursor-pointer items-center gap-2">
          <span className={swatchLabelClass}>
            <input
              type="radio"
              name={`${id}-cor`}
              value="sem-cor"
              checked={mode === 'none'}
              onChange={() => {
                onChange({ colorIndex: null, customColor: null });
              }}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={cn(
                'block size-6 rounded-full',
                categoryBarClass('other'),
                mode === 'none' && checkedRing,
              )}
            />
          </span>
          <span className="text-body text-text">{NO_COLOR_LABEL}</span>
        </label>
        <label className="inline-flex cursor-pointer items-center gap-2">
          <span className={swatchLabelClass}>
            <input
              type="radio"
              name={`${id}-cor`}
              value="personalizada"
              checked={mode === 'custom'}
              onPointerDown={() => {
                openPickerOnSelect.current = mode !== 'custom';
              }}
              onChange={() => {
                selectCustom(draft);
              }}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={cn(
                'flex size-6 items-center justify-center rounded-full border border-border-input text-text-subtle',
                '[&>svg]:size-(--size-icon-sm)',
                mode === 'custom' && checkedRing,
              )}
            >
              <Pipette />
            </span>
          </span>
          <span className="text-body text-text">{CUSTOM_CATEGORY_COLOR_LABEL}</span>
        </label>
      </div>

      {mode === 'custom' ? (
        <label className="inline-flex items-center gap-3 self-start">
          <input
            ref={pickerRef}
            type="color"
            value={value.customColor ?? draft}
            onChange={(e) => {
              selectCustom(e.target.value);
            }}
            className="focus-ring h-10 w-14 cursor-pointer rounded-sm border border-border-input bg-surface p-1"
          />
          <span className="text-body text-text">Escolher a cor personalizada</span>
        </label>
      ) : null}

      <p id={`${id}-nome`} className="text-body text-text" aria-live="polite">
        Cor: {chosenName}
      </p>

      <ThemePreview value={value} />

      <div aria-live="polite" className="empty:hidden">
        {warnings.length > 0 ? (
          // Sem fundo (§21): o fio em `warning` e o ícone, como o `FormAlert`.
          <div className="flex gap-3 border-l-(length:--size-rule-width) border-warning py-1 pl-3">
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 size-(--size-icon-md) shrink-0 text-warning"
            />
            <ul className="flex flex-col gap-1">
              {warnings.map((w) => (
                <li key={w} className="text-body-sm text-text">
                  {w}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      {error ? <p className="text-body-sm text-negative">{error}</p> : null}
      <p id={`${id}-dica`} className="text-body-sm text-text-subtle">
        {usedBy.size > 0 ? 'Cores com um ponto no meio já são de outra categoria. ' : null}
        {`“${NO_COLOR_LABEL}” aparece vazada nos gráficos e listas.`}
      </p>
    </fieldset>
  );
}

const themeLabel: Record<Theme, string> = { light: 'Tema claro', dark: 'Tema escuro' };

/** Valor CSS da marca num tema fixo (a prévia não depende do tema da página). */
function markCss(value: CategoryColorValue, theme: Theme): string | null {
  const ref = refOf(value);
  if (!ref) return null;
  try {
    return 'custom' in ref
      ? deriveCategoryColor(ref.custom, theme).css
      : formatOklch(resolveCategoryColor(ref, theme));
  } catch {
    return null;
  }
}

/**
 * Prévia nos temas claro e escuro, lado a lado. As cores vêm dos tokens (TS) do tema de cada
 * quadro — por isso via variáveis inline, sem depender do `data-theme` da página.
 */
function ThemePreview({ value }: { value: CategoryColorValue }) {
  return (
    <div className="grid grid-cols-2 gap-2" aria-hidden="true" data-testid="previa-cor">
      {(['light', 'dark'] as const).map((theme) => {
        const mark = markCss(value, theme);
        const style = {
          '--preview-surface': formatOklch(semanticColor('surface', theme)),
          '--preview-text': formatOklch(semanticColor('text-subtle', theme)),
          '--preview-track': formatOklch(semanticColor('surface-sunken', theme)),
          '--preview-other': formatOklch(semanticColor('chart-other', theme)),
          '--preview-border': formatOklch(semanticColor('border', theme)),
          ...(mark ? { '--preview-mark': mark } : {}),
        } as CSSProperties;
        const markClass = mark
          ? 'bg-(--preview-mark)'
          : 'border-[calc(var(--size-hairline-width)*1.5)] border-(--preview-other) bg-transparent';
        return (
          <div
            key={theme}
            style={style}
            data-preview-theme={theme}
            className="flex flex-col gap-2 rounded-md border border-(--preview-border) bg-(--preview-surface) p-3"
          >
            <span className="inline-flex items-center gap-1.5 text-body-sm text-(--preview-text)">
              <span className={cn('inline-block size-2 shrink-0 rounded-full', markClass)} />
              {themeLabel[theme]}
            </span>
            <span className="block h-2 rounded-sm bg-(--preview-track)">
              <span className={cn('block h-full w-2/3 rounded-sm', markClass)} />
            </span>
          </div>
        );
      })}
    </div>
  );
}
