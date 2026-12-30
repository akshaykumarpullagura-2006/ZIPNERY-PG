import { useState } from 'react';
import { Eye, EyeOff, KeyRound, LogOut, ShieldCheck } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../access/useAuth';

/**
 * Shown on a resident's first login (or after an owner/manager password reset)
 * so the resident sets and confirms their own private password before entering the portal.
 */
export function ResidentForcePasswordChange() {
  const { signOut } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmed = password.trim();
    if (trimmed.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (trimmed !== confirm.trim()) {
      setError('Passwords do not match. Please enter the same password in both fields.');
      return;
    }

    setSaving(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({
        password: trimmed,
        data: { must_change_password: false },
      });
      if (updateErr) {
        setError(updateErr.message || 'Could not update your password. Please try again.');
        return;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update your password. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4 sm:p-6"
      style={{ backgroundColor: '#FBF7EF', color: '#29241D' }}
    >
      <div
        className="w-full max-w-md rounded-[22px] p-6 sm:p-8 shadow-sm"
        style={{ backgroundColor: '#FFFCF7', border: '1px solid #EDE2D1' }}
      >
        <div className="flex items-center justify-between gap-3 mb-6">
          <div
            className="h-11 w-11 rounded-[14px] flex items-center justify-center shrink-0"
            style={{ backgroundColor: '#F8E7CA', color: '#9E6B18' }}
          >
            <KeyRound className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-[10px] transition-colors hover:bg-[#F7EFE2]"
            style={{ color: '#766D60' }}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>

        <h1 className="text-xl font-semibold tracking-tight mb-1.5" style={{ color: '#29241D' }}>
          Set Your New Password
        </h1>
        <p className="text-sm leading-relaxed mb-6" style={{ color: '#766D60' }}>
          You signed in with a temporary password from your PG owner. Please create and confirm your own password to continue.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide mb-1.5" style={{ color: '#766D60' }}>
              New Password
            </label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                autoComplete="new-password"
                required
                minLength={6}
                className="w-full rounded-[12px] px-3.5 py-2.5 pr-10 text-sm outline-none transition-colors"
                style={{
                  backgroundColor: '#FFFDF8',
                  border: '1px solid #EDE2D1',
                  color: '#29241D',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1"
                style={{ color: '#766D60' }}
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide mb-1.5" style={{ color: '#766D60' }}>
              Confirm New Password
            </label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="Re-enter your new password"
                autoComplete="new-password"
                required
                minLength={6}
                className="w-full rounded-[12px] px-3.5 py-2.5 pr-10 text-sm outline-none transition-colors"
                style={{
                  backgroundColor: '#FFFDF8',
                  border: '1px solid #EDE2D1',
                  color: '#29241D',
                }}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1"
                style={{ color: '#766D60' }}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error ? (
            <div
              className="rounded-[12px] px-3.5 py-2.5 text-xs font-medium"
              style={{ backgroundColor: '#FDF2F2', color: '#B42318', border: '1px solid #F9D7D7' }}
            >
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 rounded-[12px] px-4 py-2.5 text-sm font-semibold text-white transition-opacity disabled:opacity-60"
            style={{ backgroundColor: '#D99A32' }}
          >
            <ShieldCheck className="h-4 w-4" />
            {saving ? 'Saving Password...' : 'Save Password & Continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
