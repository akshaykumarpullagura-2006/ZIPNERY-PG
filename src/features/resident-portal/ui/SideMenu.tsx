import { useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LogOut, X } from 'lucide-react';
import { cx } from '../../../lib/cx';
import { useAuth } from '../../access/useAuth';
import { PgLogo } from '../../../components/PgLogo';
import { formatResidentCode } from '../../../lib/residentCode';
import type { ResidentProfile } from '../types';
import { getResidentNavLinks, useResidentBase } from './nav';

export function SideMenu({ p, open, onClose }: { p: ResidentProfile; open: boolean; onClose: () => void }) {
  const { signOut } = useAuth();
  const nav = useNavigate();
  const base = useResidentBase();
  const links = getResidentNavLinks(base);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-ink/40" onClick={onClose} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label="Menu" className="relative h-full w-[80%] max-w-xs bg-white flex flex-col">
        <div className="p-5 bg-[#343B2B] text-white flex items-center gap-3">
          <PgLogo tenantId={p.tenant_id} logoUrl={p.logo_url} name={p.business_name} size="md" className="bg-white/15" />
          <div className="flex-1 min-w-0">
            <p className="font-bold text-[15px] truncate leading-tight">{p.business_name}</p>
            <p className="text-[12px] text-white/80 truncate mt-0.5">{p.full_name} · Room {p.room_number}</p>
            <span className="inline-block font-mono text-[10px] font-bold text-white/90 bg-white/20 px-1.5 py-0.2 rounded mt-1">
              {formatResidentCode(p)}
            </span>
          </div>
          <button onClick={onClose} aria-label="Close menu" className="p-1.5 rounded-md hover:bg-white/10 cursor-pointer">
            <X className="size-5" />
          </button>
        </div>
        <ul className="flex-1 overflow-y-auto p-2">
          {links.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={onClose}
                className={({ isActive }) =>
                  cx('flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px]', isActive ? 'bg-brand-50 text-brand-700 font-medium' : 'hover:bg-subtle')
                }
              >
                <Icon className="size-5" aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
        <div className="px-4 py-2.5 border-t border-[#ECE5DA] text-[11.5px] text-[#77736B]">
          <p className="font-semibold text-[#30271F] truncate">{p.building_name}</p>
          <p className="truncate text-[11px] mt-0.5">{p.building_address || p.business_name}</p>
        </div>
        <button
          onClick={async () => {
            await signOut();
            nav('/resident');
          }}
          className="mx-3 mb-2 flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14px] text-bad hover:bg-bad-bg cursor-pointer"
        >
          <LogOut className="size-5" aria-hidden />
          Sign out
        </button>
        <p className="text-[10px] text-center text-[#77736B]/50 pb-3 select-none">
          Powered by ZIPNARY
        </p>
      </aside>
    </div>
  );
}

/** Persistent left sidebar for laptop/desktop viewports (`lg` and above). */
export function DesktopSidebar({ p }: { p: ResidentProfile }) {
  const { signOut } = useAuth();
  const nav = useNavigate();
  const base = useResidentBase();
  const links = getResidentNavLinks(base);

  return (
    <aside
      aria-label="Resident navigation"
      className="hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-[100dvh] lg:w-[240px] lg:shrink-0 border-r border-[#EDE2D1] bg-[#FFFDF8]"
    >
      {/* Top Branding */}
      <div className="px-5 pt-5 pb-4 border-b border-[#EDE2D1] flex items-center gap-3">
        <PgLogo tenantId={p.tenant_id} logoUrl={p.logo_url} name={p.business_name} size="md" className="shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="font-bold text-[15px] text-[#29241D] truncate leading-tight">{p.business_name}</p>
          <p className="text-[11px] font-medium text-[#766D60] truncate mt-0.5">Stay • Share • Thrive</p>
        </div>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cx(
                'flex items-center gap-3 rounded-[12px] px-3.5 py-2.5 text-[13.5px] transition-all duration-150',
                isActive
                  ? 'bg-[#F8E7CA] text-[#29241D] font-semibold shadow-[0_1px_2px_rgba(41,36,29,0.05)]'
                  : 'text-[#766D60] hover:bg-[#F7EFE2] hover:text-[#29241D]',
              )
            }
          >
            <Icon className="size-[18px] shrink-0" aria-hidden />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Bottom Property Card & Contact Admin */}
      <div className="p-3 border-t border-[#EDE2D1] space-y-2.5">
        <div className="rounded-[16px] overflow-hidden border border-[#EDE2D1] bg-[#F7EFE2]">
          <div className="h-20 w-full overflow-hidden">
            <img
              src="/owner-assets/buildings-hero.jpg"
              alt={p.building_name}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="p-3">
            <p className="text-[12px] font-semibold text-[#29241D] leading-snug">Your Home Away From Home</p>
            <p className="text-[11px] text-[#766D60] truncate mt-0.5">{p.building_name}</p>
            <button
              type="button"
              onClick={() => nav(`${base}/complaints`)}
              className="mt-2 inline-flex items-center text-[11.5px] font-semibold text-[#D99A32] hover:text-[#b87e22] cursor-pointer transition-colors"
            >
              Need Help? Contact Admin →
            </button>
          </div>
        </div>

        <button
          onClick={async () => {
            await signOut();
            nav('/resident');
          }}
          className="w-full flex items-center gap-2.5 rounded-[12px] px-3 py-2 text-[13px] font-medium text-[#766D60] hover:bg-[#F7EFE2] hover:text-[#29241D] cursor-pointer transition-colors"
        >
          <LogOut className="size-4 shrink-0" aria-hidden />
          <span>Sign out</span>
        </button>
      </div>
    </aside>
  );
}
