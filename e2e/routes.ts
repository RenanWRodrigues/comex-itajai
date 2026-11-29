/** App routes covered by e2e: warmed up before the run and checked by axe. Add pages as they are built (prompts 15–19). */
export const ROUTES = ['/', '/brasil', '/porto', '/rotas', '/prazos', '/demurrage', '/_design', '/_3d', '/acesso-negado'] as const;

/** Routes that need the admin dev login (warmed up logged in; axe runs in their own specs). */
export const ADMIN_ROUTES = ['/admin/importar'] as const;

/** Dashboards: without a session they show the sign-in card (axe above); logged in they are warmed up here and
 * checked by axe in their own specs (e.g. torre.spec.ts). */
export const DASHBOARD_ROUTES = ['/', '/brasil', '/porto', '/rotas', '/prazos', '/demurrage'] as const;

/** APIs and file routes the pages call: compiled before the tests (in dev, a route's first compile can take longer
 * than an expect, and the hot reload it triggers aborts navigations in progress). Requested logged in. */
export const WARM_APIS = ['/api/torre', '/api/torre?flow=import', '/api/health', '/api/brasil', '/api/porto', '/api/rotas', '/api/rotas?port=CNSHA', '/api/prazos', '/api/demurrage', '/api/demurrage/alerts.csv', '/admin/importar/modelo/faturas'] as const;
