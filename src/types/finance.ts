export type CurrencyCode = 'EUR' | 'USD' | 'GBP' | 'MXN' | 'COP' | 'ARS' | 'CHF' | 'JPY';

export type CategoryId =
  | 'bares'
  | 'supermercado'
  | 'transporte'
  | 'facturas'
  | 'multas'
  | 'ocio'
  | 'compras'
  | 'regalos'
  | 'salud'
  | 'otros';

export type SplitMode = 'equal' | 'exact' | 'fixed_plus_equal' | 'for_other';

export interface Member {
  id: string;
  name: string;
  phone?: string; // For Bizum & WhatsApp
  familyId?: string;
  isCurrentUser?: boolean;
}

export interface FamilyUnit {
  id: string;
  name: string;
  memberIds: string[];
}

export type GroupType = 'friends' | 'family' | 'trip' | 'home';

export interface Group {
  id: string;
  name: string;
  type: GroupType;
  currency: CurrencyCode;
  members: Member[];
  families: FamilyUnit[];
  createdAt: string;
}

export interface Expense {
  id: string;
  groupId: string;
  title: string;
  amount: number;
  currency: CurrencyCode;
  amountInGroupCurrency: number;
  category: CategoryId;
  date: string; // YYYY-MM-DD
  paidById: string;
  splitMode: SplitMode;
  participantIds: string[];
  /** Computed shares per memberId in group currency */
  shares: Record<string, number>;
  /** Fixed overrides when splitMode === 'fixed_plus_equal' */
  fixedAmounts?: Record<string, number>;
  /** Gift Mode: hidden from giftForId */
  isGift?: boolean;
  giftForId?: string;
  notes?: string;
  receiptText?: string;
  createdAt: string;
}

export type PaymentMethod = 'bizum' | 'transfer' | 'cash';

export interface Settlement {
  id: string;
  groupId: string;
  fromId: string;
  toId: string;
  amount: number;
  currency: CurrencyCode;
  method: PaymentMethod;
  date: string; // YYYY-MM-DD
  note?: string;
  createdAt: string;
}

export interface SimplifiedDebt {
  fromId: string;
  toId: string;
  amount: number;
}

export interface MemberBalance {
  memberId: string;
  paid: number;
  owed: number;
  settlementsSent: number;
  settlementsReceived: number;
  net: number; // positive = owed money, negative = owes money
}

export interface FamilyBalance {
  familyId: string;
  name: string;
  memberIds: string[];
  net: number;
}

export interface QuickQrSession {
  id: string;
  title: string;
  groupId: string;
  groupName?: string;
  hostId: string;
  hostName?: string;
  hostPhone?: string;
  amount: number;
  currency: CurrencyCode;
  category: CategoryId;
  participantIds: string[];
  createdAt: string;
}

export interface EventAttendee {
  id: string;
  name: string;
  phone?: string;
  registeredAt: string;
}

export type LockMethod = 'none' | 'pin' | 'pattern' | 'biometric';

export interface LockConfig {
  enabled: boolean;
  method: LockMethod;
  pin?: string;
  pattern?: number[];
  biometricCredentialId?: string;
}

export type MonthlyColumnKey =
  | 'date'
  | 'title'
  | 'category'
  | 'group'
  | 'paidBy'
  | 'totalTicket'
  | 'myShare'
  | 'netImpact';

export interface AppSettings {
  theme: 'light' | 'dark';
  defaultCurrency: CurrencyCode;
  currentUserName: string;
  currentUserPhone: string;
  onboardingCompleted: boolean;
  retentionMonths: number;
  publicServerUrl: string;
  lock: LockConfig;
  visibleMonthlyColumns: MonthlyColumnKey[];
  groupByFamily: boolean;
}

export interface AppState {
  groups: Group[];
  expenses: Expense[];
  settlements: Settlement[];
  activeGroupId: string;
  activeViewerByGroup: Record<string, string>;
  settings: AppSettings;
}
