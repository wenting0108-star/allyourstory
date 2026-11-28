export type CurrencyCode = 'TWD' | 'USD' | 'JPY' | 'EUR' | 'HKD';

export type MarketType = 'TW' | 'US' | 'OTHER';

export type PriceSource = 'auto' | 'manual';

export interface FxRates {
  USD: number;
  JPY: number;
  EUR: number;
  HKD: number;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  baseCurrency: 'TWD';
  fxRates: FxRates;
  lastPriceSyncAt: string;
}

export interface StockHolding {
  id: string;
  uid: string;
  symbol: string;
  name: string;
  market: MarketType;
  currency: CurrencyCode;
  shares: number;
  avgCost: number;
  currentPrice: number;
  priceSource: PriceSource;
  priceUpdatedAt: string;
  note: string;
}

export interface FundConstituent {
  ticker: string;
  name: string;
  weightPercent: number;
}

export interface FundHolding {
  id: string;
  uid: string;
  name: string;
  code: string;
  category: string;
  currency: CurrencyCode;
  units: number;
  avgNav: number;
  currentNav: number;
  navDate: string;
  navSource: PriceSource;
  constituents: FundConstituent[];
  note: string;
}

export interface CashAccount {
  id: string;
  uid: string;
  name: string;
  accountType: string;
  currency: CurrencyCode;
  balance: number;
  note: string;
}

export interface DailySnapshot {
  id: string; // YYYY-MM-DD
  uid: string;
  date: string;
  totalTwd: number;
  stocksTwd: number;
  fundsTwd: number;
  cashTwd: number;
  totalCostTwd: number;
  unrealizedPnlTwd: number;
  returnRate: number;
  usdTwdRate: number;
}

export interface LookThroughExposure {
  key: string;
  ticker: string;
  name: string;
  directTwd: number;
  directStockId: string | null;
  indirectTwd: number;
  totalTwd: number;
  portfolioWeightPercent: number;
  fundSources: Array<{
    fundId: string;
    fundName: string;
    weightPercent: number;
    amountTwd: number;
  }>;
}

export type ActiveView = 'overview' | 'stocks' | 'funds' | 'cash' | 'history';

export interface SyncSummary {
  syncedAt: string;
  stocksUpdated: number;
  stocksFailed: string[];
  fundsUpdated: number;
  fundsFailed: string[];
  citations: Array<{ title: string; uri: string }>;
}
