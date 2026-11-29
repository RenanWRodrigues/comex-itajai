import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { DashboardShell } from '@/components/ui/DashboardShell';
import controls from '@/components/ui/controls.module.css';

export const metadata = { title: 'Página não encontrada · Ylumora Comex Itajaí' };

/** 404 in the Ylumora look (prompt 19). */
export default function NotFound() {
  return (
    <DashboardShell section="Comex Marítimo · Itajaí–Navegantes" headline="Página não encontrada" highlight="não encontrada" lede="O endereço pode ter mudado ou estar incompleto.">
      <Card title="Para onde ir">
        <p>Volte à torre de controle ou use o menu para abrir outra página.</p>
        <p>
          <Link className={controls.button} href="/">
            Ir para a torre de controle
          </Link>
        </p>
      </Card>
    </DashboardShell>
  );
}
