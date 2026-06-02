import { View } from 'react-native';
import { DsAppShell } from '../layouts/DsAppShell';
import { DsKpiCard } from '../components/DsKpiCard';
import { DsAnalyticsWidget } from '../components/DsAnalyticsWidget';
import { DsDataTable } from '../components/DsDataTable';
import { DsCourseCard } from '../components/DsCourseCard';
import { DsSettingsGroup } from '../components/DsSettingsGroup';
import { DsSwitch } from '../components/DsSwitch';
import { DsInput } from '../components/DsInput';
import { DsButton } from '../components/DsButton';
import { DsTabs } from '../components/DsTabs';
import { DsText } from '../components/DsText';
import { useTheme } from '../theme/ThemeProvider';
import { useState } from 'react';

const NAV = [
  { id: 'overview', label: 'Overview', icon: 'grid-outline' as const },
  { id: 'schools', label: 'Schools', icon: 'business-outline' as const },
  { id: 'settings', label: 'Settings', icon: 'settings-outline' as const },
];

export function DesignSystemShowcase() {
  const { preference, setPreference } = useTheme();
  const [tab, setTab] = useState('overview');
  const [notify, setNotify] = useState(true);

  const rows = [
    { id: '1', name: 'Delhi Public School', students: 1240, status: 'Active' },
    { id: '2', name: 'Green Valley', students: 890, status: 'Active' },
  ];

  return (
    <DsAppShell
      title="Design System"
      subtitle="AmenityForge · Light & Dark"
      sidebarItems={NAV}
      activeSidebarId="overview"
      onSidebarSelect={() => {}}
    >
      <DsTabs
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'components', label: 'Components' },
        ]}
        active={tab}
        onChange={setTab}
      />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 20 }}>
        <DsKpiCard label="Students" value="12.4k" hint="+8% MoM" icon="people" tone="primary" trend={{ value: '+8%', positive: true }} />
        <DsKpiCard label="Completion" value="76%" icon="checkmark-circle" tone="success" />
      </View>

      <View style={{ marginTop: 20 }}>
        <DsAnalyticsWidget
          title="Weekly engagement"
          subtitle="Hours watched"
          bars={[
            { label: 'Mon', value: 40 },
            { label: 'Tue', value: 65 },
            { label: 'Wed', value: 52 },
            { label: 'Thu', value: 80 },
            { label: 'Fri', value: 72 },
          ]}
        />
      </View>

      <View style={{ marginTop: 20 }}>
        <DsDataTable
          columns={[
            { key: 'name', header: 'School', render: (r) => <DsText variant="body">{r.name}</DsText> },
            {
              key: 'students',
              header: 'Students',
              width: 100,
              render: (r) => <DsText variant="bodyMedium">{r.students}</DsText>,
            },
            {
              key: 'status',
              header: 'Status',
              width: 90,
              render: (r) => <DsText variant="caption" color="success">{r.status}</DsText>,
            },
          ]}
          data={rows}
          keyExtractor={(r) => r.id}
        />
      </View>

      <View style={{ marginTop: 20 }}>
        <DsCourseCard
          title="Mathematics — Class 10"
          subtitle="Algebra & geometry"
          progress={42}
          badge="LMS"
          onPress={() => {}}
        />
      </View>

      <View style={{ marginTop: 20 }}>
        <DsSettingsGroup title="Appearance" description="Instant theme switching">
          <DsSwitch
            label="Dark mode"
            description={`Current: ${preference}`}
            value={preference === 'dark'}
            onValueChange={(v) => setPreference(v ? 'dark' : 'light')}
          />
          <DsSwitch label="Push notifications" value={notify} onValueChange={setNotify} />
        </DsSettingsGroup>
        <DsInput label="School name" placeholder="Enter name" />
        <DsButton label="Primary action" onPress={() => {}} icon="arrow-forward" fullWidth />
      </View>
    </DsAppShell>
  );
}
