import type { AuthenticatedUserResponse, HealthResponse } from '@server-assistant/shared';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  type AuthenticatedRequest,
  requireAuth,
} from './middleware/require-auth.js';

import { workerRoutes } from './worker.js';
import { learnerRoutes } from './learner/routes.js';

export const app = express();

const webOrigin = process.env.WEB_ORIGIN ?? 'http://localhost:5173';

app.disable('x-powered-by');
app.use(cors({ origin: webOrigin, credentials: true }));
app.use('/api/worker', workerRoutes);
app.use(express.json({ limit: '16kb' }));

app.get('/api/health', (_request, response) => {
  const result: HealthResponse = {
    service: 'server-assistant-api',
    status: 'ok',
    version: '0.1.0',
    timestamp: new Date().toISOString(),
  };

  response.json(result);
});

app.get('/api/me', requireAuth, (request: AuthenticatedRequest, response) => {
  const user = request.authenticatedUser;

  if (!user) {
    response.status(401).json({ error: 'Authentication required' });
    return;
  }

  const result: AuthenticatedUserResponse = { user };
  response.json(result);
});

app.use('/api', learnerRoutes);

app.use((_request, response) => {
  response.status(404).json({ error: 'Not found' });
});

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  void _next;
  const status = (error as { status?: number })?.status;
  if (status === 400 || status === 413) {
    response.status(status).json({ error: status === 413 ? 'BODY_TOO_LARGE' : 'INVALID_JSON' });
    return;
  }
  console.error(error);
  response.status(500).json({ error: 'Internal server error' });
});

export default app;
