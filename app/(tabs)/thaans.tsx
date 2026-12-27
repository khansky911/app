import { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { theme } from '@/lib/theme';
import { useFocusEffect, useRouter } from 'expo-router';
import { Plus, Ruler, ChevronRight, PackageOpen, Search, Archive, ArchiveRestore } from 'lucide-react-native';
import { listActiveThaans, listArchivedThaans, listSalesForThaan, restoreThaan } from '@/lib/database';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useApp } from '@/context/AppContext';
import { formatPKR, formatMeters } from '@/lib/format';
import { computeRemaining, sumSoldMeters } from '@/lib/calc';
import type { Thaan, Sale } from '@/lib/types';

export default function ThaansScreen() {
  const router = useRouter();
  const { user } = useApp();
  const isOwner = user?.role === 'owner';
  const [thaans, setThaans] = useState<Array<Thaan & { remaining: number; sales: Sale[] }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [restoring, setRestoring] = useState<Thaan | null>(null);

  const load = useCallback(async () => {
    const list = showArchived ? await listArchivedThaans() : await listActiveThaans();
    const enriched = await Promise.all(
      list.map(async (t) => {
        const sales = await listSalesForThaan(t.id);
        return { ...t, sales, remaining: computeRemaining(t.totalMeters, sumSoldMeters(sales)) };
      })
    );
    setThaans(enriched);
    setLoading(false);
  }, [showArchived]);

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

  const openThaan = (id: string) => {
    router.push(`/thaan/${id}`);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>{showArchived ? 'Archived Thaans' : 'Thaans'}</Text>
          <Text style={styles.subtitle}>
            {showArchived ? `${thaans.length} archived` : `${thaans.length} in stock`}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={styles.scanBtn}
            onPress={() => router.push('/(tabs)/scan')}
          >
            <Search size={18} color={theme.accent} strokeWidth={2} />
            <Text style={styles.scanBtnText}>Scan</Text>
          </Pressable>
          <Pressable
            style={styles.addBtn}
            onPress={() => router.push('/thaan/new')}
          >
            <Plus size={18} color="#FFFFFF" strokeWidth={2} />
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        </View>
      </View>

      {isOwner ? (
        <View style={styles.filterRow}>
          <Pressable
            style={[styles.filterBtn, !showArchived && styles.filterBtnActive]}
            onPress={() => setShowArchived(false)}
          >
            <Text style={[styles.filterBtnText, !showArchived && styles.filterBtnTextActive]}>
              Active
            </Text>
          </Pressable>
          <Pressable
            style={[styles.filterBtn, showArchived && styles.filterBtnActive]}
            onPress={() => setShowArchived(true)}
          >
            <Archive size={14} color={showArchived ? '#FFFFFF' : '#64748B'} strokeWidth={2} />
            <Text style={[styles.filterBtnText, showArchived && styles.filterBtnTextActive]}>
              Archived
            </Text>
          </Pressable>
        </View>
      ) : null}

      <FlatList
        data={thaans}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        ListEmptyComponent={
          loading ? undefined : (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <PackageOpen size={40} color="#94A3B8" strokeWidth={1.5} />
              </View>
              <Text style={styles.emptyTitle}>No thaans yet</Text>
              <Text style={styles.emptyText}>
                Tap the + button below to add your first cloth roll.
              </Text>
            </View>
          )
        }
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            onPress={() => openThaan(item.id)}
            activeOpacity={0.7}
          >
            <View style={styles.cardLeft}>
              <View style={styles.cardIcon}>
                <Ruler size={18} color={theme.accent} strokeWidth={2} />
              </View>
              <View style={styles.cardInfo}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.clothType}
                </Text>
                <Text style={styles.cardId} numberOfLines={1} ellipsizeMode="middle">
                  {item.id}
                </Text>
                <View style={styles.cardMetaRow}>
                  <Text style={styles.cardMeta}>
                    {formatMeters(item.remaining)} left
                  </Text>
                  {item.remaining < 0 ? (
                    <View style={styles.overBadge}>
                      <Text style={styles.overBadgeText}>Over-sold</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
            {showArchived ? (
              <TouchableOpacity
                style={styles.restoreBtn}
                onPress={(e) => {
                  e.stopPropagation();
                  setRestoring(item);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <ArchiveRestore size={16} color={theme.profit} strokeWidth={2} />
                <Text style={styles.restoreBtnText}>Restore</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.cardRight}>
                <Text style={styles.cardPrice}>{formatPKR(item.maxPrice)}</Text>
                <Text style={styles.cardPriceLabel}>max / m</Text>
                <ChevronRight size={18} color="#CBD5E1" strokeWidth={2} />
              </View>
            )}
          </TouchableOpacity>
        )}
      />

      <ConfirmDialog
        visible={restoring !== null}
        title="Restore Thaan?"
        message={
          restoring
            ? `${restoring.clothType} will return to active stock and become available for scan and sell again.`
            : ''
        }
        confirmLabel="Restore"
        onConfirm={async () => {
          if (restoring) {
            await restoreThaan(restoring.id);
            setRestoring(null);
            await load();
          }
        }}
        onCancel={() => setRestoring(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.bg },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
  },
  title: {
    fontSize: 26,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
    marginTop: 2,
  },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: theme.soft,
  },
  scanBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.accent,
    fontFamily: 'Inter-SemiBold',
  },
  list: { paddingHorizontal: 20, paddingBottom: 40 },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterBtnActive: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  filterBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
    fontFamily: 'Inter-SemiBold',
  },
  filterBtnTextActive: { color: '#FFFFFF' },
  restoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#D1FAE5',
    flexShrink: 0,
    marginLeft: 8,
  },
  restoreBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.profit,
    fontFamily: 'Inter-SemiBold',
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: theme.primary,
  },
  addBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
    fontFamily: 'Inter-SemiBold',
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
  card: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardInfo: { flex: 1, minWidth: 0 },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  cardId: {
    fontSize: 12,
    color: '#94A3B8',
    fontFamily: 'Inter-Medium',
    marginTop: 2,
  },
  cardMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  cardMeta: {
    fontSize: 13,
    color: '#64748B',
    fontFamily: 'Inter-Regular',
  },
  overBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  overBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.loss,
    fontFamily: 'Inter-Bold',
  },
  cardRight: { alignItems: 'flex-end', gap: 2, flexShrink: 0, marginLeft: 8 },
  cardPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    fontFamily: 'Inter-Bold',
  },
  cardPriceLabel: {
    fontSize: 11,
    color: '#94A3B8',
    fontFamily: 'Inter-Regular',
  },
});
