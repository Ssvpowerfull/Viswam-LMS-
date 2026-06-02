import { Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsPressable } from './DsPressable';
import { DsText } from './DsText';

type Props = {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
};

export function DsModal({ visible, onClose, title, subtitle, children, footer }: Props) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const styles = useThemedStyles((t) => ({
    overlay: {
      flex: 1,
      backgroundColor: t.colors.overlay,
      justifyContent: 'flex-end' as const,
    },
    sheet: {
      backgroundColor: t.colors.surfaceElevated,
      borderTopLeftRadius: t.radius.modal,
      borderTopRightRadius: t.radius.modal,
      paddingTop: t.spacing['5'],
      paddingHorizontal: t.layout.screenPadding,
      paddingBottom: insets.bottom + 20,
      maxHeight: '92%',
      borderWidth: 1,
      borderColor: t.colors.border,
    },
    header: {
      flexDirection: 'row' as const,
      alignItems: 'flex-start' as const,
      marginBottom: t.spacing['5'],
    },
    close: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: t.colors.backgroundSecondary,
    },
  }));

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable onPress={(e) => e.stopPropagation()}>
          <View style={styles.sheet}>
            <View style={styles.header}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <DsText variant="h2">{title}</DsText>
                {subtitle ? (
                  <DsText variant="caption" color="muted" style={{ marginTop: 4 }}>
                    {subtitle}
                  </DsText>
                ) : null}
              </View>
              <DsPressable accessibilityLabel="Close dialog" onPress={onClose} style={styles.close}>
                <Ionicons name="close" size={22} color={theme.colors.text} />
              </DsPressable>
            </View>
            {children}
            {footer ? <View style={{ marginTop: 20 }}>{footer}</View> : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
