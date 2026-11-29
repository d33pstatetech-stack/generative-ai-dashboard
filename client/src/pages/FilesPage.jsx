import PageHeader from '../primitives/PageHeader';
import Breadcrumbs from '../primitives/Breadcrumbs';
import { useApp } from '../context/AppContext';
import StorageBrowser from '../components/StorageBrowser';

export default function FilesPage() {
  const { toast } = useApp();
  return (
    <>
      <PageHeader
        breadcrumb={<Breadcrumbs items={[{ to: '/', label: 'Overview' }, { label: 'Files' }]} />}
        title="Files"
        subtitle="Browse every folder in R2. Upload from your PC into the current folder, tick multiple files and delete them together."
      />
      <StorageBrowser notify={toast} />
    </>
  );
}
