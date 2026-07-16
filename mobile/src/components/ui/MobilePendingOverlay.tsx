import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, View } from 'react-native';
import { colors } from '@/src/theme';

type MobilePendingContextValue = {
  pending: boolean;
  runPending: (action: () => void | Promise<void>) => Promise<void>;
};

const MobilePendingContext = createContext<MobilePendingContextValue | null>(null);

export function MobilePendingProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState(false);
  const countRef = useRef(0);

  const runPending = useCallback((action: () => void | Promise<void>) => {
    countRef.current += 1;
    setPending(true);
    return Promise.resolve()
      .then(() => action())
      .finally(() => {
        countRef.current = Math.max(0, countRef.current - 1);
        if (countRef.current === 0) setPending(false);
      });
  }, []);

  const value = useMemo(() => ({ pending, runPending }), [pending, runPending]);

  return (
    <MobilePendingContext.Provider value={value}>
      {children}
      <Modal visible={pending} transparent animationType="none" statusBarTranslucent>
        <View style={styles.backdrop} pointerEvents="none">
          <View style={styles.spinnerCard}>
            <ActivityIndicator size="large" color={colors.navy} />
          </View>
        </View>
      </Modal>
    </MobilePendingContext.Provider>
  );
}

export function useMobilePending() {
  const ctx = useContext(MobilePendingContext);
  if (!ctx) {
    return {
      pending: false,
      runPending: (action: () => void | Promise<void>) => Promise.resolve().then(() => action()),
    };
  }
  return ctx;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
  },
  spinnerCard: {
    padding: 18,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.96)',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});
