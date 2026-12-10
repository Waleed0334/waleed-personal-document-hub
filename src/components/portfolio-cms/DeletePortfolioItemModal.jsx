import React, { useState } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';

export function DeletePortfolioItemModal({ isOpen, item, sectionLabel, onConfirm, onClose }) {
  const [deleting, setDeleting] = useState(false);

  if (!isOpen || !item) return null;

  const displayName = item.title || item.name || item.role || item.degree || item.institution || 'this item';

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirm(item);
      onClose();
    } catch {
      // Error surfaced via PortfolioContext notice
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-navy-900 border border-rose-500/30 rounded-2xl shadow-2xl p-5 sm:p-6 relative my-auto">
        <button
          type="button"
          onClick={onClose}
          disabled={deleting}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 dark:hover:text-white p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          aria-label="Close delete confirmation"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="w-11 h-11 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center border border-rose-500/25 mb-4">
          <AlertTriangle className="w-5 h-5" />
        </div>

        <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mb-1">
          Delete {sectionLabel}?
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-300 mb-4 leading-relaxed">
          You are about to permanently delete <strong className="text-slate-900 dark:text-white">"{displayName}"</strong>.
          {item.status === 'published' && ' It will immediately be removed from your public portfolio.'}
        </p>

        <div className="p-3 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 space-y-1 mb-5">
          <p>• Public access via your portfolio and asset gateway stops immediately.</p>
          <p>• Associated draft/published files are queued for permanent server cleanup.</p>
          <p className="text-rose-600 dark:text-rose-400 font-semibold">• This action cannot be undone.</p>
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={deleting}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={deleting}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-rose-600/25 transition disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{deleting ? 'Deleting...' : 'Confirm Delete'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
