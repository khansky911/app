import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { useRouter } from 'expo-router';
import { ChevronLeft, Store, Ruler, Shield, CloudUpload, CloudOff, AlertTriangle, CheckCircle2, Clock, Users, RotateCcw } from 'lucide-react-native';
import { getShopSetting, setShopSetting, getOutboxCounts, listDeletedCustomers, restoreCustomer } from '@/lib/database';
import { useApp } from '@/context/AppContext';
import { BusyButton } from '@/components/BusyButton';
import { formatDateTime } from '@/lib/format';
import type { CustomerWithBalance } from '@/lib/types';

export default function SettingsScreen() {
  const router = useRouter();
  const { user } = useApp();
  const isOwner = user?.role === 'owner';

  const [shopName, setShopName] = useState('');
  const [shopPhone, setShopPhone] = useState('');
  const [unit, setUnit] = useState<'meters' | 'gaz'>('meters');
  const [defaultCreditLimit, setDefaultCreditLimit] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outbox, setOutbox] = useState<{ pending: number; synced: number; failed: number } | null>(null);
  const [deletedCustomers, setDeletedCustomers] = useState<CustomerWithBalance[]>([]);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const loadDeleted = useCallback(async () => {
    if (!isOwner) return;
    try {
      setDeletedCustomers(await listDeletedCustomers());
    } catch {
      setDeletedCustomers([]);
    }
  }, [isOwner]);

  const load = useCallback(async () => {
    const [name, phone, u, limit] = await Promise.all([
      getShopSetting('shop_name'),
      getShopSetting('shop_phone'),
      getShopSetting('unit'),
      getShopSetting('default_credit_limit'),
    ]);
    if (name) setShopName(name);
    if (phone) setShopPhone(phone);
    if (u === 'gaz' || u === 'meters') setUnit(u);
    if (limit) setDefaultCreditLimit(limit);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadDeleted();
  }, [loadDeleted]);

  useEffect(() => {
    if (!isOwner) return;
    let mounted = true;
    const refresh = async () => {
      try {
        const counts = await getOutboxCounts();
        if (mounted) setOutbox(counts);
      } catch {
        if (mounted) setOutbox(null);
      }
    };
    refresh();
    const interval = setInterval(refresh, 5000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [isOwner]);

  const handleRestore = async (id: string) => {
    if (restoringId) return;
    setRestoringId(id);
    try {
      await restoreCustomer(id);
      await loadDeleted();
    } finally {
      setRestoringId(null);
    }
  };

  const handleSave = async () => {
    setError(null);
    if (defaultCreditLimit && (isNaN(Number(defaultCreditLimit)) || Number(defaultCreditLimit) < 0)) {
      setError('Credit limit must be zero or a positive number.');
      return;
    }
    setSaving(true);
    try {
      if (isOwner) {
        await setShopSetting('shop_name', shopName.trim());
        await setShopSetting('shop_phone', shopPhone.trim());
        await setShopSetting('unit', unit);
        await setShopSetting('default_credit_limit', defaultCreditLimit.trim() || '0');
      } else {
        await setShopSetting('unit', unit);
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setError('Could not save settings. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/index');
          }}
          style={styles.backBtn}
        >
          <ChevronLeft size={22} color="#64748B" strokeWidth={2} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {isOwner ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Store size={16} color={theme.accent} strokeWidth={2} />
              <Text style={styles.sectionTitle}>Shop branding</Text>
            </View>
            <Text style={styles.label}>Shop name</Text>
            <TextInput
              style={styles.input}
              value={shopName}
              onChangeText={setShopName}
              placeholder="e.g. Al-Madina Cloth House"
              placeholderTextColor="#CBD5E1"
            />
            <Text style={styles.label}>WhatsApp / shop phone</Text>
            <TextInput
              style={styles.input}
              value={shopPhone}
              onChangeText={setShopPhone}
              keyboardType="phone-pad"
              placeholder="03XX-XXXXXXX"
              placeholderTextColor="#CBD5E1"
            />
          </View>
        ) : null}

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Ruler size={16} color={theme.accent} strokeWidth={2} />
            <Text style={styles.sectionTitle}>Selling unit</Text>
          </View>
          <View style={styles.unitRow}>
            {(['meters', 'gaz'] as const).map((u) => (
              <TouchableOpacity
                key={u}
                style={[styles.unitBtn, unit === u && styles.unitBtnActive]}
                onPress={() => setUnit(u)}
              >
                <Text style={[styles.unitBtnText, unit === u && styles.unitBtnTextActive]}>
                  {u === 'gaz' ? 'Gaz' : 'Meters'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.hint}>
            Default unit on the sell screen. Can be switched per sale.
          </Text>
        </View>

        {isOwner ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Shield size={16} color={theme.accent} strokeWidth={2} />
              <Text style={styles.sectionTitle}>Khata defaults</Text>
            </View>
            <Text style={styles.label}>Default credit limit (Rs)</Text>
            <TextInput
              style={styles.input}
              value={defaultCreditLimit}
              onChangeText={setDefaultCreditLimit}
              keyboardType="numeric"
              placeholder="e.g. 50000"
              placeholderTextColor="#CBD5E1"
            />
          </View>
        ) : null}

        {isOwner ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Users size={16} color={theme.accent} strokeWidth={2} />
              <Text style={styles.sectionTitle}>Deleted customers</Text>
            </View>
            {deletedCustomers.length === 0 ? (
              <Text style={styles.hint}>No deleted customers.</Text>
            ) : (
              deletedCustomers.map((c) => (
                <View key={c.id} style={styles.deletedRow}>
                  <View style={styles.deletedInfo}>
                    <Text style={styles.deletedName}>{c.name}</Text>
                    <Text style={styles.deletedMeta} numberOfLines={1}>
                      {c.phone ?? 'No phone'} · Removed {c.deletedAt ? formatDateTime(c.deletedAt) : '—'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.restoreBtn}
                    onPress={() => handleRestore(c.id)}
                    disabled={restoringId !== null}
                    activeOpacity={0.7}
                  >
                    <RotateCcw size={14} color={theme.profit} strokeWidth={2} />
                    <Text style={styles.restoreText}>
                      {restoringId === c.id ? '...' : 'Restore'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
            <Text style={styles.hint}>
              Deleted customers keep their full history. Restoring puts them back in Khata. Nothing is ever permanently deleted.
            </Text>
          </View>
        ) : null}

        {isOwner && outbox ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <CloudUpload size={16} color={theme.accent} strokeWidth={2} />
              <Text style={styles.sectionTitle}>Sync status</Text>
            </View>
            <View style={styles.syncRow}>
              <Clock size={14} color={theme.warning} strokeWidth={2} />
              <Text style={styles.syncText}>Waiting to upload: {outbox.pending}</Text>
            </View>
            <View style={styles.syncRow}>
              <CheckCircle2 size={14} color={theme.profit} strokeWidth={2} />
              <Text style={styles.syncText}>Uploaded: {outbox.synced}</Text>
            </View>
            <View style={styles.syncRow}>
              {outbox.failed > 0 ? (
                <AlertTriangle size={14} color={theme.loss} strokeWidth={2} />
              ) : (
                <CheckCircle2 size={14} color={theme.profit} strokeWidth={2} />
              )}
              <Text style={[styles.syncText, outbox.failed > 0 && styles.syncFailText]}>
                Failed: {outbox.failed}
                {outbox.failed > 0 ? ' — will retry automatically' : ''}
              </Text>
            </View>
            <Text style={styles.hint}>
              {outbox.pending > 0
                ? 'Changes are saved on this device and will upload when the internet is available.'
                : 'All changes are uploaded.'}
            </Text>
          </View>
        ) : isOwner ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <CloudOff size={16} color="#94A3B8" strokeWidth={2} />
              <Text style={styles.sectionTitle}>Sync status</Text>
            </View>
            <Text style={styles.hint}>Sync queue is not ready yet.</Text>
          </View>
        ) : null}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        {saved ? <Text style={styles.savedText}>Settings saved</Text> : null}

        <BusyButton style={styles.saveBtn} onPress={handleSave} disabled={saving}>
          <Text style={styles.saveText}>{saving ? 'Saving...' : 'Save Settings'}</Text>
        </BusyButton>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    fontSize: 18,
    fontFamily: 'Inter-SemiBold',
    color: '#0F172A',
    flex: 1,
    textAlign: 'center',
  },
  scroll: { padding: 20, paddingBottom: 60 },
  section: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: 'Inter-SemiBold',
    color: '#0F172A',
  },
  label: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Medium',
    marginTop: 10,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#0F172A',
    fontFamily: 'Inter-Regular',
    backgroundColor: theme.bg,
  },
  unitRow: { flexDirection: 'row', gap: 8 },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  syncText: {
    fontSize: 13,
    color: '#334155',
    fontFamily: 'Inter-Medium',
    flex: 1,
  },
  syncFailText: { color: theme.loss, fontFamily: 'Inter-SemiBold' },
  deletedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  deletedInfo: { flex: 1, minWidth: 0 },
  deletedName: {
    fontSize: 14,
    fontFamily: 'Inter-SemiBold',
    color: '#0F172A',
  },
  deletedMeta: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#D1FAE5',
    marginLeft: 8,
  },
  restoreText: {
    fontSize: 13,
    color: theme.profit,
    fontFamily: 'Inter-SemiBold',
  },
  unitBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  unitBtnActive: { backgroundColor: theme.primary },
  unitBtnText: {
    fontSize: 14,
    fontFamily: 'Inter-SemiBold',
    color: '#475569',
  },
  unitBtnTextActive: { color: '#FFFFFF' },
  hint: {
    fontSize: 12,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    marginTop: 8,
  },
  errorText: {
    color: theme.loss,
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
    marginBottom: 8,
  },
  savedText: {
    color: theme.profit,
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
    marginBottom: 8,
  },
  saveBtn: {
    backgroundColor: theme.primary,
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontFamily: 'Inter-SemiBold',
  },
});
