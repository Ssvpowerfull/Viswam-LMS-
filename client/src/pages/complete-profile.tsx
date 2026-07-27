import { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ArrowLeft, Eye, EyeOff, Loader2, User, Lock, Camera } from 'lucide-react';
import { API_BASE_URL } from '@/lib/api-config';
import { apiFetch } from '@/lib/api-config';
import { setUser, getAuthToken, clearAuthData } from '@/lib/auth-utils';
import { usePageTitle } from '@/hooks/use-page-title';

/** School login id for Complete Profile (username, else email local-part). */
function resolveProfileLoginUsername(user?: {
  username?: string;
  email?: string;
} | null): string {
  const direct = String(user?.username || '').trim();
  if (direct && direct !== '-') return direct;
  const email = String(user?.email || '').trim();
  if (!email || email === '-') return '';
  if (!email.includes('@')) return email;
  const local = email.split('@')[0] || '';
  if (!local || /^student/i.test(local) || local.includes('+')) return '';
  return local;
}

export default function CompleteProfilePage() {
  usePageTitle('Complete Profile');
  const [, setLocation] = useLocation();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [profilePhoto, setProfilePhoto] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [bootLoading, setBootLoading] = useState(true);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setLocation('/login');
      return;
    }
    void (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        const user = data.user;
        if (!user || user.role !== 'student') {
          setLocation('/login');
          return;
        }
        if (!user.firstLogin || user.profileCompleted) {
          setLocation('/dashboard');
          return;
        }
        setUsername(resolveProfileLoginUsername(user));
        setFullName(user.fullName?.startsWith('Student ') ? '' : user.fullName || '');
        setEmail(user.email || '');
        setPhone(user.phone || '');
        setParentPhone(user.parentPhone || '');
        setProfilePhoto(user.profilePhoto || '');
      } catch {
        setError('Failed to load profile. Please sign in again.');
      } finally {
        setBootLoading(false);
      }
    })();
  }, [setLocation]);

  const passwordsMatch = password === confirmPassword && confirmPassword.length > 0;
  const passwordOk = password.trim().length >= 6;
  const canSubmit =
    fullName.trim().length > 0 &&
    username.trim().length >= 3 &&
    passwordOk &&
    passwordsMatch &&
    !loading;

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      e.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Please upload an image up to 2MB.');
      e.target.value = '';
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => setProfilePhoto(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/student/complete-profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          username: username.trim(),
          password,
          confirmPassword,
          profilePhoto: profilePhoto || undefined,
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          parentPhone: parentPhone.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) {
        throw new Error(data.message || 'Failed to save profile');
      }
      if (data.user) setUser(data.user);
      setLocation('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to complete profile');
    } finally {
      setLoading(false);
    }
  };

  const goToLogin = () => {
    clearAuthData();
    setLocation('/login');
  };

  if (bootLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--background)]">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-emerald-100 bg-white shadow-xl p-6 sm:p-8">
        <button
          type="button"
          onClick={goToLogin}
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-navy)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to login
        </button>
        <div className="text-center mb-6">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100">
            <User className="h-6 w-6 text-emerald-700" />
          </div>
          <h1 className="text-xl font-bold text-[var(--brand-navy)]">Complete Your Profile</h1>
          <p className="text-sm text-slate-600 mt-1">
            Set your name and password before using the LMS. Your username is assigned by your school.
          </p>
        </div>

        {error ? (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fullName">Full Name *</Label>
            <Input
              id="fullName"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="h-11"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              value={username || 'Not assigned yet'}
              readOnly
              disabled
              autoComplete="username"
              className="h-11 font-mono bg-slate-50 text-slate-700"
            />
            <p className="text-xs text-slate-500">This login username cannot be changed.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">New Password *</Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                placeholder="Create a password"
                className="h-11 pr-10"
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500"
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {password && password.length < 6 ? (
              <p className="text-xs text-red-600">Password must be at least 6 characters</p>
            ) : (
              <p className="text-xs text-slate-500">Minimum 6 characters</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirm Password *</Label>
            <div className="relative">
              <Input
                id="confirmPassword"
                type={showConfirm ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                className="h-11 pr-10"
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500"
                onClick={() => setShowConfirm((v) => !v)}
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {confirmPassword && !passwordsMatch ? (
              <p className="text-xs text-red-600">Passwords do not match</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label>Profile Photo (optional)</Label>
            <div className="flex items-center gap-3">
              <div className="h-14 w-14 rounded-full bg-slate-100 overflow-hidden flex items-center justify-center">
                {profilePhoto ? (
                  <img src={profilePhoto} alt="Profile" className="h-full w-full object-cover" />
                ) : (
                  <Camera className="h-5 w-5 text-slate-400" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <Input type="file" accept="image/*" onChange={handlePhotoChange} className="text-sm" />
                {profilePhoto ? (
                  <button
                    type="button"
                    className="text-xs font-semibold text-red-600"
                    onClick={() => setProfilePhoto('')}
                  >
                    Remove photo
                  </button>
                ) : (
                  <p className="text-xs text-slate-500">JPG or PNG, up to 2MB.</p>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="email">Email (optional)</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Mobile (optional)</Label>
              <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="parentPhone">Parent Mobile (optional)</Label>
            <Input id="parentPhone" value={parentPhone} onChange={(e) => setParentPhone(e.target.value)} />
          </div>

          <Button type="submit" className="w-full h-11" disabled={!canSubmit}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Lock className="h-4 w-4 mr-2" />}
            Complete Profile
          </Button>
        </form>
      </div>
    </div>
  );
}
