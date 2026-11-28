import type {
  CashAccount,
  CurrencyCode,
  FundHolding,
  FxRates,
  LookThroughExposure,
  StockHolding,
} from '../types/portfolio';

export const DEFAULT_FX_RATES: FxRates = {
  USD: 32.5,
  JPY: 0.215,
  EUR: 34.8,
  HKD: 4.18,
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  TWD: 'NT$',
  USD: 'US$',
  JPY: '¥',
  EUR: '€',
  HKD: 'HK$',
};

export function getFxRateToTwd(currency: CurrencyCode, fxRates: FxRates): number {
  if (currency === 'TWD') return 1;
  return fxRates[currency] || DEFAULT_FX_RATES[currency] || 1;
}

export function toTwd(amount: number, currency: CurrencyCode, fxRates: FxRates): number {
  return amount * getFxRateToTwd(currency, fxRates);
}

export interface ComputedStock extends StockHolding {
  costNative: number;
  marketValueNative: number;
  pnlNative: number;
  costTwd: number;
  marketValueTwd: number;
  pnlTwd: number;
  returnRate: number;
  weightPercent: number;
  linkedFunds: Array<{
    fundId: string;
    fundName: string;
    weightPercent: number;
    indirectTwd: number;
  }>;
}

export interface ComputedFund extends FundHolding {
  costNative: number;
  marketValueNative: number;
  pnlNative: number;
  costTwd: number;
  marketValueTwd: number;
  pnlTwd: number;
  returnRate: number;
  weightPercent: number;
  totalConstituentWeight: number;
}

export interface ComputedCash extends CashAccount {
  balanceTwd: number;
  weightPercent: number;
}

/**
 * Normalizes ticker symbols or company names so that e.g. "2330", "2330.TW", "2330.TWO",
 * or "台積電" / "NVDA" match cleanly across direct stock holdings and fund constituents.
 */
export function normalizeHoldingKey(ticker: string, name: string): string {
  const cleanTicker = ticker.trim().toUpperCase().replace(/\.(TW|TWO)$/i, '');
  if (cleanTicker.length > 0) {
    return cleanTicker;
  }
  return name.trim().toUpperCase();
}

export interface PortfolioMetrics {
  totalTwd: number;
  stocksTwd: number;
  fundsTwd: number;
  cashTwd: number;
  stocksCostTwd: number;
  fundsCostTwd: number;
  totalInvestedCostTwd: number;
  stocksPnlTwd: number;
  fundsPnlTwd: number;
  totalUnrealizedPnlTwd: number;
  stocksReturnRate: number;
  fundsReturnRate: number;
  totalReturnRate: number;
  stocks: ComputedStock[];
  funds: ComputedFund[];
  cashAccounts: ComputedCash[];
  lookThrough: LookThroughExposure[];
}

