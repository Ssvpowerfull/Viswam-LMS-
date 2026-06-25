import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Loader2, Plus } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { SA_BTN_PRIMARY, SA_INPUT } from '@/components/super-admin/premium';
import {
  addAbacusCategory,
  addAbacusLevel,
  fetchAbacusCatalog,
  type AbacusCategory,
} from '@/lib/abacus-api';

const FIELD = `${SA_INPUT} border-slate-300 bg-white`;

/** Practice categories & levels for the Abacus product (not separate schools). */
export function AbacusCatalogSettings() {
  const { toast } = useToast();
  const [catalog, setCatalog] = useState<AbacusCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [addCatOpen, setAddCatOpen] = useState(false);
  const [addLevelOpen, setAddLevelOpen] = useState(false);
  const [newCat, setNewCat] = useState('');
  const [newLevel, setNewLevel] = useState('');
  const [levelCategory, setLevelCategory] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setCatalog(await fetchAbacusCatalog());
    } catch (e: unknown) {
      toast({
        title: 'Could not load Abacus catalog',
        description: e instanceof Error ? e.message : 'Failed',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveCategory = async () => {
    const name = newCat.trim();
    if (!name) return;
    setBusy(true);
    try {
      const updated = await addAbacusCategory(name);
      setCatalog(updated);
      setAddCatOpen(false);
      setNewCat('');
      toast({ title: 'Category added' });
    } catch (e: unknown) {
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Failed',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  const saveLevel = async () => {
    const level = newLevel.trim();
    if (!levelCategory || !level) return;
    setBusy(true);
    try {
      const updated = await addAbacusLevel(levelCategory, level);
      setCatalog(updated);
      setAddLevelOpen(false);
      setNewLevel('');
      toast({ title: 'Level added' });
    } catch (e: unknown) {
      toast({
        title: 'Error',
        description: e instanceof Error ? e.message : 'Failed',
        variant: 'destructive',
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-4 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading Abacus practice catalog…
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-amber-200/80 bg-amber-50/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">Abacus practice catalog</p>
          <p className="mt-1 text-xs text-slate-600">
            Categories and levels used in Abacus practice. Schools get Abacus access from{' '}
            <strong>School Management → products</strong> (assign ABACUS). Teachers and students use
            normal LMS accounts.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="shrink-0"
          onClick={() => {
            setNewCat('');
            setAddCatOpen(true);
          }}
        >
          <Plus className="mr-1 h-3.5 w-3.5" />
          Add category
        </Button>
      </div>

      {!catalog.length ? (
        <p className="text-sm text-slate-500">No categories yet. Add one to configure practice levels.</p>
      ) : (
        <ul className="space-y-2">
          {catalog.map((cat) => (
            <li
              key={cat.name}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-slate-900">{cat.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    setLevelCategory(cat.name);
                    setNewLevel('');
                    setAddLevelOpen(true);
                  }}
                >
                  + Add level
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {(cat.levels || []).length ? (
                  cat.levels.map((level) => (
                    <Badge key={level} variant="secondary" className="font-normal">
                      {level}
                    </Badge>
                  ))
                ) : (
                  <span className="text-xs text-slate-500">No levels</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={addCatOpen} onOpenChange={setAddCatOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Abacus category</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Name</Label>
            <Input
              className={FIELD}
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              placeholder="e.g. Star Juniors"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddCatOpen(false)}>
              Cancel
            </Button>
            <Button className={SA_BTN_PRIMARY} disabled={busy} onClick={() => void saveCategory()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addLevelOpen} onOpenChange={setAddLevelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add level to {levelCategory}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Level</Label>
            <Input
              className={FIELD}
              value={newLevel}
              onChange={(e) => setNewLevel(e.target.value)}
              placeholder="e.g. SJ5"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddLevelOpen(false)}>
              Cancel
            </Button>
            <Button className={SA_BTN_PRIMARY} disabled={busy} onClick={() => void saveLevel()}>
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
