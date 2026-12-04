import { Dispatch, SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '../api/client';

const ENDPOINT = '/dashboard/compra-mp-preferencias-proveedores';

/** Selección compartida de proveedores, persistida únicamente en la BD por usuario autenticado. */
export function useHiddenProveedores(userId: string, endpoint = ENDPOINT) {
  const [selection, setSelection] = useState<{ userId: string; hidden: Set<string> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const current = useRef(selection);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const generation = useRef(0);
  const revision = useRef(0);

  useEffect(() => {
    const token = ++generation.current;
    current.current = null;
    setSelection(null);
    setError(null);
    // Esperar escrituras pendientes antes de volver a leer la selección.
    void queue.current.then(() => apiClient.get<{ hiddenProviders: string[] | null }>(endpoint))
      .then(({ data }) => {
        if (generation.current !== token) return;
        const next = { userId, hidden: new Set(data.hiddenProviders ?? []) };
        current.current = next;
        setSelection(next);
      }).catch(() => {
        if (generation.current === token) setError('No se pudo cargar tu selección de proveedores desde la base de datos.');
      });
    return () => { generation.current += 1; };
  }, [userId, endpoint, attempt]);

  const setHidden: Dispatch<SetStateAction<Set<string>>> = useCallback((update) => {
    const previous = current.current;
    if (!previous || previous.userId !== userId) return;
    const hidden = typeof update === 'function' ? update(new Set(previous.hidden)) : new Set(update);
    const next = { userId, hidden };
    current.current = next;
    setSelection(next);
    setError(null);
    const token = generation.current;
    const change = ++revision.current;
    // Serializar cambios rápidos para que el último sea el que quede en BD.
    queue.current = queue.current.then(async () => {
      if (generation.current !== token) return;
      try {
        await apiClient.put(endpoint, { hiddenProviders: Array.from(hidden) });
        if (generation.current === token && revision.current === change) setError(null);
      } catch {
        if (generation.current === token && revision.current === change) {
          setError('No se pudo guardar tu selección de proveedores en la base de datos. Vuelve a seleccionar los proveedores para reintentar.');
        }
      }
    });
  }, [userId, endpoint]);

  return {
    hidden: selection?.userId === userId ? selection.hidden : new Set<string>(),
    setHidden,
    isLoading: selection?.userId !== userId,
    error,
    retry: () => setAttempt(value => value + 1),
  };
}