export function computePortfolio(
  stocks: StockHolding[],
  funds: FundHolding[],
  cashAccounts: CashAccount[],
  fxRates: FxRates,
): PortfolioMetrics {
  // Pass 1: compute native & TWD values for each category
  const rawStocks = stocks.map((s) => {
    const costNative = s.shares * s.avgCost;
    const marketValueNative = s.shares * s.currentPrice;
    const pnlNative = marketValueNative - costNative;
    const costTwd = toTwd(costNative, s.currency, fxRates);
    const marketValueTwd = toTwd(marketValueNative, s.currency, fxRates);
    const pnlTwd = marketValueTwd - costTwd;
    const returnRate = costNative > 0 ? (pnlNative / costNative) * 100 : 0;
    return {
      ...s,
      costNative,
      marketValueNative,
      pnlNative,
      costTwd,
      marketValueTwd,
      pnlTwd,
      returnRate,
    };
  });

  const rawFunds = funds.map((f) => {
    const costNative = f.units * f.avgNav;
    const marketValueNative = f.units * f.currentNav;
    const pnlNative = marketValueNative - costNative;
    const costTwd = toTwd(costNative, f.currency, fxRates);
    const marketValueTwd = toTwd(marketValueNative, f.currency, fxRates);
    const pnlTwd = marketValueTwd - costTwd;
    const returnRate = costNative > 0 ? (pnlNative / costNative) * 100 : 0;
    const totalConstituentWeight = f.constituents.reduce((sum, c) => sum + c.weightPercent, 0);
    return {
      ...f,
      costNative,
      marketValueNative,
      pnlNative,
      costTwd,
      marketValueTwd,
      pnlTwd,
      returnRate,
      totalConstituentWeight,
    };
  });

  const rawCash = cashAccounts.map((c) => {
    const balanceTwd = toTwd(c.balance, c.currency, fxRates);
    return { ...c, balanceTwd };
  });

  const stocksTwd = rawStocks.reduce((acc, s) => acc + s.marketValueTwd, 0);
  const stocksCostTwd = rawStocks.reduce((acc, s) => acc + s.costTwd, 0);
  const fundsTwd = rawFunds.reduce((acc, f) => acc + f.marketValueTwd, 0);
  const fundsCostTwd = rawFunds.reduce((acc, f) => acc + f.costTwd, 0);
  const cashTwd = rawCash.reduce((acc, c) => acc + c.balanceTwd, 0);

  const totalTwd = stocksTwd + fundsTwd + cashTwd;
  const totalInvestedCostTwd = stocksCostTwd + fundsCostTwd;
  const stocksPnlTwd = stocksTwd - stocksCostTwd;
  const fundsPnlTwd = fundsTwd - fundsCostTwd;
  const totalUnrealizedPnlTwd = stocksPnlTwd + fundsPnlTwd;

  const stocksReturnRate = stocksCostTwd > 0 ? (stocksPnlTwd / stocksCostTwd) * 100 : 0;
  const fundsReturnRate = fundsCostTwd > 0 ? (fundsPnlTwd / fundsCostTwd) * 100 : 0;
  const totalReturnRate =
    totalInvestedCostTwd > 0 ? (totalUnrealizedPnlTwd / totalInvestedCostTwd) * 100 : 0;

  // Pass 2: Build Look-Through Exposure Map linking direct stocks & fund constituents
  const exposureMap = new Map<string, LookThroughExposure>();

  for (const s of rawStocks) {
    const key = normalizeHoldingKey(s.symbol, s.name);
    const existing = exposureMap.get(key);
    if (existing) {
      existing.directTwd += s.marketValueTwd;
      existing.totalTwd += s.marketValueTwd;
    } else {
      exposureMap.set(key, {
        key,
        ticker: s.symbol,
        name: s.name,
        directTwd: s.marketValueTwd,
        directStockId: s.id,
        indirectTwd: 0,
        totalTwd: s.marketValueTwd,
        portfolioWeightPercent: 0,
        fundSources: [],
      });
    }
  }

  for (const f of rawFunds) {
    for (const c of f.constituents) {
      const key = normalizeHoldingKey(c.ticker, c.name);
      const amountTwd = (f.marketValueTwd * c.weightPercent) / 100;
      const existing = exposureMap.get(key);
      if (existing) {
        existing.indirectTwd += amountTwd;
        existing.totalTwd += amountTwd;
        existing.fundSources.push({
          fundId: f.id,
          fundName: f.name,
          weightPercent: c.weightPercent,
          amountTwd,
        });
      } else {
        exposureMap.set(key, {
          key,
          ticker: c.ticker || key,
          name: c.name,
          directTwd: 0,
          directStockId: null,
          indirectTwd: amountTwd,
          totalTwd: amountTwd,
          portfolioWeightPercent: 0,
          fundSources: [
            {
              fundId: f.id,
              fundName: f.name,
              weightPercent: c.weightPercent,
              amountTwd,
            },
          ],
        });
      }
    }
  }

  const lookThrough = Array.from(exposureMap.values())
    .map((item) => ({
      ...item,
      portfolioWeightPercent: totalTwd > 0 ? (item.totalTwd / totalTwd) * 100 : 0,
    }))
    .sort((a, b) => b.totalTwd - a.totalTwd);

  // Attach linked fund info onto each direct stock & compute weights
  const computedStocks: ComputedStock[] = rawStocks
    .map((s) => {
      const key = normalizeHoldingKey(s.symbol, s.name);
      const exp = exposureMap.get(key);
      return {
        ...s,
        weightPercent: totalTwd > 0 ? (s.marketValueTwd / totalTwd) * 100 : 0,
        linkedFunds:
          exp?.fundSources.map((fs) => ({
            fundId: fs.fundId,
            fundName: fs.fundName,
            weightPercent: fs.weightPercent,
            indirectTwd: fs.amountTwd,
          })) ?? [],
      };
    })
    .sort((a, b) => b.marketValueTwd - a.marketValueTwd);

  const computedFunds: ComputedFund[] = rawFunds
    .map((f) => ({
      ...f,
      weightPercent: totalTwd > 0 ? (f.marketValueTwd / totalTwd) * 100 : 0,
    }))
    .sort((a, b) => b.marketValueTwd - a.marketValueTwd);

  const computedCash: ComputedCash[] = rawCash
    .map((c) => ({
      ...c,
      weightPercent: totalTwd > 0 ? (c.balanceTwd / totalTwd) * 100 : 0,
    }))
    .sort((a, b) => b.balanceTwd - a.balanceTwd);

  return {
    totalTwd,
    stocksTwd,
    fundsTwd,
    cashTwd,
    stocksCostTwd,
    fundsCostTwd,
    totalInvestedCostTwd,
    stocksPnlTwd,
    fundsPnlTwd,
    totalUnrealizedPnlTwd,
    stocksReturnRate,
    fundsReturnRate,
    totalReturnRate,
    stocks: computedStocks,
    funds: computedFunds,
    cashAccounts: computedCash,
    lookThrough,
  };
}

export function formatTwd(value: number, showSign = false): string {
  const rounded = Math.round(value);
  const absFormatted = Math.abs(rounded).toLocaleString('zh-TW');
  if (rounded < 0) return `-NT$ ${absFormatted}`;
  if (showSign && rounded > 0) return `+NT$ ${absFormatted}`;
  return `NT$ ${absFormatted}`;
}

export function formatCurrency(value: number, currency: CurrencyCode, decimals?: number): string {
  const digits = decimals ?? (currency === 'TWD' || currency === 'JPY' ? 0 : 2);
  const prefix = CURRENCY_SYMBOLS[currency] || `${currency} `;
  const absStr = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return value < 0 ? `-${prefix}${absStr}` : `${prefix}${absStr}`;
}

export function formatNumber(value: number, maxDecimals = 2): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

export function formatPercent(value: number, showSign = true): string {
  const fixed = Math.abs(value).toFixed(2);
  if (value < 0) return `-${fixed}%`;
  if (showSign && value > 0) return `+${fixed}%`;
  return `${fixed}%`;
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Taiwan convention: Red = Gain (positive), Green = Loss (negative) */
export function getTwPnlColorClass(value: number): string {
  if (value > 0.0001) return 'text-[#DC2626]';
  if (value < -0.0001) return 'text-[#15803D]';
  return 'text-[#64748B]';
}
