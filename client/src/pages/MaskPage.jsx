import PageHeader from '../primitives/PageHeader';
import Breadcrumbs from '../primitives/Breadcrumbs';
import { useApp } from '../context/AppContext';
import MaskPainter from '../components/MaskPainter';

export default function MaskPage() {
  const { toast } = useApp();
  return (
    <>
      <PageHeader
        breadcrumb={<Breadcrumbs items={[{ to: '/', label: 'Overview' }, { to: '/tools', label: 'Tools' }, { label: 'Mask painter' }]} />}
        title="Inpaint mask painter"
        subtitle="Paint the area to inpaint (red). Export is a full-resolution B/W mask: black = remove, white = keep. Touch-friendly via pointer events."
      />
      <MaskPainter notify={toast} />
    </>
  );
}
