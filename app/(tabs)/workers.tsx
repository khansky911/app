import { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Users,
  UserPlus,
  UserX,
  X,
  Check,
  ShieldCheck,
  ChevronRight,
  KeyRound,
} from 'lucide-react-native';
import { useApp } from '@/context/AppContext';
import {
  listWorkers,
  insertWorker,
  deactivateWorker,
  restoreWorker,
  updateWorkerPin,
  getWorkerPinHints,
  setWorkerPinHint,
  removeWorkerPinHint,
} from '@/lib/database';
import { hashPin, isPinUnique } from '@/lib/crypto';
import { shortId } from '@/lib/format';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Archive, ArchiveRestore } from 'lucide-react-native';
import type { Worker } from '@/lib/types';
import * as Crypto from 'expo-crypto';

export default function WorkersScreen() {
  const router = useRouter();
  const { refreshWorkers, workers } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deactivating, setDeactivating] = useState<Worker | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [restoring, setRestoring] = useState<Worker | null>(null);
  const [pinFor, setPinFor] = useState<Worker | null>(null);
  const [newPin, setNewPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSaving, setPinSaving] = useState(false);
  const [pinHints, setPinHints] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    await refreshWorkers();
    setPinHints(await getWorkerPinHints());
  }, [refreshWorkers]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const handleAdd = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter a worker name.');
      return;
    }
    if (pin.length !== 4 || !/^\d{4}$/.test(pin)) {
      setError('PIN must be 4 digits.');
      return;
    }
    setSaving(true);
    const unique = await isPinUnique(pin);
    if (!unique) {
      setError('This PIN is already used. Choose another.');
      setSaving(false);
      return;
    }
    const { hash, salt } = await hashPin(pin);
    const id = shortId('W', Crypto.randomUUID());
    await insertWorker({
      id,
      isActive: true,
      name: trimmedName,
      pinHash: hash,
      pinSalt: salt,
      createdAt: Date.now(),
    });
    await setWorkerPinHint(id, pin);
    await refreshWorkers();
    setSaving(false);
    setShowAdd(false);
    setName('');
    setPin('');
    setError(null);
  };

  const openSetPin = (worker: Worker) => {
    setNewPin('');
    setPinError(null);
    setPinFor(worker);
  };

  const handleSavePin = async () => {
    if (!pinFor) return;
    if (newPin.length !== 4 || !/^\d{4}$/.test(newPin)) {
      setPinError('PIN must be 4 digits.');
      return;
    }
    setPinSaving(true);
    const unique = await isPinUnique(newPin, pinFor.id);
    if (!unique) {
      setPinError('This PIN is already used by the owner or another active worker.');
      setPinSaving(false);
      return;
    }
    const { hash, salt } = await hashPin(newPin);
    await updateWorkerPin(pinFor.id, hash, salt);
    await setWorkerPinHint(pinFor.id, newPin);
    setPinSaving(false);
    setPinFor(null);
    setNewPin('');
    setPinError(null);
    await load();
  };

  const confirmDeactivate = async () => {
    if (!deactivating) return;
    await deactivateWorker(deactivating.id);
    await removeWorkerPinHint(deactivating.id);
    setDeactivating(null);
    await refreshWorkers();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>{showArchived ? 'Removed Workers' : 'Workers'}</Text>
          <Text style={styles.subtitle}>
            {showArchived
              ? `${workers.filter((w) => !w.isActive).length} removed`
              : `${workers.filter((w) => w.isActive).length} workers`}
          </Text>
        </View>
        {!showArchived ? (
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => setShowAdd(true)}
          >
            <UserPlus size={18} color="#FFFFFF" strokeWidth={2} />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.filterRow}>
        <TouchableOpacity
          style={[styles.filterBtn, !showArchived && styles.filterBtnActive]}
          onPress={() => setShowArchived(false)}
        >
          <Users size={14} color={!showArchived ? '#FFFFFF' : '#64748B'} strokeWidth={2} />
          <Text style={[styles.filterBtnText, !showArchived && styles.filterBtnTextActive]}>
            Active
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.filterBtn, showArchived && styles.filterBtnActive]}
          onPress={() => setShowArchived(true)}
        >
          <Archive size={14} color={showArchived ? '#FFFFFF' : '#64748B'} strokeWidth={2} />
          <Text style={[styles.filterBtnText, showArchived && styles.filterBtnTextActive]}>
            Removed
          </Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={showArchived ? workers.filter((w) => !w.isActive) : workers.filter((w) => w.isActive)}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={styles.emptyIcon}>
              <Users size={40} color="#94A3B8" strokeWidth={1.5} />
            </View>
            <Text style={styles.emptyTitle}>No workers yet</Text>
            <Text style={styles.emptyText}>
              Add workers so they can open the app with their own PIN.
            </Text>
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.cardLeft}
              onPress={() =>
                router.push({
                  pathname: '/worker/[id]',
                  params: { id: item.id },
                })
              }
              activeOpacity={0.7}
            >
              <View style={styles.cardIcon}>
                <Users size={18} color="#2563EB" strokeWidth={2} />
              </View>
              <View style={styles.cardText}>
                <View style={styles.nameRow}>
                  <Text style={styles.cardName}>{item.name}</Text>
                  {item.isActive ? null : (
                    <View style={styles.inactiveBadge}>
                      <Text style={styles.inactiveBadgeText}>Inactive</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.cardId}>{item.id}</Text>
                {pinHints[item.id] ? (
                  <Text style={styles.cardPin}>PIN: {pinHints[item.id]}</Text>
                ) : (
                  <Text style={styles.cardPinMuted}>PIN set by worker sign-in</Text>
                )}
                <Text style={styles.cardHistoryHint}>Tap to view history</Text>
              </View>
              <ChevronRight size={18} color="#CBD5E1" strokeWidth={2} />
            </TouchableOpacity>
            {showArchived ? (
              <TouchableOpacity
                style={styles.restoreBtn}
                onPress={() => setRestoring(item)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <ArchiveRestore size={16} color="#059669" strokeWidth={2} />
              </TouchableOpacity>
            ) : item.isActive ? (
              <View style={styles.cardActions}>
                <TouchableOpacity
                  style={styles.pinBtn}
                  onPress={() => openSetPin(item)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
                >
                  <KeyRound size={18} color="#2563EB" strokeWidth={2} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setDeactivating(item)}
                  style={styles.deactivateBtn}
                  hitSlop={{ top: 8, bottom: 8, right: 8, left: 4 }}
                >
                  <UserX size={18} color="#DC2626" strokeWidth={2} />
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        )}
      />

      <ConfirmDialog
        visible={restoring !== null}
        title="Restore Worker?"
        message={
          restoring
            ? `${restoring.name} will be able to sign in with their old PIN again and appear in the active workers list.`
            : ''
        }
        confirmLabel="Restore"
        onConfirm={async () => {
          if (restoring) {
            await restoreWorker(restoring.id);
            setRestoring(null);
            await refreshWorkers();
          }
        }}
        onCancel={() => setRestoring(null)}
      />

      <Modal
        visible={pinFor !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPinFor(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.overlay}
        >
          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetScrollContent}
            keyboardShouldPersistTaps="handled"
          >
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Set PIN</Text>
              <TouchableOpacity onPress={() => setPinFor(null)} style={styles.closeBtn}>
                <X size={20} color="#64748B" strokeWidth={2} />
              </TouchableOpacity>
            </View>
            <Text style={styles.pinForName}>
              {pinFor ? pinFor.name : ''}
            </Text>
            {pinFor && pinHints[pinFor.id] ? (
              <View style={styles.currentPinRow}>
                <KeyRound size={14} color="#64748B" strokeWidth={2} />
                <Text style={styles.currentPinText}>
                  Current PIN: {pinHints[pinFor.id]}
                </Text>
              </View>
            ) : null}
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>New PIN (4 digits)</Text>
              <TextInput
                style={styles.input}
                value={newPin}
                onChangeText={(v) => setNewPin(v.replace(/[^0-9]/g, '').slice(0, 4))}
                keyboardType="number-pad"
                placeholder="e.g. 5678"
                placeholderTextColor="#CBD5E1"
                secureTextEntry
                autoFocus
              />
            </View>
            {pinError ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{pinError}</Text>
              </View>
            ) : null}
            <View style={styles.pinNote}>
              <ShieldCheck size={16} color="#64748B" strokeWidth={2} />
              <Text style={styles.pinNoteText}>
                The new PIN must be different from the owner PIN and other active workers' PINs.
                PINs of removed workers can be reused.
              </Text>
            </View>
            <View style={styles.sheetActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setPinFor(null)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, styles.saveBtnFlex, pinSaving && styles.saveBtnDisabled]}
                onPress={handleSavePin}
                disabled={pinSaving}
                activeOpacity={0.7}
              >
                <Check size={20} color="#FFFFFF" strokeWidth={2.5} />
                <Text style={styles.saveBtnText}>
                  {pinSaving ? 'Saving...' : 'Save PIN'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={showAdd} transparent animationType="fade" onRequestClose={() => setShowAdd(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.overlay}
        >
          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetScrollContent}
            keyboardShouldPersistTaps="handled"
          >
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Add Worker</Text>
              <TouchableOpacity onPress={() => setShowAdd(false)} style={styles.closeBtn}>
                <X size={20} color="#64748B" strokeWidth={2} />
              </TouchableOpacity>
            </View>

            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Worker Name</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="e.g. Ahmed"
                placeholderTextColor="#CBD5E1"
              />
            </View>
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>PIN (4 digits)</Text>
              <TextInput
                style={styles.input}
                value={pin}
                onChangeText={(v) => setPin(v.replace(/[^0-9]/g, '').slice(0, 4))}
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

            <View style={styles.pinNote}>
              <ShieldCheck size={16} color="#64748B" strokeWidth={2} />
              <Text style={styles.pinNoteText}>
                This PIN must be different from the owner PIN and all active workers' PINs.
              </Text>
            </View>

            <TouchableOpacity
              style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
              onPress={handleAdd}
              disabled={saving}
              activeOpacity={0.7}
            >
              <Check size={20} color="#FFFFFF" strokeWidth={2.5} />
              <Text style={styles.saveBtnText}>
                {saving ? 'Saving...' : 'Add Worker'}
              </Text>
            </TouchableOpacity>
          </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
      <OwnerPinModal
        visible={deactivating !== null}
        title="Deactivate Worker"
        subtitle={
          deactivating
            ? `${deactivating.name} will no longer be able to open the app. Their past sales keep their name.`
            : undefined
        }
        onVerified={confirmDeactivate}
        onCancel={() => setDeactivating(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: '#2563EB',
  },
  addBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter-Bold',
  },
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterBtnActive: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  filterBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
    fontFamily: 'Inter-SemiBold',
  },
  filterBtnTextActive: { color: '#FFFFFF' },
  restoreBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#D1FAE5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingHorizontal: 30,
  },
  emptyIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    fontFamily: 'Inter-Regular',
    lineHeight: 20,
  },
  card: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    paddingRight: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  cardText: { flex: 1, minWidth: 0 },
  cardHistoryHint: {
    fontSize: 11,
    color: '#2563EB',
    fontFamily: 'Inter-Medium',
    marginTop: 4,
  },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  cardName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    flexShrink: 1,
  },
  cardId: {
    fontSize: 12,
    color: '#94A3B8',
    fontFamily: 'Inter-Medium',
    marginTop: 2,
  },
  cardPin: {
    fontSize: 12,
    color: '#2563EB',
    fontFamily: 'Inter-SemiBold',
    marginTop: 2,
  },
  cardPinMuted: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
  inactiveBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  inactiveBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    fontFamily: 'Inter-Bold',
  },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  pinBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  deactivateBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinForName: {
    fontSize: 15,
    fontFamily: 'Inter-SemiBold',
    color: '#2563EB',
    marginBottom: 8,
  },
  currentPinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  currentPinText: {
    fontSize: 13,
    color: '#334155',
    fontFamily: 'Inter-SemiBold',
  },
  sheetActions: { flexDirection: 'row', gap: 10 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#475569',
    fontFamily: 'Inter-Bold',
  },
  saveBtnFlex: { flex: 1 },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.6)',
    justifyContent: 'center',
  },
  sheetScroll: {
    width: '100%',
    flexGrow: 0,
  },
  sheetScrollContent: { flexGrow: 1 },
  sheet: {
    backgroundColor: '#FFFFFF',
    margin: 24,
    borderRadius: 24,
    padding: 24,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: { gap: 8, marginBottom: 16 },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
    fontFamily: 'Inter-SemiBold',
  },
  input: {
    backgroundColor: '#F8FAFC',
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
    marginBottom: 16,
  },
  errorText: {
    color: '#DC2626',
    fontSize: 14,
    fontFamily: 'Inter-Medium',
  },
  pinNote: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  pinNoteText: {
    flex: 1,
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    lineHeight: 18,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2563EB',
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
