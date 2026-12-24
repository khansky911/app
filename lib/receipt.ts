import type { Thaan, Sale, Customer, LengthUnit } from './types';
import { formatPKR, formatMeters, formatDateTime } from './format';

const GAZ_TO_METERS = 0.9144;

export function metersToUnit(m: number, unit: LengthUnit): number {
  return unit === 'gaz' ? m / GAZ_TO_METERS : m;
}

export function formatLength(m: number, unit: LengthUnit): string {
  const val = metersToUnit(m, unit);
  const decimals = unit === 'gaz' ? 1 : 2;
  return `${val.toFixed(decimals).replace(/\.?0+$/, '')} ${unit === 'gaz' ? 'gaz' : 'm'}`;
}

export function buildReceiptText(input: {
  thaan: Thaan | null;
  sale: Sale;
  customer?: Customer | null;
  shopName?: string;
}): string {
  const { thaan, sale, customer, shopName } = input;
  const oversold = sale.remainingAfter < 0;
  const lines: string[] = [
    `*${shopName ?? 'Thaan Store'} RECEIPT*`,
    '',
    `Receipt No: ${sale.receiptNo}`,
    `Date: ${formatDateTime(sale.soldAt)}`,
    `Sold by: ${sale.workerName}`,
    `Thaan ID: ${thaan?.id ?? '-'}`,
    `Cloth: ${sale.thaanSnapshotName}`,
    '',
    `Length sold: ${formatLength(sale.meters, sale.unit)}`,
    `Price per meter: ${formatPKR(sale.price)}`,
    `*Total: ${formatPKR(sale.total)}*`,
    '',
  ];
  if (sale.paymentType === 'cash') {
    lines.push('Payment: Full Cash');
  } else {
    lines.push(
      `Payment: ${sale.paymentType === 'credit' ? 'Udhaar (Credit)' : 'Partial'}`,
      `Paid: ${formatPKR(sale.amountPaid)}`,
      `*Udhaar due: ${formatPKR(sale.total - sale.amountPaid)}*`
    );
    if (customer) {
      lines.push(`Customer: ${customer.name}`);
      if (customer.phone) lines.push(`Customer phone: ${customer.phone}`);
    }
  }
  lines.push('', `Remaining on roll: ${formatLength(sale.remainingAfter, sale.unit)}`);
  if (oversold) {
    const overBy = Math.abs(sale.remainingAfter);
    lines.push('', `*WARNING: OVERSOLD by ${formatLength(overBy, sale.unit)}*`);
  }
  lines.push('', 'Thank you for your business!');
  return lines.join('\n');
}

export function buildWhatsAppUrl(text: string, phone?: string | null): string {
  const encoded = encodeURIComponent(text);
  const clean = phone ? phone.replace(/[^0-9]/g, '') : '';
  if (clean) {
    return `https://wa.me/${clean}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
