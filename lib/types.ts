export interface Thaan {
  id: string;
  clothType: string;
  totalMeters: number;
  costPrice: number;
  floorPrice: number;
  maxPrice: number;
  createdAt: number;
  archived: boolean;
  archivedAt: number | null;
}

export interface Worker {
  id: string;
  name: string;
  pinHash: string;
  pinSalt: string;
  createdAt: number;
  isActive: boolean;
}

export type PaymentType = 'cash' | 'credit' | 'partial';
export type LengthUnit = 'meters' | 'gaz';

export interface Sale {
  id: string;
  receiptNo: string;
  thaanId: string;
  meters: number;
  price: number;
  total: number;
  costPrice: number;
  remainingAfter: number;
  workerId: string;
  workerName: string;
  soldAt: number;
  thaanSnapshotName: string;
  thaanSnapshotCost: number;
  thaanSnapshotFloor: number;
  thaanSnapshotMax: number;
  checkedAt: number | null;
  checkedBy: string | null;
  checkNote: string | null;
  paymentType: PaymentType;
  amountPaid: number;
  customerId: string | null;
  unit: LengthUnit;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  creditLimit: number;
  createdAt: number;
}

export type LedgerEntryKind = 'credit_sale' | 'payment' | 'adjustment';

export interface CustomerLedgerEntry {
  id: string;
  customerId: string;
  kind: LedgerEntryKind;
  amount: number;
  saleId: string | null;
  receiptNo: string | null;
  note: string | null;
  workerName: string | null;
  createdAt: number;
}

export interface CustomerWithBalance extends Customer {
  balance: number;
  deletedAt?: number | null;
}

export type ExpenseCategory = 'purchase' | 'expense';
export type ExpensePaymentStatus = 'paid' | 'partial' | 'credit';

export interface Expense {
  id: string;
  category: ExpenseCategory;
  partyName: string | null;
  brokerName: string | null;
  commissionAmount: number;
  amount: number;
  note: string | null;
  createdBy: string | null;
  createdAt: number;
  paymentStatus: ExpensePaymentStatus;
  amountPaid: number;
}

export interface StockAdjustment {
  id: string;
  thaanId: string;
  previousRemaining: number;
  actualRemaining: number;
  delta: number;
  reason: string;
  adjustedBy: string;
  adjustedAt: number;
}

export interface RegisterSession {
  id: string;
  openedAt: number;
  closedAt: number | null;
  openedBy: string | null;
  closedBy: string | null;
}

export interface ThaanWithRemaining extends Thaan {
  remainingMeters: number;
  soldMeters: number;
  saleCount: number;
  totalSalesValue: number;
}

export type ProfitLevel = 'profit' | 'below_floor' | 'loss' | 'break_even';

export interface ProfitInfo {
  level: ProfitLevel;
  profitPerMeter: number;
  totalProfit: number;
  label: string;
  color: string;
  bgColor: string;
}
