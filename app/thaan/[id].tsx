import { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Platform,
  Share as RNShare,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFocusEffect } from 'expo-router';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import {
  ArrowLeft,
  Tag,
  Ruler,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Share2,
  Archive,
  ShoppingCart,
  History,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react-native';
import {
  getThaan,
  listSalesForThaan,
  archiveThaan,
  adjustThaanStock,
  listStockAdjustmentsForThaan,
} from '@/lib/database';
import { QRCode } from '@/components/QRCode';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StockAdjustModal } from '@/components/StockAdjustModal';
import { useApp } from '@/context/AppContext';
import {
  formatPKR,
  formatMeters,
  formatDateTime,
} from '@/lib/format';
import { computeRemaining, sumSoldMeters, sumSalesValue, computeProfit } from '@/lib/calc';
import { ProfitBadge } from '@/components/ProfitBadge';
import type { Thaan, Sale, StockAdjustment } from '@/lib/types';

export default function ThaanDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useApp();
  const isOwner = user?.role === 'owner';
  const [thaan, setThaan] = useState<Thaan | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [showArchivePin, setShowArchivePin] = useState(false);
  const [showAdjust, setShowAdjust] = useState(false);
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const qrCardRef = useRef<React.ComponentRef<typeof View> | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const [t, s, a] = await Promise.all([
      getThaan(id),
      listSalesForThaan(id),
      listStockAdjustmentsForThaan(id),
    ]);
    setThaan(t);
    setSales(s);
    setAdjustments(a);
  }, [id]);

  const handleAdjustConfirm = async (input: { actualRemaining: number; reason: string }) => {
    if (!thaan) return;
    setShowAdjust(false);
    await adjustThaanStock({
      thaanId: thaan.id,
      actualRemaining: input.actualRemaining,
      reason: input.reason,
      adjustedBy: user?.name ?? 'Owner',
    });
    await load();
  };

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

  const handleArchive = () => {
    setShowArchivePin(true);
  };

  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);

  const confirmArchive = async () => {
    setShowArchivePin(false);
    setShowArchiveConfirm(true);
  };

  const doArchive = async () => {
    setShowArchiveConfirm(false);
    try {
      await archiveThaan(id);
      router.replace('/(tabs)/thaans');
    } catch {
      Alert.alert('Archive failed', 'Could not archive this thaan. Try again.');
    }
  };

  const handleShareQR = async () => {
    if (!thaan || !qrCardRef.current) return;
    if (Platform.OS === 'web') return;
    try {
      const uri = await captureRef(qrCardRef, {
        format: 'png',
        quality: 1,
      });
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: `${thaan.clothType} - ${thaan.id}`,
      });
    } catch {
      // fallback to text share
      try {
        await RNShare.share({
          message: `Thaan: ${thaan.clothType}\nID: ${thaan.id}\nMeters: ${formatMeters(thaan.totalMeters)}`,
        });
      } catch {
        // cancelled
      }
    }
  };

  if (!thaan) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.loadingWrap}>
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const soldMeters = sumSoldMeters(sales);
  const remaining = computeRemaining(thaan.totalMeters, soldMeters);
  const totalSalesValue = sumSalesValue(sales);
  const overSold = remaining < 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/thaans');
          }}
          style={styles.backBtn}
        >
          <ArrowLeft size={22} color="#0F172A" strokeWidth={2} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {thaan.clothType}
        </Text>
        <TouchableOpacity onPress={handleArchive} style={styles.backBtn}>
          {thaan.archived ? (
            <Archive size={20} color="#94A3B8" strokeWidth={2} />
          ) : (
            <Archive size={20} color={theme.loss} strokeWidth={2} />
          )}
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View
          ref={qrCardRef}
          style={styles.qrCard}
          collapsable={false}
        >
          <View style={styles.qrWrap}>
            <QRCode value={thaan.id} size={180} />
          </View>
          <Text style={styles.qrId}>{thaan.id}</Text>
          <Text style={styles.qrCloth}>{thaan.clothType}</Text>
          <Text style={styles.qrMeters}>{formatMeters(thaan.totalMeters)} total</Text>
        </View>

        <View style={styles.qrActionsRow}>
          <TouchableOpacity
            style={styles.shareBtn}
            onPress={handleShareQR}
            activeOpacity={0.7}
          >
            <Share2 size={16} color={theme.accent} strokeWidth={2} />
            <Text style={styles.shareBtnText}>Share QR Image</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>Details</Text>
        <View style={styles.detailsCard}>
          <DetailItem
            icon={<Tag size={16} color={theme.accent} strokeWidth={2} />}
            label="Cloth Type"
            value={thaan.clothType}
          />
          <DetailItem
            icon={<Ruler size={16} color={theme.warning} strokeWidth={2} />}
            label="Total Meters"
            value={formatMeters(thaan.totalMeters)}
          />
          {isOwner ? (
            <DetailItem
              icon={<DollarSign size={16} color="#64748B" strokeWidth={2} />}
              label="Cost Price"
              value={`${formatPKR(thaan.costPrice)} / m`}
            />
          ) : null}
          <DetailItem
            icon={<TrendingDown size={16} color={theme.loss} strokeWidth={2} />}
            label="Floor Price"
            value={`${formatPKR(thaan.floorPrice)} / m`}
          />
          <DetailItem
            icon={<TrendingUp size={16} color={theme.profit} strokeWidth={2} />}
            label="Listed Price"
            value={`${formatPKR(thaan.maxPrice)} / m`}
            last
          />
        </View>

        <Text style={styles.sectionTitle}>Stock</Text>
        <View style={styles.stockGrid}>
          <StockCard
            label="Sold"
            value={formatMeters(soldMeters)}
            color={theme.warning}
            tint="#FEF3C7"
          />
          <StockCard
            label="Remaining"
            value={formatMeters(remaining)}
            color={overSold ? theme.loss : theme.profit}
            tint={overSold ? '#FEE2E2' : '#D1FAE5'}
            warning={overSold ? 'Over-sold!' : undefined}
          />
          <StockCard
            label="Sales Value"
            value={formatPKR(totalSalesValue)}
            color={theme.accent}
            tint={theme.soft}
          />
        </View>

        {isOwner ? (
          <TouchableOpacity
            style={styles.adjustBtn}
            onPress={() => setShowAdjust(true)}
            activeOpacity={0.7}
          >
            <SlidersHorizontal size={16} color={theme.accent} strokeWidth={2} />
            <Text style={styles.adjustBtnText}>Adjust stock</Text>
          </TouchableOpacity>
        ) : null}

        {isOwner && adjustments.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>Stock Adjustments</Text>
            <View style={styles.adjustList}>
              {adjustments.map((adj, i) => (
                <View
                  key={adj.id}
                  style={[styles.adjustRow, i === adjustments.length - 1 && styles.adjustRowLast]}
                >
                  <View style={styles.saleRowTop}>
                    <Text style={styles.saleMeters}>
                      {formatMeters(adj.previousRemaining)} to {formatMeters(adj.actualRemaining)}
                    </Text>
                    <Text style={adj.delta < 0 ? styles.adjustNegative : styles.adjustPositive}>
                      {adj.delta > 0 ? '+' : ''}
                      {formatMeters(adj.delta)}
                    </Text>
                  </View>
                  <Text style={styles.saleDate}>
                    {formatDateTime(adj.adjustedAt)} by {adj.adjustedBy}
                  </Text>
                  <Text style={styles.adjustReason}>{adj.reason}</Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        <View style={styles.salesHeaderRow}>
          <Text style={styles.sectionTitle}>Sales History</Text>
          <Text style={styles.salesCount}>{sales.length}</Text>
        </View>
        {sales.length === 0 ? (
          <View style={styles.emptySales}>
            <History size={32} color="#CBD5E1" strokeWidth={1.5} />
            <Text style={styles.emptySalesText}>No sales yet</Text>
          </View>
        ) : (
          <View style={styles.salesList}>
            {sales.map((s, i) => {
              const profit = computeProfit(s.price, s.costPrice, thaan.floorPrice, s.meters);
              const oversold = s.remainingAfter < 0;
              return (
                <TouchableOpacity
                  key={s.id}
                  style={[
                    styles.saleRow,
                    i === sales.length - 1 && styles.saleRowLast,
                  ]}
                  onPress={() =>
                    router.push({
                      pathname: '/receipt',
                      params: { saleId: s.id, thaanId: thaan.id },
                    })
                  }
                  activeOpacity={0.7}
                >
                  <View style={styles.saleRowTop}>
                    <Text style={styles.saleMeters}>{formatMeters(s.meters)}</Text>
                    <Text style={styles.saleTotal}>{formatPKR(s.total)}</Text>
                  </View>
                  <Text style={styles.saleDate}>
                    {formatDateTime(s.soldAt)}
                  </Text>
                  <View style={styles.saleRowMid}>
                    <Text style={styles.salePrice}>
                      {formatPKR(s.price)}/m
                    </Text>
                    <Text style={styles.saleWorker}>by {s.workerName}</Text>
                  </View>
                  {isOwner ? (
                    <View style={styles.saleRowRight}>
                      <ProfitBadge profit={profit} size="small" />
                    </View>
                  ) : oversold ? (
                    <View style={styles.saleRowRight}>
                      <View style={styles.oversoldPill}>
                        <Text style={styles.oversoldPillText}>OVERSOLD</Text>
                      </View>
                    </View>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={styles.sellBtn}
          onPress={() =>
            router.push({ pathname: '/sell', params: { thaanId: thaan.id } })
          }
          activeOpacity={0.7}
        >
          <ShoppingCart size={20} color="#FFFFFF" strokeWidth={2} />
          <Text style={styles.sellBtnText}>Sell from this Thaan</Text>
        </TouchableOpacity>
      </View>

      <StockAdjustModal
        visible={showAdjust}
        currentRemaining={remaining}
        onConfirm={handleAdjustConfirm}
        onCancel={() => setShowAdjust(false)}
      />

      <OwnerPinModal
        visible={showArchivePin}
        title="Archive Thaan"
        subtitle="Owner PIN required to archive a thaan"
        onVerified={confirmArchive}
        onCancel={() => setShowArchivePin(false)}
      />

      <ConfirmDialog
        visible={showArchiveConfirm}
        title="Archive Thaan?"
        message="Archived thaans are hidden from active stock, Scan and Sell, but keep all their sales and receipts in History. You can restore this thaan anytime from the Archived filter in Thaans (owner only)."
        confirmLabel="Archive"
        danger
        onConfirm={doArchive}
        onCancel={() => setShowArchiveConfirm(false)}
      />
    </SafeAreaView>
  );
}

function DetailItem({
  icon,
  label,
  value,
  last,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.detailItem, last && styles.detailItemLast]}>
      <View style={styles.detailIconWrap}>{icon}</View>
      <View style={styles.detailContent}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

function StockCard({
  label,
  value,
  color,
  tint,
  warning,
}: {
  label: string;
  value: string;
  color: string;
  tint: string;
  warning?: string;
}) {
  return (
    <View style={styles.stockCard}>
      <View style={[styles.stockTint, { backgroundColor: tint }]} />
      <Text style={[styles.stockValue, { color }]}>{value}</Text>
      <Text style={styles.stockLabel}>{label}</Text>
      {warning ? (
        <View style={styles.warningBadge}>
          <Text style={styles.warningText}>{warning}</Text>
        </View>
      ) : null}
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
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 8,
  },
  scroll: { padding: 20, paddingBottom: 100 },
  qrCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  qrWrap: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    marginBottom: 14,
  },
  qrId: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    letterSpacing: 1,
  },
  qrCloth: {
    fontSize: 16,
    fontWeight: '600',
    color: '#334155',
    fontFamily: 'Inter-SemiBold',
    marginTop: 4,
  },
  qrMeters: {
    fontSize: 14,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
  qrActionsRow: {
    alignItems: 'center',
    marginBottom: 22,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: theme.soft,
  },
  shareBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.accent,
    fontFamily: 'Inter-SemiBold',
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
  detailsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 22,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  detailItemLast: { borderBottomWidth: 0 },
  detailIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailContent: { flex: 1 },
  detailLabel: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
  },
  detailValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    fontFamily: 'Inter-SemiBold',
    marginTop: 2,
  },
  stockGrid: { flexDirection: 'row', gap: 10, marginBottom: 22 },
  stockCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  stockTint: { width: 36, height: 6, borderRadius: 3, marginBottom: 10 },
  stockValue: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  stockLabel: {
    fontSize: 11,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 3,
  },
  warningBadge: {
    marginTop: 6,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  warningText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.loss,
    fontFamily: 'Inter-Bold',
  },
  salesHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  salesCount: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.accent,
    fontFamily: 'Inter-Bold',
    backgroundColor: theme.soft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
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
  salesList: {
    gap: 10,
  },
  saleRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  saleRowLast: { marginBottom: 0 },
  saleRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  saleMeters: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  saleTotal: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.profit,
    fontFamily: 'Inter-Bold',
  },
  saleDate: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
  },
  saleRowMid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  salePrice: {
    fontSize: 13,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
  },
  saleWorker: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Medium',
  },
  saleRowRight: { alignItems: 'flex-end', gap: 6, marginTop: 8 },
  bottomBar: {
    padding: 20,
    paddingBottom: 30,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  sellBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.profit,
    paddingVertical: 16,
    borderRadius: 14,
  },
  sellBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  adjustBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: theme.soft,
    marginBottom: 22,
  },
  adjustBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.accent,
    fontFamily: 'Inter-SemiBold',
  },
  adjustList: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 22,
  },
  adjustRow: {
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  adjustRowLast: { borderBottomWidth: 0 },
  adjustPositive: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.profit,
    fontFamily: 'Inter-Bold',
  },
  adjustNegative: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.loss,
    fontFamily: 'Inter-Bold',
  },
  adjustReason: {
    fontSize: 13,
    color: '#334155',
    fontFamily: 'Inter-Regular',
    marginTop: 4,
  },
  oversoldPill: {
    backgroundColor: theme.loss,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  oversoldPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'Inter-Bold',
  },
});
