import { View, Text, StyleSheet } from 'react-native';
import { TrendingUp, TrendingDown, Minus, AlertTriangle } from 'lucide-react-native';
import type { ProfitInfo } from '@/lib/types';
import { formatPKR } from '@/lib/format';

interface ProfitBadgeProps {
  profit: ProfitInfo;
  size?: 'small' | 'large';
}

export function ProfitBadge({ profit, size = 'small' }: ProfitBadgeProps) {
  const iconSize = size === 'large' ? 20 : 16;
  const paddingV = size === 'large' ? 12 : 8;
  const paddingH = size === 'large' ? 16 : 12;

  const icon =
    profit.level === 'loss' ? (
      <TrendingDown size={iconSize} color={profit.color} strokeWidth={2} />
    ) : profit.level === 'below_floor' ? (
      <AlertTriangle size={iconSize} color={profit.color} strokeWidth={2} />
    ) : profit.level === 'break_even' ? (
      <Minus size={iconSize} color={profit.color} strokeWidth={2} />
    ) : (
      <TrendingUp size={iconSize} color={profit.color} strokeWidth={2} />
    );

  const showPlus = profit.level === 'profit' || profit.level === 'below_floor';

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: profit.bgColor, paddingVertical: paddingV, paddingHorizontal: paddingH },
      ]}
    >
      {icon}
      <View style={styles.textWrap}>
        <Text
          style={[
            styles.profitValue,
            { color: profit.color, fontSize: size === 'large' ? 16 : 13 },
          ]}
        >
          {showPlus ? '+' : ''}
          {formatPKR(profit.profitPerMeter)}/m
        </Text>
        <Text
          style={[
            styles.profitLabel,
            { color: profit.color, fontSize: size === 'large' ? 12 : 10 },
          ]}
        >
          {profit.label}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
  },
  textWrap: { gap: 1 },
  profitValue: {
    fontWeight: '700',
    fontFamily: 'Inter-Bold',
  },
  profitLabel: {
    fontFamily: 'Inter-Medium',
  },
});
