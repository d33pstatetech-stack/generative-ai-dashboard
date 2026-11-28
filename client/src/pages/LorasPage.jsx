import PageHeader from '../primitives/PageHeader';
import Breadcrumbs from '../primitives/Breadcrumbs';
import EmptyState from '../primitives/EmptyState';
import { useApp } from '../context/AppContext';
import CustomLoraLibrary from '../components/CustomLoraLibrary';

export default function LorasPage() {
  const {
    customLoras, centralLoras,
    handleAddCustomLora, handleDeleteCustomLora, handleRenameCustomLora,
    reloadCustomLoras, reloadCentralLoras,
    toast,
  } = useApp();

  return (
    <>
      <PageHeader
        breadcrumb={<Breadcrumbs items={[{ to: '/', label: 'Overview' }, { label: 'LoRAs' }]} />}
        title="LoRA library"
        subtitle="Add from HuggingFace or CivitAI URLs once and use from any generator app. Custom entries appear in each app's pickers under a Custom group."
        badges={
          <>
            {centralLoras ? <span className="rounded-full border border-sky-800 bg-sky-950/40 px-2 py-0.5 text-xs text-sky-200">{centralLoras.length} central</span> : null}
            <span className="rounded-full border border-fuchsia-800 bg-fuchsia-950/40 px-2 py-0.5 text-xs text-fuchsia-200">{customLoras.length} custom</span>
          </>
        }
      />
      {customLoras.length === 0 && !centralLoras ? (
        <EmptyState
          icon="fa-plus"
          title="No LoRAs yet"
          body="Paste a HuggingFace or CivitAI model-card URL to add your first entry. Resolve pulls metadata and base model automatically."
          actionLabel="Add your first LoRA"
          action="Add your first LoRA"
          onAction={() => { document.querySelector('input[placeholder="huggingface.co/owner/repo or civitai.com/models/123…"]')?.focus(); }}
        />
      ) : (
        <CustomLoraLibrary
          loras={customLoras}
          central={centralLoras}
          onAdd={handleAddCustomLora}
          onDelete={handleDeleteCustomLora}
          onRename={handleRenameCustomLora}
          notify={toast}
        />
      )}
      <div className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
        <button type="button" className="underline hover:text-emerald-300" onClick={() => { reloadCustomLoras(); reloadCentralLoras(); }}>Reload</button>
        <span>·</span>
        <span>Custom entries are stored in D1 and shared across apps.</span>
      </div>
    </>
  );
}
