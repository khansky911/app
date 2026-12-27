import { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import {
  Check,
  Share2,
  User,
  ShieldCheck,
  Plus,
  CheckCircle,
  AlertTriangle,
  MessageCircle,
  Printer,
  ChevronLeft,
} from 'lucide-react-native';
import { getThaan, getSale, getCustomer, getShopSetting, listLedgerForCustomer } from '@/lib/database';
import { formatPKR, formatMeters, formatDateTime } from '@/lib/format';
import { computeProfit, profitLabel } from '@/lib/calc';
import { buildReceiptText, buildWhatsAppUrl, formatLength } from '@/lib/receipt';
import { useApp } from '@/context/AppContext';
import { openWhatsApp } from '@/context/AppContext';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import type { Thaan, Sale, Customer } from '@/lib/types';

export default function ReceiptScreen() {
  const router = useRouter();
  const { user } = useApp();
  const isOwner = user?.role === 'owner';
  const { saleId } = useLocalSearchParams<{ saleId?: string }>();

  const [thaan, setThaan] = useState<Thaan | null>(null);
  const [sale, setSale] = useState<Sale | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [shopName, setShopName] = useState<string | null>(null);
  const [shopPhone, setShopPhone] = useState<string | null>(null);
  const [customerBalanceAtSale, setCustomerBalanceAtSale] = useState<number | null>(null);
  const [showOwnerPin, setShowOwnerPin] = useState(false);
  const [showOwnerView, setShowOwnerView] = useState(false);

  const customerRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const ownerRef = useRef<React.ComponentRef<typeof View> | null>(null);

  const load = useCallback(async () => {
    if (!saleId) return;
    const s = await getSale(saleId);
    if (!s) return;
    setSale(s);
    const [t, c, name, phone] = await Promise.all([
      getThaan(s.thaanId),
      s.customerId ? getCustomer(s.customerId) : Promise.resolve(null),
      getShopSetting('shop_name'),
      getShopSetting('shop_phone'),
    ]);
    setThaan(t);
    setCustomer(c);
    setShopName(name);
    setShopPhone(phone);
    if (c) {
      try {
        const ledger = await listLedgerForCustomer(c.id);
        // Balance as at this sale: sum everything up to and including it.
        const atOrBefore = ledger.filter((l) => l.createdAt <= s.soldAt + 1);
        const bal = atOrBefore.reduce(
          (acc, l) =>
            acc + (l.kind === 'payment' ? -l.amount : l.amount),
          0
        );
        setCustomerBalanceAtSale(bal);
      } catch {
        setCustomerBalanceAtSale(null);
      }
    } else {
      setCustomerBalanceAtSale(null);
    }
  }, [saleId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!thaan || !sale) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.loadingWrap}>
          <Text style={styles.loadingText}>Loading receipt...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const profit = computeProfit(
    sale.price,
    sale.costPrice,
    sale.thaanSnapshotFloor,
    sale.meters
  );
  const oversold = sale.remainingAfter < 0;
  const overBy = Math.abs(sale.remainingAfter);
  const ownerInfoVisible = isOwner || showOwnerView;
  const { label: profitLabelText, color: profitLabelColor } = profitLabel(
    profit.totalProfit
  );

  const shareImage = async (
    ref: React.RefObject<React.ComponentRef<typeof View> | null>,
    label: string
  ) => {
    if (Platform.OS === 'web') {
      Alert.alert('Not available', 'Sharing is not available on web.');
      return;
    }
    try {
      if (!ref.current) {
        Alert.alert('Share failed', 'Receipt is not ready yet.');
        return;
      }
      const uri = await captureRef(ref, { format: 'png', quality: 1 });
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: `${label} ${sale.receiptNo}`,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert('Share failed', msg);
    }
  };

  const handleShareCustomer = () => shareImage(customerRef, 'Customer Receipt');

  const handleWhatsApp = () => {
    if (!sale) return;
    const text = buildReceiptText({
      thaan,
      sale,
      customer,
      shopName: shopName ?? 'Thaan Store',
    });
    openWhatsApp(buildWhatsAppUrl(text, customer?.phone ?? null));
  };

  const handlePrint = async () => {
    if (!sale) return;
    const text = buildReceiptText({
      thaan,
      sale,
      customer,
      shopName: shopName ?? 'Thaan Store',
    });
    try {
      const { printToFileAsync } = await import('expo-print');
      const { uri } = await printToFileAsync({ html: `<pre style="font-family: monospace; font-size: 12px;">${text.replace(/\n/g, '<br/>')}</pre>` });
      // Hook for Bluetooth thermal printers: pass `uri` to a native
      // print module (e.g. react-native-bluetooth-escpos-printer).
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf' });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      Alert.alert('Print failed', msg);
    }
  };

  const handleShareOwner = () => {
    if (!ownerInfoVisible) {
      setShowOwnerPin(true);
      return;
    }
    shareImage(ownerRef, 'Owner Receipt');
  };

  const handleNewSale = () => {
    router.replace({ pathname: '/sell', params: { thaanId: thaan.id } });
  };

  const handleDone = () => {
    router.replace('/(tabs)/thaans');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/thaans');
          }}
          activeOpacity={0.7}
        >
          <ChevronLeft size={22} color="#64748B" strokeWidth={2} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Receipt</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.successBanner}>
          <View style={styles.successIcon}>
            <Check size={32} color="#FFFFFF" strokeWidth={2.5} />
          </View>
          <Text style={styles.successTitle}>Sale Complete</Text>
          <Text style={styles.successSub}>{formatPKR(sale.total)}</Text>
        </View>

        {/* Hidden receipt cards for capture — off-screen but rendered */}
        <View style={styles.hiddenReceipts}>
          <View ref={customerRef} style={styles.receiptCard} collapsable={false}>
            <View style={styles.receiptHeader}>
              <Text style={styles.receiptTitle}>{shopName ?? 'Thaan Store'}</Text>
              <Text style={styles.receiptNo}>{sale.receiptNo}</Text>
            </View>
            <View style={styles.receiptDivider} />
            <ReceiptRow label="Date" value={formatDateTime(sale.soldAt)} />
            <ReceiptRow label="Cloth" value={sale.thaanSnapshotName} />
            {shopPhone ? (
              <ReceiptRow label="Shop phone" value={shopPhone} />
            ) : null}
            <View style={styles.receiptDivider} />
            <ReceiptRow label={sale.unit === 'gaz' ? 'Gaz' : 'Meters'} value={formatLength(sale.meters, sale.unit)} />
            <ReceiptRow label="Price / m" value={formatPKR(sale.price)} />
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalValue}>{formatPKR(sale.total)}</Text>
            </View>
            {sale.paymentType !== 'cash' ? (
              <>
                <ReceiptRow label="Paid" value={formatPKR(sale.amountPaid)} />
                <ReceiptRow
                  label="Udhaar due"
                  value={formatPKR(sale.total - sale.amountPaid)}
                />
                {customer ? (
                  <ReceiptRow label="Customer" value={customer.name} />
                ) : null}
              </>
            ) : null}
            {customer && customerBalanceAtSale !== null ? (
              <View style={styles.balanceDueBox}>
                <Text style={styles.balanceDueLabel}>
                  Total balance due: {formatPKR(customerBalanceAtSale)}
                </Text>
              </View>
            ) : null}
            <View style={styles.receiptDivider} />
            <Text style={styles.thankText}>Thank you for your business!</Text>
          </View>

          <View ref={ownerRef} style={styles.receiptCard} collapsable={false}>
            <View style={styles.ownerCopyBanner}>
              <ShieldCheck size={14} color="#FFFFFF" strokeWidth={2} />
              <Text style={styles.ownerCopyText}>
                Owner copy - do not share
              </Text>
            </View>
            {customer ? (
              <Text style={styles.ownerCustomerName}>
                Customer: {customer.name}
              </Text>
            ) : null}
            {oversold ? (
              <View style={styles.oversoldBanner}>
                <AlertTriangle size={18} color="#FFFFFF" strokeWidth={2} />
                <Text style={styles.oversoldText}>
                  OVERSOLD by {formatMeters(overBy)}
                </Text>
              </View>
            ) : null}
            <View style={styles.receiptHeader}>
              <Text style={styles.receiptTitle}>{shopName ?? 'Thaan Store'}</Text>
              <Text style={styles.receiptNo}>{sale.receiptNo}</Text>
            </View>
            <View style={styles.receiptDivider} />
            <ReceiptRow label="Date" value={formatDateTime(sale.soldAt)} />
            <ReceiptRow label="Sold by" value={sale.workerName} />
            <ReceiptRow label="Cloth" value={sale.thaanSnapshotName} />
            <View style={styles.receiptDivider} />
            <ReceiptRow label={sale.unit === 'gaz' ? 'Gaz' : 'Meters'} value={formatLength(sale.meters, sale.unit)} />
            <ReceiptRow label="Price / m" value={formatPKR(sale.price)} />
            <ReceiptRow label="Cost / m" value={formatPKR(sale.costPrice)} />
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total</Text>
              <Text style={styles.totalValue}>{formatPKR(sale.total)}</Text>
            </View>
            <View style={styles.receiptDivider} />
            <View style={styles.profitRow}>
              <Text style={styles.profitLabel}>{profitLabelText}</Text>
              <Text style={[styles.profitValue, { color: profitLabelColor }]}>
                {profit.totalProfit >= 0 ? '+' : ''}
                {formatPKR(profit.totalProfit)}
              </Text>
            </View>
            <View style={styles.receiptDivider} />
            <ReceiptRow
              label="Remaining"
              value={formatLength(sale.remainingAfter, sale.unit)}
              warn={oversold}
            />
            {sale.paymentType !== 'cash' ? (
              <>
                <View style={styles.receiptDivider} />
                <ReceiptRow label="Payment" value={sale.paymentType === 'credit' ? 'Full Udhaar' : 'Partial'} />
                <ReceiptRow label="Paid" value={formatPKR(sale.amountPaid)} />
                <ReceiptRow
                  label="Udhaar due"
                  value={formatPKR(sale.total - sale.amountPaid)}
                  warn
                />
              </>
            ) : null}
          </View>
        </View>

        {/* Owner view toggle (only shown if owner info is visible) */}
        {ownerInfoVisible ? (
          <View style={styles.ownerViewBanner}>
            <ShieldCheck size={16} color={theme.accent} strokeWidth={2} />
            <Text style={styles.ownerViewText}>Owner view unlocked</Text>
          </View>
        ) : null}

        {/* Four big action buttons */}
        <View style={styles.actionGrid}>
          <BigButton
            icon={<Share2 size={28} color="#FFFFFF" strokeWidth={2} />}
            label="Send to Customer"
            bgColor={theme.primary}
            onPress={handleShareCustomer}
          />
          <BigButton
            icon={<MessageCircle size={28} color="#FFFFFF" strokeWidth={2} />}
            label="WhatsApp Receipt"
            bgColor={theme.profit}
            onPress={handleWhatsApp}
          />
          <BigButton
            icon={<Printer size={28} color="#FFFFFF" strokeWidth={2} />}
            label="Print"
            bgColor="#475569"
            onPress={handlePrint}
          />
          <BigButton
            icon={<ShieldCheck size={28} color="#FFFFFF" strokeWidth={2} />}
            label="Send to Owner"
            bgColor="#7C3AED"
            onPress={handleShareOwner}
          />
          <BigButton
            icon={<Plus size={28} color={theme.accent} strokeWidth={2} />}
            label="New Sale"
            bgColor={theme.soft}
            onPress={handleNewSale}
            textColor={theme.accent}
          />
          <BigButton
            icon={<CheckCircle size={28} color="#FFFFFF" strokeWidth={2} />}
            label="Done"
            bgColor={theme.profit}
            onPress={handleDone}
          />
        </View>
      </ScrollView>

      <OwnerPinModal
        visible={showOwnerPin}
        title="Owner Receipt"
        subtitle="Owner PIN required to share the owner receipt"
        onVerified={() => {
          setShowOwnerPin(false);
          setShowOwnerView(true);
        }}
        onCancel={() => setShowOwnerPin(false)}
      />
    </SafeAreaView>
  );
}

