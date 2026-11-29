import { count } from 'drizzle-orm';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { getDb } from '@/db/app';
import { containers, customs_declarations, demurrage_invoices, shipments } from '@/db/schema';
import { fmtInt } from '@/domain/format';
import { requireAdmin } from '@/lib/auth/server';
import { ImportForm } from './ImportForm';

export const metadata = { title: 'Importar dados · Ylumora Comex Itajaí' };
export const dynamic = 'force-dynamic';

/** Upload of the company's ERP/TMS data (prompt 11). Admin only. */
export default async function ImportPage() {
  const user = await requireAdmin('/admin/importar');
  const db = await getDb();
  const total = async (t: typeof shipments | typeof containers | typeof customs_declarations | typeof demurrage_invoices) =>
    (await db.select({ n: count() }).from(t))[0]!.n;
  const [s, c, d, i] = await Promise.all([total(shipments), total(containers), total(customs_declarations), total(demurrage_invoices)]);
  return (
    <DashboardShell
      section="Administração · Importar dados"
      subtitle={user.email}
      headline="Importação de embarques, contêineres, eventos e faturas"
      highlight="Importação"
      lede={`Os dados internos que alimentam OTIF, OTD, prazos e demurrage. Cada linha é validada antes de gravar; nada é importado com erro sem sua confirmação. Hoje a base tem ${fmtInt(s)} embarques, ${fmtInt(c)} contêineres, ${fmtInt(d)} declarações e ${fmtInt(i)} faturas.`}
    >
      <ImportForm />
    </DashboardShell>
  );
}
