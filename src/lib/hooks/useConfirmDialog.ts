'use client';

import { useState, useCallback, useRef } from 'react';

interface ConfirmState {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  altLabel?: string;
  variant?: 'default' | 'destructive';
}

export function useConfirmDialog() {
  const [state, setState] = useState<ConfirmState>({
    open: false,
    title: '',
  });

  const resolveRef = useRef<((value: boolean | 'alt') => void) | null>(null);

  const confirm = useCallback(
    (title: string, description?: string, options?: { confirmLabel?: string; variant?: 'default' | 'destructive' }) => {
      return new Promise<boolean>((resolve) => {
        resolveRef.current = (value) => resolve(value === true);
        setState({
          open: true,
          title,
          description,
          confirmLabel: options?.confirmLabel,
          variant: options?.variant ?? 'destructive',
        });
      });
    },
    []
  );

  /**
   * Two ways to go on, and Cancel: resolves 'confirm', 'alt' or null.
   * For example "This meal" and "This and later ones".
   */
  const choose = useCallback(
    (title: string, description: string | undefined, labels: { confirmLabel: string; altLabel: string; variant?: 'default' | 'destructive' }) => {
      return new Promise<'confirm' | 'alt' | null>((resolve) => {
        resolveRef.current = (value) => resolve(value === 'alt' ? 'alt' : value ? 'confirm' : null);
        setState({ open: true, title, description, confirmLabel: labels.confirmLabel, altLabel: labels.altLabel, variant: labels.variant ?? 'destructive' });
      });
    },
    []
  );

  const handleAlt = useCallback(() => {
    setState((s) => ({ ...s, open: false }));
    resolveRef.current?.('alt');
    resolveRef.current = null;
  }, []);

  const handleConfirm = useCallback(() => {
    setState((s) => ({ ...s, open: false }));
    resolveRef.current?.(true);
    resolveRef.current = null;
  }, []);

  const handleCancel = useCallback(() => {
    setState((s) => ({ ...s, open: false }));
    resolveRef.current?.(false);
    resolveRef.current = null;
  }, []);

  return {
    confirm,
    choose,
    dialogProps: {
      open: state.open,
      title: state.title,
      description: state.description,
      confirmLabel: state.confirmLabel,
      variant: state.variant,
      altLabel: state.altLabel,
      onAlt: handleAlt,
      onConfirm: handleConfirm,
      onCancel: handleCancel,
    },
  };
}
