import { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Receipt,
  Ruler,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  DollarSign,
  Lock,
} from 'lucide-react-native';
import {
  getRegisterSession,
  getSalesForSession,
  getThaan,
  listThaans,
} from '@/lib/database';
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

interface ThaanBreakdown {
  thaan: Thaan | null;
  sales: Sale[];
  totalValue: number;
  totalMeters: number;
  totalProfit: number;
}

export default function SessionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useApp();
  const isOwner = user?.role === 'owner';
  const [session, setSession] = useState<RegisterSession | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [thaanMap, setThaanMap] = useState<Record<string, Thaan>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [showOwnerPin, setShowOwnerPin] = useState(false);
  const [profitRevealed, setProfitRevealed] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const sess = await getRegisterSession(id);
    if (!sess) return;
    setSession(sess);
    const [sessionSales, allThaans] = await Promise.all([
      getSalesForSession(sess),
      listThaans(),
    ]);
    setSales(sessionSales);
    const map: Record<string, Thaan> = {};
    for (const s of sessionSales) {
      if (!map[s.thaanId]) {
        const t = await getThaan(s.thaanId);
        if (t) map[s.thaanId] = t;
      }
    }
    for (const t of allThaans) {
      if (!map[t.id]) map[t.id] = t;
    }
    setThaanMap(map);
  }, [id]);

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

  const breakdown = useMemo<ThaanBreakdown[]>(() => {
    const groups: Record<string, Sale[]> = {};
    for (const s of sales) {
      if (!groups[s.thaanId]) groups[s.thaanId] = [];
      groups[s.thaanId].push(s);
    }
    return Object.entries(groups).map(([thaanId, items]) => {
      const thaan = thaanMap[thaanId] ?? null;
      return {
        thaan,
        sales: items,
        totalValue: sumSalesValue(items),
        totalMeters: sumSoldMeters(items),
        totalProfit: sumProfit(items),
      };
    });
  }, [sales, thaanMap]);

  const totalSales = sumSalesValue(sales);
  const totalMeters = sumSoldMeters(sales);
  const totalProfit = sumProfit(sales);
  const oversoldCount = countOversold(sales);
  const belowFloorCount = countBelowFloor(sales);

  const profitVisible = isOwner || profitRevealed;

  const handleRevealProfit = () => {
    if (isOwner) {
      setProfitRevealed(true);
    } else {
      setShowOwnerPin(true);
    }
  };

  if (!session) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.loadingWrap}>
          <Text style={styles.loadingText}>Loading session...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const { label: totalProfitLabel, color: totalProfitColor } = profitLabel(totalProfit);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/history');
          }}
          style={styles.backBtn}
        >
          <ArrowLeft size={22} color="#0F172A" strokeWidth={2} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Session Details</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.sessionCard}>
          <View style={styles.sessionHeader}>
            <Calendar size={18} color={theme.accent} strokeWidth={2} />
            <Text style={styles.sessionDate}>
              {formatDate(session.openedAt)}
            </Text>
            <View
              style={[
                styles.sessionBadge,
                session.closedAt ? styles.badgeClosed : styles.badgeOpen,
              ]}
            >
              <Text
                style={[
                  styles.sessionBadgeText,
                  session.closedAt ? styles.badgeTextClosed : styles.badgeTextOpen,
                ]}
              >
                {session.closedAt ? 'Closed' : 'Open'}
              </Text>
            </View>
          </View>
          <View style={styles.sessionTimes}>
            <View style={styles.sessionTimeItem}>
              <Text style={styles.sessionTimeLabel}>Opened</Text>
              <Text style={styles.sessionTimeValue}>
                {formatDateTime(session.openedAt)}
              </Text>
              {session.openedBy ? (
                <Text style={styles.sessionTimeSub}>by {session.openedBy}</Text>
              ) : null}
            </View>
            <View style={styles.sessionTimeItem}>
              <Text style={styles.sessionTimeLabel}>Closed</Text>
              <Text style={styles.sessionTimeValue}>
                {session.closedAt ? formatDateTime(session.closedAt) : '—'}
              </Text>
              {session.closedBy ? (
                <Text style={styles.sessionTimeSub}>by {session.closedBy}</Text>
              ) : null}
            </View>
            <View style={styles.sessionTimeItem}>
              <Text style={styles.sessionTimeLabel}>Duration</Text>
              <Text style={styles.sessionTimeValue}>
                {formatDuration(session.openedAt, session.closedAt)}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.statsGrid}>
          <StatCard
            icon={<DollarSign size={18} color={theme.accent} strokeWidth={2} />}
            label="Total Sales"
            value={formatPKR(totalSales)}
            tint={theme.soft}
          />
          <StatCard
            icon={<Receipt size={18} color={theme.profit} strokeWidth={2} />}
            label="Sales Count"
            value={String(sales.length)}
            tint="#D1FAE5"
          />
          <StatCard
            icon={<Ruler size={18} color={theme.warning} strokeWidth={2} />}
            label="Meters Sold"
            value={formatMeters(totalMeters)}
            tint="#FEF3C7"
          />
          {profitVisible ? (
            <StatCard
              icon={
                totalProfit >= 0 ? (
                  <TrendingUp size={18} color={totalProfitColor} strokeWidth={2} />
                ) : (
                  <TrendingDown size={18} color={totalProfitColor} strokeWidth={2} />
                )
              }
              label={totalProfitLabel}
              value={formatPKR(totalProfit)}
              tint={totalProfit >= 0 ? '#D1FAE5' : '#FEE2E2'}
            />
          ) : (
            <TouchableOpacity
              style={[styles.statCard, styles.statCardLocked]}
              onPress={handleRevealProfit}
              activeOpacity={0.7}
            >
              <View style={[styles.statIcon, { backgroundColor: '#F1F5F9' }]}>
                <Lock size={18} color="#94A3B8" strokeWidth={2} />
              </View>
              <Text style={styles.statValueLocked}>Tap to reveal</Text>
              <Text style={styles.statLabel}>Profit / Loss</Text>
            </TouchableOpacity>
          )}
          {profitVisible && oversoldCount > 0 ? (
            <StatCard
              icon={<AlertTriangle size={18} color={theme.loss} strokeWidth={2} />}
              label="Oversold"
              value={String(oversoldCount)}
              tint="#FEE2E2"
            />
          ) : null}
          {profitVisible && belowFloorCount > 0 ? (
            <StatCard
              icon={<AlertTriangle size={18} color="#EA580C" strokeWidth={2} />}
              label="Below Floor"
              value={String(belowFloorCount)}
              tint="#FFEDD5"
            />
          ) : null}
        </View>

        {breakdown.length > 0 ? (
          <View style={styles.breakdownSection}>
            <Text style={styles.sectionTitle}>Per Thaan Breakdown</Text>
            {breakdown.map((b, i) => {
              const { label: bLabel, color: bColor } = profitLabel(b.totalProfit);
              return (
                <View
                  key={b.thaan?.id ?? i}
                  style={[
                    styles.breakdownCard,
                    i === breakdown.length - 1 && styles.breakdownCardLast,
                  ]}
                >
                  <View style={styles.breakdownHeader}>
                    <Text style={styles.breakdownCloth}>
                      {b.sales[0]?.thaanSnapshotName || b.thaan?.clothType || 'Unknown'}
                    </Text>
                    <Text style={styles.breakdownId}>
                      {b.thaan?.id ?? '—'}
                    </Text>
                  </View>
                  <View style={styles.breakdownStats}>
                    <View style={styles.breakdownStat}>
                      <Text style={styles.breakdownStatLabel}>Sales</Text>
                      <Text style={styles.breakdownStatValue}>
                        {b.sales.length}
                      </Text>
                    </View>
                    <View style={styles.breakdownStat}>
                      <Text style={styles.breakdownStatLabel}>Meters</Text>
                      <Text style={styles.breakdownStatValue}>
                        {formatMeters(b.totalMeters)}
                      </Text>
                    </View>
                    <View style={styles.breakdownStat}>
                      <Text style={styles.breakdownStatLabel}>Value</Text>
                      <Text style={styles.breakdownStatValue}>
                        {formatPKR(b.totalValue)}
                      </Text>
                    </View>
                    {profitVisible ? (
                      <View style={styles.breakdownStat}>
                        <Text style={styles.breakdownStatLabel}>{bLabel}</Text>
                        <Text
                          style={[
                            styles.breakdownStatValue,
                            { color: bColor },
                          ]}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.7}
                        >
                          {b.totalProfit > 0 ? '+' : ''}
                          {formatPKR(b.totalProfit)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {sales.length > 0 ? (
          <View style={styles.salesSection}>
            <Text style={styles.sectionTitle}>All Sales ({sales.length})</Text>
            {sales.map((s, i) => {
              const oversold = s.remainingAfter < 0;
              const isLoss = s.price < s.costPrice;
              const isBelowFloor = s.price < s.thaanSnapshotFloor;
              const saleProfit = (s.price - s.costPrice) * s.meters;
              const { label: sLabel, color: sColor } = profitLabel(saleProfit);
              return (
                <TouchableOpacity
                  key={s.id}
                  style={[
                    styles.saleCard,
                    i === sales.length - 1 && styles.saleCardLast,
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: '/receipt',
                      params: { saleId: s.id, thaanId: s.thaanId },
                    })
                  }
                  activeOpacity={0.7}
                >
                  <View style={styles.saleCardLeft}>
                    <Text style={styles.saleCloth}>
                      {s.thaanSnapshotName || thaanMap[s.thaanId]?.clothType || 'Unknown'}
                    </Text>
                    <Text style={styles.saleReceipt}>{s.receiptNo}</Text>
                    <Text style={styles.saleTime}>
                      {formatDateTime(s.soldAt)}
                    </Text>
                    <Text style={styles.saleWorker}>{s.workerName}</Text>
                  </View>
                  <View style={styles.saleCardRight}>
                    <View style={styles.badgeRow}>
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
                        <View style={styles.oversoldPill}>
                          <AlertTriangle size={10} color="#FFFFFF" strokeWidth={2} />
                          <Text style={styles.oversoldPillText}>OVERSOLD</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.saleTotal}>{formatPKR(s.total)}</Text>
                    <Text style={styles.saleMeta}>
                      {formatMeters(s.meters)} · {formatPKR(s.price)}/m
                    </Text>
                    {profitVisible ? (
                      <Text style={[styles.saleProfit, { color: sColor }]}>
                        {sLabel}: {saleProfit > 0 ? '+' : ''}{formatPKR(saleProfit)}
                      </Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={styles.emptySales}>
            <Receipt size={32} color="#CBD5E1" strokeWidth={1.5} />
            <Text style={styles.emptySalesText}>No sales in this session</Text>
          </View>
        )}
      </ScrollView>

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

function StatCard({
  icon,
  label,
  value,
  tint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tint: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: tint }]}>
        {icon}
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: '#64748B', fontFamily: 'Inter-Regular' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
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
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  scroll: { padding: 20, paddingBottom: 40 },
  sessionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 18,
  },
  sessionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  sessionDate: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    flex: 1,
  },
  sessionBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  badgeOpen: { backgroundColor: '#D1FAE5' },
  badgeClosed: { backgroundColor: '#F1F5F9' },
  sessionBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  badgeTextOpen: { color: theme.profit },
  badgeTextClosed: { color: '#64748B' },
  sessionTimes: { flexDirection: 'row', gap: 8 },
  sessionTimeItem: { flex: 1 },
  sessionTimeLabel: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    marginBottom: 3,
  },
  sessionTimeValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    fontFamily: 'Inter-SemiBold',
  },
  sessionTimeSub: {
    fontSize: 11,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 22,
  },
  statCard: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statCardLocked: {
    alignItems: 'center',
  },
  statIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  statValueLocked: {
    fontSize: 14,
    fontWeight: '600',
    color: '#94A3B8',
    fontFamily: 'Inter-SemiBold',
  },
  statLabel: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    fontFamily: 'Inter-Bold',
    marginBottom: 10,
  },
  breakdownSection: { marginBottom: 22 },
  breakdownCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  breakdownCardLast: { marginBottom: 0 },
  breakdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  breakdownCloth: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    flexShrink: 1,
  },
  breakdownId: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Medium',
  },
  breakdownStats: {
    flexDirection: 'row',
    gap: 12,
  },
  breakdownStat: { flex: 1, minWidth: 0 },
  breakdownStatLabel: {
    fontSize: 10,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    marginBottom: 2,
  },
  breakdownStatValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
    fontFamily: 'Inter-SemiBold',
  },
  salesSection: { marginBottom: 22 },
  saleCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
  },
  saleCardLast: { marginBottom: 0 },
  saleCardLeft: { flex: 1, minWidth: 0 },
  saleCloth: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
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
  saleCardRight: { alignItems: 'flex-end', gap: 3, flexShrink: 0, marginLeft: 8, maxWidth: '55%' },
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
    paddingVertical: 2,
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
    paddingVertical: 2,
    borderRadius: 8,
  },
  belowFloorBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#EA580C',
    fontFamily: 'Inter-Bold',
  },
  oversoldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.loss,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  oversoldPillText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter-Bold',
  },
  saleTotal: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  saleMeta: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
  },
  saleProfit: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
    marginTop: 2,
  },
  emptySales: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 30,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptySalesText: {
    fontSize: 14,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
  },
});
