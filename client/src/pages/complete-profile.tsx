import { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Eye, EyeOff, Loader2, User, Lock, Camera } from 'lucide-react';
import { API_BASE_URL } from '@/lib/api-config';
import { apiFetch } from '@/lib/api-config';
import { setUser, getAuthToken } from '@/lib/auth-utils';
import { validatePassword, passwordStrength, strengthColor } from '@/lib/password-policy';
import { usePageTitle } from '@/hooks/use-page-title';
import { cn } from '@/lib/utils';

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
        setUsername(user.username || '');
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

  const pwdCheck = validatePassword(password);
  const strength = passwordStrength(password);
  const passwordsMatch = password === confirmPassword && confirmPassword.length > 0;
  const canSubmit =
    fullName.trim().length > 0 &&
    username.trim().length >= 3 &&
    pwdCheck.valid &&
    passwordsMatch &&
    !loading;

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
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
              value={username}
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
            {password ? (
              <div className="space-y-1">
                <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={cn('h-full transition-all', strengthColor(strength))}
                    style={{ width: strength === 'Strong' ? '100%' : strength === 'Medium' ? '66%' : '33%' }}
                  />
                </div>
                <p className="text-xs text-slate-600">Strength: {strength}</p>
                <ul className="text-xs text-slate-500 space-y-0.5">
                  {[
                    'At least 8 characters',
                    'One uppercase letter',
                    'One lowercase letter',
                    'One number',
                    'One special character',
                  ].map((rule) => {
                    const ok = !pwdCheck.errors.some((e) =>
                      rule.toLowerCase().includes(e.replace('Password must include ', '').replace('Password must be ', '').toLowerCase().slice(0, 6)),
                    ) && !pwdCheck.errors.find((e) => e.toLowerCase().includes(rule.split(' ').slice(-2).join(' ').toLowerCase()));
                    const passed =
                      (rule.includes('8') && password.length >= 8) ||
                      (rule.includes('uppercase') && /[A-Z]/.test(password)) ||
                      (rule.includes('lowercase') && /[a-z]/.test(password)) ||
                      (rule.includes('number') && /[0-9]/.test(password)) ||
                      (rule.includes('special') && /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password));
                    return (
                      <li key={rule} className={passed ? 'text-emerald-600' : ''}>
                        {rule}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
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
              <Input type="file" accept="image/*" onChange={handlePhotoChange} className="text-sm" />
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
