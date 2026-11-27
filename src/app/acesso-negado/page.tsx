import Link from 'next/link';
import { DashboardShell } from '@/components/ui/DashboardShell';
import { Card } from '@/components/ui/Card';
import controls from '@/components/ui/controls.module.css';

export const metadata = { title: 'Acesso negado · Ylumora Comex Itajaí' };

export default function AccessDeniedPage() {
  return (
    <DashboardShell section="Comex Marítimo · Itajaí–Navegantes" headline="Acesso negado" highlight="negado">
      <Card title="Esta área é só para administradores">
        <p>Entre com uma conta de administrador para importar dados. Se precisar de acesso, fale com a equipe responsável.</p>
        <p>
          <Link className={controls.button} href="/">
            Voltar ao início
          </Link>
        </p>
      </Card>
    </DashboardShell>
  );
}
