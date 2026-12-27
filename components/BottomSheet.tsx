import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useVisibleViewport } from './useVisibleViewport';

export default function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const viewport = useVisibleViewport();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = ref.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      // Blur any field inside the sheet before closing: on iOS Safari a
      // field that keeps focus while its modal dialog is removed can leave
      // the next sheet's inputs unable to take focus / show the keyboard
      // (e.g. edit savings account -> add withdrawal, amount/note frozen).
      const active = document.activeElement as HTMLElement | null;
      if (active && dialog.contains(active)) active.blur();
      if (dialog.open) dialog.close();
      document.body.style.overflow = overflow;
      if (previous && previous !== document.body && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} style={viewport ? { bottom: viewport.bottom, maxHeight: viewport.height * 0.88 } : undefined} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }} className="sf-sheet" onClick={event => { if (event.target === ref.current) onClose(); }}>
    <div className="sf-sheet-body"><div aria-hidden="true" className="sf-grabber"/>
      <header className="flex items-center justify-between gap-3 mb-5"><h2 className="text-xl font-semibold">{title}</h2><button type="button" aria-label="關閉面板" className="p-3" onClick={onClose}><X size={20} /></button></header>
      {children}
    </div>
  </dialog>;
}
