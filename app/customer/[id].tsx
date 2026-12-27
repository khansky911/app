import { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  Phone,
  Receipt,
} from 'lucide-react-native';
import {
  getCustomer,
  getCustomerBalance,
  listLedgerForCustomer,
} from '@/lib/database';
import { formatPKR, formatDateTime } from '@/lib/format';
import type { Customer, CustomerLedgerEntry } from '@/lib/types';

export default function CustomerDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [balance, setBalance] = useState(0);
  const [entries, setEntries] = useState<CustomerLedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [c, b, e] = await Promise.all([
        getCustomer(id),
        getCustomerBalance(id),
        listLedgerForCustomer(id),
      ]);
      setCustomer(c);
      setBalance(b);
      setEntries(e);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.centerWrap}>
          <Text style={styles.emptyText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!customer) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)/khata');
            }}
            style={styles.backBtn}
          >
            <ChevronLeft size={22} color="#64748B" strokeWidth={2} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Customer</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.centerWrap}>
          <Text style={styles.emptyTitle}>Customer not found</Text>
          <Text style={styles.emptyText}>
            This customer may have been removed.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const overLimit = customer.creditLimit > 0 && balance > customer.creditLimit;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/khata');
          }}
          style={styles.backBtn}
        >
          <ChevronLeft size={22} color="#64748B" strokeWidth={2} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{customer.name}</Text>
        <View style={{ width: 40 }} />
      </View>

      <FlatList
        data={entries}
        keyExtractor={(e) => e.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.balanceCard}>
            <Text style={styles.balanceLabel}>
              {balance > 0
                ? 'Udhaar — customer owes the shop'
                : balance < 0
                  ? 'Advance — shop owes the customer'
                  : 'No balance — all settled'}
            </Text>
            <Text
              style={[
                styles.balanceValue,
                balance > 0 ? styles.balanceDue : styles.balanceClear,
              ]}
            >
              {formatPKR(Math.abs(balance))}
            </Text>
            {customer.creditLimit > 0 ? (
              <Text style={[styles.limitText, overLimit && styles.limitOver]}>
                Credit limit {formatPKR(customer.creditLimit)}
                {overLimit ? ' — EXCEEDED' : ''}
              </Text>
            ) : null}
            {customer.phone ? (
              <View style={styles.phoneRow}>
                <Phone size={13} color="#64748B" strokeWidth={2} />
                <Text style={styles.phoneText}>{customer.phone}</Text>
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View style={styles.centerWrap}>
            <Text style={styles.emptyTitle}>No ledger entries yet</Text>
            <Text style={styles.emptyText}>
              Credit sales and payments will appear here.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.entryRow}>
            <View
              style={[
                styles.entryIcon,
                item.kind === 'payment' ? styles.entryIconIn : styles.entryIconOut,
              ]}
            >
              {item.kind === 'payment' ? (
                <ArrowDownLeft size={16} color={theme.profit} strokeWidth={2} />
              ) : (
                <ArrowUpRight size={16} color={theme.loss} strokeWidth={2} />
              )}
            </View>
            <View style={styles.entryInfo}>
              <Text style={styles.entryKind}>
                {item.kind === 'payment'
                  ? 'Payment received'
                  : item.kind === 'credit_sale'
                    ? `Credit sale${item.receiptNo ? ` · ${item.receiptNo}` : ''}`
                    : 'Adjustment'}
              </Text>
              <Text style={styles.entryDate}>{formatDateTime(item.createdAt)}</Text>
              {item.workerName ? (
                <Text style={styles.entryBy}>by {item.workerName}</Text>
              ) : null}
            </View>
            <Text
              style={[
                styles.entryAmount,
                item.kind === 'payment' ? styles.amountIn : styles.amountOut,
              ]}
            >
              {item.kind === 'payment' ? '+' : '-'}
              {formatPKR(item.amount)}
            </Text>
          </View>
        )}
      />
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
  backBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontFamily: 'Inter-SemiBold',
    color: '#0F172A',
    flex: 1,
    textAlign: 'center',
  },
  list: { padding: 20, paddingBottom: 40 },
  balanceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    alignItems: 'center',
    marginBottom: 16,
  },
  balanceLabel: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Medium',
  },
  balanceValue: {
    fontSize: 30,
    fontFamily: 'Inter-Bold',
    marginTop: 6,
  },
  balanceDue: { color: theme.loss },
  balanceClear: { color: theme.profit },
  limitText: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 6,
  },
  limitOver: {
    color: theme.loss,
    fontFamily: 'Inter-SemiBold',
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  phoneText: {
    fontSize: 14,
    color: '#475569',
    fontFamily: 'Inter-Regular',
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 10,
    gap: 12,
  },
  entryIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  entryIconIn: { backgroundColor: '#D1FAE5' },
  entryIconOut: { backgroundColor: '#FEE2E2' },
  entryInfo: { flex: 1 },
  entryKind: {
    fontSize: 15,
    fontFamily: 'Inter-SemiBold',
    color: '#0F172A',
  },
  entryDate: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
  entryBy: {
    fontSize: 12,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    marginTop: 1,
  },
  entryAmount: {
    fontSize: 15,
    fontFamily: 'Inter-SemiBold',
  },
  amountIn: { color: theme.profit },
  amountOut: { color: theme.loss },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  emptyTitle: {
    fontSize: 17,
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
});
