import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge ciente das escalas do design system (tamanhos de texto e raios próprios),
 * para que `text-kpi` não seja tratado como cor e descarte `text-text`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'display',
            'title',
            'section',
            'lead',
            'kpi',
            'kpi-sm',
            'hero',
            'stat',
            'body',
            'body-sm',
            'label',
            'overline',
            'axis',
          ],
        },
      ],
      rounded: [{ rounded: ['none', 'sm', 'control', 'overlay', 'sheet', 'full'] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
