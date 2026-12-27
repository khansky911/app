import { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  X,
  Ruler,
  DollarSign,
  ShoppingCart,
  AlertTriangle,
  Lock,
} from 'lucide-react-native';
import { useApp } from '@/context/AppContext';
import {
  getThaan,
  checkoutSale,
  listSalesForThaan,
  listCustomers,
  getCustomerBalance,
  getShopSetting,
  nextReceiptNumber,
} from '@/lib/database';
import * as Crypto from 'expo-crypto';
import { formatPKR, formatMeters, formatAmountInput, parseAmountInput } from '@/lib/format';
import { computeRemaining, computeProfit, sumSoldMeters } from '@/lib/calc';
import { ProfitBadge } from '@/components/ProfitBadge';
import { OwnerPinModal } from '@/components/OwnerPinModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { theme } from '@/lib/theme';
import type { Thaan, Sale, CustomerWithBalance, PaymentType, LengthUnit } from '@/lib/types';

const GAZ_TO_METERS = 0.9144;

export default function SellScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ thaanId?: string }>();
  const { activeRegister, user } = useApp();
  const isOwner = user?.role === 'owner';

  const [thaan, setThaan] = useState<Thaan | null>(null);
  const [existingSales, setExistingSales] = useState<Sale[]>([]);
  const [meters, setMeters] = useState('');
  const [price, setPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showOwnerPin, setShowOwnerPin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [unit, setUnit] = useState<LengthUnit>('meters');
  const [paymentType, setPaymentType] = useState<PaymentType>('cash');
  const [customers, setCustomers] = useState<CustomerWithBalance[]>([]);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [amountPaid, setAmountPaid] = useState('');
  const [showCreditWarn, setShowCreditWarn] = useState(false);

  const load = useCallback(async () => {
    if (!params.thaanId) return;
    const [t, s, cs, u] = await Promise.all([
      getThaan(params.thaanId),
      listSalesForThaan(params.thaanId),
      listCustomers(),
      getShopSetting('unit'),
    ]);
    setThaan(t);
    setExistingSales(s);
    setCustomers(cs);
    if (u === 'gaz' || u === 'meters') setUnit(u);
  }, [params.thaanId]);

  useEffect(() => {
    load();
  }, [load]);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const fieldYs = useRef<Record<string, number>>({});
  const inputRefs = useRef<Record<string, React.ComponentRef<typeof TextInput> | null>>({});

  if (!params.thaanId) {
    return <NoSelectionScreen />;
  }

  if (!thaan) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <View style={styles.loadingWrap}>
          <Text style={styles.loadingText}>Loading thaan...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const enteredNum = parseFloat(meters) || 0;
  const priceNum = parseFloat(parseAmountInput(price)) || 0;
  // Stock is stored in meters; gaz input is converted for stock math
  const metersNum = unit === 'gaz' ? enteredNum * GAZ_TO_METERS : enteredNum;
  const total = metersNum * priceNum;
  const rawPaid = paymentType === 'cash' ? total : parseFloat(parseAmountInput(amountPaid)) || 0;
  const remainingBefore = computeRemaining(thaan.totalMeters, sumSoldMeters(existingSales));
  const remainingAfter = remainingBefore - metersNum;
  const profit = computeProfit(priceNum, thaan.costPrice, thaan.floorPrice);
  const registerClosed = !activeRegister;
  const belowFloor = priceNum < thaan.floorPrice;
  const isLoss = priceNum < thaan.costPrice;
  const selectedCustomer = customers.find((c) => c.id === customerId) ?? null;
  const creditDue = paymentType === 'cash' ? 0 : Math.max(0, total - rawPaid);
  const overLimit =
    selectedCustomer !== null &&
    selectedCustomer.creditLimit > 0 &&
    selectedCustomer.balance + creditDue > selectedCustomer.creditLimit;
  // Full Udhaar: paid = 0 is valid. Partial: paid must be > 0 and <= total.
  const paidInvalid =
    paymentType === 'partial' &&
    amountPaid.trim() !== '' &&
    (rawPaid <= 0 || rawPaid > total);
  const paidIncomplete = paymentType === 'partial' && (amountPaid.trim() === '' || rawPaid <= 0);

  const canSell =
    enteredNum > 0 &&
    priceNum > 0 &&
    !registerClosed &&
    !belowFloor &&
    (paymentType === 'cash' ||
     paymentType === 'credit' ||
     (paymentType === 'partial' && !paidInvalid && !paidIncomplete));

  // Tells the worker exactly why Complete Sale is not clickable yet.
  const sellBlocker = registerClosed
    ? 'Open the register first'
    : enteredNum <= 0
      ? `Enter ${unit === 'gaz' ? 'gaz' : 'meters'} to sell`
      : priceNum <= 0
        ? 'Enter a price per meter'
        : paidInvalid
          ? 'Amount paid must be more than 0 and not over the total'
          : paidIncomplete
            ? 'Enter the amount being paid now'
            : null;

  const recordFieldY = (key: string) => (e: { nativeEvent: { layout: { y: number } } }) => {
    fieldYs.current[key] = e.nativeEvent.layout.y;
  };
  const scrollToField = (key: string) => {
    const fieldY = fieldYs.current[key];
    const cardY = fieldYs.current.formCard ?? 0;
    if (fieldY != null) {
      scrollRef.current?.scrollTo({ y: Math.max(0, cardY + fieldY - 120), animated: true });
    }
  };
  const focusField = (key: string) => () => {
    scrollToField(key);
    // Re-scroll after layout settles so the field clears the keyboard
    setTimeout(() => scrollToField(key), 250);
  };

  const completeSale = async () => {
    if (!thaan || !user || saving) return;
    setSaving(true);
    try {
      const receiptNo = await nextReceiptNumber();
      const sale: Sale = {
        id: Crypto.randomUUID(),
        receiptNo,
        thaanId: thaan.id,
        meters: metersNum,
        price: priceNum,
        total,
        costPrice: thaan.costPrice,
        remainingAfter,
        workerId: user.id,
        workerName: user.name,
        soldAt: Date.now(),
        thaanSnapshotName: thaan.clothType,
        thaanSnapshotCost: thaan.costPrice,
        thaanSnapshotFloor: thaan.floorPrice,
        thaanSnapshotMax: thaan.maxPrice,
        checkedAt: null,
        checkedBy: null,
        checkNote: null,
        paymentType,
        amountPaid: paymentType === 'cash' ? total : rawPaid,
        customerId: paymentType === 'cash' ? null : customerId,
        unit,
      };
      await checkoutSale({ sale, customerId: sale.customerId, amountPaid: sale.amountPaid });
      router.replace({
        pathname: '/receipt',
        params: { saleId: sale.id, thaanId: thaan.id },
      });
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : 'Could not save the sale. Try again.');
    }
  };

  const handleSell = () => {
    setError(null);
    if (registerClosed) {
      setError('Open the register first from the Register tab.');
      return;
    }
    if (enteredNum <= 0) {
      setError(`Enter ${unit === 'gaz' ? 'gaz' : 'meters'} to sell.`);
      return;
    }
    if (priceNum <= 0) {
      setError('Enter a price per meter.');
      return;
    }
    if (paymentType !== 'cash' && !customerId) {
      setError('Pick a customer for credit (Udhaar) sales.');
      return;
    }
    if (paidInvalid) {
      setError('Amount paid must be greater than zero and not more than the total.');
      return;
    }
    if (paidIncomplete) {
      setError('Enter the amount the customer is paying now.');
      return;
    }
    if (belowFloor) {
      setShowOwnerPin(true);
      return;
    }
    if (overLimit) {
      setShowCreditWarn(true);
      return;
    }
    completeSale();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.flex}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)/index');
            }}
            style={styles.closeBtn}
          >
            <X size={22} color="#64748B" strokeWidth={2} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Sell</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        >
          <View style={styles.thaanCard}>
            <View style={styles.thaanCardRow}>
              <View style={styles.thaanIcon}>
                <Ruler size={18} color={theme.primary} strokeWidth={2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.thaanName}>{thaan.clothType}</Text>
                <Text style={styles.thaanId}>{thaan.id}</Text>
              </View>
              <View style={styles.thaanStock}>
                <Text style={styles.thaanStockValue}>
                  {formatMeters(remainingBefore)}
                </Text>
                <Text style={styles.thaanStockLabel}>left</Text>
              </View>
            </View>
            <View style={styles.priceRow}>
              <PriceHint
                label="Floor"
                value={formatPKR(thaan.floorPrice)}
                color={theme.loss}
              />
              <PriceHint
                label="Listed"
                value={formatPKR(thaan.maxPrice)}
                color={theme.profit}
              />
              {isOwner ? (
                <PriceHint
                  label="Cost"
                  value={formatPKR(thaan.costPrice)}
                  color="#64748B"
                />
              ) : (
                <View style={styles.priceHint} />
              )}
            </View>
          </View>

          <View style={styles.formCard} onLayout={recordFieldY('formCard')}>
            <View style={styles.unitToggle}>
              {(['meters', 'gaz'] as LengthUnit[]).map((u) => (
                <TouchableOpacity
                  key={u}
                  style={[styles.unitBtn, unit === u && styles.unitBtnActive]}
                  onPress={() => setUnit(u)}
                >
                  <Text
                    style={[
                      styles.unitBtnText,
                      unit === u && styles.unitBtnTextActive,
                    ]}
                  >
                    {u === 'gaz' ? 'Gaz' : 'Meters'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.field} onLayout={recordFieldY('meters')}>
              <View style={styles.fieldLabelRow}>
                <Ruler size={18} color={theme.warning} strokeWidth={2} />
                <Text style={styles.fieldLabel}>
                  {unit === 'gaz' ? 'Gaz to sell' : 'Meters to sell'}
                </Text>
              </View>
              <View style={styles.inputWrap}>
                <TextInput
                  ref={(r) => {
                    inputRefs.current.meters = r;
                  }}
                  style={styles.input}
                  value={meters}
                  onChangeText={setMeters}
                  onFocus={focusField('meters')}
                  keyboardType="decimal-pad"
                  placeholder="e.g. 2.5"
                  placeholderTextColor="#CBD5E1"
                />
                <Text style={styles.suffix}>{unit === 'gaz' ? 'gaz' : 'm'}</Text>
              </View>
              {unit === 'gaz' && enteredNum > 0 ? (
                <Text style={styles.unitHint}>
                  = {formatMeters(metersNum)}
                </Text>
              ) : null}
            </View>

            <View style={styles.field} onLayout={recordFieldY('price')}>
              <View style={styles.fieldLabelRow}>
                <DollarSign size={18} color={theme.primary} strokeWidth={2} />
                <Text style={styles.fieldLabel}>Price per meter</Text>
              </View>
              <View style={styles.inputWrap}>
                <TextInput
                  ref={(r) => {
                    inputRefs.current.price = r;
                  }}
                  style={styles.input}
                  value={price}
                  onChangeText={(v) => setPrice(formatAmountInput(v))}
                  onFocus={focusField('price')}
                  keyboardType="numeric"
                  placeholder="e.g. 450"
                  placeholderTextColor="#CBD5E1"
                />
                <Text style={styles.suffix}>Rs/m</Text>
              </View>
            </View>

            {metersNum > 0 && priceNum > 0 ? (
              <View
                style={styles.totalBox}
                onLayout={recordFieldY('totalBox')}
              >
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>{formatPKR(total)}</Text>
              </View>
            ) : null}

            <View style={styles.field} onLayout={recordFieldY('payment')}>
              <View style={styles.fieldLabelRow}>
                <DollarSign size={18} color={theme.profit} strokeWidth={2} />
                <Text style={styles.fieldLabel}>Payment</Text>
              </View>
              <View style={styles.payRow}>
                {(
                  [
                    { key: 'cash', label: 'Full Cash' },
                    { key: 'credit', label: 'Full Udhaar' },
                    { key: 'partial', label: 'Partial' },
                  ] as { key: PaymentType; label: string }[]
                ).map((p) => (
                  <TouchableOpacity
                    key={p.key}
                    style={[
                      styles.payBtn,
                      paymentType === p.key && styles.payBtnActive,
                    ]}
                    onPress={() => setPaymentType(p.key)}
                  >
                    <Text
                      style={[
                        styles.payBtnText,
                        paymentType === p.key && styles.payBtnTextActive,
                      ]}
                    >
                      {p.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              {paymentType !== 'cash' ? (
                <View style={{ gap: 10 }}>
                  <Text style={styles.subLabel}>Customer (Khata)</Text>
                  <View style={styles.customerRow}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      {customers.length === 0 ? (
                        <Text style={styles.noCustomerText}>
                          No customers yet — add one in the Khata tab.
                        </Text>
                      ) : (
                        customers.map((c) => (
                          <TouchableOpacity
                            key={c.id}
                            style={[
                              styles.customerChip,
                              customerId === c.id && styles.customerChipActive,
                            ]}
                            onPress={() =>
                              setCustomerId(customerId === c.id ? null : c.id)
                            }
                          >
                            <Text
                              style={[
                                styles.customerChipText,
                                customerId === c.id &&
                                  styles.customerChipTextActive,
                              ]}
                            >
                              {c.name}
                            </Text>
                          </TouchableOpacity>
                        ))
                      )}
                    </ScrollView>
                  </View>
                  {paymentType === 'partial' ? (
                    <View onLayout={recordFieldY('amountPaid')}>
                      <Text style={styles.subLabel}>Amount paid now</Text>
                      <View style={styles.inputWrap}>
                        <TextInput
                          ref={(r) => {
                            inputRefs.current.amountPaid = r;
                          }}
                          style={styles.input}
                          value={amountPaid}
                          onChangeText={(v) => setAmountPaid(formatAmountInput(v))}
                          onFocus={focusField('amountPaid')}
                          keyboardType="numeric"
                          placeholder="e.g. 2,000"
                          placeholderTextColor="#CBD5E1"
                        />
                        <Text style={styles.suffix}>Rs</Text>
                      </View>
                      {creditDue > 0 ? (
                        <Text style={styles.unitHint}>
                          Udhaar (remaining): {formatPKR(creditDue)}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                  {selectedCustomer && creditDue > 0 ? (
                    <Text style={styles.creditHint}>
                      {selectedCustomer.name} will owe{' '}
                      {formatPKR(Math.max(0, selectedCustomer.balance + creditDue))}
                      {selectedCustomer.balance < 0
                        ? ` (advance ${formatPKR(Math.abs(selectedCustomer.balance))} adjusted)`
                        : ''}
                      {overLimit ? ' — OVER CREDIT LIMIT' : ''}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>

            {metersNum > 0 && priceNum > 0 && isOwner ? (
              <View style={styles.profitBox}>
                <Text style={styles.profitBoxLabel}>Profit / m</Text>
                <ProfitBadge profit={profit} size="large" />
              </View>
            ) : null}

            {belowFloor && priceNum > 0 ? (
              <View style={styles.warnBox}>
                <AlertTriangle size={18} color={theme.loss} strokeWidth={2} />
                <Text style={styles.warnText}>
                  Price is below floor price ({formatPKR(thaan.floorPrice)}/m).
                  Owner PIN required to approve this sale.
                </Text>
              </View>
            ) : null}

            {isOwner && isLoss && priceNum > 0 && !belowFloor ? (
              <View style={styles.lossBox}>
                <AlertTriangle size={18} color={theme.loss} strokeWidth={2} />
                <Text style={styles.warnText}>
                  Selling at a LOSS. Cost is {formatPKR(thaan.costPrice)}/m.
                </Text>
              </View>
            ) : null}

            {remainingAfter < 0 && metersNum > 0 ? (
              <View style={styles.warnBoxSoft}>
                <AlertTriangle size={18} color={theme.warning} strokeWidth={2} />
                <Text style={styles.warnTextSoft}>
                  This will over-sell the roll ({formatMeters(remainingAfter)}).
                  You can still proceed.
                </Text>
              </View>
            ) : null}

            {registerClosed ? (
              <View style={styles.warnBox}>
                <Lock size={18} color={theme.loss} strokeWidth={2} />
                <Text style={styles.warnText}>
                  Register is closed. Open it from the Register tab to start
                  selling.
                </Text>
              </View>
            ) : null}

            {error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}
          </View>
        </ScrollView>

        <View style={styles.bottomBar}>
          {!canSell && !belowFloor && sellBlocker ? (
            <Text style={styles.sellBlockerText}>{sellBlocker}</Text>
          ) : null}
          <TouchableOpacity
            style={[styles.sellBtn, !canSell && !belowFloor && styles.sellBtnDisabled]}
            onPress={handleSell}
            disabled={saving}
            activeOpacity={0.7}
          >
            <ShoppingCart size={20} color="#FFFFFF" strokeWidth={2} />
            <Text style={styles.sellBtnText}>
              {saving ? 'Saving...' : belowFloor ? 'Approve with Owner PIN' : 'Complete Sale'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <OwnerPinModal
        visible={showOwnerPin}
        title="Approve Below-Floor Sale"
        subtitle={`Price ${formatPKR(priceNum)}/m is below floor ${formatPKR(thaan.floorPrice)}/m`}
        onVerified={() => {
          setShowOwnerPin(false);
          if (overLimit) {
            setShowCreditWarn(true);
            return;
          }
          completeSale();
        }}
        onCancel={() => setShowOwnerPin(false)}
      />

      <ConfirmDialog
        visible={showCreditWarn}
        title="Over Credit Limit"
        message={`${selectedCustomer?.name ?? 'This customer'} will exceed their credit limit. Record this Udhaar sale anyway?`}
        confirmLabel="Record Udhaar"
        danger
        onConfirm={() => {
          setShowCreditWarn(false);
          completeSale();
        }}
        onCancel={() => setShowCreditWarn(false)}
      />
    </SafeAreaView>
  );
}

function NoSelectionScreen() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/index');
          }}
          style={styles.closeBtn}
        >
          <X size={22} color="#64748B" strokeWidth={2} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Sell</Text>
        <View style={{ width: 40 }} />
      </View>
      <View style={styles.emptyWrap}>
        <View style={styles.emptyIcon}>
          <ShoppingCart size={40} color="#94A3B8" strokeWidth={1.5} />
        </View>
        <Text style={styles.emptyTitle}>Select a Thaan first</Text>
        <Text style={styles.emptyText}>
          Open a thaan from the Thaans tab or scan its QR code, then tap Sell.
        </Text>
        <TouchableOpacity
          style={styles.emptyBtn}
          onPress={() => router.push('/(tabs)/thaans')}
        >
          <Text style={styles.emptyBtnText}>Go to Thaans</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

function PriceHint({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.priceHint}>
      <Text style={[styles.priceHintLabel, { color }]}>{label}</Text>
      <Text style={[styles.priceHintValue, { color }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F8FAFC' },
  flex: { flex: 1 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { color: '#64748B', fontFamily: 'Inter-Regular' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  closeBtn: {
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
  scroll: { padding: 20, paddingBottom: 100 },
  thaanCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  thaanCardRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thaanIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thaanName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  thaanId: {
    fontSize: 12,
    color: '#94A3B8',
    fontFamily: 'Inter-Medium',
    marginTop: 2,
  },
  thaanStock: { alignItems: 'flex-end' },
  thaanStockValue: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.profit,
    fontFamily: 'Inter-Bold',
  },
  thaanStockLabel: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
  },
  priceRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  priceHint: { flex: 1, alignItems: 'center' },
  priceHintLabel: { fontSize: 11, fontFamily: 'Inter-Regular' },
  priceHintValue: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
    marginTop: 2,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 16,
  },
  field: { gap: 8 },
  unitToggle: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  unitBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  unitBtnActive: { backgroundColor: '#FFFFFF' },
  unitBtnText: {
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
    color: '#64748B',
  },
  unitBtnTextActive: { color: '#0F172A' },
  unitHint: {
    fontSize: 12,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
  },
  payRow: { flexDirection: 'row', gap: 8 },
  payBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  payBtnActive: { backgroundColor: theme.primary },
  payBtnText: {
    fontSize: 12,
    fontFamily: 'Inter-SemiBold',
    color: '#475569',
  },
  payBtnTextActive: { color: '#FFFFFF' },
  subLabel: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Medium',
  },
  customerRow: { maxHeight: 44 },
  customerChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  customerChipActive: { backgroundColor: theme.soft, borderColor: theme.primary },
  customerChipText: {
    fontSize: 13,
    fontFamily: 'Inter-SemiBold',
    color: '#475569',
  },
  customerChipTextActive: { color: theme.primary },
  noCustomerText: {
    fontSize: 13,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
    paddingVertical: 8,
  },
  creditHint: {
    fontSize: 12,
    color: theme.warning,
    fontFamily: 'Inter-SemiBold',
  },
  fieldLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
    fontFamily: 'Inter-SemiBold',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 16,
    color: '#0F172A',
    fontFamily: 'Inter-Regular',
  },
  suffix: {
    fontSize: 13,
    color: '#94A3B8',
    fontFamily: 'Inter-Medium',
  },
  totalBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#475569',
    fontFamily: 'Inter-SemiBold',
  },
  totalValue: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  profitBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  profitBoxLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#475569',
    fontFamily: 'Inter-SemiBold',
  },
  warnBox: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    padding: 14,
  },
  lossBox: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: '#FEE2E2',
    borderRadius: 12,
    padding: 14,
  },
  warnText: {
    flex: 1,
    fontSize: 13,
    color: theme.loss,
    lineHeight: 19,
    fontFamily: 'Inter-Medium',
  },
  warnBoxSoft: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    padding: 14,
  },
  warnTextSoft: {
    flex: 1,
    fontSize: 13,
    color: theme.warning,
    lineHeight: 19,
    fontFamily: 'Inter-Medium',
  },
  errorBox: { backgroundColor: '#FEE2E2', borderRadius: 10, padding: 12 },
  errorText: { color: theme.loss, fontSize: 14, fontFamily: 'Inter-Medium' },
  bottomBar: {
    padding: 20,
    paddingBottom: 30,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E8DED6',
  },
  sellBlockerText: {
    fontSize: 13,
    color: '#B45309',
    fontFamily: 'Inter-SemiBold',
    textAlign: 'center',
    marginBottom: 8,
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
  sellBtnDisabled: { opacity: 0.5 },
  sellBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
    lineHeight: 20,
    fontFamily: 'Inter-Regular',
  },
  emptyBtn: {
    marginTop: 20,
    backgroundColor: theme.primary,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 14,
  },
  emptyBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
});
