import { useState } from 'react';
import { View } from 'react-native';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsSidebar, type SidebarItem } from '../components/DsSidebar';
import { DsScreen } from '../components/DsScreen';

type Props = {
  title: string;
  subtitle?: string;
  sidebarItems: SidebarItem[];
  activeSidebarId: string;
  onSidebarSelect: (id: string) => void;
  sidebarFooter?: React.ReactNode;
  children: React.ReactNode;
  rightAction?: React.ReactNode;
};

/** Enterprise shell: top bar + drawer sidebar + scrollable content. */
export function DsAppShell({
  title,
  subtitle,
  sidebarItems,
  activeSidebarId,
  onSidebarSelect,
  sidebarFooter,
  children,
  rightAction,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const styles = useThemedStyles((t) => ({
    root: { flex: 1, backgroundColor: t.colors.background },
  }));

  return (
    <View style={styles.root}>
      <DsScreen
        title={title}
        subtitle={subtitle}
        onMenuPress={() => setMenuOpen(true)}
        rightAction={rightAction}
      >
        {children}
      </DsScreen>
      <DsSidebar
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        items={sidebarItems}
        activeId={activeSidebarId}
        onSelect={onSidebarSelect}
        footer={sidebarFooter}
      />
    </View>
  );
}
