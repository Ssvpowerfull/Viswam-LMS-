import { StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import { Colors } from './Colors';

export const Typography = {
  brand: {
    fontSize: 28,
    fontWeight: '700' as const,
    letterSpacing: 1.5,
    color: Colors.primary,
  },
  screenTitle: {
    fontSize: 24,
    fontWeight: '700' as const,
    letterSpacing: 0.3,
    color: Colors.text,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600' as const,
    color: Colors.text,
  },
  body: {
    fontSize: 15,
    fontWeight: '400' as const,
    color: Colors.text,
  },
  labelUpper: {
    fontSize: 12,
    fontWeight: '600' as const,
    letterSpacing: 2,
    textTransform: 'uppercase' as const,
    color: Colors.textSecondary,
  },
  meta: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  button: {
    fontSize: 15,
    fontWeight: '600' as const,
    letterSpacing: 0.4,
  },
};

export const Layout = {
  screenPadding: 20,
  cardRadius: 14,
  inputRadius: 10,
  buttonRadius: 10,
  badgeRadius: 6,
};

export const Styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Layout.cardRadius,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 3,
  },
  cardSubtle: {
    backgroundColor: Colors.surfaceSubtle,
    borderRadius: Layout.cardRadius,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  input: {
    backgroundColor: Colors.surface,
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: Layout.inputRadius,
    padding: 14,
    fontSize: 15,
    color: Colors.text,
  },
  inputFocused: {
    borderColor: Colors.primary,
  },
  btnPrimary: {
    backgroundColor: Colors.primary,
    paddingVertical: 15,
    borderRadius: Layout.buttonRadius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimaryText: {
    ...Typography.button,
    color: Colors.primaryForeground,
  },
  btnGhost: {
    backgroundColor: 'transparent',
    borderWidth: 1.5,
    borderColor: Colors.primary,
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnGhostText: {
    ...Typography.button,
    color: Colors.primary,
  },
  btnDanger: {
    backgroundColor: Colors.errorBg,
    borderWidth: 1,
    borderColor: Colors.error,
    paddingVertical: 14,
    borderRadius: Layout.buttonRadius,
    alignItems: 'center',
  },
  btnDangerText: {
    ...Typography.button,
    color: Colors.error,
  },
  badge: {
    backgroundColor: Colors.accentLight,
    borderRadius: Layout.badgeRadius,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  badgeText: {
    color: Colors.accent,
    fontWeight: '600',
    fontSize: 12,
  },
  headerBar: {
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingHorizontal: Layout.screenPadding,
    paddingVertical: 14,
  },
  errorBox: {
    backgroundColor: Colors.errorBg,
    borderRadius: Layout.inputRadius,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.error,
  },
  accentStripe: {
    height: 4,
    backgroundColor: Colors.accent,
    borderTopLeftRadius: Layout.cardRadius,
    borderTopRightRadius: Layout.cardRadius,
  },
});

export function primaryHeaderStyle(): ViewStyle {
  return { backgroundColor: Colors.primary };
}

export function primaryHeaderTitleStyle(): TextStyle {
  return { color: Colors.primaryForeground, fontWeight: '600', fontSize: 17 };
}
