import { useState, useCallback, useEffect } from 'react';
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
import { ChevronLeft, Receipt, Clock, Ban } from 'lucide-react-native';
import {
  getWorker,
  listSalesForWorker,
  listRegisterSessions,
} from '@/lib/database';
import { formatPKR, formatMeters, formatDateTime } from '@/lib/format';
import { useApp } from '@/context/AppContext';
import type { Worker, Sale, RegisterSession } from '@/lib/types';

export default function WorkerHistoryScreen() {
  const router = useRouter();
  const { user } = useApp();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [worker, setWorker] = useState<Worker | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [sessions, setSessions] = useState<RegisterSession[]>([]);
  const [loading, setLoading] = useState(true);
  const isOwner = user?.role === 'owner';

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [w, s, rs] = await Promise.all([
        getWorker(id),
        listSalesForWorker(id),
        listRegisterSessions(),
      ]);
      setWorker(w);
      setSales(s);
      setSessions(
        rs.filter(
          (r) => r.openedBy === w?.name || r.closedBy === w?.name
        )
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    load();
  }, [load, isOwner]);

  if (!isOwner) {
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
          <Text style={styles.headerTitle}>Worker History</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.centerWrap}>
          <Ban size={36} color={theme.loss} strokeWidth={1.5} />
          <Text style={styles.emptyTitle}>Owner only</Text>
          <Text style={styles.emptyText}>
            Worker history can only be viewed by the shop owner.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.centerWrap}>
          <Text style={styles.emptyText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const totalSales = sales.reduce((sum, s) => sum + s.total, 0);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/workers');
          }}
          style={styles.backBtn}
        >
          <ChevronLeft size={22} color="#64748B" strokeWidth={2} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{worker?.name ?? 'Worker'}</Text>
        <View style={{ width: 40 }} />
      </View>

      <FlatList
        data={sales}
        keyExtractor={(s) => s.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.summaryCard}>
            <View style={styles.summaryRow}>
              <Clock size={16} color={theme.accent} strokeWidth={2} />
              <Text style={styles.summaryLabel}>Sessions worked</Text>
              <Text style={styles.summaryValue}>{sessions.length}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Receipt size={16} color={theme.profit} strokeWidth={2} />
              <Text style={styles.summaryLabel}>Sales made</Text>
              <Text style={styles.summaryValue}>{sales.length}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Receipt size={16} color={theme.warning} strokeWidth={2} />
              <Text style={styles.summaryLabel}>Sales value</Text>
              <Text style={styles.summaryValue}>{formatPKR(totalSales)}</Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.centerWrap}>
            <Text style={styles.emptyTitle}>No sales yet</Text>
            <Text style={styles.emptyText}>
              Sales recorded by this worker will appear here.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.saleRow}>
            <View style={styles.saleTop}>
              <Text style={styles.saleCloth} numberOfLines={2}>
                {item.thaanSnapshotName || 'Sale'}
              </Text>
              <Text style={styles.saleTotal}>{formatPKR(item.total)}</Text>
            </View>
            <Text style={styles.saleDate}>{formatDateTime(item.soldAt)}</Text>
            <View style={styles.saleBottom}>
              <Text style={styles.saleMeta}>
                {formatMeters(item.meters)} · {item.receiptNo}
              </Text>
            </View>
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
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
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
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 16,
    gap: 10,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summaryLabel: {
    flex: 1,
    fontSize: 14,
    color: '#475569',
    fontFamily: 'Inter-Regular',
  },
  summaryValue: {
    fontSize: 15,
    fontFamily: 'Inter-Bold',
    color: '#0F172A',
  },
  saleRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 10,
  },
  saleTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  saleCloth: {
    flex: 1,
    minWidth: 0,
    fontSize: 15,
    fontFamily: 'Inter-SemiBold',
    color: '#0F172A',
    flexWrap: 'wrap',
  },
  saleTotal: {
    fontSize: 15,
    fontFamily: 'Inter-Bold',
    color: theme.profit,
  },
  saleDate: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 4,
  },
  saleBottom: { marginTop: 4 },
  saleMeta: {
    fontSize: 12,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
  },
  centerWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 17,
    fontFamily: 'Inter-SemiBold',
    color: '#0F172A',
  },
  emptyText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    fontFamily: 'Inter-Regular',
    lineHeight: 20,
  },
});
