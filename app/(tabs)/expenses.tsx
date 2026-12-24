import { useCallback, useEffect, useState } from 'react';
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
import { Plus, Truck, Tag, CircleDollarSign, Wallet } from 'lucide-react-native';
import * as Crypto from 'expo-crypto';
import { useApp } from '@/context/AppContext';
import { insertExpense, listExpenses, recordExpensePayment } from '@/lib/database';
import { formatPKR, formatDateTime, formatAmountInput, parseAmountInput } from '@/lib/format';
import { BusyButton } from '@/components/BusyButton';
import type { Expense, ExpenseCategory, ExpensePaymentStatus } from '@/lib/types';

type PayMode = 'paid' | 'partial' | 'credit';

export default function ExpensesScreen() {
  const { user } = useApp();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>('purchase');
  const [payMode, setPayMode] = useState<PayMode>('paid');
  const [partyName, setPartyName] = useState('');
  const [brokerName, setBrokerName] = useState('');
  const [commission, setCommission] = useState('');
  const [amount, setAmount] = useState('');
  const [paidNow, setPaidNow] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [payFor, setPayFor] = useState<Expense | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setExpenses(await listExpenses());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const totalSpend = expenses.reduce((s, e) => s + e.amount, 0);
  const totalPaid = expenses.reduce((s, e) => s + e.amountPaid, 0);
  const totalPayables = expenses.reduce((s, e) => s + Math.max(0, e.amount - e.amountPaid), 0);
  const totalCommission = expenses.reduce((s, e) => s + e.commissionAmount, 0);

  const openPayModal = (expense: Expense) => {
    setPayError(null);
    setPayAmount(formatAmountInput(String(Math.round(expense.amount - expense.amountPaid))));
    setPayFor(expense);
  };

  const handleRecordPay = async () => {
    if (!payFor) return;
    setPayError(null);
    const amount = Number(parseAmountInput(payAmount));
    const remaining = payFor.amount - payFor.amountPaid;
    if (!amount || isNaN(amount) || amount <= 0) {
      setPayError('Enter an amount greater than zero.');
      return;
    }
    if (amount > remaining) {
      setPayError(`Amount cannot be more than the remaining ${formatPKR(remaining)}.`);
      return;
    }
    setPaying(true);
    try {
      await recordExpensePayment(payFor.id, amount);
      setPayFor(null);
      setPayAmount('');
      await load();
    } catch {
      setPayError('Could not record the payment. Try again.');
    } finally {
      setPaying(false);
    }
  };

  const handleAdd = async () => {
    setError(null);
    const amountNum = Number(parseAmountInput(amount));
    if (!partyName.trim()) {
      setError(category === 'purchase' ? 'Enter the supplier name.' : 'Enter a title for the expense.');
      return;
    }
    if (!amount.trim() || isNaN(amountNum) || amountNum <= 0) {
      setError('Enter an amount greater than zero.');
      return;
    }
    if (commission && (isNaN(Number(parseAmountInput(commission))) || Number(parseAmountInput(commission)) < 0)) {
      setError('Commission must be zero or a positive number.');
      return;
    }
    let paymentStatus: ExpensePaymentStatus = 'paid';
    let amountPaid = amountNum;
    if (category === 'purchase') {
      if (payMode === 'credit') {
        paymentStatus = 'credit';
        amountPaid = 0;
      } else if (payMode === 'partial') {
        const paidNum = Number(parseAmountInput(paidNow));
        if (!paidNow.trim() || isNaN(paidNum) || paidNum <= 0) {
          setError('Enter the amount paid now.');
          return;
        }
        if (paidNum >= amountNum) {
          setError('Partial payment must be less than the total. Use Paid in Full instead.');
          return;
        }
        paymentStatus = 'partial';
        amountPaid = paidNum;
      }
    }
    setSaving(true);
    try {
      await insertExpense({
        id: Crypto.randomUUID(),
        category,
        partyName: partyName.trim(),
        brokerName: brokerName.trim() || null,
        commissionAmount: Number(parseAmountInput(commission)) || 0,
        amount: amountNum,
        note: note.trim() || null,
        createdBy: user?.name ?? null,
        createdAt: Date.now(),
        paymentStatus,
        amountPaid,
      });
      setPartyName('');
      setBrokerName('');
      setCommission('');
      setAmount('');
      setPaidNow('');
      setNote('');
      setPayMode('paid');
      setAddOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  };

  const renderCard = useCallback(({ item }: { item: Expense }) => {
    const remaining = Math.max(0, item.amount - item.amountPaid);
    return (
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={[styles.catBadge, item.category === 'purchase' ? styles.catPurchase : styles.catExpense]}>
            <Text style={styles.catText}>
              {item.category === 'purchase' ? 'Supplier' : 'Expense'}
            </Text>
          </View>
          <Text style={styles.amount}>{formatPKR(item.amount)}</Text>
        </View>
        <Text style={styles.party}>{item.partyName}</Text>
        {item.brokerName ? (
          <Text style={styles.broker}>
            Aarati: {item.brokerName}
            {item.commissionAmount > 0 ? ` · commission ${formatPKR(item.commissionAmount)}` : ''}
          </Text>
        ) : null}
        {item.category === 'purchase' && item.paymentStatus !== 'paid' ? (
          <View style={styles.payStatusRow}>
            <Text
              style={[
                styles.payStatusText,
                item.paymentStatus === 'credit' ? styles.payStatusCredit : styles.payStatusPartial,
              ]}
            >
              {item.paymentStatus === 'credit'
                ? 'Full credit (Udhaar) — unpaid'
                : `Paid ${formatPKR(item.amountPaid)} · ${formatPKR(remaining)} remaining`}
            </Text>
          </View>
        ) : null}
        {item.note ? <Text style={styles.note}>{item.note}</Text> : null}
        <Text style={styles.date}>
          {formatDateTime(item.createdAt)}
          {item.createdBy ? ` · by ${item.createdBy}` : ''}
        </Text>
        {remaining > 0 ? (
          <TouchableOpacity
            style={styles.payNowBtn}
            onPress={() => openPayModal(item)}
            activeOpacity={0.7}
          >
            <Wallet size={14} color="#059669" strokeWidth={2} />
            <Text style={styles.payNowText}>
              {item.amountPaid > 0 ? 'Pay Remaining' : 'Pay Full'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }, []);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Expenses</Text>
        <TouchableOpacity style={styles.addBtn} onPress={() => setAddOpen(true)}>
          <Plus size={18} color="#FFFFFF" strokeWidth={2.5} />
        </TouchableOpacity>
      </View>

      <FlatList
        data={expenses}
        keyExtractor={(e) => e.id}
        renderItem={renderCard}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.summaryGrid}>
            <View style={styles.summaryCard}>
              <CircleDollarSign size={16} color="#DC2626" strokeWidth={2} />
              <Text style={styles.summaryValue}>{formatPKR(totalSpend)}</Text>
              <Text style={styles.summaryLabel}>Total spend</Text>
            </View>
            <View style={styles.summaryCard}>
              <Wallet size={16} color="#059669" strokeWidth={2} />
              <Text style={styles.summaryValue}>{formatPKR(totalPaid)}</Text>
              <Text style={styles.summaryLabel}>Total paid</Text>
            </View>
            <View style={styles.summaryCard}>
              <Truck size={16} color="#D97706" strokeWidth={2} />
              <Text style={[styles.summaryValue, totalPayables > 0 && styles.summaryWarn]}>
                {formatPKR(totalPayables)}
              </Text>
              <Text style={styles.summaryLabel}>Unpaid payables</Text>
            </View>
            <View style={styles.summaryCard}>
              <Tag size={16} color="#7C3AED" strokeWidth={2} />
              <Text style={styles.summaryValue}>{formatPKR(totalCommission)}</Text>
              <Text style={styles.summaryLabel}>Aarati commission</Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          !loading ? (
            <View style={styles.emptyWrap}>
              <View style={styles.emptyIcon}>
                <Truck size={36} color="#94A3B8" strokeWidth={1.5} />
              </View>
              <Text style={styles.emptyTitle}>No entries yet</Text>
              <Text style={styles.emptyText}>
                Record supplier purchases and shop expenses here.
              </Text>
            </View>
          ) : null
        }
      />

      <Modal visible={addOpen} transparent animationType="fade" onRequestClose={() => setAddOpen(false)}>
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
            <Text style={styles.sheetTitle}>Add Entry</Text>
            {error ? <Text style={styles.formError}>{error}</Text> : null}
            <View style={styles.catRow}>
              {(
                [
                  { key: 'purchase', label: 'Supplier Purchase' },
                  { key: 'expense', label: 'Shop Expense' },
                ] as { key: ExpenseCategory; label: string }[]
              ).map((c) => (
                <TouchableOpacity
                  key={c.key}
                  style={[styles.catBtn, category === c.key && styles.catBtnActive]}
                  onPress={() => setCategory(c.key)}
                >
                  <Text style={[styles.catBtnText, category === c.key && styles.catBtnTextActive]}>
                    {c.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.label}>{category === 'purchase' ? 'Supplier name' : 'Title'}</Text>
            <TextInput
              style={styles.input}
              value={partyName}
              onChangeText={setPartyName}
              placeholder={category === 'purchase' ? 'e.g. Al-Karam Textiles' : 'e.g. Transport, tea, rent'}
              placeholderTextColor="#CBD5E1"
            />
            <Text style={styles.label}>Amount (Rs)</Text>
            <TextInput
              style={styles.input}
              value={amount}
              onChangeText={(v) => setAmount(formatAmountInput(v))}
              keyboardType="numeric"
              placeholder="e.g. 25,000"
              placeholderTextColor="#CBD5E1"
            />
            {category === 'purchase' ? (
              <>
                <Text style={styles.label}>Payment</Text>
                <View style={styles.catRow}>
                  {(
                    [
                      { key: 'paid', label: 'Paid in Full' },
                      { key: 'partial', label: 'Partial' },
                      { key: 'credit', label: 'Full Credit' },
                    ] as { key: PayMode; label: string }[]
                  ).map((p) => (
                    <TouchableOpacity
                      key={p.key}
                      style={[styles.catBtn, payMode === p.key && styles.catBtnActive]}
                      onPress={() => setPayMode(p.key)}
                    >
                      <Text style={[styles.catBtnText, payMode === p.key && styles.catBtnTextActive]}>
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {payMode === 'partial' ? (
                  <View>
                    <Text style={styles.label}>Amount paid now (Rs)</Text>
                    <TextInput
                      style={styles.input}
                      value={paidNow}
                      onChangeText={(v) => setPaidNow(formatAmountInput(v))}
                      keyboardType="numeric"
                      placeholder="e.g. 10,000"
                      placeholderTextColor="#CBD5E1"
                    />
                  </View>
                ) : null}
                <Text style={styles.label}>Aarati (broker) name — optional</Text>
                <TextInput
                  style={styles.input}
                  value={brokerName}
                  onChangeText={setBrokerName}
                  placeholder="Broker who arranged the deal"
                  placeholderTextColor="#CBD5E1"
                />
                <Text style={styles.label}>Broker commission (Rs) — optional</Text>
                <TextInput
                  style={styles.input}
                  value={commission}
                  onChangeText={(v) => setCommission(formatAmountInput(v))}
                  keyboardType="numeric"
                  placeholder="e.g. 500"
                  placeholderTextColor="#CBD5E1"
                />
              </>
            ) : null}
            <Text style={styles.label}>Note — optional</Text>
            <TextInput
              style={styles.input}
              value={note}
              onChangeText={setNote}
              placeholder="Details"
              placeholderTextColor="#CBD5E1"
            />
            <View style={styles.sheetActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setAddOpen(false)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <BusyButton style={styles.confirmBtn} onPress={handleAdd} disabled={saving}>
                <Text style={styles.confirmText}>{saving ? 'Saving...' : 'Save Entry'}</Text>
              </BusyButton>
            </View>
          </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={payFor !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPayFor(null)}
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
            <Text style={styles.sheetTitle}>Pay Supplier</Text>
            <Text style={styles.sheetSub}>
              {payFor
                ? `${payFor.partyName} · total ${formatPKR(payFor.amount)} · paid ${formatPKR(payFor.amountPaid)}`
                : ''}
            </Text>
            {payError ? <Text style={styles.formError}>{payError}</Text> : null}
            <Text style={styles.label}>Amount paying now</Text>
            <TextInput
              style={styles.input}
              value={payAmount}
              onChangeText={(v) => setPayAmount(formatAmountInput(v))}
              keyboardType="numeric"
              placeholder="e.g. 15,000"
              placeholderTextColor="#CBD5E1"
              autoFocus
            />
            <View style={styles.sheetActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setPayFor(null)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <BusyButton style={styles.confirmBtn} onPress={handleRecordPay} disabled={paying}>
                <Text style={styles.confirmText}>Record Payment</Text>
              </BusyButton>
            </View>
          </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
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
  headerTitle: { fontSize: 22, fontFamily: 'Inter-Bold', color: '#0F172A' },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { padding: 20, paddingBottom: 40, gap: 12 },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 4,
  },
  summaryCard: {
    flexBasis: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    paddingHorizontal: 16,
    gap: 4,
  },
  summaryValue: {
    fontSize: 17,
    fontFamily: 'Inter-Bold',
    color: '#0F172A',
  },
  summaryWarn: { color: '#D97706' },
  summaryLabel: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    gap: 4,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  catBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  catPurchase: { backgroundColor: '#DBEAFE' },
  catExpense: { backgroundColor: '#FEF3C7' },
  catText: { fontSize: 11, fontFamily: 'Inter-SemiBold', color: '#334155' },
  amount: {
    fontSize: 16,
    fontFamily: 'Inter-Bold',
    color: '#DC2626',
    flexShrink: 1,
    marginLeft: 8,
    textAlign: 'right',
  },
  party: { fontSize: 15, fontFamily: 'Inter-SemiBold', color: '#0F172A' },
  broker: { fontSize: 13, color: '#D97706', fontFamily: 'Inter-Medium' },
  payStatusRow: { marginTop: 2 },
  payStatusText: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
  },
  payStatusCredit: { color: '#DC2626' },
  payStatusPartial: { color: '#D97706' },
  payNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#D1FAE5',
    alignSelf: 'flex-start',
  },
  payNowText: {
    color: '#059669',
    fontFamily: 'Inter-SemiBold',
    fontSize: 13,
  },
  note: { fontSize: 13, color: '#64748B', fontFamily: 'Inter-Regular' },
  date: { fontSize: 12, color: '#94A3B8', fontFamily: 'Inter-Regular', marginTop: 2 },
  emptyWrap: { alignItems: 'center', paddingVertical: 60, gap: 6 },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  emptyTitle: { fontSize: 17, fontFamily: 'Inter-SemiBold', color: '#0F172A' },
  emptyText: { fontSize: 14, color: '#64748B', textAlign: 'center', fontFamily: 'Inter-Regular' },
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
    flexGrow: 0,
  },
  sheetScrollContent: { flexGrow: 1 },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    width: '100%',
  },
  sheetTitle: { fontSize: 18, fontFamily: 'Inter-Bold', color: '#0F172A', marginBottom: 8 },
  sheetSub: {
    fontSize: 14,
    color: '#475569',
    fontFamily: 'Inter-Regular',
    marginBottom: 8,
  },
  formError: { color: '#DC2626', fontSize: 13, fontFamily: 'Inter-SemiBold', marginTop: 6 },
  catRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  catBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  catBtnActive: { backgroundColor: '#2563EB' },
  catBtnText: { fontSize: 12, fontFamily: 'Inter-SemiBold', color: '#475569' },
  catBtnTextActive: { color: '#FFFFFF' },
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
    backgroundColor: '#2563EB',
    alignItems: 'center',
  },
  confirmText: { color: '#FFFFFF', fontFamily: 'Inter-SemiBold', fontSize: 15 },
});
