import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { Lock, Fingerprint } from 'lucide-react-native';
import { PinPad } from '@/components/PinPad';
import { useApp } from '@/context/AppContext';

export function LockScreen() {
  const { loginWithPin, loginWithBiometrics, biometricsAvailable } = useApp();
  const [error, setError] = useState<string | null>(null);

  const onComplete = async (pin: string) => {
    const ok = await loginWithPin(pin);
    if (!ok) {
      setError('Wrong PIN');
    }
    return ok;
  };

  const handleBiometrics = async () => {
    const ok = await loginWithBiometrics();
    if (!ok) {
      setError('Biometric unlock failed. Use your PIN.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View style={styles.iconWrap}>
              <Lock size={34} color={theme.accent} strokeWidth={2} />
            </View>
            <Text style={styles.appName}>Thaan Store</Text>
            <Text style={styles.tagline}>Enter your PIN to open the shop</Text>
          </View>

          <PinPad
            length={4}
            onComplete={onComplete}
            title="Unlock"
            errorMessage="Wrong PIN"
            enableLockout
          />

          {biometricsAvailable ? (
            <TouchableOpacity
              style={styles.bioBtn}
              onPress={handleBiometrics}
            >
              <Fingerprint size={22} color={theme.accent} strokeWidth={2} />
              <Text style={styles.bioText}>Use Fingerprint / Face</Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingVertical: 40 },
  header: { alignItems: 'center', marginBottom: 20, paddingHorizontal: 24 },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: theme.soft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  appName: {
    fontSize: 26,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  tagline: {
    fontSize: 15,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 8,
    fontFamily: 'Inter-Regular',
  },
  bioBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    marginTop: 8,
  },
  bioText: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.accent,
    fontFamily: 'Inter-SemiBold',
  },
});
