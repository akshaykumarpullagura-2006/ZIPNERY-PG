/** Resident portal headers: the brand header on Home, and a back/title/action bar on inner screens. */
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Menu } from 'lucide-react';
import { NotificationBell } from '../../communication/components/NotificationBell';
import { PgLogo } from '../../../components/PgLogo';
import { Avatar } from '../../../components/ui';
import type { ResidentProfile } from '../types';
import { useResidentBase } from './nav';

export function BrandHeader({
  p,
  subtitle,
  onMenu,
  overlay = false,
}: {
  p?: ResidentProfile | null;
  subtitle?: string;
  onMenu: () => void;
  overlay?: boolean;
}) {
  const nav = useNavigate();
  const base = useResidentBase();
  const pgName = p?.business_name || p?.building_name || 'PG Resident Portal';
  const sub = subtitle || 'Resident Portal';

  return (
    <header
      className={`sticky top-0 z-20 h-16 py-2 flex items-center gap-3 ${
        overlay
          ? 'px-4 lg:px-0 resident-brand-header--overlay lg:bg-[#FBF7EF]/95 lg:backdrop-blur-md lg:border-b-0'
          : '-mx-4 lg:mx-0 px-4 lg:px-0 resident-brand-header lg:bg-[#FBF7EF]/95 lg:backdrop-blur-md'
      }`}
    >
      <button onClick={onMenu} aria-label="Open menu" className="lg:hidden p-2 -ml-1.5 rounded-xl hover:bg-black/5 cursor-pointer transition-colors shrink-0">
        <Menu className="size-5 text-[#29241D]" />
      </button>

      {/* Mobile Logo */}
      <span className="lg:hidden">
        <PgLogo tenantId={p?.tenant_id} logoUrl={p?.logo_url} name={pgName} size="sm" />
      </span>

      <div className="flex-1 leading-snug min-w-0">
        <p className="resident-brand-name text-[15.5px] lg:text-[18px] font-bold tracking-tight text-[#29241D] truncate">{pgName}</p>
        <p className="resident-brand-subtitle text-[11px] lg:text-[12px] text-[#766D60] truncate">{sub}</p>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <NotificationBell />
        {p && (
          <button
            type="button"
            onClick={() => nav(`${base}/profile`)}
            aria-label="Open profile"
            className="hidden lg:inline-flex items-center rounded-full ring-2 ring-[#EDE2D1] hover:ring-[#D99A32] transition-all cursor-pointer"
          >
            <Avatar name={p.full_name} size={36} />
          </button>
        )}
      </div>
    </header>
  );
}

/** Centered title with a back arrow (defaults to Home) and an optional right-hand action. */
export function TopBar({ title, back, action }: { title: string; back?: string | null; action?: ReactNode }) {
  const nav = useNavigate();
  const base = useResidentBase();
  const targetBack = back === undefined ? base : back === '/resident/community' ? `${base}/community` : back;
  const showDesktopBack = Boolean(targetBack && targetBack !== base && targetBack !== '/resident');
  return (
    <header className="resident-subpage-header sticky top-0 z-20 backdrop-blur -mx-4 lg:mx-0 px-4 lg:px-0 h-14 grid grid-cols-[40px_1fr_40px] lg:flex lg:items-center lg:justify-between lg:gap-3 items-center">
      {targetBack ? (
        <button
          onClick={() => nav(targetBack)}
          aria-label="Back"
          className={`p-2 -ml-2 rounded-lg hover:bg-white/70 cursor-pointer ${showDesktopBack ? '' : 'lg:hidden'}`}
        >
          <ArrowLeft className="size-5" />
        </button>
      ) : (
        <span className="lg:hidden" />
      )}
      <h1 className="text-center lg:text-left text-[17px] lg:text-[22px] font-semibold lg:font-bold truncate lg:flex-1">{title}</h1>
      <div className="flex justify-end">{action}</div>
    </header>
  );
}
