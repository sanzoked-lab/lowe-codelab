'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastInput {
  title: string;
  message?: string;
  tone?: ToastTone;
  duration?: number;
}

interface ToastItem extends ToastInput {
  id: number;
  tone: ToastTone;
}

type ToastFn = (toast: ToastInput) => void;

const ToastContext = createContext<ToastFn | null>(null);

export function useToast(): ToastFn {
  const context = useContext(ToastContext);
  if (!context) return () => undefined;
  return context;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const itemsRef = useRef<ToastItem[]>([]);

  const commitItems = useCallback((update: (current: ToastItem[]) => ToastItem[]) => {
    setItems((current) => {
      const next = update(current);
      itemsRef.current = next;
      return next;
    });
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      commitItems((current) => current.filter((item) => item.id !== id));
      const timer = timers.current.get(id);
      if (timer) clearTimeout(timer);
      timers.current.delete(id);
    },
    [commitItems],
  );

  const push = useCallback(
    (input: ToastInput) => {
      // Re-notifying the same event should refresh the existing toast rather
      // than stacking duplicates (e.g. Run followed immediately by Visualise).
      const duplicate = itemsRef.current.find(
        (item) => item.title === input.title && item.message === input.message,
      );
      const duration = input.duration ?? 4200;
      if (duplicate) {
        const existingTimer = timers.current.get(duplicate.id);
        if (existingTimer) clearTimeout(existingTimer);
        timers.current.set(
          duplicate.id,
          setTimeout(() => dismiss(duplicate.id), duration),
        );
        return;
      }

      counter.current += 1;
      const id = counter.current;
      const item: ToastItem = { ...input, id, tone: input.tone ?? 'success' };
      commitItems((current) => [...current.slice(-3), item]);
      timers.current.set(id, setTimeout(() => dismiss(id), duration));
    },
    [commitItems, dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => clearTimeout(timer));
      map.clear();
    };
  }, []);

  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {items.map((item) => {
          const Icon = item.tone === 'error' ? AlertTriangle : item.tone === 'info' ? Info : CheckCircle2;
          return (
            <div key={item.id} className={`toast ${item.tone}`} role="status">
              <Icon size={16} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>{item.title}</b>
                {item.message ? <span>{item.message}</span> : null}
              </div>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 24, height: 24 }}
                aria-label="Dismiss notification"
                onClick={() => dismiss(item.id)}
              >
                <X size={13} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
