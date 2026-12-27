/** Shared navigation helpers for the resident portal (mobile BottomNav, SideMenu, and desktop sidebar). */
import { useLocation, useParams } from 'react-router-dom';
import {
  Home, Megaphone, MessageSquareText, MessageSquareWarning, Ticket, User, UtensilsCrossed, Vote, Wallet,
  type LucideIcon,
} from 'lucide-react';

export interface ResidentNavLink {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export function useResidentBase(): string {
  const { tenantSlug, pgSlug, uniqueId } = useParams<{ tenantSlug?: string; pgSlug?: string; uniqueId?: string }>();
  const loc = useLocation();
  const tentantWord = loc.pathname.includes('/tentant/') ? 'tentant' : 'tenant';

  return tenantSlug && pgSlug && uniqueId
    ? `/${tenantSlug}/${pgSlug}/${tentantWord}/${uniqueId}`
    : tenantSlug && pgSlug
    ? `/${tenantSlug}/${pgSlug}/tentant/me`
    : tenantSlug
    ? `/${tenantSlug}/resident`
    : '/resident';
}

export function getResidentNavLinks(base: string): ResidentNavLink[] {
  return [
    { to: base, label: 'Home', icon: Home, end: true },
    { to: `${base}/payments`, label: 'Payments & Receipts', icon: Wallet },
    { to: `${base}/meals`, label: 'Meals', icon: UtensilsCrossed },
    { to: `${base}/complaints`, label: 'Complaints', icon: MessageSquareWarning },
    { to: `${base}/visitors`, label: 'Visitor Passes', icon: Ticket },
    { to: `${base}/community`, label: 'Community', icon: MessageSquareText },
    { to: `${base}/community/polls`, label: 'Polls', icon: Vote },
    { to: `${base}/notices`, label: 'Notices', icon: Megaphone },
    { to: `${base}/profile`, label: 'Profile', icon: User },
  ];
}
