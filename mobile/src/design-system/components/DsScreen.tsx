import { ScrollView, View, type ScrollViewProps } from 'react-native';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsTopBar } from './DsTopBar';

type Props = ScrollViewProps & {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  scroll?: boolean;
  onMenuPress?: () => void;
  onBackPress?: () => void;
  rightAction?: React.ReactNode;
};

export function DsScreen({
  title,
  subtitle,
  children,
  scroll = true,
  onMenuPress,
  onBackPress,
  rightAction,
  style,
  ...rest
}: Props) {
  const styles = useThemedStyles((t) => ({
    root: { flex: 1, backgroundColor: t.colors.background },
    content: { padding: t.layout.screenPadding, paddingBottom: t.spacing['12'] },
  }));

  const body = <View style={[styles.content, !scroll && style]}>{children}</View>;

  return (
    <View style={styles.root}>
      <DsTopBar
        title={title}
        subtitle={subtitle}
        onMenuPress={onMenuPress}
        onBackPress={onBackPress}
        rightAction={rightAction}
      />
      {scroll ? (
        <ScrollView contentContainerStyle={[styles.content, style]} {...rest}>
          {children}
        </ScrollView>
      ) : (
        body
      )}
    </View>
  );
}
