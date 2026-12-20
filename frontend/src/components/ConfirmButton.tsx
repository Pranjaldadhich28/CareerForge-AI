import { useState } from 'react';

interface ConfirmButtonProps {
  label?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  warningMessage?: string;
  disabled?: boolean;
  isBusy?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmButton({
  label = 'Delete',
  confirmLabel = 'Confirm delete',
  cancelLabel = 'Cancel',
  warningMessage,
  disabled = false,
  isBusy = false,
  onConfirm,
}: ConfirmButtonProps) {
  const [isConfirming, setIsConfirming] = useState(false);

  const handleConfirm = async () => {
    await onConfirm();
    setIsConfirming(false);
  };

  if (!isConfirming) {
    return (
      <button
        type="button"
        disabled={disabled || isBusy}
        onClick={() => setIsConfirming(true)}
        className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
      >
        {label}
      </button>
    );
  }

  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 sm:items-end">
      {warningMessage && (
        <p className="text-xs leading-5 text-red-800">{warningMessage}</p>
      )}
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => setIsConfirming(false)}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={handleConfirm}
          className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          {isBusy ? 'Deleting...' : confirmLabel}
        </button>
      </div>
    </div>
  );
}
