import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { SuperAdminScreenShell } from '@/src/components/SuperAdminScreenShell';
import { ChipRow, SaButton, SaMessage } from '@/src/components/super-admin/form-ui';
import { SaPanel, SaStatCard } from '@/src/components/super-admin/premium-ui';
import { fetchSchoolDetail } from '@/src/lib/super-admin/admins';
import {
  assignSchoolProducts,
  fetchProducts,
  type Product,
} from '@/src/lib/super-admin/products';
import { dedupeChipItems } from '@/src/lib/super-admin/subject-slots';
import { colors, spacing } from '@/src/theme';

export default function SchoolWorkspaceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const schoolId = String(id || '');
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [primaryProduct, setPrimaryProduct] = useState('');
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    const [d, prods] = await Promise.all([
      fetchSchoolDetail(schoolId),
      fetchProducts(),
    ]);
    setDetail(d);
    setProducts(prods);
    const codes = (d?.productCodes as string[]) || [];
    const primary = String(d?.primaryProductCode || codes[0] || prods[0]?.code || '');
    setPrimaryProduct(primary);
    setLoading(false);
  }, [schoolId]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveProducts = async () => {
    if (!schoolId || !primaryProduct) {
      setMsg('Select a primary product');
      return;
    }
    setSaving(true);
    const res = await assignSchoolProducts(schoolId, [primaryProduct], primaryProduct);
    setSaving(false);
    setMsg(res.ok ? 'Products updated' : res.message || 'Update failed');
    if (res.ok) await load();
  };

  if (loading) return <LoadingView label="Loading school workspace…" />;

  const schoolName = String(detail?.schoolName || detail?.name || 'School');
  const email = String(detail?.email || '');
  const state = String(detail?.state || '');
  const students = Number(detail?.studentCount ?? detail?.totalStudents ?? 0);
  const teachers = Number(detail?.teacherCount ?? detail?.totalTeachers ?? 0);

  const productChips = dedupeChipItems(
    products.map((p) => ({ id: p.code, label: p.name, key: `p-${p.code}` })),
  );

  return (
    <SuperAdminScreenShell
      title={schoolName}
      subtitle={email || 'School workspace'}
      eyebrow="School management"
    >
      <View style={styles.stats}>
        <SaStatCard label="Students" value={students} icon="people-outline" accent="emerald" />
        <SaStatCard label="Teachers" value={teachers} icon="person-outline" accent="sky" />
      </View>

      <SaPanel title="School profile">
        <Text style={styles.line}>Code: {String(detail?.schoolCode || '—')}</Text>
        <Text style={styles.line}>State: {state || '—'}</Text>
        <Text style={styles.line}>Status: {String(detail?.status || 'active')}</Text>
      </SaPanel>

      <SaPanel title="Product assignment" subtitle="Primary product for this school">
        <SaMessage text={msg} type={msg.includes('fail') ? 'error' : 'ok'} />
        {productChips.length ? (
          <ChipRow
            items={productChips}
            selected={primaryProduct}
            onSelect={setPrimaryProduct}
          />
        ) : null}
        <SaButton label="Save products" onPress={() => void saveProducts()} loading={saving} />
      </SaPanel>
    </SuperAdminScreenShell>
  );
}

const styles = StyleSheet.create({
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.md,
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  line: { fontSize: 14, color: colors.text, marginBottom: 6 },
});
