export interface SaveHandlerResult {
  status: 'saved' | 'skipped' | 'error';
  message?: string;
}

export interface RegisteredSaveHandler {
  id: string;
  priority: number;
  save: () => Promise<SaveHandlerResult>;
}

const handlers = new Map<string, RegisteredSaveHandler>();

/**
 * Registers a save callback for global Ctrl+S handling.
 * Higher priority runs first (e.g., open modals = 100, active pages = 50).
 * Returns an unregister function for useEffect cleanup.
 */
export function registerSaveHandler(
  id: string,
  save: () => Promise<SaveHandlerResult>,
  priority: number = 50,
): () => void {
  handlers.set(id, { id, priority, save });
  return () => {
    const existing = handlers.get(id);
    if (existing && existing.save === save) {
      handlers.delete(id);
    }
  };
}

/**
 * Runs registered save handlers in descending priority order.
 * If a high-priority modal handler (priority >= 100) runs and saves or errors,
 * we still execute lower-priority dirty handlers if appropriate, or stop on error
 * so form fields are never cleared before successful saving.
 */
export async function triggerGlobalSaveHandlers(): Promise<{
  ok: boolean;
  savedAny: boolean;
  errorMessage?: string;
}> {
  const ordered = Array.from(handlers.values()).sort(
    (a, b) => b.priority - a.priority,
  );

  let savedAny = false;
  for (const entry of ordered) {
    try {
      const res = await entry.save();
      if (res.status === 'error') {
        return {
          ok: false,
          savedAny,
          errorMessage: res.message || 'Unable to save changes. Please review your entries.',
        };
      }
      if (res.status === 'saved') {
        savedAny = true;
      }
    } catch (err) {
      return {
        ok: false,
        savedAny,
        errorMessage:
          err instanceof Error ? err.message : 'Unable to save data. Please try again.',
      };
    }
  }

  return { ok: true, savedAny };
}
