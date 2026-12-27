import { useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Store,
  Lock,
  Unlock,
  TrendingUp,
  TrendingDown,
  ClipboardCheck,
  Ruler,
  Receipt,
  Clock,
  AlertTriangle,
  LogOut,
  Settings,
  DollarSign,
} from 'lucide-react-native';
import { useApp } from '@/context/AppContext';
import { OfflineBanner } from '@/components/OfflineBanner';
import {
  getSalesForSession,
  listActiveThaans,
  listOversoldSales,
  listRegisterSessions,
  getThaan,
  markSaleChecked,
} from '@/lib/database';
import {
  formatPKR,
  formatDateTime,
  formatDuration,
  formatMeters,
  todayLabel,
} from '@/lib/format';
import { sumSoldMeters, sumSalesValue, sumProfit, countOversold } from '@/lib/calc';
import type { RegisterSession, Sale, Thaan } from '@/lib/types';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import { MarkCheckedModal } from '@/components/MarkCheckedModal';
import { theme } from '@/lib/theme';

export default function RegisterScreen() {
  const router = useRouter();
  const {
    activeRegister,
    startRegister,
    endRegister,
    refreshRegister,
    user,
    logout,
  } = useApp();
  const [summary, setSummary] = useState({
    salesCount: 0,
    totalValue: 0,
    totalMeters: 0,
    thaanCount: 0,
    totalProfit: 0,
    oversoldCount: 0,
  });
  const [oversoldSales, setOversoldSales] = useState<Sale[]>([]);
  const [oversoldThaans, setOversoldThaans] = useState<Record<string, Thaan>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const [lastSession, setLastSession] = useState<RegisterSession | null>(null);
  const [pinForSale, setPinForSale] = useState<Sale | null>(null);
  const [noteForSale, setNoteForSale] = useState<Sale | null>(null);

  const loadSummary = useCallback(async () => {
    const registers = await listRegisterSessions();
    const lastClosed = registers.find((r) => r.closedAt !== null) ?? null;
    const canSeeLastSession = user?.role === 'owner';
    setLastSession(activeRegister || !canSeeLastSession ? null : lastClosed);
    const summarySession = activeRegister ?? (canSeeLastSession ? lastClosed : null);
    const [sales, thaans, overSales] = await Promise.all([
      summarySession ? getSalesForSession(summarySession) : Promise.resolve<Sale[]>([]),
      listActiveThaans(),
      listOversoldSales(),
    ]);
    setSummary({
      salesCount: sales.length,
      totalValue: sumSalesValue(sales),
      totalMeters: sumSoldMeters(sales),
      thaanCount: thaans.length,
      totalProfit: sumProfit(sales),
      oversoldCount: countOversold(sales),
    });
    setOversoldSales(overSales);
    const thaanMap: Record<string, Thaan> = {};
    for (const s of overSales) {
      if (!thaanMap[s.thaanId]) {
        const t = await getThaan(s.thaanId);
        if (t) thaanMap[s.thaanId] = t;
      }
    }
    setOversoldThaans(thaanMap);
  }, [activeRegister, user]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshRegister();
    await loadSummary();
    setRefreshing(false);
  }, [refreshRegister, loadSummary]);

  const registerOpen = !!activeRegister;
  const isOwner = user?.role === 'owner';

  const handleMarkChecked = async (note: string | null) => {
    if (!noteForSale) return;
    await markSaleChecked(noteForSale.id, Date.now(), 'Owner', note);
    setNoteForSale(null);
    await loadSummary();
  };

  const handleClose = () => {
    setShowCloseConfirm(true);
  };

  const confirmClose = async () => {
    setShowCloseConfirm(false);
    await endRegister();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <OfflineBanner />
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <View style={styles.brandIcon}>
              <Store size={22} color={theme.primary} strokeWidth={2} />
            </View>
            <View>
              <Text style={styles.brandTitle}>Thaan Store</Text>
              <Text style={styles.brandSub}>{todayLabel()}</Text>
            </View>
          </View>

          <View style={styles.headerRight}>
            <View
              style={[
                styles.statusBadge,
                registerOpen ? styles.statusOpen : styles.statusClosed,
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  registerOpen ? styles.dotOpen : styles.dotClosed,
                ]}
              />
              <Text
                style={[
                  styles.statusText,
                  registerOpen ? styles.statusTextOpen : styles.statusTextClosed,
                ]}
              >
                {registerOpen ? 'Open' : 'Closed'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/settings')}
              style={styles.settingsBtn}
            >
              <Settings size={20} color="#64748B" strokeWidth={2} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.userBar}>
          <Text style={styles.userText}>
            Logged in as: {isOwner ? 'Owner' : user?.name ?? 'Unknown'}
          </Text>
          <TouchableOpacity onPress={logout} style={styles.logoutBtn}>
            <LogOut size={16} color="#64748B" strokeWidth={2} />
            <Text style={styles.logoutText}>Lock</Text>
          </TouchableOpacity>
        </View>

        {activeRegister ? (
          <View style={styles.sessionCard}>
            <View style={styles.sessionHeader}>
              <Clock size={18} color="#64748B" strokeWidth={2} />
              <Text style={styles.sessionTitle}>Current Session</Text>
            </View>
            <Text style={styles.sessionTime}>
              Opened {formatDateTime(activeRegister.openedAt)}
            </Text>
            {activeRegister.openedBy ? (
              <Text style={styles.sessionBy}>by {activeRegister.openedBy}</Text>
            ) : null}
            <Text style={styles.sessionDuration}>
              Duration: {formatDuration(activeRegister.openedAt, activeRegister.closedAt)}
            </Text>
          </View>
        ) : (
          <View style={styles.closedCard}>
            <Lock size={20} color="#64748B" strokeWidth={2} />
            <Text style={styles.closedTitle}>No open register</Text>
            <Text style={styles.closedSub}>
              {lastSession?.closedAt
                ? `Last closed ${formatDateTime(lastSession.closedAt)}`
                : 'Open the register to start recording sales.'}
            </Text>
          </View>
        )}

        {!activeRegister && isOwner ? (
          <Text style={styles.gridHeading}>Last session summary</Text>
        ) : null}
        {activeRegister || isOwner ? (
        <View style={styles.summaryGrid}>
          <SummaryCard
            icon={<DollarSign size={20} color={theme.primary} strokeWidth={2} />}
            label="Sales Total"
            value={formatPKR(summary.totalValue)}
            tint={theme.soft}
          />
          <SummaryCard
            icon={<Receipt size={20} color={theme.profit} strokeWidth={2} />}
            label="Sales Count"
            value={String(summary.salesCount)}
            tint="#D1FAE5"
          />
          <SummaryCard
            icon={<Ruler size={20} color={theme.warning} strokeWidth={2} />}
            label="Meters Sold"
            value={`${summary.totalMeters.toFixed(1)} m`}
            tint="#FEF3C7"
          />
          {isOwner ? (
            <SummaryCard
              icon={<Store size={20} color="#64748B" strokeWidth={2} />}
              label="Thaans"
              value={String(summary.thaanCount)}
              tint="#F1F5F9"
            />
          ) : null}
          {isOwner ? (
            <SummaryCard
              icon={
                summary.totalProfit < 0 ? (
                  <TrendingDown size={20} color={theme.loss} strokeWidth={2} />
                ) : (
                  <TrendingUp size={20} color={theme.profit} strokeWidth={2} />
                )
              }
              label={summary.totalProfit >= 0 ? 'Profit' : summary.totalProfit === 0 ? 'Break-even' : 'Loss'}
              value={formatPKR(summary.totalProfit)}
              tint={summary.totalProfit >= 0 ? '#D1FAE5' : '#FEE2E2'}
            />
          ) : null}
          {isOwner && summary.oversoldCount > 0 ? (
            <SummaryCard
              icon={<AlertTriangle size={20} color={theme.loss} strokeWidth={2} />}
              label="Oversold"
              value={String(summary.oversoldCount)}
              tint="#FEE2E2"
            />
          ) : null}
        </View>
        ) : null}

        {oversoldSales.length > 0 ? (
          <View style={styles.needsAttentionSection}>
            <View style={styles.needsHeader}>
              <AlertTriangle size={18} color={theme.loss} strokeWidth={2} />
              <Text style={styles.needsTitle}>Needs Attention</Text>
              <Text style={styles.needsCount}>{oversoldSales.length}</Text>
            </View>
            <Text style={styles.needsSub}>
              These sales oversold their thaans.
            </Text>
            {oversoldSales.map((s) => {
              const thaan = oversoldThaans[s.thaanId];
              const overBy = Math.abs(s.remainingAfter);
              return (
                <View key={s.id} style={styles.oversoldItem}>
                <TouchableOpacity
                  style={styles.oversoldCard}
                  onPress={() =>
                    router.push({
                      pathname: '/receipt',
                      params: { saleId: s.id, thaanId: s.thaanId },
                    })
                  }
                  activeOpacity={0.7}
                >
                  <View style={styles.oversoldLeft}>
                    <View style={styles.oversoldIcon}>
                      <AlertTriangle size={14} color={theme.loss} strokeWidth={2} />
                    </View>
                    <View>
                      <Text style={styles.oversoldCloth}>
                        {thaan?.clothType ?? 'Unknown'}
                      </Text>
                      <Text style={styles.oversoldId}>{s.receiptNo}</Text>
                      <Text style={styles.oversoldTime}>
                        {formatDateTime(s.soldAt)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.oversoldRight}>
                    <Text style={styles.oversoldAmount}>
                      OVERSOLD by {formatMeters(overBy)}
                    </Text>
                    <Text style={styles.oversoldTotal}>{formatPKR(s.total)}</Text>
                  </View>
                </TouchableOpacity>
                {isOwner ? (
                  <TouchableOpacity
                    style={styles.markCheckedBtn}
                    onPress={() => setPinForSale(s)}
                    activeOpacity={0.7}
                  >
                    <ClipboardCheck size={14} color={theme.profit} strokeWidth={2} />
                    <Text style={styles.markCheckedText}>Mark as checked</Text>
                  </TouchableOpacity>
                ) : null}
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={styles.actions}>
          {registerOpen ? (
            <TouchableOpacity
              style={[styles.registerBtn, styles.btnClose, styles.registerBtnFull]}
              onPress={handleClose}
              activeOpacity={0.7}
            >
              <Lock size={22} color="#FFFFFF" strokeWidth={2} />
              <Text style={styles.registerBtnText}>Close Register</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.registerBtn, styles.btnOpen, styles.registerBtnFull]}
              onPress={startRegister}
              activeOpacity={0.7}
            >
              <Unlock size={22} color="#FFFFFF" strokeWidth={2} />
              <Text style={styles.registerBtnText}>Open Register</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      <Modal
        visible={showCloseConfirm}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCloseConfirm(false)}
      >
        <View style={styles.overlay}>
          <View style={styles.closeSheet}>
            <Text style={styles.closeSheetTitle}>Close Register?</Text>
            <Text style={styles.closeSheetSub}>
              Here is a summary of this session:
            </Text>

            <View style={styles.closeSummaryRow}>
              <Text style={styles.closeSummaryLabel}>Total Sales</Text>
              <Text style={styles.closeSummaryValue}>
                {formatPKR(summary.totalValue)}
              </Text>
            </View>
            <View style={styles.closeSummaryRow}>
              <Text style={styles.closeSummaryLabel}>Number of Sales</Text>
              <Text style={styles.closeSummaryValue}>
                {String(summary.salesCount)}
              </Text>
            </View>
            <View style={styles.closeSummaryRow}>
              <Text style={styles.closeSummaryLabel}>Meters Sold</Text>
              <Text style={styles.closeSummaryValue}>
                {summary.totalMeters.toFixed(1)} m
              </Text>
            </View>

            <View style={styles.closeActions}>
              <TouchableOpacity
                style={styles.closeCancelBtn}
                onPress={() => setShowCloseConfirm(false)}
              >
                <Text style={styles.closeCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.closeConfirmBtn}
                onPress={confirmClose}
              >
                <Lock size={18} color="#FFFFFF" strokeWidth={2} />
                <Text style={styles.closeConfirmText}>Close Register</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <OwnerPinModal
        visible={pinForSale !== null}
        title="Mark as checked"
        subtitle="Owner PIN required to mark a sale as checked"
        onVerified={() => {
          setNoteForSale(pinForSale);
          setPinForSale(null);
        }}
        onCancel={() => setPinForSale(null)}
      />

      <MarkCheckedModal
        visible={noteForSale !== null}
        receiptNo={noteForSale?.receiptNo ?? ''}
        onConfirm={handleMarkChecked}
        onCancel={() => setNoteForSale(null)}
      />
    </SafeAreaView>
  );
}

function SummaryCard({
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
    <View style={styles.summaryCard}>
      <View style={[styles.summaryIcon, { backgroundColor: tint }]}>
        {icon}
      </View>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  scroll: { padding: 20, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexShrink: 1,
    minWidth: 0,
  },
  brandIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  brandSub: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
  },
  statusOpen: { backgroundColor: '#D1FAE5' },
  statusClosed: { backgroundColor: '#F1F5F9' },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  dotOpen: { backgroundColor: theme.profit },
  dotClosed: { backgroundColor: '#94A3B8' },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: 'Inter-SemiBold',
  },
  statusTextOpen: { color: theme.profit },
  statusTextClosed: { color: '#64748B' },
  settingsBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  userText: {
    fontSize: 13,
    color: '#475569',
    fontFamily: 'Inter-Medium',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  logoutText: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-SemiBold',
  },
  sessionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sessionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  sessionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  sessionTime: {
    fontSize: 14,
    color: '#475569',
    fontFamily: 'Inter-Regular',
    marginBottom: 4,
  },
  sessionBy: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginBottom: 4,
  },
  sessionDuration: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Medium',
  },
  closedCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    gap: 6,
  },
  closedTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  closedSub: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    textAlign: 'center',
  },
  gridHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
    fontFamily: 'Inter-Bold',
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  oversoldItem: { marginBottom: 8 },
  markCheckedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#D1FAE5',
    marginTop: -2,
  },
  markCheckedText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.profit,
    fontFamily: 'Inter-Bold',
  },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 22,
  },
  summaryCard: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  summaryIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  summaryValue: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  summaryLabel: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
  needsAttentionSection: { marginBottom: 22 },
  needsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  needsTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.loss,
    fontFamily: 'Inter-Bold',
    flex: 1,
  },
  needsCount: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.loss,
    fontFamily: 'Inter-Bold',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  needsSub: {
    fontSize: 12,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    marginBottom: 12,
  },
  oversoldCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    marginBottom: 8,
  },
  oversoldLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  oversoldIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  oversoldCloth: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  oversoldId: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Medium',
    marginTop: 1,
  },
  oversoldTime: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    marginTop: 1,
  },
  oversoldRight: { alignItems: 'flex-end' },
  oversoldAmount: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.loss,
    fontFamily: 'Inter-Bold',
  },
  oversoldTotal: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    marginTop: 2,
  },
  actions: { gap: 12, marginBottom: 22 },
  registerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
    borderRadius: 14,
  },
  registerBtnFull: { width: '100%' },
  btnOpen: { backgroundColor: theme.primary },
  btnClose: { backgroundColor: theme.loss },
  registerBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.6)',
    justifyContent: 'center',
  },
  closeSheet: {
    backgroundColor: '#FFFFFF',
    margin: 24,
    borderRadius: 24,
    padding: 24,
  },
  closeSheetTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    marginBottom: 6,
  },
  closeSheetSub: {
    fontSize: 14,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginBottom: 16,
  },
  closeSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  closeSummaryLabel: {
    fontSize: 14,
    color: '#475569',
    fontFamily: 'Inter-Medium',
  },
  closeSummaryValue: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  closeActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 20,
  },
  closeCancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
  },
  closeCancelText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#64748B',
    fontFamily: 'Inter-Bold',
  },
  closeConfirmBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: theme.loss,
  },
  closeConfirmText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
});
