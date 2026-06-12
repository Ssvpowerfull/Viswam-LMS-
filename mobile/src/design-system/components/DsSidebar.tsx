import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { useTheme } from '../theme/ThemeProvider';
import { PRODUCT_NAME } from '@/src/lib/brand';
import { DsPressable } from './DsPressable';
import { DsText } from './DsText';

export type SidebarItem = {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  badge?: string;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  items: SidebarItem[];
  activeId: string;
  onSelect: (id: string) => void;
  headerTitle?: string;
  footer?: React.ReactNode;
};

export function DsSidebar({
  visible,
  onClose,
  items,
  activeId,
  onSelect,
  headerTitle = PRODUCT_NAME,
  footer,
}: Props) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const styles = useThemedStyles((t) => ({
    overlay: { flex: 1, flexDirection: 'row' as const, backgroundColor: t.colors.overlay },
    panel: {
      width: t.layout.sidebarWidth,
      backgroundColor: t.colors.sidebar,
      paddingTop: insets.top + 12,
      paddingBottom: insets.bottom + 12,
      borderRightWidth: 1,
      borderRightColor: t.colors.border,
    },
    brand: { paddingHorizontal: 20, marginBottom: 24 },
    item: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      gap: 12,
      marginHorizontal: 12,
      marginBottom: 6,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: t.radius.lg,
      minHeight: t.layout.minTouchTarget,
    },
    itemActive: { backgroundColor: t.colors.sidebarActive },
    badge: {
      marginLeft: 'auto' as const,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: t.colors.primaryMuted,
    },
  }));

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close menu" />
        <View style={styles.panel}>
          <View style={styles.brand}>
            <DsText variant="overline" color="primary">
              Enterprise
            </DsText>
            <DsText variant="h2">{headerTitle}</DsText>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {items.map((item) => {
              const active = item.id === activeId;
              return (
                <DsPressable
                  key={item.id}
                  accessibilityLabel={item.label}
                  onPress={() => {
                    onSelect(item.id);
                    onClose();
                  }}
                  style={[styles.item, active && styles.itemActive]}
                >
                  <Ionicons
                    name={item.icon}
                    size={20}
                    color={active ? theme.colors.primary : theme.colors.textMuted}
                  />
                  <DsText
                    variant="bodyMedium"
                    color={active ? 'primary' : 'secondary'}
                    style={{ flex: 1 }}
                  >
                    {item.label}
                  </DsText>
                  {item.badge ? (
                    <View style={styles.badge}>
                      <DsText variant="caption" color="primary">
                        {item.badge}
                      </DsText>
                    </View>
                  ) : null}
                </DsPressable>
              );
            })}
          </ScrollView>
          {footer ? <View style={{ padding: 20 }}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}
