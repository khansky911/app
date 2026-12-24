import type { Sale, ProfitInfo } from './types';

export function sumSoldMeters(sales: Sale[]): number {
  return sales.reduce((sum, s) => sum + s.meters, 0);
}

export function sumSalesValue(sales: Sale[]): number {
  return sales.reduce((sum, s) => sum + s.total, 0);
}

export function sumProfit(sales: Sale[]): number {
  return sales.reduce((sum, s) => sum + (s.price - s.costPrice) * s.meters, 0);
}

export function countOversold(sales: Sale[]): number {
  return sales.filter((s) => s.remainingAfter < 0).length;
}

export function countBelowFloor(sales: Sale[]): number {
  return sales.filter((s) => s.price < s.thaanSnapshotFloor).length;
}

export function computeRemaining(
  totalMeters: number,
  soldMeters: number
): number {
  return totalMeters - soldMeters;
}

export function computeProfit(
  price: number,
  costPrice: number,
  floorPrice: number,
  meters = 0
): ProfitInfo {
  const profitPerMeter = price - costPrice;
  const totalProfit = profitPerMeter * meters;

  if (profitPerMeter < 0) {
    return {
      level: 'loss',
      profitPerMeter,
      totalProfit,
      label: 'Loss',
      color: '#DC2626',
      bgColor: '#FEE2E2',
    };
  }

  if (profitPerMeter === 0) {
    return {
      level: 'break_even',
      profitPerMeter,
      totalProfit,
      label: 'Break-even',
      color: '#64748B',
      bgColor: '#F1F5F9',
    };
  }

  if (price < floorPrice) {
    return {
      level: 'below_floor',
      profitPerMeter,
      totalProfit,
      label: 'Below Floor',
      color: '#EA580C',
      bgColor: '#FFEDD5',
    };
  }

  return {
    level: 'profit',
    profitPerMeter,
    totalProfit,
    label: 'Profit',
    color: '#059669',
    bgColor: '#D1FAE5',
  };
}

export function profitLabel(amount: number): { label: string; color: string } {
  if (amount < 0) return { label: 'Loss', color: '#DC2626' };
  if (amount === 0) return { label: 'Break-even', color: '#64748B' };
  return { label: 'Profit', color: '#059669' };
}
