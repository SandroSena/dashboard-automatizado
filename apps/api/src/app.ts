import Fastify, { type FastifyInstance } from 'fastify';
import { healthRoutes } from './interfaces/http/health.routes.js';

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });
  void app.register(healthRoutes, { prefix: '/api' });
  return app;
}
