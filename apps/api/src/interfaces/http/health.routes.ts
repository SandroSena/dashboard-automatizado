import { healthResponseSchema } from '@repo/shared';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

export const healthRoutes: FastifyPluginAsyncZod = (app) => {
  app.get(
    '/health',
    {
      config: { public: true },
      schema: {
        tags: ['Sistema'],
        summary: 'Verificação de saúde',
        response: { 200: healthResponseSchema },
      },
    },
    () => ({ status: 'ok' as const }),
  );
  return Promise.resolve();
};
