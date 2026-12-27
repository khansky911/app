import { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  SectionList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  History as HistoryIcon,
  Ruler,
  Calendar,
  Store,
  Receipt,
  AlertTriangle,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  Lock,
} from 'lucide-react-native';
import { listAllSales, listThaans, listRegisterSessions } from '@/lib/database';
import {
  formatPKR,
  formatMeters,
  formatDateTime,
  formatDate,
  formatDuration,
} from '@/lib/format';
import {
  sumSalesValue,
  sumSoldMeters,
  sumProfit,
  countOversold,
  countBelowFloor,
  profitLabel,
} from '@/lib/calc';
import { useApp } from '@/context/AppContext';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import type { Sale, Thaan, RegisterSession } from '@/lib/types';

type Tab = 'sales' | 'register';

export default function HistoryScreen() {
  const router = useRouter();
  const { user } = useApp();
  const isOwner = user?.role === 'owner';
  const [tab, setTab] = useState<Tab>('sales');
  const [sales, setSales] = useState<Sale[]>([]);
  const [thaanMap, setThaanMap] = useState<Record<string, Thaan>>({});
  const [registers, setRegisters] = useState<RegisterSession[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showOwnerPin, setShowOwnerPin] = useState(false);
  const [profitRevealed, setProfitRevealed] = useState(false);

  const load = useCallback(async () => {
    const [allSales, allThaans, allRegs] = await Promise.all([
      listAllSales(),
      listThaans(),
      listRegisterSessions(),
    ]);
    setSales(allSales);
    setThaanMap(Object.fromEntries(allThaans.map((t) => [t.id, t])));
    setRegisters(allRegs);
  }, []);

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

  const profitVisible = isOwner || profitRevealed;

  const handleRevealProfit = () => {
    if (isOwner) {
      setProfitRevealed(true);
    } else {
      setShowOwnerPin(true);
    }
  };

  const salesSections = useMemo(() => {
    const groups: Record<string, Sale[]> = {};
    for (const s of sales) {
      const key = formatDate(s.soldAt);
      if (!groups[key]) groups[key] = [];
      groups[key].push(s);
    }
    return Object.entries(groups).map(([date, items]) => ({
      title: date,
      data: items,
      totalValue: sumSalesValue(items),
      totalMeters: sumSoldMeters(items),
    }));
  }, [sales]);

  const grandTotal = useMemo(() => sumSalesValue(sales), [sales]);
  const totalMeters = useMemo(() => sumSoldMeters(sales), [sales]);
  const totalProfit = useMemo(() => sumProfit(sales), [sales]);
  const oversoldCount = useMemo(() => countOversold(sales), [sales]);
  const belowFloorCount = useMemo(() => countBelowFloor(sales), [sales]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>History</Text>
      </View>

      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'sales' && styles.tabBtnActive]}
          onPress={() => setTab('sales')}
        >
          <Receipt size={16} color={tab === 'sales' ? theme.accent : '#94A3B8'} strokeWidth={2} />
          <Text
            style={[
              styles.tabBtnText,
              tab === 'sales' && styles.tabBtnTextActive,
            ]}
          >
            Sales ({sales.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'register' && styles.tabBtnActive]}
          onPress={() => setTab('register')}
        >
          <Store size={16} color={tab === 'register' ? theme.accent : '#94A3B8'} strokeWidth={2} />
          <Text
            style={[
              styles.tabBtnText,
              tab === 'register' && styles.tabBtnTextActive,
            ]}
          >
            Register ({registers.length})
          </Text>
        </TouchableOpacity>
      </View>

      {tab === 'sales' ? (
        <SectionList
          sections={salesSections}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionDate}>{section.title}</Text>
                <Text style={styles.sectionSub}>
                  {section.data.length} sales · {formatMeters(section.totalMeters)} · {formatPKR(section.totalValue)}
                </Text>
              </View>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <HistoryIcon size={40} color="#94A3B8" strokeWidth={1.5} />
              </View>
              <Text style={styles.emptyTitle}>No sales yet</Text>
              <Text style={styles.emptyText}>
                Sales will appear here once you start selling.
              </Text>
            </View>
          }
          ListHeaderComponent={
            sales.length > 0 ? (
              <View style={styles.summaryBar}>
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                    {formatPKR(grandTotal)}
                  </Text>
                  <Text style={styles.summaryLabel}>Total Sales</Text>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryItem}>
                  <Text style={styles.summaryValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                    {formatMeters(totalMeters)}
                  </Text>
                  <Text style={styles.summaryLabel}>Total Meters</Text>
                </View>
                {profitVisible ? (
                  <>
                    <View style={styles.summaryDivider} />
                    <View style={styles.summaryItem}>
                      <Text
                        style={[
                          styles.summaryValue,
                          { color: totalProfit >= 0 ? theme.profit : totalProfit === 0 ? '#64748B' : theme.loss },
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.7}
                      >
                        {formatPKR(totalProfit)}
                      </Text>
                      <Text style={styles.summaryLabel}>
                        {profitLabel(totalProfit).label}
                      </Text>
                    </View>
                  </>
                ) : (
                  <TouchableOpacity
                    style={styles.summaryItem}
                    onPress={handleRevealProfit}
                  >
                    <Lock size={18} color="#94A3B8" strokeWidth={2} />
                    <Text style={styles.summaryLabel}>Tap for Profit</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : undefined
          }
          renderItem={({ item }) => {
            const thaan = thaanMap[item.thaanId];
            const oversold = item.remainingAfter < 0;
            const overBy = Math.abs(item.remainingAfter);
            const saleProfit = (item.price - item.costPrice) * item.meters;
            const isBelowFloor = item.price < item.thaanSnapshotFloor;
            const isLoss = item.price < item.costPrice;
            const { label: plLabel, color: plColor } = profitLabel(saleProfit);
            return (
              <TouchableOpacity
                style={[
                  styles.saleCard,
                  oversold && styles.saleCardOversold,
                ]}
                onPress={() =>
                  router.push({
                    pathname: '/receipt',
                    params: { saleId: item.id, thaanId: item.thaanId },
                  })
                }
                activeOpacity={0.7}
              >
                <View style={styles.saleCardLeft}>
                  <View style={styles.saleIcon}>
                    <Ruler size={16} color={theme.accent} strokeWidth={2} />
                  </View>
                  <View style={styles.saleInfo}>
                    <Text style={styles.saleCloth} numberOfLines={2}>
                      {item.thaanSnapshotName || thaan?.clothType || 'Unknown'}
                    </Text>
                    <Text style={styles.saleReceipt}>{item.receiptNo}</Text>
                    <Text style={styles.saleTime}>{formatDateTime(item.soldAt)}</Text>
                    <Text style={styles.saleWorker}>by {item.workerName}</Text>
                  </View>
                </View>
                <View style={styles.saleCardRight}>
                  <View style={styles.badgeRow}>
                    {item.checkedAt ? (
                      <View style={styles.checkedBadge}>
                        <Text style={styles.checkedBadgeText}>Checked by Owner</Text>
                      </View>
                    ) : null}
                    {isLoss ? (
                      <View style={styles.lossBadge}>
                        <Text style={styles.lossBadgeText}>LOSS</Text>
                      </View>
                    ) : null}
                    {isBelowFloor ? (
                      <View style={styles.belowFloorBadge}>
                        <Text style={styles.belowFloorBadgeText}>BELOW FLOOR</Text>
                      </View>
                    ) : null}
                    {oversold ? (
                      <View style={styles.oversoldBadge}>
                        <AlertTriangle size={10} color="#FFFFFF" strokeWidth={2} />
                        <Text style={styles.oversoldBadgeText}>
                          OVERSOLD {formatMeters(overBy)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.saleTotal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                    {formatPKR(item.total)}
                  </Text>
                  <Text style={styles.saleMeta}>
                    {formatMeters(item.meters)} · {formatPKR(item.price)}/m
                  </Text>
                  {profitVisible ? (
                    <Text style={[styles.saleProfit, { color: plColor }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                      {plLabel}: {saleProfit > 0 ? '+' : ''}{formatPKR(saleProfit)}
                    </Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          }}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        />
      ) : (
        <FlatList
          data={registers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Store size={40} color="#94A3B8" strokeWidth={1.5} />
              </View>
              <Text style={styles.emptyTitle}>No register sessions</Text>
              <Text style={styles.emptyText}>
                Open and close the register to track your days.
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.regCard}
              onPress={() =>
                router.push({ pathname: '/session/[id]', params: { id: item.id } })
              }
              activeOpacity={0.7}
            >
              <View style={styles.regHeader}>
                <Calendar size={16} color="#64748B" strokeWidth={2} />
                <Text style={styles.regDate}>
                  {formatDate(item.openedAt)}
                </Text>
                <View
                  style={[
                    styles.regBadge,
                    item.closedAt ? styles.regBadgeClosed : styles.regBadgeOpen,
                  ]}
                >
                  <Text
                    style={[
                      styles.regBadgeText,
                      item.closedAt
                        ? styles.regBadgeTextClosed
                        : styles.regBadgeTextOpen,
                    ]}
                  >
                    {item.closedAt ? 'Closed' : 'Open'}
                  </Text>
                </View>
                <ChevronRight size={18} color="#CBD5E1" strokeWidth={2} />
              </View>
              <View style={styles.regTimes}>
                <View style={styles.regTimeItem}>
                  <Text style={styles.regTimeLabel}>Opened</Text>
                  <Text style={styles.regTimeValue}>
                    {formatDateTime(item.openedAt)}
                  </Text>
                  {item.openedBy ? (
                    <Text style={styles.regTimeSub}>by {item.openedBy}</Text>
                  ) : null}
                </View>
                <View style={styles.regTimeItem}>
                  <Text style={styles.regTimeLabel}>Closed</Text>
                  <Text style={styles.regTimeValue}>
                    {item.closedAt ? formatDateTime(item.closedAt) : '—'}
                  </Text>
                  {item.closedBy ? (
                    <Text style={styles.regTimeSub}>by {item.closedBy}</Text>
                  ) : null}
                </View>
                <View style={styles.regTimeItem}>
                  <Text style={styles.regTimeLabel}>Duration</Text>
                  <Text style={styles.regTimeValue}>
                    {formatDuration(item.openedAt, item.closedAt)}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          )}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        />
      )}

      <OwnerPinModal
        visible={showOwnerPin}
        title="Reveal Profit / Loss"
        subtitle="Owner PIN required to view profit information"
        onVerified={() => {
          setShowOwnerPin(false);
          setProfitRevealed(true);
        }}
        onCancel={() => setShowOwnerPin(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 20,
    borderRadius: 12,
    padding: 4,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 9,
  },
  tabBtnActive: { backgroundColor: '#EFF6FF' },
  tabBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94A3B8',
    fontFamily: 'Inter-SemiBold',
  },
  tabBtnTextActive: { color: theme.accent },
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  summaryBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  summaryItem: { flex: 1, alignItems: 'center', minWidth: 0 },
  summaryValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    flexShrink: 1,
    textAlign: 'center',
  },
  summaryLabel: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 4,
  },
  summaryDivider: {
    width: 1,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 8,
  },
  sectionHeader: { marginBottom: 12, marginTop: 8 },
  sectionDate: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  sectionSub: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 3,
    flexWrap: 'wrap',
    flexDirection: 'row',
  },
  saleCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  saleCardOversold: { borderColor: '#FECACA', backgroundColor: '#FEF2F2' },
  saleCardLeft: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 0 },
  saleIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: theme.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saleInfo: { flex: 1, minWidth: 0 },
  saleCloth: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    flexWrap: 'wrap',
  },
  saleReceipt: {
    fontSize: 11,
    color: theme.accent,
    fontFamily: 'Inter-Medium',
    marginTop: 1,
  },
  saleTime: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    marginTop: 1,
  },
  saleWorker: {
    fontSize: 11,
    color: '#475569',
    fontFamily: 'Inter-Medium',
    marginTop: 2,
  },
  saleCardRight: { alignItems: 'flex-end', gap: 3, flexShrink: 1, maxWidth: '55%', minWidth: 0 },
  badgeRow: {
    flexDirection: 'row',
    gap: 4,
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    marginBottom: 2,
  },
  lossBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  lossBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: theme.loss,
    fontFamily: 'Inter-Bold',
  },
  belowFloorBadge: {
    backgroundColor: '#FFEDD5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  belowFloorBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#EA580C',
    fontFamily: 'Inter-Bold',
  },
  oversoldBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.loss,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  oversoldBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter-Bold',
  },
  checkedBadge: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  checkedBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: theme.profit,
    fontFamily: 'Inter-Bold',
  },
  saleTotal: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    textAlign: 'right',
    flexShrink: 1,
  },
  saleMeta: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    textAlign: 'right',
  },
  saleProfit: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
    marginTop: 2,
    textAlign: 'right',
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
  regCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  regHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  regDate: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    flex: 1,
  },
  regBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  regBadgeOpen: { backgroundColor: '#D1FAE5' },
  regBadgeClosed: { backgroundColor: '#F1F5F9' },
  regBadgeText: { fontSize: 11, fontWeight: '700', fontFamily: 'Inter-Bold' },
  regBadgeTextOpen: { color: theme.profit },
  regBadgeTextClosed: { color: '#64748B' },
  regTimes: { flexDirection: 'row', gap: 8 },
  regTimeItem: { flex: 1 },
  regTimeLabel: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    marginBottom: 3,
  },
  regTimeValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    fontFamily: 'Inter-SemiBold',
  },
  regTimeSub: {
    fontSize: 11,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
});
