/** App routes covered by e2e: warmed up before the run and checked by axe. Add pages as they are built (prompts 15–19). */
export const ROUTES = ['/', '/_design', '/_3d', '/acesso-negado'] as const;

/** Routes that need the admin dev login (warmed up logged in; axe runs in their own specs). */
export const ADMIN_ROUTES = ['/admin/importar'] as const;
