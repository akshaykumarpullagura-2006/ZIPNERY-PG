/** Resident bottom navigation: Home, Payments, a raised Community (chat) button, Notices, Profile. */
import { NavLink } from 'react-router-dom';
import { Home, Megaphone, MessageSquareText, User, Wallet } from 'lucide-react';
import { cx } from '../../../lib/cx';
import { useResidentBase } from './nav';

export function BottomNav() {
  const base = useResidentBase();

  const left = [
    { to: base, label: 'Home', icon: Home, end: true },
    { to: `${base}/payments`, label: 'Payments', icon: Wallet, end: false },
  ];
  const right = [
    { to: `${base}/notices`, label: 'Notices', icon: Megaphone, end: false },
    { to: `${base}/profile`, label: 'Profile', icon: User, end: false },
  ];

  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 lg:hidden" aria-label="Resident">
      <div className="w-full max-w-[29rem] md:max-w-[72rem] mx-auto bg-[#fffdf9]/95 backdrop-blur-md border-t border-[rgba(71,56,43,0.12)] px-4 min-h-[74px] flex items-center justify-center pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(41,35,30,0.06)]">
        <div className="w-full max-w-[26rem] mx-auto grid grid-cols-5 items-center justify-items-center">
          {left.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cx(
                  'w-full flex flex-col items-center justify-center gap-1 py-2 rounded-xl text-[11.5px] transition-colors',
                  isActive ? 'text-[#a74e35] font-semibold' : 'text-[#6f675f] hover:text-[#29231e]',
                )
              }
            >
              <span className="size-7 grid place-items-center">
                <Icon className="size-[21px]" aria-hidden />
              </span>
              <span>{label}</span>
            </NavLink>
          ))}
          <NavLink
            to={`${base}/community`}
            aria-label="Community chat"
            className={({ isActive }) =>
              cx(
                'w-full flex flex-col items-center justify-center gap-1 py-2 rounded-xl text-[11.5px] transition-colors',
                isActive ? 'text-[#a74e35] font-semibold' : 'text-[#6f675f] hover:text-[#29231e]',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={cx(
                    'size-7 rounded-full grid place-items-center text-white shadow-xs transition-transform active:scale-95',
                    isActive ? 'bg-[#7e3322]' : 'bg-[#a74e35]',
                  )}
                >
                  <MessageSquareText className="size-4" aria-hidden />
                </span>
                <span>Chat</span>
              </>
            )}
          </NavLink>
          {right.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cx(
                  'w-full flex flex-col items-center justify-center gap-1 py-2 rounded-xl text-[11.5px] transition-colors',
                  isActive ? 'text-[#a74e35] font-semibold' : 'text-[#6f675f] hover:text-[#29231e]',
                )
              }
            >
              <span className="size-7 grid place-items-center">
                <Icon className="size-[21px]" aria-hidden />
              </span>
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </div>
    </nav>
  );
}

