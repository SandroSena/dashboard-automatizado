import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { useState } from 'react';
import { Toaster } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ThemeProvider } from './providers/theme-provider';
import { createAppRouter, type AppInstance } from './router';

export interface AppProps {
  /** Router + QueryClient já criados (testes); padrão: `createAppRouter()`. */
  instance?: AppInstance;
}

/** Raiz do app: tema, Query, tooltips, roteador e toasts. */
export function App({ instance }: AppProps) {
  const [{ router, queryClient }] = useState(() => instance ?? createAppRouter());
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <RouterProvider router={router} />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
