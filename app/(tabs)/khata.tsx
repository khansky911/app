import { useCallback, useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Users,
  Plus,
  Phone,
  ChevronRight,
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  Pencil,
  Trash2,
} from 'lucide-react-native';
import * as Crypto from 'expo-crypto';
import { useApp } from '@/context/AppContext';
import {
  listCustomers,
  listLedgerForCustomer,
  insertCustomer,
  updateCustomer,
  softDeleteCustomer,
  recordCustomerPayment,
  getCustomerBalance,
  getLedgerTotals,
} from '@/lib/database';
import { formatPKR, formatDateTime, formatAmountInput, parseAmountInput } from '@/lib/format';
import { BusyButton } from '@/components/BusyButton';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { theme } from '@/lib/theme';
import type { CustomerWithBalance, CustomerLedgerEntry } from '@/lib/types';

export default function CustomersScreen() {
  const router = useRouter();
  const { user } = useApp();
  const isOwner = user?.role === 'owner';

  const [customers, setCustomers] = useState<CustomerWithBalance[]>([]);
  const [totals, setTotals] = useState({ totalUdhaar: 0, totalAdvance: 0 });
  const [loading, setLoading] = useState(true);
  const [payMode, setPayMode] = useState<'full' | 'custom'>('full');
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [limit, setLimit] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [payFor, setPayFor] = useState<CustomerWithBalance | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  const [editFor, setEditFor] = useState<CustomerWithBalance | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editLimit, setEditLimit] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [deleteConfirmFor, setDeleteConfirmFor] = useState<CustomerWithBalance | null>(null);

  const openEdit = useCallback((customer: CustomerWithBalance) => {
    setEditName(customer.name);
    setEditPhone(customer.phone ?? '');
    setEditLimit(
      customer.creditLimit ? formatAmountInput(String(customer.creditLimit)) : ''
    );
    setEditError(null);
    setEditFor(customer);
  }, []);

  const handleEditSave = async () => {
    if (!editFor || editSaving) return;
    setEditError(null);
    if (!editName.trim()) {
      setEditError('Enter a customer name.');
      return;
    }
    const parsedLimit = editLimit ? Number(parseAmountInput(editLimit)) : 0;
    if (editLimit && (isNaN(parsedLimit) || parsedLimit < 0)) {
      setEditError('Credit limit must be a positive number.');
      return;
    }
    setEditSaving(true);
    try {
      await updateCustomer({
        id: editFor.id,
        name: editName.trim(),
        phone: editPhone.trim() || null,
        creditLimit: parsedLimit || 0,
      });
      setEditFor(null);
      await load();
    } finally {
      setEditSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteConfirmFor) return;
    try {
      await softDeleteCustomer(deleteConfirmFor.id);
      setDeleteConfirmFor(null);
      await load();
    } catch (e) {
      if (__DEV__) console.warn('[Khata] softDeleteCustomer failed:', e);
      setDeleteConfirmFor(null);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cs, totals] = await Promise.all([listCustomers(), getLedgerTotals()]);
      setCustomers(cs);
      setTotals(totals);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async () => {
    setFormError(null);
    if (!name.trim()) {
      setFormError('Enter a customer name.');
      return;
    }
    if (limit && (isNaN(Number(parseAmountInput(limit))) || Number(parseAmountInput(limit)) < 0)) {
      setFormError('Credit limit must be a positive number.');
      return;
    }
    setSaving(true);
    try {
      await insertCustomer({
        id: Crypto.randomUUID(),
        name: name.trim(),
        phone: phone.trim() || null,
        creditLimit: Number(parseAmountInput(limit)) || 0,
        createdAt: Date.now(),
      });
      setName('');
      setPhone('');
      setLimit('');
      setAddOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const openTakePayment = useCallback((customer: CustomerWithBalance) => {
    setPayError(null);
    setPayMode('full');
    setPayAmount('');
    setPayFor(customer);
  }, []);

  const handleRecordPayment = async () => {
    if (!payFor || paying) return;
    setPayError(null);
    const balance = payFor.balance;
    let amount: number;
    if (payMode === 'full') {
      amount = Math.abs(balance);
    } else {
      amount = Number(parseAmountInput(payAmount));
    }
    if (!amount || isNaN(amount) || amount <= 0) {
      setPayError('Enter a payment amount greater than zero.');
      return;
    }
    setPaying(true);
    try {
      if (balance < 0) {
        // Settling an advance: refund/payout reduces what we owe (raises balance toward 0)
        await recordCustomerPayment({
          customerId: payFor.id,
          amount: Math.min(amount, Math.abs(balance)),
          note: null,
          workerName: user?.name ?? 'Unknown',
          kind: 'adjustment',
        });
      } else {
        await recordCustomerPayment({
          customerId: payFor.id,
          amount,
          note: null,
          workerName: user?.name ?? 'Unknown',
        });
      }
      setPayFor(null);
      setPayAmount('');
      setPayMode('full');
      await load();
    } catch (e) {
      if (__DEV__) {
        console.warn('[Khata] recordCustomerPayment failed:', e);
      }
      setPayError('Could not record the payment. Try again.');
    } finally {
      setPaying(false);
    }
  };

  const renderCustomer = useCallback(({ item }: { item: CustomerWithBalance }) => {
    const overLimit = item.creditLimit > 0 && item.balance > item.creditLimit;
    return (
      <View style={styles.customerCard}>
        <TouchableOpacity
          style={styles.customerMain}
          onPress={() =>
            router.push({
              pathname: '/customer/[id]',
              params: { id: item.id },
            })
          }
          activeOpacity={0.7}
        >
          <View style={styles.customerIcon}>
            <Users size={20} color={theme.primary} strokeWidth={2} />
          </View>
          <View style={styles.customerInfo}>
            <Text style={styles.customerName}>{item.name}</Text>
            {item.phone ? (
              <View style={styles.phoneRow}>
                <Phone size={12} color="#94A3B8" strokeWidth={2} />
                <Text style={styles.customerPhone}>{item.phone}</Text>
              </View>
            ) : null}
            {overLimit ? (
              <Text style={styles.overLimit}>Over credit limit</Text>
            ) : null}
          </View>
          <View style={styles.balanceCol}>
            <Text
              style={[
                styles.balanceValue,
                item.balance > 0 ? styles.balanceDue : styles.balanceClear,
              ]}
            >
              {item.balance > 0
                ? `Udhaar ${formatPKR(item.balance)}`
                : item.balance < 0
                  ? `Advance ${formatPKR(Math.abs(item.balance))}`
                  : 'Settled'}
            </Text>
            <ChevronRight size={18} color="#CBD5E1" strokeWidth={2} />
          </View>
        </TouchableOpacity>
        {isOwner ? (
          <View style={styles.ownerRow}>
            <TouchableOpacity
              style={styles.ownerActionBtn}
              onPress={() => openEdit(item)}
              activeOpacity={0.7}
            >
              <Pencil size={14} color={theme.primary} strokeWidth={2} />
              <Text style={styles.ownerActionText}>Edit</Text>
            </TouchableOpacity>
            {item.balance === 0 ? (
              <TouchableOpacity
                style={styles.ownerActionBtn}
                onPress={() => setDeleteConfirmFor(item)}
                activeOpacity={0.7}
              >
                <Trash2 size={14} color={theme.loss} strokeWidth={2} />
                <Text style={[styles.ownerActionText, { color: theme.loss }]}>
                  Remove
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
        {item.balance !== 0 ? (
          <TouchableOpacity
            style={styles.takePaymentBtn}
            onPress={() => openTakePayment(item)}
            activeOpacity={0.7}
          >
            <Wallet size={14} color={theme.profit} strokeWidth={2} />
            <Text style={styles.takePaymentText}>Take Payment</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }, [router, openTakePayment, isOwner, openEdit]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Khata</Text>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => setAddOpen(true)}
          activeOpacity={0.7}
        >
          <Plus size={18} color="#FFFFFF" strokeWidth={2.5} />
        </TouchableOpacity>
      </View>

      <View style={styles.summaryWrap}>
        <View style={[styles.summaryCard, styles.summaryUdhaar]}>
          <Text style={styles.summaryCardLabel}>Customers owe us (Udhaar)</Text>
          <Text style={[styles.summaryCardValue, styles.summaryUdhaarValue]}>
            {formatPKR(totals.totalUdhaar)}
          </Text>
        </View>
        <View style={[styles.summaryCard, styles.summaryAdvance]}>
          <Text style={styles.summaryCardLabel}>We owe customers (Advance)</Text>
          <Text style={[styles.summaryCardValue, styles.summaryAdvanceValue]}>
            {formatPKR(totals.totalAdvance)}
          </Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyText}>Loading customers...</Text>
        </View>
      ) : customers.length === 0 ? (
        <View style={styles.emptyWrap}>
          <View style={styles.emptyIcon}>
            <Users size={40} color="#94A3B8" strokeWidth={1.5} />
          </View>
          <Text style={styles.emptyTitle}>No customers yet</Text>
          <Text style={styles.emptyText}>
            Add a customer to track Udhaar (credit) balances.
          </Text>
        </View>
      ) : (
        <FlatList
          data={customers}
          keyExtractor={(c) => c.id}
          renderItem={renderCustomer}
          contentContainerStyle={styles.list}
        />
      )}

      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => setAddOpen(false)}>
        <View style={styles.overlay}>
          <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetScrollContent} keyboardShouldPersistTaps="handled">
            <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Add Customer</Text>
            {formError ? <Text style={styles.formError}>{formError}</Text> : null}
            <Text style={styles.label}>Name</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Customer name"
              placeholderTextColor="#CBD5E1"
            />
            <Text style={styles.label}>Phone (WhatsApp)</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="03XX-XXXXXXX"
              placeholderTextColor="#CBD5E1"
            />
            <Text style={styles.label}>Credit limit (Rs, optional)</Text>
            <TextInput
              style={styles.input}
              value={limit}
              onChangeText={(v) => setLimit(formatAmountInput(v))}
              keyboardType="numeric"
              placeholder="e.g. 50,000"
              placeholderTextColor="#CBD5E1"
            />
            <View style={styles.sheetActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setAddOpen(false)}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <BusyButton
                style={styles.confirmBtn}
                onPress={handleAdd}
                disabled={saving}
              >
                <Text style={styles.confirmText}>
                  {saving ? 'Saving...' : 'Save Customer'}
                </Text>
              </BusyButton>
            </View>
          </View>
          </ScrollView>
        </View>
      </Modal>

      <Modal
        visible={payFor !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPayFor(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.overlay}
        >
          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetScrollContent}
            keyboardShouldPersistTaps="handled"
          >
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>
              {payFor && payFor.balance < 0 ? 'Refund Advance' : 'Take Payment'}
            </Text>
            <Text style={styles.sheetSub}>
              {payFor && payFor.balance > 0
                ? `${payFor.name} owes ${formatPKR(payFor.balance)} (Udhaar)`
                : payFor && payFor.balance < 0
                  ? `Shop owes ${payFor.name} ${formatPKR(Math.abs(payFor.balance))} (Advance) — settling returns their money`
                  : `${payFor?.name ?? 'Customer'} has no balance`}
            </Text>
            {payError ? <Text style={styles.formError}>{payError}</Text> : null}
            <View style={styles.modeRow}>
              <TouchableOpacity
                style={[styles.modeBtn, payMode === 'full' && styles.modeBtnActive]}
                onPress={() => setPayMode('full')}
              >
                <Text
                  style={[
                    styles.modeBtnText,
                    payMode === 'full' && styles.modeBtnTextActive,
                  ]}
                >
                  Pay Full
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeBtn, payMode === 'custom' && styles.modeBtnActive]}
                onPress={() => setPayMode('custom')}
              >
                <Text
                  style={[
                    styles.modeBtnText,
                    payMode === 'custom' && styles.modeBtnTextActive,
                  ]}
                >
                  Custom Amount
                </Text>
              </TouchableOpacity>
            </View>
            {payMode === 'full' ? (
              <Text style={styles.fullAmountHint}>
                Will record{' '}
                {formatPKR(
                  payFor
                    ? payFor.balance > 0
                      ? payFor.balance
                      : Math.abs(payFor.balance)
                    : 0
                )}
              </Text>
            ) : (
              <View>
                <Text style={styles.label}>Amount settled</Text>
                <TextInput
                  style={styles.input}
                  value={payAmount}
                  onChangeText={(v) => setPayAmount(formatAmountInput(v))}
                  keyboardType="numeric"
                  placeholder="e.g. 5,000"
                  placeholderTextColor="#CBD5E1"
                  autoFocus
                />
              </View>
            )}
            <View style={styles.sheetActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setPayFor(null)}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <BusyButton
                style={styles.confirmBtn}
                onPress={handleRecordPayment}
                disabled={paying}
              >
                <Text style={styles.confirmText}>
                  {paying
                    ? 'Saving...'
                    : payFor && payFor.balance < 0
                      ? 'Settle Advance'
                      : 'Record Payment'}
                </Text>
              </BusyButton>
            </View>
          </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={editFor !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setEditFor(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.overlay}
        >
          <ScrollView
            style={styles.sheetScroll}
            contentContainerStyle={styles.sheetScrollContent}
            keyboardShouldPersistTaps="handled"
          >
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Edit Customer</Text>
            {editError ? <Text style={styles.formError}>{editError}</Text> : null}
            <Text style={styles.label}>Name</Text>
            <TextInput
              style={styles.input}
              value={editName}
              onChangeText={setEditName}
              placeholder="Customer name"
              placeholderTextColor="#CBD5E1"
            />
            <Text style={styles.label}>Phone (WhatsApp)</Text>
            <TextInput
              style={styles.input}
              value={editPhone}
              onChangeText={setEditPhone}
              keyboardType="phone-pad"
              placeholder="03XX-XXXXXXX"
              placeholderTextColor="#CBD5E1"
            />
            <Text style={styles.label}>Credit limit (Rs, optional)</Text>
            <TextInput
              style={styles.input}
              value={editLimit}
              onChangeText={(v) => setEditLimit(formatAmountInput(v))}
              keyboardType="numeric"
              placeholder="e.g. 50,000"
              placeholderTextColor="#CBD5E1"
            />
            <View style={styles.sheetActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setEditFor(null)}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <BusyButton
                style={styles.confirmBtn}
                onPress={handleEditSave}
                disabled={editSaving}
              >
                <Text style={styles.confirmText}>
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </Text>
              </BusyButton>
            </View>
          </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <ConfirmDialog
        visible={deleteConfirmFor !== null}
        title={`Remove ${deleteConfirmFor?.name ?? 'customer'}?`}
        message="They will be hidden from Khata. Their history is kept and you can restore them from Settings. Only possible when their balance is zero."
        confirmLabel="Remove"
        danger
        onCancel={() => setDeleteConfirmFor(null)}
        onConfirm={handleDelete}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  summaryWrap: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 14,
    backgroundColor: '#F8FAFC',
  },
  summaryCard: {
    flex: 1,
    borderRadius: 14,
    padding: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  summaryUdhaar: { backgroundColor: '#FEF2F2' },
  summaryAdvance: { backgroundColor: '#ECFDF5' },
  summaryCardLabel: {
    fontSize: 12,
    color: '#475569',
    fontFamily: 'Inter-Medium',
  },
  summaryUdhaarValue: { color: theme.loss },
  summaryAdvanceValue: { color: theme.profit },
  summaryCardValue: {
    fontSize: 18,
    fontFamily: 'Inter-Bold',
    marginTop: 4,
  },
  modeRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  modeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  modeBtnActive: { backgroundColor: theme.primary },
  modeBtnText: {
    fontSize: 14,
    fontFamily: 'Inter-SemiBold',
    color: '#475569',
  },
  modeBtnTextActive: { color: '#FFFFFF' },
  fullAmountHint: {
    fontSize: 13,
    color: theme.profit,
    fontFamily: 'Inter-SemiBold',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitle: {
    fontSize: 22,
    fontFamily: 'Inter-Bold',
    color: '#0F172A',
  },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { padding: 20, paddingBottom: 40, gap: 12 },
  customerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  customerMain: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    gap: 12,
  },
  customerIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: theme.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customerInfo: { flex: 1 },
  customerName: {
    fontSize: 16,
    fontFamily: 'Inter-SemiBold',
    color: '#0F172A',
  },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  customerPhone: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
  },
  overLimit: {
    fontSize: 12,
    color: theme.loss,
    fontFamily: 'Inter-SemiBold',
    marginTop: 2,
  },
  balanceCol: { alignItems: 'flex-end', gap: 4 },
  balanceValue: {
    fontSize: 15,
    fontFamily: 'Inter-SemiBold',
  },
  balanceDue: { color: theme.loss },
  balanceClear: { color: theme.profit },
  takePaymentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingVertical: 10,
    justifyContent: 'center',
  },
  ownerRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  ownerActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  ownerActionText: {
    color: theme.primary,
    fontFamily: 'Inter-SemiBold',
    fontSize: 13,
  },
  takePaymentText: {
    color: theme.profit,
    fontFamily: 'Inter-SemiBold',
    fontSize: 13,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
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
    fontFamily: 'Inter-SemiBold',
    color: '#0F172A',
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    fontFamily: 'Inter-Regular',
    lineHeight: 20,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  sheetScroll: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '80%',
  },
  sheetScrollContent: { flexGrow: 1 },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    width: '100%',
  },
  sheetTitle: {
    fontSize: 18,
    fontFamily: 'Inter-Bold',
    color: '#0F172A',
    marginBottom: 4,
  },
  sheetSub: {
    fontSize: 14,
    color: '#475569',
    fontFamily: 'Inter-Regular',
    marginBottom: 8,
  },
  formError: {
    color: theme.loss,
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
    marginTop: 6,
  },
  label: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Medium',
    marginTop: 12,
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
    backgroundColor: '#F8FAFC',
  },
  sheetActions: { flexDirection: 'row', gap: 12, marginTop: 20 },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  cancelText: { color: '#475569', fontFamily: 'Inter-SemiBold', fontSize: 15 },
  confirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: theme.primary,
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.6 },
  confirmText: { color: '#FFFFFF', fontFamily: 'Inter-SemiBold', fontSize: 15 },
});