function BigButton({
  icon,
  label,
  bgColor,
  onPress,
  textColor = '#FFFFFF',
}: {
  icon: React.ReactNode;
  label: string;
  bgColor: string;
  onPress: () => void;
  textColor?: string;
}) {
  return (
    <TouchableOpacity
      style={[styles.bigBtn, { backgroundColor: bgColor }]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      {icon}
      <Text style={[styles.bigBtnText, { color: textColor }]}>{label}</Text>
    </TouchableOpacity>
  );
}

function ReceiptRow({
  label,
  value,
  warn,
}: {
  label: string;
  value: string;
  warn?: boolean;
}) {
  return (
    <View style={styles.receiptRow}>
      <Text style={styles.receiptRowLabel}>{label}</Text>
      <Text
        style={[styles.receiptRowValue, warn && styles.receiptRowWarn]}
        numberOfLines={2}
      >
        {value}
      </Text>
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
    paddingHorizontal: 16,
    paddingVertical: 10,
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
  },
  headerSpacer: { width: 40 },
  scroll: { padding: 20, paddingBottom: 40 },
  successBanner: { alignItems: 'center', paddingVertical: 20, marginBottom: 8 },
  successIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: theme.profit,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  successTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  successSub: {
    fontSize: 28,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    marginTop: 4,
  },
  hiddenReceipts: {
    position: 'absolute',
    left: -9999,
    top: 0,
  },
  ownerViewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  ownerViewText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.accent,
    fontFamily: 'Inter-SemiBold',
  },
  actionGrid: { gap: 14 },
  bigBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 20,
    borderRadius: 16,
  },
  bigBtnText: {
    fontSize: 18,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  receiptCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    width: 320,
  },
  receiptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  receiptTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  receiptNo: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Medium',
    flexShrink: 1,
    flexWrap: 'nowrap',
  },
  receiptDivider: { height: 1, backgroundColor: '#F1F5F9', marginVertical: 12 },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
    paddingVertical: 4,
  },
  receiptRowLabel: {
    fontSize: 14,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
  },
  receiptRowValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    fontFamily: 'Inter-SemiBold',
    textAlign: 'right',
    flex: 1,
  },
  receiptRowWarn: { color: theme.loss },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  totalValue: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  profitRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 3,
  },
  profitLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#64748B',
    fontFamily: 'Inter-Bold',
  },
  profitValue: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  oversoldBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.loss,
    borderRadius: 10,
    paddingVertical: 10,
    marginBottom: 12,
  },
  oversoldText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  thankText: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    fontFamily: 'Inter-Regular',
    marginTop: 4,
  },
  balanceDueBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
    alignItems: 'center',
  },
  balanceDueLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.loss,
    fontFamily: 'Inter-Bold',
  },
  ownerCopyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#475569',
    borderRadius: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  ownerCopyText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  ownerCustomerName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
    marginBottom: 6,
  },
});
