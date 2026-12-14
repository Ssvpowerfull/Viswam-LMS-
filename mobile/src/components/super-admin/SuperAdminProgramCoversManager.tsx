import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import {
  fetchProducts,
  hydrateProductsCache,
  updateProduct,
  uploadProductPoster,
  type Product,
} from '@/src/lib/super-admin/products';
import { getProductPoster } from '@/src/lib/product-posters';
import { invalidateAdminContentCache } from '@/src/lib/admin-api';
import { invalidateTeacherContentCache } from '@/src/lib/teacher-api';
import { colors, spacing } from '@/src/theme';

export function SuperAdminProgramCoversManager() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  // A failed product read must not look like there are no programs to cover (HUI-096).
  const [productsError, setProductsError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const cached = await hydrateProductsCache();
      if (cached?.length) {
        setProducts(cached);
        setLoading(false);
      }
      setProductsError('');
      const fresh = await fetchProducts({ strict: true }).catch((err: unknown) => {
        setProductsError(loadErrorMessage(err, 'products'));
        return null;
      });
      if (fresh?.length) setProducts(fresh);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const invalidateProgramCaches = useCallback(() => {
    invalidateAdminContentCache();
    invalidateTeacherContentCache();
    void import('@/src/lib/student').then(({ clearDashboardBootstrapCache }) => {
      void clearDashboardBootstrapCache();
    });
  }, []);

  const changeCover = useCallback(
    async (product: Product) => {
      const pick = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: 'image/*',
      });
      if (pick.canceled || !pick.assets?.[0]) return;

      const asset = pick.assets[0];
      setBusyCode(product.code);
      setMessage('');
      try {
        const uploaded = await uploadProductPoster(
          asset.uri,
          asset.name || `${product.code}-cover.jpg`,
          asset.mimeType || 'image/jpeg',
        );
        if (!uploaded.ok || !uploaded.posterUrl) {
          setMessage(uploaded.message || 'Cover upload failed');
          return;
        }

        const saved = await updateProduct(product.code, { posterUrl: uploaded.posterUrl });
        if (!saved.ok) {
          setMessage(saved.message || 'Cover could not be saved');
          return;
        }

        invalidateProgramCaches();
        setProducts((current) =>
          current.map((row) =>
            row.code === product.code ? { ...row, posterUrl: uploaded.posterUrl } : row,
          ),
        );
        setMessage(`${product.name} cover updated`);
      } finally {
        setBusyCode(null);
      }
    },
    [invalidateProgramCaches],
  );

  const removeCover = useCallback(
    (product: Product) => {
      Alert.alert(
        'Remove custom cover?',
        `${product.name} will return to its default artwork.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Remove',
            style: 'destructive',
            onPress: () => {
              void (async () => {
                setBusyCode(product.code);
                setMessage('');
                try {
                  const saved = await updateProduct(product.code, { posterUrl: '' });
                  if (!saved.ok) {
                    setMessage(saved.message || 'Cover could not be removed');
                    return;
                  }
                  invalidateProgramCaches();
                  setProducts((current) =>
                    current.map((row) =>
                      row.code === product.code ? { ...row, posterUrl: '' } : row,
                    ),
                  );
                  setMessage(`${product.name} now uses its default artwork`);
                } finally {
                  setBusyCode(null);
                }
              })();
            },
          },
        ],
      );
    },
    [invalidateProgramCaches],
  );

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.navy} />
        <Text style={styles.loadingText}>Loading program covers…</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.intro}>
        <View style={styles.introIcon}>
          <Ionicons name="images-outline" size={24} color={colors.navy} />
        </View>
        <View style={styles.introText}>
          <Text style={styles.introTitle}>My Programs artwork</Text>
          <Text style={styles.introSub}>
            Set a different cover for every program. Changes appear on admin, teacher, and student
            My Programs screens.
          </Text>
        </View>
      </View>

      {message ? <Text style={styles.message}>{message}</Text> : null}
      {productsError ? <LoadErrorView message={productsError} onRetry={() => void load()} /> : null}

      {products.map((product) => {
        const busy = busyCode === product.code;
        const cover = getProductPoster(product.code, product.posterUrl, product.posterUrl);
        return (
          <View key={product.code} style={styles.card}>
            <Image
              source={cover}
              style={styles.cover}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
            <View style={styles.cardShade} pointerEvents="none" />
            <View style={styles.cardContent}>
              <View style={styles.cardText}>
                <Text style={styles.productCode}>{product.code}</Text>
                <Text style={styles.productName}>{product.name}</Text>
                <Text style={styles.coverState}>
                  {product.posterUrl ? 'Custom cover active' : 'Default cover'}
                </Text>
              </View>
              <Pressable
                style={({ pressed }) => [styles.changeButton, pressed && styles.pressed]}
                onPress={() => void changeCover(product)}
                disabled={busy}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={colors.navy} />
                ) : (
                  <Ionicons name="camera-outline" size={18} color={colors.navy} />
                )}
                <Text style={styles.changeButtonText}>{busy ? 'Saving…' : 'Change'}</Text>
              </Pressable>
            </View>
            {product.posterUrl && !busy ? (
              <Pressable style={styles.removeButton} onPress={() => removeCover(product)}>
                <Ionicons name="trash-outline" size={14} color="#fff" />
                <Text style={styles.removeText}>Remove custom cover</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: spacing.md,
    paddingBottom: 56,
    gap: 14,
  },
  loading: {
    minHeight: 320,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: { color: colors.textMuted, fontSize: 13 },
  intro: {
    flexDirection: 'row',
    gap: 12,
    padding: 16,
    borderRadius: 18,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.border,
  },
  introIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(26,53,87,0.08)',
  },
  introText: { flex: 1 },
  introTitle: { color: colors.navy, fontSize: 17, fontWeight: '900' },
  introSub: { color: colors.textMuted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  message: {
    color: colors.navy,
    backgroundColor: 'rgba(0,168,107,0.1)',
    borderRadius: 12,
    padding: 12,
    fontWeight: '700',
  },
  card: {
    minHeight: 220,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: colors.navy,
  },
  cover: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  cardShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(7,16,30,0.58)',
  },
  cardContent: {
    flex: 1,
    minHeight: 180,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardText: { flex: 1 },
  productCode: {
    color: '#F6D98D',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  productName: { color: '#fff', fontSize: 23, fontWeight: '900', marginTop: 5 },
  coverState: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 5 },
  changeButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    borderRadius: 13,
    backgroundColor: '#fff',
  },
  changeButtonText: { color: colors.navy, fontWeight: '900', fontSize: 12 },
  removeButton: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(7,16,30,0.62)',
  },
  removeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  pressed: { opacity: 0.72 },
});
