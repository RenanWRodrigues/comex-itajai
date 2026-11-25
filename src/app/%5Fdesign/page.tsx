import { notFound } from 'next/navigation';
import { DesignDemo } from './DesignDemo';

// "%5F" makes the URL segment "/_design" (a plain "_design" folder would be private and unroutable).
export const metadata = { title: 'Design system · Ylumora Comex Itajaí' };

/** Dev-only catalogue of every UI component and state (prompt 02). */
export default function DesignPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <DesignDemo />;
}
