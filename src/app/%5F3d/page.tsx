import { notFound } from 'next/navigation';
import { Demo3D } from './Demo3D';

export const metadata = { title: 'Motor 3D · Ylumora Comex Itajaí' };

/** Dev-only showcase of the lite3d charts with fixed data (prompt 03). "%5F" makes the URL "/_3d". */
export default function ThreeDPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <Demo3D />;
}
