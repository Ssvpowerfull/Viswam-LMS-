import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { API_BASE_URL } from '@/lib/api-config';
import { getAuthToken, getUser } from '@/lib/auth-utils';
import { isDesktopApp } from '@/lib/is-desktop-app';
import {
  deleteSuperAdminOperator,
  updateSuperAdminOperator,
} from '@/lib/super-admin/operators';
import { cn } from '@/lib/utils';
import { Loader2, Pencil, Trash2 } from 'lucide-react';
import { superAdminIsOwner } from '@/lib/super-admin-access';

type Operator = {
  id: string;
  username: string;
  fullName: string;
  isActive: boolean;
  isSuperAdminOwner: boolean;
  superAdminModules: string[] | null;
  createdBySuperAdminUsername?: string | null;
};

const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Command center',
  products: 'Products',
  admins: 'School management',
  'subjects-and-content': 'Content studio',
  'ai-content-studio': 'AI Content Studio',
  'viswam-ott-studio': 'OTT studio',
  'viswam-ott-access': 'OTT school access',
  periods: 'Learning periods',
  exams: 'Exam management',
  calendar: 'School calendar',
  'daily-dose': 'Daily Dose',
  'home-banners': 'Home banners',
  analytics: 'Analytics',
  subscriptions: 'Subscriptions',
  settings: 'App updates',
};

function isOwnerUser(): boolean {
  return superAdminIsOwner(getUser());
}

