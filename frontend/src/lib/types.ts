export interface User { id: string; email: string; name: string }

export type WeeklyState = 'ok' | 'warning' | 'exceeded';
export interface Weekly {
  week_start: string; week_end: string; weekly_margin_amount: number;
  spent: number; remaining: number; percent_used: number; state: WeeklyState;
}
export interface Dashboard {
  month_year: string;
  available_months?: string[];
  needs_setup: boolean;
  uncategorized_count?: number;
  kpis?: { net_account_balance: number; total_expenses: number; total_credited: number; weekly: Weekly };
  config?: { starting_balance: number; weekly_margin_amount: number };
  category_breakdown?: { category: string; total: number }[];
  daily?: { date: string; debited: number; credited: number }[];
}
export interface Txn {
  id: string; date: string; time: string; description: string; category: string;
  amount: number; transaction_type: 'CREDITED' | 'DEBITED'; source_app: string;
}
export interface TxnPage { transactions: Txn[]; page: number; limit: number; total: number }
export type DeviceSyncState = 'waiting' | 'active' | 'paused' | 'disconnected';
export interface DeviceKey {
  id: string;
  label: string;
  key_prefix: string;
  last_used_at: string | null;
  sync_state?: DeviceSyncState | null;
  sync_state_at?: string | null;
  revoked_at: string | null;
  created_at: string;
}
export interface MetaInfo {
  dev_simulator: boolean;
  requires_pin: boolean;
  timezone: string;
  frontend_url?: string;
}
