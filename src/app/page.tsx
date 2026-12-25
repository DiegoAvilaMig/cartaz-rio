import { CartazApp } from '@/components/CartazApp';
import { getCatalogSnapshot } from '@/lib/events-service';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const snapshot = await getCatalogSnapshot();
  return <CartazApp initialSnapshot={snapshot} />;
}
