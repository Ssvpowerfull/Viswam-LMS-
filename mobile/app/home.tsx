import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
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

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.headerBar}>
        <Text style={Typography.brand}>Viswam OTT</Text>
        <View style={styles.headerActions}>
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
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.heroCard}>
          <View style={styles.heroAccent} />
          <Text style={styles.heroBrand}>Viswam OTT</Text>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  headerBar: {
    ...Styles.headerBar,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
    ...Typography.brand,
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
