import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

interface NodeProcessLike {
  cwd(): string;
  env: Record<string, string | undefined>;
}

interface ReqLike {
  url?: string;
}

interface ResLike {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

type ServerlessHandler = (req: ReqLike, res: ResLike) => Promise<unknown> | unknown;

const LOCAL_API_ROUTES: Record<string, string> = {
  '/api/ai/assistant': 'api/ai/assistant.js',
  '/api/ai/monitor': 'api/ai/monitor.js',
  '/api/ai/analyze': 'api/ai/analyze.js',
  '/api/payments/health': 'api/payments/health.js',
  '/api/payments/charge': 'api/payments/charge.js',
  '/api/payments/verify': 'api/payments/verify.js',
  '/api/payments/webhook': 'api/payments/webhook.js',
};

const SERVER_ENV_KEYS = [
  'GEMINI_API_KEY',
  'GEMINI_MODEL',
  'PAYMENT_PROVIDER',
  'XENDIT_SECRET_KEY',
  'XENDIT_WEBHOOK_TOKEN',
  'XENDIT_PAYMENT_METHODS',
  'PAYMONGO_SECRET_KEY',
  'PAYMONGO_WEBHOOK_SECRET',
  'PAYMONGO_PAYMENT_METHODS',
  'PAYMENT_API_KEY',
  'SUPABASE_URL',
  'VITE_SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
];

function createLocalApiMiddleware(mode: string) {
  const nodeProc = (globalThis as unknown as { process: NodeProcessLike }).process;
  const projectRoot = nodeProc.cwd().replace(/\\/g, '/').replace(/\/+$/, '');

  const syncServerEnvFromFiles = () => {
    const env = loadEnv(mode, nodeProc.cwd(), '');
    for (const key of SERVER_ENV_KEYS) {
      if (env[key] !== undefined && env[key] !== '') {
        nodeProc.env[key] = env[key];
      }
    }
  };

  syncServerEnvFromFiles();

  return async (rawReq: unknown, rawRes: unknown, next: () => void) => {
    const req = rawReq as ReqLike;
    const res = rawRes as ResLike;
    const url = req.url?.split('?')[0] ?? '';
    const relFile = LOCAL_API_ROUTES[url];
    if (!relFile) {
      return next();
    }

    try {
      // Re-sync .env / .env.local so key edits apply immediately without restarting Vite
      syncServerEnvFromFiles();
      const fileUrl = `file:///${projectRoot.replace(/^\/+/, '')}/${relFile}`;
      const mod = (await import(/* @vite-ignore */ fileUrl)) as {
        default: ServerlessHandler;
      };
      return await mod.default(req, res);
    } catch (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: false,
          success: false,
          error: err instanceof Error ? err.message : 'Local API middleware error.',
        })
      );
    }
  };
}

function localApiRoutesPlugin(mode: string): Plugin {
  return {
    name: 'crimsonstay-local-api-routes',
    configureServer(server) {
      server.middlewares.use(createLocalApiMiddleware(mode));
    },
    configurePreviewServer(server) {
      server.middlewares.use(createLocalApiMiddleware(mode));
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), localApiRoutesPlugin(mode)],
}));
