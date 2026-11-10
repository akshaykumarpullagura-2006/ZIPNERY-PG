import { useEffect, useRef } from 'react';
import { UtensilsCrossed, X } from 'lucide-react';
import { Button } from '../../../components/ui';
import { TodayHeadcount } from './TodayHeadcount';

interface TodayHeadcountModalProps {
  open: boolean;
  onClose: () => void;
  buildingId: string;
}

export function TodayHeadcountModal({ open, onClose, buildingId }: TodayHeadcountModalProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Today & Headcount Summary"
        className="relative bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-[#DED6CB] overflow-hidden z-10 animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <header className="flex items-center justify-between px-6 py-4 border-b border-[#ECE5DA] bg-[#FAF8F5] shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[#EBF0E6] text-[#343B2B] border border-[#CAD7BF]">
              <UtensilsCrossed className="size-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#30271F] leading-tight">
                Today & Headcount
              </h2>
              <p className="text-xs text-[#77736B] mt-0.5">
                Live mess attendance for today's meals
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-[#77736B] hover:text-[#30271F] hover:bg-[#ECE5DA] transition-colors cursor-pointer"
          >
            <X className="size-5" />
          </button>
        </header>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          <TodayHeadcount buildingId={buildingId} />
        </div>

        {/* Footer */}
        <footer className="px-6 py-3.5 border-t border-[#ECE5DA] bg-[#FAF8F5] flex justify-end shrink-0">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close
          </Button>
        </footer>
      </div>
    </div>
  );
}

