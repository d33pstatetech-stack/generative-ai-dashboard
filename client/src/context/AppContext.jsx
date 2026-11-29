import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { deleteCustomLora, deleteRun, fetchBalances, fetchCustomLoras, fetchEnhancements, fetchHealth, fetchLibrary, fetchLinks, fetchStats, rateRun, renameCustomLora, saveCustomLora } from '../api';

const AppContext = createContext(null);

// Provider owns three categories of state that any page might need:
//   1. Connection (health) — banner above the page if the worker is down.
//   2. Toasts — surfaced globally with role="status".
//   3. Balances, links, central LoRAs — preloaded once, refreshed on demand.
//   4. Mutations used by 2+ pages (LoRA add/delete/rename, run rate/delete).
// Anything page-local (filters, draft forms) stays in the page.
export function AppProvider({ children }) {
  const [health, setHealth] = useState(null);
  const [healthError, setHealthError] = useState(null);

  const [toasts, setToasts] = useState([]);
  const toastSeq = useRef(0);
  const toast = useCallback((message, kind = 'info') => {
    const id = ++toastSeq.current;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);
  const dismissToast = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const [balances, setBalances] = useState(null);
  const [balancesLoading, setBalancesLoading] = useState(false);
  const [balancesError, setBalancesError] = useState(null);
  const refreshBalances = useCallback(async (force = false) => {
    setBalancesLoading(true);
    try {
      const b = await fetchBalances(!!force);
      setBalances(b);
      setBalancesError(null);
    } catch (e) {
      setBalancesError(e.message || 'Balance fetch failed');
    } finally {
      setBalancesLoading(false);
    }
  }, []);
  useEffect(() => { refreshBalances(false); }, [refreshBalances]);

  const [links, setLinks] = useState([]);
  const [linksNote, setLinksNote] = useState('');
  useEffect(() => {
    (async () => {
      try {
        const l = await fetchLinks();
        setLinks(l);
      } catch (e) {
        setLinksNote(e.message || 'links endpoint failed');
      }
    })();
  }, []);

  const [customLoras, setCustomLoras] = useState([]);
  const [centralLoras, setCentralLoras] = useState(null);
  const loadCustomLoras = useCallback(async () => {
    try { setCustomLoras(await fetchCustomLoras()); }
    catch (e) { toast(`Custom LoRAs failed: ${e.message}`, 'error'); }
  }, [toast]);
  const loadCentralLoras = useCallback(async () => {
    try {
      const r = await fetchLibrary();
      setCentralLoras(r ?? null);
    } catch { setCentralLoras(null); }
  }, []);
  useEffect(() => { loadCustomLoras(); loadCentralLoras(); }, [loadCustomLoras, loadCentralLoras]);

  const handleAddCustomLora = useCallback(async (entry) => {
    const r = await saveCustomLora(entry);
    await loadCustomLoras();
    toast(r.deduplicated ? 'Already in library' : `Added ${entry.name}`, r.deduplicated ? 'info' : 'success');
    return r;
  }, [toast, loadCustomLoras]);

  const handleDeleteCustomLora = useCallback(async (id, name) => {
    try {
      await deleteCustomLora(id);
      await loadCustomLoras();
      toast('Custom LoRA removed', 'success');
    } catch (e) {
      toast(`Remove failed: ${e.message}`, 'error');
    }
  }, [toast, loadCustomLoras]);

  const handleRenameCustomLora = useCallback(async (id, name) => {
    try {
      await renameCustomLora(id, name);
      await loadCustomLoras();
      toast(`Renamed to "${name}"`, 'success');
    } catch (e) {
      toast(`Rename failed: ${e.message}`, 'error');
    }
  }, [toast, loadCustomLoras]);

  // Connection probe — runs once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const h = await fetchHealth();
        if (!cancelled) setHealth(h);
      } catch (e) {
        if (!cancelled) setHealthError(e.message || 'Worker unreachable');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Shared mutations for runs (used by RunsPage).
  const deleteRunAction = useCallback(async (id, notify) => {
    try {
      const res = await deleteRun(id);
      const left = (res && res.r2Errors) || [];
      notify?.(
        left.length
          ? `Deleted run #${id} — ${res.r2Deleted || 0} copies removed, ${left.length} kept: ${left.join('; ')}`
          : `Deleted run #${id} — ${res.r2Deleted || 0} copies removed`,
        left.length ? 'info' : 'success',
      );
      return true;
    } catch (e) {
      notify?.(`Delete failed: ${e.message}`, 'error');
      return false;
    }
  }, []);

  const value = useMemo(() => ({
    // Connection
    health, healthError,
    // Toasts
    toasts, toast, dismissToast,
    // Balances
    balances, balancesLoading, balancesError, refreshBalances,
    // Links
    links, linksNote,
    // LoRAs
    customLoras, centralLoras, reloadCustomLoras: loadCustomLoras, reloadCentralLoras: loadCentralLoras,
    handleAddCustomLora, handleDeleteCustomLora, handleRenameCustomLora,
    // Mutations
    rateRun, deleteRunAction, deleteRun,
  }), [health, healthError, toasts, toast, dismissToast, balances, balancesLoading, balancesError, refreshBalances, links, linksNote, customLoras, centralLoras, loadCustomLoras, loadCentralLoras, handleAddCustomLora, handleDeleteCustomLora, handleRenameCustomLora, deleteRunAction]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const v = useContext(AppContext);
  if (!v) throw new Error('useApp must be used inside <AppProvider>');
  return v;
}
