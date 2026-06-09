import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { ViswamNavBar } from '@/src/components/brand/ViswamNavBar';
import { Colors } from '@/constants/Colors';
import { Layout, Styles, Typography } from '@/constants/Styles';

const FEATURES = [
  { icon: 'school-outline' as const, title: 'School-ready', desc: 'Curriculum aligned for your institution' },
  { icon: 'download-outline' as const, title: 'Offline learning', desc: 'Download lessons and watch without internet' },
  { icon: 'shield-checkmark-outline' as const, title: 'Secure access', desc: 'Role-based login for students and admins' },
];

/** HomeScreen — classical marketing landing */
export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <ViswamNavBar>
        <Pressable
          testID="home_login_button"
          accessibilityLabel="home_login_button"
          accessibilityRole="button"
          style={Styles.btnGhost}
          onPress={() => router.push('/login')}
        >
          <Text style={Styles.btnGhostText}>Log In</Text>
        </Pressable>
        <Pressable
          testID="home_get_started_button"
          accessibilityLabel="home_get_started_button"
          accessibilityRole="button"
          style={[Styles.btnPrimary, styles.getStarted]}
          onPress={() => router.push('/login')}
        >
          <Text style={Styles.btnPrimaryText}>Get Started</Text>
        </Pressable>
      </ViswamNavBar>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: 32 + insets.bottom }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.heroCard}>
          <View style={styles.heroAccent} />
          <ViswamLogo size="lg" style={styles.heroBrand} />
          <Text style={styles.heroSub}>
            Premium offline video learning for schools — calm, focused, and built for the classroom.
          </Text>
          <Pressable style={Styles.btnPrimary} onPress={() => router.push('/login')}>
            <Text style={Styles.btnPrimaryText}>Get Started</Text>
          </Pressable>
        </View>

        {FEATURES.map((f) => (
          <View key={f.title} style={styles.featureCard}>
            <View style={styles.featureIcon}>
              <Ionicons name={f.icon} size={22} color={Colors.accent} />
            </View>
            <View style={styles.featureText}>
              <Text style={styles.featureTitle}>{f.title}</Text>
              <Text style={Typography.meta}>{f.desc}</Text>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  getStarted: { paddingVertical: 9, paddingHorizontal: 16 },
  scroll: { padding: Layout.screenPadding, paddingBottom: 32 },
  heroCard: {
    ...Styles.card,
    marginBottom: 16,
    overflow: 'hidden',
    paddingTop: 0,
  },
  heroAccent: {
    height: 3,
    backgroundColor: Colors.accent,
    marginBottom: 20,
    marginHorizontal: -16,
    marginTop: 0,
  },
  heroBrand: {
    marginBottom: 10,
  },
  heroSub: {
    ...Typography.body,
    color: Colors.textSecondary,
    lineHeight: 22,
    marginBottom: 20,
  },
  featureCard: {
    ...Styles.cardSubtle,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    marginBottom: 12,
  },
  featureIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: { flex: 1 },
  featureTitle: {
    ...Typography.sectionTitle,
    fontSize: 16,
    marginBottom: 4,
  },
});
