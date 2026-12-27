import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { ShieldCheck, UserPlus, Check } from 'lucide-react-native';
import { PinPad } from '@/components/PinPad';
import { useApp } from '@/context/AppContext';
import { saveOwnerPin, hashPin, isPinUnique } from '@/lib/crypto';
import { insertWorker } from '@/lib/database';
import { shortId } from '@/lib/format';
import * as Crypto from 'expo-crypto';

type Step = 'owner_create' | 'owner_confirm' | 'worker' | 'done';

export function OnboardingScreen() {
  const { completeOnboarding } = useApp();
  const [step, setStep] = useState<Step>('owner_create');
  const [firstPin, setFirstPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [workerName, setWorkerName] = useState('');
  const [workerPin, setWorkerPin] = useState('');

  const handleOwnerCreate = (pin: string) => {
    setFirstPin(pin);
    setStep('owner_confirm');
    setError(null);
    return true;
  };

  const handleOwnerConfirm = async (pin: string) => {
    if (pin !== firstPin) {
      setError('PINs don\'t match, try again');
      setFirstPin('');
      setStep('owner_create');
      return false;
    }
    await saveOwnerPin(pin);
    setStep('worker');
    setError(null);
    return true;
  };

  const handleWorkerCreate = async () => {
    const name = workerName.trim();
    if (!name) {
      setError('Enter the worker name.');
      return;
    }
    if (workerPin.length !== 4 || !/^\d{4}$/.test(workerPin)) {
      setError('Worker PIN must be 4 digits.');
      return;
    }
    const unique = await isPinUnique(workerPin);
    if (!unique) {
      setError('This PIN is already used. Choose another.');
      return;
    }
    const { hash, salt } = await hashPin(workerPin);
    await insertWorker({
      id: shortId('W', Crypto.randomUUID()),
      isActive: true,
      name,
      pinHash: hash,
      pinSalt: salt,
      createdAt: Date.now(),
    });
    setStep('done');
  };

  const handleSkip = async () => {
    await completeOnboarding();
  };

  const handleFinish = async () => {
    await completeOnboarding();
  };

  if (step === 'done') {
    return (
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.header}>
            <View style={styles.iconWrap}>
              <Check size={36} color={theme.profit} strokeWidth={2.5} />
            </View>
            <Text style={styles.appName}>All Set</Text>
            <Text style={styles.tagline}>
              You can now open the shop with the worker PIN. The owner PIN is
              needed for below-floor sales, closing the register, and settings.
            </Text>
          </View>
          <TouchableOpacity style={styles.btn} onPress={handleFinish}>
            <Text style={styles.btnText}>Open Shop</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (step === 'worker') {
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
                <UserPlus size={36} color={theme.accent} strokeWidth={2} />
              </View>
              <Text style={styles.appName}>Add First Worker</Text>
              <Text style={styles.tagline}>
                Workers open the app with their own PIN. You can add more
                workers later from the Workers tab.
              </Text>
            </View>

            <View style={styles.formCard}>
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Worker Name</Text>
                <TextInput
                  style={styles.input}
                  value={workerName}
                  onChangeText={setWorkerName}
                  placeholder="e.g. Ahmed"
                  placeholderTextColor="#CBD5E1"
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Worker PIN (4 digits)</Text>
                <TextInput
                  style={styles.input}
                  value={workerPin}
                  onChangeText={(v) =>
                    setWorkerPin(v.replace(/[^0-9]/g, '').slice(0, 4))
                  }
                  keyboardType="number-pad"
                  placeholder="e.g. 1234"
                  placeholderTextColor="#CBD5E1"
                  secureTextEntry
                />
              </View>
              {error ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              ) : null}
            </View>

            <TouchableOpacity style={styles.btn} onPress={handleWorkerCreate}>
              <Text style={styles.btnText}>Create Worker</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.skipBtn} onPress={handleSkip}>
              <Text style={styles.skipText}>Skip — add later</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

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
              <ShieldCheck size={36} color={theme.accent} strokeWidth={2} />
            </View>
            <Text style={styles.appName}>Thaan Store</Text>
            <Text style={styles.tagline}>
              {step === 'owner_create'
                ? 'Create the Owner PIN — used for below-floor sales, closing register, and settings'
                : 'Re-enter the Owner PIN to confirm'}
            </Text>
          </View>

          {error ? (
            <View style={styles.pinErrorBox}>
              <Text style={styles.pinErrorText}>{error}</Text>
            </View>
          ) : null}

          <PinPad
            length={4}
            onComplete={step === 'owner_confirm' ? handleOwnerConfirm : handleOwnerCreate}
            title={step === 'owner_create' ? 'Create Owner PIN' : 'Confirm PIN'}
            subtitle="This is the master PIN for the shop"
            errorMessage=""
            enableLockout={false}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: 'center', paddingVertical: 40, paddingHorizontal: 24 },
  header: { alignItems: 'center', marginBottom: 20 },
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
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 8,
    fontFamily: 'Inter-Regular',
    lineHeight: 20,
  },
  pinErrorBox: {
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    alignSelf: 'center',
  },
  pinErrorText: {
    color: theme.loss,
    fontSize: 14,
    fontFamily: 'Inter-Medium',
    textAlign: 'center',
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 16,
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
  },
  field: { gap: 8 },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
    fontFamily: 'Inter-SemiBold',
  },
  input: {
    backgroundColor: theme.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    color: '#0F172A',
    fontFamily: 'Inter-Regular',
  },
  errorBox: {
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    padding: 14,
  },
  errorText: {
    color: theme.loss,
    fontSize: 14,
    fontFamily: 'Inter-Medium',
  },
  btn: {
    backgroundColor: theme.primary,
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: 'center',
    marginTop: 16,
    maxWidth: 360,
    width: '100%',
    alignSelf: 'center',
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  skipBtn: {
    alignItems: 'center',
    paddingVertical: 14,
    marginTop: 4,
  },
  skipText: {
    color: '#64748B',
    fontSize: 15,
    fontFamily: 'Inter-SemiBold',
  },
});
