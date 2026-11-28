import PageHeader from '../primitives/PageHeader';
import Breadcrumbs from '../primitives/Breadcrumbs';
import { useApp } from '../context/AppContext';
import Headshots from '../components/Headshots';

export default function HeadshotsPage() {
  const { toast } = useApp();
  return (
    <>
      <PageHeader
        breadcrumb={<Breadcrumbs items={[{ to: '/', label: 'Overview' }, { to: '/tools', label: 'Tools' }, { label: 'Headshots' }]} />}
        title="Headshot splitter"
        subtitle="Split character reference sheets into tiles — same layout as a 3×3 or 3×2 ImageMagick crop. Source is archived to headshots/sources/, tiles land in headshots/<prefix>_<n>.jpg."
      />
      <Headshots notify={toast} />
    </>
  );
}