export default function SuperAdminOperatorsPanel() {
  const [loading, setLoading] = useState(true);
  const [operators, setOperators] = useState<Operator[]>([]);
  const [moduleIds, setModuleIds] = useState<string[]>([]);
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [selectedModules, setSelectedModules] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [resetId, setResetId] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [editTarget, setEditTarget] = useState<Operator | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editModules, setEditModules] = useState<string[]>([]);
  const [editActive, setEditActive] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<Operator | null>(null);

  const owner = isOwnerUser();
  const desktopApp = isDesktopApp();

  const headers = useMemo(() => {
    const token = getAuthToken();
    return {
      Authorization: `Bearer ${token || ''}`,
      'Content-Type': 'application/json',
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/super-admin/operators`, { headers });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const payload = json.data || json;
        setOperators(Array.isArray(payload.operators) ? payload.operators : []);
        setModuleIds(Array.isArray(payload.moduleIds) ? payload.moduleIds : []);
      }
    } finally {
      setLoading(false);
    }
  }, [headers]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleModule = (id: string) => {
    setSelectedModules((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id],
    );
  };

  const toggleEditModule = (id: string) => {
    setEditModules((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id],
    );
  };

  const openEdit = (op: Operator) => {
    setEditTarget(op);
    setEditFullName(op.fullName);
    setEditModules(op.superAdminModules || []);
    setEditActive(op.isActive !== false);
    setMessage('');
  };

  const submitEdit = async () => {
    if (!editTarget) return;
    if (!editModules.length) {
      setMessage('Select at least one module');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const res = await updateSuperAdminOperator(editTarget.id, {
        fullName: editFullName.trim() || editTarget.username,
        isActive: editActive,
        superAdminModules: editModules,
      });
      if (!res.ok) {
        setMessage(res.message || 'Could not update super admin');
        return;
      }
      setEditTarget(null);
      setMessage('Super admin updated');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setMessage('');
    try {
      const res = await deleteSuperAdminOperator(deleteTarget.id);
      if (!res.ok) {
        setMessage(res.message || 'Could not delete super admin');
        return;
      }
      setDeleteTarget(null);
      setMessage('Super admin deleted');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const create = async () => {
    if (!selectedModules.length) {
      setMessage('Select at least one module');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const res = await fetch(`${API_BASE_URL}/api/super-admin/operators`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          username: username.trim(),
          fullName: fullName.trim() || username.trim(),
          password: password.trim(),
          superAdminModules: selectedModules,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(json.message || 'Could not create super admin');
        return;
      }
      setUsername('');
      setFullName('');
      setPassword('');
      setSelectedModules([]);
      setMessage('Super admin created');
      await load();
    } finally {
      setSaving(false);
    }
  };

  const submitReset = async () => {
    if (!resetId || resetPassword.trim().length < 6) {
      setMessage('Password must be at least 6 characters');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/api/super-admin/operators/${encodeURIComponent(resetId)}/reset-password`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ password: resetPassword.trim() }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data.message || 'Could not reset password');
        return;
      }
      setResetId(null);
      setResetPassword('');
      setMessage('Password reset');
    } finally {
      setSaving(false);
    }
  };

  if (!owner) {
    return (
      <p className="text-sm text-slate-600 py-8 text-center">
        Only the platform owner can manage super admin accounts.
      </p>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-600">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600 mr-3" />
        Loading super admins…
      </div>
    );
  }

  const selectableModules = moduleIds.filter((id) => id !== 'operators');

  return (
    <div className="space-y-6">
      {message ? (
        <p
          className={cn(
            'text-sm',
            message.includes('created') ||
              message.includes('reset') ||
              message.includes('updated') ||
              message.includes('deleted')
              ? 'text-emerald-700'
              : 'text-red-600',
          )}
        >
          {message}
        </p>
      ) : null}

      <Card className="rounded-2xl border-slate-200">
        <CardHeader>
          <CardTitle className="text-base">Create super admin</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="op-username">Username *</Label>
              <Input
                id="op-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="op-name">Display name</Label>
              <Input id="op-name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="op-password">Password *</Label>
              <Input
                id="op-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
          </div>
          <div>
            <p className="text-sm font-medium text-slate-800 mb-2">Module access</p>
            <div className="flex flex-wrap gap-2">
              {selectableModules.map((id) => {
                const active = selectedModules.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleModule(id)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                      active
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                    )}
                  >
                    {MODULE_LABELS[id] || id}
                  </button>
                );
              })}
            </div>
          </div>
          <Button type="button" onClick={() => void create()} disabled={saving}>
            {saving ? 'Creating…' : 'Create account'}
          </Button>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {operators.map((op) => (
          <Card key={op.id} className="rounded-xl border-slate-200">
            <CardContent className="pt-5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-slate-900">
                  {op.fullName}{' '}
                  <span className="font-normal text-slate-500">@{op.username}</span>
                </p>
                {op.isSuperAdminOwner ? (
                  <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-900">
                    Owner
                  </Badge>
                ) : null}
              </div>
              {!op.isSuperAdminOwner ? (
                <p className="text-xs text-slate-600">
                  Modules:{' '}
                  {(op.superAdminModules || [])
                    .map((id) => MODULE_LABELS[id] || id)
                    .join(', ') || '—'}
                </p>
              ) : (
                <p className="text-xs text-slate-600">Full platform access</p>
              )}
              {op.createdBySuperAdminUsername ? (
                <p className="text-xs text-slate-500">Created by {op.createdBySuperAdminUsername}</p>
              ) : null}
              {!op.isActive ? (
                <Badge variant="outline" className="border-slate-300 text-slate-600">
                  Inactive
                </Badge>
              ) : null}
              {!op.isSuperAdminOwner ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {desktopApp ? (
                    <>
                      <Button type="button" variant="outline" size="sm" onClick={() => openEdit(op)}>
                        <Pencil className="mr-2 h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="border-red-200 text-red-700 hover:bg-red-50"
                        onClick={() => setDeleteTarget(op)}
                      >
                        <Trash2 className="mr-2 h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setResetId(op.id);
                      setResetPassword('');
                    }}
                  >
                    Reset password
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>

      {resetId ? (
        <Card className="rounded-xl border-slate-200">
          <CardHeader>
            <CardTitle className="text-base">Reset password</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 max-w-sm">
            <Input
              type="password"
              placeholder="New password (min 6 chars)"
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
            />
            <div className="flex gap-2">
              <Button type="button" onClick={() => void submitReset()} disabled={saving}>
                Save
              </Button>
              <Button type="button" variant="ghost" onClick={() => setResetId(null)}>
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {desktopApp && editTarget ? (
        <Dialog open onOpenChange={(open) => !open && setEditTarget(null)}>
          <DialogContent className="viswam-sa-light sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Edit super admin</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Username: <span className="font-medium text-slate-900">@{editTarget.username}</span>
              </p>
              <div className="space-y-2">
                <Label htmlFor="edit-op-name">Display name</Label>
                <Input
                  id="edit-op-name"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
                <Label htmlFor="edit-op-active" className="cursor-pointer">
                  Account active
                </Label>
                <Switch
                  id="edit-op-active"
                  checked={editActive}
                  onCheckedChange={setEditActive}
                />
              </div>
              <div>
                <p className="mb-2 text-sm font-medium text-slate-800">Module access</p>
                <div className="flex flex-wrap gap-2">
                  {selectableModules.map((id) => {
                    const active = editModules.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => toggleEditModule(id)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                          active
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
                        )}
                      >
                        {MODULE_LABELS[id] || id}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="ghost" onClick={() => setEditTarget(null)}>
                Cancel
              </Button>
              <Button type="button" onClick={() => void submitEdit()} disabled={saving}>
                {saving ? 'Saving…' : 'Save changes'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {desktopApp ? (
        <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
          <AlertDialogContent className="viswam-sa-light">
            <AlertDialogHeader>
              <AlertDialogTitle>Delete super admin?</AlertDialogTitle>
              <AlertDialogDescription>
                {deleteTarget
                  ? `This permanently removes @${deleteTarget.username}. They will no longer be able to sign in.`
                  : ''}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                className="bg-red-600 hover:bg-red-700"
                disabled={saving}
                onClick={(e) => {
                  e.preventDefault();
                  void submitDelete();
                }}
              >
                {saving ? 'Deleting…' : 'Delete account'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </div>
  );
}
