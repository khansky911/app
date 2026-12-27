import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { useRouter } from 'expo-router';
import { X, Ruler, DollarSign, Tag, Check } from 'lucide-react-native';
import { insertThaan } from '@/lib/database';
import * as Crypto from 'expo-crypto';
import { shortId } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import type { Thaan } from '@/lib/types';

interface Field {
  key: keyof AddThaanForm;
  label: string;
  icon: React.ReactNode;
  keyboardType: 'default' | 'numeric' | 'decimal-pad' | 'number-pad';
  suffix?: string;
  placeholder: string;
}

interface AddThaanForm {
  clothType: string;
  totalMeters: string;
  costPrice: string;
  floorPrice: string;
  maxPrice: string;
}

export default function AddThaanScreen() {
  const router = useRouter();
  const { user } = useApp();
  const [form, setForm] = useState<AddThaanForm>({
    clothType: '',
    totalMeters: '',
    costPrice: '',
    floorPrice: '',
    maxPrice: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showOwnerPin, setShowOwnerPin] = useState(false);
  const isOwner = user?.role === 'owner';

  const update = (key: keyof AddThaanForm, value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setError(null);
  };

  const doSave = async () => {
    setSaving(true);
    const id = shortId('T', Crypto.randomUUID());
    const costPrice = parseFloat(form.costPrice);
    const rawFloor = form.floorPrice.trim();
    const floorPrice = rawFloor ? parseFloat(rawFloor) : costPrice;
    const thaan: Thaan = {
      id,
      clothType: form.clothType.trim(),
      totalMeters: parseFloat(form.totalMeters),
      costPrice,
      floorPrice,
      maxPrice: parseFloat(form.maxPrice),
      createdAt: Date.now(),
      archived: false,
      archivedAt: null,
    };
    await insertThaan(thaan);
    setSaving(false);
    router.replace(`/thaan/${id}`);
  };

  const handleSave = () => {
    const clothType = form.clothType.trim();
    const totalMeters = parseFloat(form.totalMeters);
    const costPrice = parseFloat(form.costPrice);
    const rawFloor = form.floorPrice.trim();
    const floorPrice = rawFloor ? parseFloat(rawFloor) : costPrice;
    const maxPrice = parseFloat(form.maxPrice);

    if (!clothType) {
      setError('Please enter the cloth type.');
      return;
    }
    if (!totalMeters || totalMeters <= 0) {
      setError('Total meters must be greater than zero.');
      return;
    }
    if (isNaN(costPrice) || costPrice < 0) {
      setError('Enter a valid cost price.');
      return;
    }
    if (rawFloor && (isNaN(floorPrice) || floorPrice < 0)) {
      setError('Enter a valid floor price.');
      return;
    }
    if (isNaN(maxPrice) || maxPrice < 0) {
      setError('Enter a valid max price.');
      return;
    }
    if (floorPrice < costPrice) {
      setError('Floor price cannot be below cost price.');
      return;
    }
    if (floorPrice > maxPrice) {
      setError('Floor price cannot be higher than listed price.');
      return;
    }

    if (!isOwner) {
      setShowOwnerPin(true);
      return;
    }
    doSave();
  };

  const fields: Field[] = [
    {
      key: 'clothType',
      label: 'Cloth Type',
      icon: <Tag size={18} color={theme.accent} strokeWidth={2} />,
      keyboardType: 'default',
      placeholder: 'e.g. Cotton, Latha, Wash-n-Wear',
    },
    {
      key: 'totalMeters',
      label: 'Total Meters',
      icon: <Ruler size={18} color={theme.warning} strokeWidth={2} />,
      keyboardType: 'decimal-pad',
      suffix: 'm',
      placeholder: 'e.g. 30',
    },
    {
      key: 'costPrice',
      label: 'Cost Price',
      icon: <DollarSign size={18} color="#64748B" strokeWidth={2} />,
      keyboardType: 'numeric',
      suffix: 'Rs/m',
      placeholder: 'per meter',
    },
    {
      key: 'floorPrice',
      label: 'Floor Price (minimum)',
      icon: <DollarSign size={18} color={theme.loss} strokeWidth={2} />,
      keyboardType: 'numeric',
      suffix: 'Rs/m',
      placeholder: 'defaults to cost',
    },
    {
      key: 'maxPrice',
      label: 'Listed Price',
      icon: <DollarSign size={18} color={theme.profit} strokeWidth={2} />,
      keyboardType: 'numeric',
      suffix: 'Rs/m',
      placeholder: 'selling ceiling',
    },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)/thaans');
            }}
            style={styles.closeBtn}
          >
            <X size={22} color="#64748B" strokeWidth={2} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Add Thaan</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.formCard}>
            {fields.map((f) => (
              <View key={f.key} style={styles.fieldWrap}>
                <View style={styles.fieldLabelRow}>
                  {f.icon}
                  <Text style={styles.fieldLabel}>{f.label}</Text>
                </View>
                <View style={styles.inputWrap}>
                  <TextInput
                    style={styles.input}
                    value={form[f.key]}
                    onChangeText={(v) => update(f.key, v)}
                    keyboardType={f.keyboardType}
                    placeholder={f.placeholder}
                    placeholderTextColor="#CBD5E1"
                  />
                  {f.suffix ? (
                    <Text style={styles.suffix}>{f.suffix}</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <View style={styles.noteBox}>
            <Text style={styles.noteTitle}>Good to know</Text>
            <Text style={styles.noteText}>
              A unique ID will be generated and shown as a QR code on the next
              screen. Print it and stick it on the roll. Floor price is the
              minimum you can sell at without entering your PIN.
            </Text>
          </View>
        </ScrollView>

        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={saving}
            activeOpacity={0.7}
          >
            <Check size={20} color="#FFFFFF" strokeWidth={2.5} />
            <Text style={styles.saveBtnText}>
              {saving ? 'Saving...' : 'Save & Show QR'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <OwnerPinModal
        visible={showOwnerPin}
        title="Add Thaan"
        subtitle="Owner PIN required to add a thaan"
        onVerified={() => {
          setShowOwnerPin(false);
          doSave();
        }}
        onCancel={() => setShowOwnerPin(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  scroll: { padding: 20, paddingBottom: 100 },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 16,
  },
  fieldWrap: { gap: 8 },
  fieldLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
    fontFamily: 'Inter-SemiBold',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 16,
    color: '#0F172A',
    fontFamily: 'Inter-Regular',
  },
  suffix: {
    fontSize: 13,
    color: '#94A3B8',
    fontFamily: 'Inter-Medium',
  },
  errorBox: {
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    padding: 14,
    marginTop: 14,
  },
  errorText: {
    color: theme.loss,
    fontSize: 14,
    fontFamily: 'Inter-Medium',
  },
  noteBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    padding: 16,
    marginTop: 16,
  },
  noteTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
    fontFamily: 'Inter-Bold',
    marginBottom: 6,
  },
  noteText: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 20,
    fontFamily: 'Inter-Regular',
  },
  bottomBar: {
    padding: 20,
    paddingBottom: 30,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.primary,
    paddingVertical: 16,
    borderRadius: 14,
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
});
