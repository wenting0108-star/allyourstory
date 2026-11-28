import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  computePortfolio,
  DEFAULT_FX_RATES,
  getTodayDateKey,
  type PortfolioMetrics,
} from '../lib/portfolioMath';
import { buildSamplePortfolio } from '../lib/sampleData';
import type {
  CashAccount,
  DailySnapshot,
  FundConstituent,
  FundHolding,
  FxRates,
  StockHolding,
  SyncSummary,
  UserProfile,
} from '../types/portfolio';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface PortfolioContextValue {
  user: User | null;
  authLoading: boolean;
  dataLoading: boolean;
  profile: UserProfile | null;
  fxRates: FxRates;
  stocks: StockHolding[];
  funds: FundHolding[];
  cashAccounts: CashAccount[];
  snapshots: DailySnapshot[];
  metrics: PortfolioMetrics;
  isSyncingPrices: boolean;
  lastSyncSummary: SyncSummary | null;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (type: ToastMessage['type'], text: string) => void;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  addStock: (data: Omit<StockHolding, 'id' | 'uid'>) => Promise<void>;
  updateStock: (id: string, data: Omit<StockHolding, 'id' | 'uid'>) => Promise<void>;
  quickUpdateStockPrice: (id: string, price: number) => Promise<void>;
  deleteStock: (id: string) => Promise<void>;
  addFund: (data: Omit<FundHolding, 'id' | 'uid'>) => Promise<void>;
  updateFund: (id: string, data: Omit<FundHolding, 'id' | 'uid'>) => Promise<void>;
  quickUpdateFundNav: (id: string, nav: number, navDate?: string) => Promise<void>;
  updateFundConstituents: (id: string, constituents: FundConstituent[]) => Promise<void>;
  deleteFund: (id: string) => Promise<void>;
  addCashAccount: (data: Omit<CashAccount, 'id' | 'uid'>) => Promise<void>;
  updateCashAccount: (id: string, data: Omit<CashAccount, 'id' | 'uid'>) => Promise<void>;
  quickUpdateCashBalance: (id: string, balance: number) => Promise<void>;
  deleteCashAccount: (id: string) => Promise<void>;
  updateFxRates: (rates: FxRates, syncedAt?: string) => Promise<void>;
  recordDailySnapshot: (customMetrics?: PortfolioMetrics, customRates?: FxRates) => Promise<void>;
  deleteDailySnapshot: (dateKey: string) => Promise<void>;
  syncAllDailyPrices: () => Promise<SyncSummary | null>;
  fetchFundHoldings: (
    fundName: string,
    fundCode?: string,
  ) => Promise<{ constituents: FundConstituent[]; citations: Array<{ title: string; uri: string }> }>;
  loadSampleData: () => Promise<void>;
  clearAllData: () => Promise<void>;
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

function sanitizeConstituents(list: FundConstituent[]): FundConstituent[] {
  return list
    .slice(0, 20)
    .map((c) => ({
      ticker: String(c.ticker || '').trim().slice(0, 24),
      name: String(c.name || '').trim().slice(0, 80),
      weightPercent: Math.max(0, Math.min(100, Number(c.weightPercent) || 0)),
    }))
    .filter((c) => c.name.length > 0);
}

export function PortfolioProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileReady, setProfileReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [stocks, setStocks] = useState<StockHolding[]>([]);
  const [funds, setFunds] = useState<FundHolding[]>([]);
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [snapshots, setSnapshots] = useState<DailySnapshot[]>([]);

  const [isSyncingPrices, setIsSyncingPrices] = useState(false);
  const [lastSyncSummary, setLastSyncSummary] = useState<SyncSummary | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
      if (!nextUser) {
        setProfile(null);
        setProfileReady(false);
        setStocks([]);
        setFunds([]);
        setCashAccounts([]);
        setSnapshots([]);
        setDataLoading(false);
        return;
      }

      setDataLoading(true);
      const userPath = `users/${nextUser.uid}`;
      const userRef = doc(db, 'users', nextUser.uid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: nextUser.uid,
            displayName: (nextUser.displayName || '投資者').slice(0, 100),
            baseCurrency: 'TWD',
            fxRates: DEFAULT_FX_RATES,
            lastPriceSyncAt: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        setProfileReady(true);
      } catch (err) {
        setDataLoading(false);
        handleFirestoreError(err, OperationType.WRITE, userPath);
      }
    });
    return () => unsubscribe();
  }, []);

  // Firestore real-time subscriptions (only attached after user & parent profile exist)
  useEffect(() => {
    if (!user || !profileReady) return;
    const uid = user.uid;

    let loadedCount = 0;
    const markLoaded = () => {
      loadedCount += 1;
      if (loadedCount >= 5) {
        setDataLoading(false);
      }
    };

    const userPath = `users/${uid}`;
    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setProfile({
            uid: String(d.uid || uid),
            displayName: String(d.displayName || ''),
            baseCurrency: 'TWD',
            fxRates: {
              USD: Number(d.fxRates?.USD) || DEFAULT_FX_RATES.USD,
              JPY: Number(d.fxRates?.JPY) || DEFAULT_FX_RATES.JPY,
              EUR: Number(d.fxRates?.EUR) || DEFAULT_FX_RATES.EUR,
              HKD: Number(d.fxRates?.HKD) || DEFAULT_FX_RATES.HKD,
            },
            lastPriceSyncAt: String(d.lastPriceSyncAt || ''),
          });
        }
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.GET, userPath),
    );

    const stocksPath = `users/${uid}/stocks`;
    const unsubStocks = onSnapshot(
      query(collection(db, 'users', uid, 'stocks'), where('uid', '==', uid)),
      (snap) => {
        const list: StockHolding[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid),
            symbol: String(data.symbol || ''),
            name: String(data.name || ''),
            market: (data.market || 'TW') as StockHolding['market'],
            currency: (data.currency || 'TWD') as StockHolding['currency'],
            shares: Number(data.shares) || 0,
            avgCost: Number(data.avgCost) || 0,
            currentPrice: Number(data.currentPrice) || 0,
            priceSource: (data.priceSource || 'manual') as StockHolding['priceSource'],
            priceUpdatedAt: String(data.priceUpdatedAt || ''),
            note: String(data.note || ''),
          };
        });
        setStocks(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, stocksPath),
    );

    const fundsPath = `users/${uid}/funds`;
    const unsubFunds = onSnapshot(
      query(collection(db, 'users', uid, 'funds'), where('uid', '==', uid)),
      (snap) => {
        const list: FundHolding[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid),
            name: String(data.name || ''),
            code: String(data.code || ''),
            category: String(data.category || ''),
            currency: (data.currency || 'TWD') as FundHolding['currency'],
            units: Number(data.units) || 0,
            avgNav: Number(data.avgNav) || 0,
            currentNav: Number(data.currentNav) || 0,
            navDate: String(data.navDate || ''),
            navSource: (data.navSource || 'manual') as FundHolding['navSource'],
            constituents: Array.isArray(data.constituents) ? data.constituents : [],
            note: String(data.note || ''),
          };
        });
        setFunds(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, fundsPath),
    );

    const cashPath = `users/${uid}/cashAccounts`;
    const unsubCash = onSnapshot(
      query(collection(db, 'users', uid, 'cashAccounts'), where('uid', '==', uid)),
      (snap) => {
        const list: CashAccount[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            uid: String(data.uid),
            name: String(data.name || ''),
            accountType: String(data.accountType || '活存'),
            currency: (data.currency || 'TWD') as CashAccount['currency'],
            balance: Number(data.balance) || 0,
            note: String(data.note || ''),
          };
        });
        setCashAccounts(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, cashPath),
    );

    const snapPath = `users/${uid}/dailySnapshots`;
    const unsubSnapshots = onSnapshot(
      query(collection(db, 'users', uid, 'dailySnapshots'), where('uid', '==', uid)),
      (snap) => {
        const list: DailySnapshot[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              uid: String(data.uid),
              date: String(data.date || d.id),
              totalTwd: Number(data.totalTwd) || 0,
              stocksTwd: Number(data.stocksTwd) || 0,
              fundsTwd: Number(data.fundsTwd) || 0,
              cashTwd: Number(data.cashTwd) || 0,
              totalCostTwd: Number(data.totalCostTwd) || 0,
              unrealizedPnlTwd: Number(data.unrealizedPnlTwd) || 0,
              returnRate: Number(data.returnRate) || 0,
              usdTwdRate: Number(data.usdTwdRate) || DEFAULT_FX_RATES.USD,
            };
          })
          .sort((a, b) => a.date.localeCompare(b.date));
        setSnapshots(list);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, snapPath),
    );

    return () => {
      unsubProfile();
      unsubStocks();
      unsubFunds();
      unsubCash();
      unsubSnapshots();
    };
  }, [user, profileReady]);

  const fxRates = profile?.fxRates ?? DEFAULT_FX_RATES;

  const metrics = useMemo(
    () => computePortfolio(stocks, funds, cashAccounts, fxRates),
    [stocks, funds, cashAccounts, fxRates],
  );

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '登入失敗，請稍後再試';
      pushToast('error', `Google 登入失敗：${msg}`);
    }
  }, [pushToast]);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const addStock = useCallback(
    async (data: Omit<StockHolding, 'id' | 'uid'>) => {
      if (!user) return;
      const path = `users/${user.uid}/stocks`;
      try {
        await addDoc(collection(db, 'users', user.uid, 'stocks'), {
          uid: user.uid,
          symbol: data.symbol.trim().toUpperCase().slice(0, 24),
          name: data.name.trim().slice(0, 80),
          market: data.market,
          currency: data.currency,
          shares: Math.max(0, Number(data.shares) || 0),
          avgCost: Math.max(0, Number(data.avgCost) || 0),
          currentPrice: Math.max(0, Number(data.currentPrice) || 0),
          priceSource: data.priceSource || 'manual',
          priceUpdatedAt: (data.priceUpdatedAt || new Date().toISOString()).slice(0, 40),
          note: data.note.trim().slice(0, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', `已新增股票 ${data.symbol.toUpperCase()} ${data.name}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, pushToast],
  );

  const updateStock = useCallback(
    async (id: string, data: Omit<StockHolding, 'id' | 'uid'>) => {
      if (!user) return;
      const path = `users/${user.uid}/stocks/${id}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'stocks', id), {
          symbol: data.symbol.trim().toUpperCase().slice(0, 24),
          name: data.name.trim().slice(0, 80),
          market: data.market,
          currency: data.currency,
          shares: Math.max(0, Number(data.shares) || 0),
          avgCost: Math.max(0, Number(data.avgCost) || 0),
          currentPrice: Math.max(0, Number(data.currentPrice) || 0),
          priceSource: data.priceSource || 'manual',
          priceUpdatedAt: (data.priceUpdatedAt || new Date().toISOString()).slice(0, 40),
          note: data.note.trim().slice(0, 200),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', `已更新股票 ${data.symbol.toUpperCase()}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, pushToast],
  );

  const quickUpdateStockPrice = useCallback(
    async (id: string, price: number) => {
      if (!user) return;
      const path = `users/${user.uid}/stocks/${id}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'stocks', id), {
          currentPrice: Math.max(0, Number(price) || 0),
          priceSource: 'manual',
          priceUpdatedAt: new Date().toISOString(),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', '已手動更新股價');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, pushToast],
  );

  const deleteStock = useCallback(
    async (id: string) => {
      if (!user) return;
      const path = `users/${user.uid}/stocks/${id}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'stocks', id));
        pushToast('info', '已刪除該檔股票');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, pushToast],
  );

  const addFund = useCallback(
    async (data: Omit<FundHolding, 'id' | 'uid'>) => {
      if (!user) return;
      const path = `users/${user.uid}/funds`;
      try {
        await addDoc(collection(db, 'users', user.uid, 'funds'), {
          uid: user.uid,
          name: data.name.trim().slice(0, 120),
          code: data.code.trim().slice(0, 40),
          category: data.category.trim().slice(0, 40),
          currency: data.currency,
          units: Math.max(0, Number(data.units) || 0),
          avgNav: Math.max(0, Number(data.avgNav) || 0),
          currentNav: Math.max(0, Number(data.currentNav) || 0),
          navDate: (data.navDate || getTodayDateKey()).slice(0, 20),
          navSource: data.navSource || 'manual',
          constituents: sanitizeConstituents(data.constituents || []),
          note: data.note.trim().slice(0, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', `已新增基金 ${data.name}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, pushToast],
  );

  const updateFund = useCallback(
    async (id: string, data: Omit<FundHolding, 'id' | 'uid'>) => {
      if (!user) return;
      const path = `users/${user.uid}/funds/${id}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'funds', id), {
          name: data.name.trim().slice(0, 120),
          code: data.code.trim().slice(0, 40),
          category: data.category.trim().slice(0, 40),
          currency: data.currency,
          units: Math.max(0, Number(data.units) || 0),
          avgNav: Math.max(0, Number(data.avgNav) || 0),
          currentNav: Math.max(0, Number(data.currentNav) || 0),
          navDate: (data.navDate || getTodayDateKey()).slice(0, 20),
          navSource: data.navSource || 'manual',
          constituents: sanitizeConstituents(data.constituents || []),
          note: data.note.trim().slice(0, 200),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', `已更新基金 ${data.name}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, pushToast],
  );

  const quickUpdateFundNav = useCallback(
    async (id: string, nav: number, navDate?: string) => {
      if (!user) return;
      const path = `users/${user.uid}/funds/${id}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'funds', id), {
          currentNav: Math.max(0, Number(nav) || 0),
          navDate: (navDate || getTodayDateKey()).slice(0, 20),
          navSource: 'manual',
          updatedAt: serverTimestamp(),
        });
        pushToast('success', '已手動更新基金淨值');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, pushToast],
  );

  const updateFundConstituents = useCallback(
    async (id: string, constituents: FundConstituent[]) => {
      if (!user) return;
      const path = `users/${user.uid}/funds/${id}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'funds', id), {
          constituents: sanitizeConstituents(constituents),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', '已更新基金持股明細並重新計算穿透連動');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, pushToast],
  );

  const deleteFund = useCallback(
    async (id: string) => {
      if (!user) return;
      const path = `users/${user.uid}/funds/${id}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'funds', id));
        pushToast('info', '已刪除該檔基金');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, pushToast],
  );

  const addCashAccount = useCallback(
    async (data: Omit<CashAccount, 'id' | 'uid'>) => {
      if (!user) return;
      const path = `users/${user.uid}/cashAccounts`;
      try {
        await addDoc(collection(db, 'users', user.uid, 'cashAccounts'), {
          uid: user.uid,
          name: data.name.trim().slice(0, 80),
          accountType: data.accountType.trim().slice(0, 30) || '活存',
          currency: data.currency,
          balance: Math.max(0, Number(data.balance) || 0),
          note: data.note.trim().slice(0, 200),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', `已新增現金帳戶 ${data.name}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user, pushToast],
  );

  const updateCashAccount = useCallback(
    async (id: string, data: Omit<CashAccount, 'id' | 'uid'>) => {
      if (!user) return;
      const path = `users/${user.uid}/cashAccounts/${id}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'cashAccounts', id), {
          name: data.name.trim().slice(0, 80),
          accountType: data.accountType.trim().slice(0, 30) || '活存',
          currency: data.currency,
          balance: Math.max(0, Number(data.balance) || 0),
          note: data.note.trim().slice(0, 200),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', `已更新現金帳戶 ${data.name}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, pushToast],
  );

  const quickUpdateCashBalance = useCallback(
    async (id: string, balance: number) => {
      if (!user) return;
      const path = `users/${user.uid}/cashAccounts/${id}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'cashAccounts', id), {
          balance: Math.max(0, Number(balance) || 0),
          updatedAt: serverTimestamp(),
        });
        pushToast('success', '已更新現金餘額');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user, pushToast],
  );

  const deleteCashAccount = useCallback(
    async (id: string) => {
      if (!user) return;
      const path = `users/${user.uid}/cashAccounts/${id}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'cashAccounts', id));
        pushToast('info', '已刪除現金帳戶');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, pushToast],
  );

  const updateFxRates = useCallback(
    async (rates: FxRates, syncedAt?: string) => {
      if (!user) return;
      const path = `users/${user.uid}`;
      try {
        const payload: Record<string, unknown> = {
          fxRates: {
            USD: Math.max(0.0001, Number(rates.USD) || DEFAULT_FX_RATES.USD),
            JPY: Math.max(0.0001, Number(rates.JPY) || DEFAULT_FX_RATES.JPY),
            EUR: Math.max(0.0001, Number(rates.EUR) || DEFAULT_FX_RATES.EUR),
            HKD: Math.max(0.0001, Number(rates.HKD) || DEFAULT_FX_RATES.HKD),
          },
          updatedAt: serverTimestamp(),
        };
        if (syncedAt !== undefined) {
          payload.lastPriceSyncAt = syncedAt.slice(0, 40);
        }
        await updateDoc(doc(db, 'users', user.uid), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user],
  );

  const recordDailySnapshot = useCallback(
    async (customMetrics?: PortfolioMetrics, customRates?: FxRates) => {
      if (!user) return;
      const dateKey = getTodayDateKey();
      const targetMetrics = customMetrics ?? metrics;
      const targetRates = customRates ?? fxRates;
      const path = `users/${user.uid}/dailySnapshots/${dateKey}`;
      const snapRef = doc(db, 'users', user.uid, 'dailySnapshots', dateKey);

      try {
        const existingSnap = await getDoc(snapRef);
        const numericPayload = {
          totalTwd: Number(targetMetrics.totalTwd.toFixed(2)),
          stocksTwd: Number(targetMetrics.stocksTwd.toFixed(2)),
          fundsTwd: Number(targetMetrics.fundsTwd.toFixed(2)),
          cashTwd: Number(targetMetrics.cashTwd.toFixed(2)),
          totalCostTwd: Number(targetMetrics.totalInvestedCostTwd.toFixed(2)),
          unrealizedPnlTwd: Number(targetMetrics.totalUnrealizedPnlTwd.toFixed(2)),
          returnRate: Number(targetMetrics.totalReturnRate.toFixed(2)),
          usdTwdRate: Number(targetRates.USD.toFixed(4)),
          updatedAt: serverTimestamp(),
        };

        if (existingSnap.exists()) {
          await updateDoc(snapRef, numericPayload);
        } else {
          await setDoc(snapRef, {
            uid: user.uid,
            date: dateKey,
            ...numericPayload,
            createdAt: serverTimestamp(),
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [user, metrics, fxRates],
  );

  const deleteDailySnapshot = useCallback(
    async (dateKey: string) => {
      if (!user) return;
      const path = `users/${user.uid}/dailySnapshots/${dateKey}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'dailySnapshots', dateKey));
        pushToast('info', `已移除 ${dateKey} 淨值紀錄`);
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, pushToast],
  );

  const syncAllDailyPrices = useCallback(async (): Promise<SyncSummary | null> => {
    if (!user) return null;
    setIsSyncingPrices(true);
    try {
      const response = await fetch('/api/market/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stocks: stocks.map((s) => ({
            id: s.id,
            symbol: s.symbol,
            name: s.name,
            market: s.market,
            currency: s.currency,
          })),
          funds: funds.map((f) => ({
            id: f.id,
            name: f.name,
            code: f.code,
            currency: f.currency,
          })),
        }),
      });

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || '報價伺服器回應異常');
      }

      const data = (await response.json()) as {
        fxRates: FxRates;
        stockResults: Record<
          string,
          { price?: number; updatedAt?: string; source: 'yahoo' | 'search' | 'failed'; error?: string }
        >;
        fundResults: Record<
          string,
          { nav?: number; navDate?: string; source: 'yahoo' | 'search' | 'failed'; error?: string }
        >;
        citations: Array<{ title: string; uri: string }>;
        syncedAt: string;
      };

      const nextFx: FxRates = data.fxRates || fxRates;
      const updatedStocksList = [...stocks];
      const updatedFundsList = [...funds];

      let stocksUpdated = 0;
      const stocksFailed: string[] = [];
      let fundsUpdated = 0;
      const fundsFailed: string[] = [];

      const batch = writeBatch(db);

      // Update FX & lastSyncAt
      batch.update(doc(db, 'users', user.uid), {
        fxRates: nextFx,
        lastPriceSyncAt: data.syncedAt.slice(0, 40),
        updatedAt: serverTimestamp(),
      });

      for (let i = 0; i < updatedStocksList.length; i++) {
        const s = updatedStocksList[i];
        const res = data.stockResults?.[s.id];
        if (res && typeof res.price === 'number' && res.price > 0) {
          stocksUpdated += 1;
          updatedStocksList[i] = {
            ...s,
            currentPrice: res.price,
            priceSource: 'auto',
            priceUpdatedAt: res.updatedAt || data.syncedAt,
          };
          batch.update(doc(db, 'users', user.uid, 'stocks', s.id), {
            currentPrice: res.price,
            priceSource: 'auto',
            priceUpdatedAt: (res.updatedAt || data.syncedAt).slice(0, 40),
            updatedAt: serverTimestamp(),
          });
        } else {
          stocksFailed.push(`${s.symbol} ${s.name}`);
        }
      }

      for (let i = 0; i < updatedFundsList.length; i++) {
        const f = updatedFundsList[i];
        const res = data.fundResults?.[f.id];
        if (res && typeof res.nav === 'number' && res.nav > 0) {
          fundsUpdated += 1;
          const nextDate = res.navDate || getTodayDateKey();
          updatedFundsList[i] = {
            ...f,
            currentNav: res.nav,
            navDate: nextDate,
            navSource: 'auto',
          };
          batch.update(doc(db, 'users', user.uid, 'funds', f.id), {
            currentNav: res.nav,
            navDate: nextDate.slice(0, 20),
            navSource: 'auto',
            updatedAt: serverTimestamp(),
          });
        } else {
          fundsFailed.push(f.name);
        }
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
      }

      const freshMetrics = computePortfolio(updatedStocksList, updatedFundsList, cashAccounts, nextFx);
      await recordDailySnapshot(freshMetrics, nextFx);

      const summary: SyncSummary = {
        syncedAt: data.syncedAt,
        stocksUpdated,
        stocksFailed,
        fundsUpdated,
        fundsFailed,
        citations: data.citations || [],
      };
      setLastSyncSummary(summary);

      const failCount = stocksFailed.length + fundsFailed.length;
      if (failCount === 0) {
        pushToast(
          'success',
          `今日淨值更新完成：股票 ${stocksUpdated} 檔、基金 ${fundsUpdated} 檔與匯率皆已同步並寫入每日紀錄`,
        );
      } else {
        pushToast(
          'info',
          `已更新股票 ${stocksUpdated} 檔、基金 ${fundsUpdated} 檔；另有 ${failCount} 檔查無自動報價，可手動點擊修改`,
        );
      }

      return summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '更新報價失敗';
      pushToast('error', `每日淨值更新失敗：${msg}`);
      return null;
    } finally {
      setIsSyncingPrices(false);
    }
  }, [user, stocks, funds, cashAccounts, fxRates, recordDailySnapshot, pushToast]);

  const fetchFundHoldings = useCallback(async (fundName: string, fundCode?: string) => {
    const response = await fetch('/api/market/fund-holdings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fundName, fundCode }),
    });
    if (!response.ok) {
      const errData = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || '無法查詢基金持股明細');
    }
    return (await response.json()) as {
      constituents: FundConstituent[];
      citations: Array<{ title: string; uri: string }>;
    };
  }, []);

  const loadSampleData = useCallback(async () => {
    if (!user) return;
    const sample = buildSamplePortfolio(user.uid);
    const batch = writeBatch(db);

    for (const s of sample.stocks) {
      const ref = doc(collection(db, 'users', user.uid, 'stocks'));
      batch.set(ref, { ...s, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
    for (const f of sample.funds) {
      const ref = doc(collection(db, 'users', user.uid, 'funds'));
      batch.set(ref, { ...f, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
    for (const c of sample.cashAccounts) {
      const ref = doc(collection(db, 'users', user.uid, 'cashAccounts'));
      batch.set(ref, { ...c, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }

    // Add 5 recent historical daily snapshots so the trend chart has immediate context
    const sampleMetrics = computePortfolio(
      sample.stocks.map((s, idx) => ({ ...s, id: `s${idx}` })),
      sample.funds.map((f, idx) => ({ ...f, id: `f${idx}` })),
      sample.cashAccounts.map((c, idx) => ({ ...c, id: `c${idx}` })),
      fxRates,
    );
    const multipliers = [0.974, 0.981, 0.989, 0.994, 1.0];
    const now = new Date();
    for (let i = 0; i < multipliers.length; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() - (multipliers.length - 1 - i));
      const dateKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate(),
      ).padStart(2, '0')}`;
      const m = multipliers[i];
      const stocksVal = Number((sampleMetrics.stocksTwd * m).toFixed(2));
      const fundsVal = Number((sampleMetrics.fundsTwd * (0.5 + m * 0.5)).toFixed(2));
      const cashVal = Number(sampleMetrics.cashTwd.toFixed(2));
      const totalVal = Number((stocksVal + fundsVal + cashVal).toFixed(2));
      const pnlVal = Number((stocksVal + fundsVal - sampleMetrics.totalInvestedCostTwd).toFixed(2));
      const ret =
        sampleMetrics.totalInvestedCostTwd > 0
          ? Number(((pnlVal / sampleMetrics.totalInvestedCostTwd) * 100).toFixed(2))
          : 0;

      const snapRef = doc(db, 'users', user.uid, 'dailySnapshots', dateKey);
      batch.set(snapRef, {
        uid: user.uid,
        date: dateKey,
        totalTwd: totalVal,
        stocksTwd: stocksVal,
        fundsTwd: fundsVal,
        cashTwd: cashVal,
        totalCostTwd: Number(sampleMetrics.totalInvestedCostTwd.toFixed(2)),
        unrealizedPnlTwd: pnlVal,
        returnRate: ret,
        usdTwdRate: fxRates.USD,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      pushToast('success', '已載入台灣投資人範例投資組合與 5 日淨值紀錄');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [user, fxRates, pushToast]);

  const clearAllData = useCallback(async () => {
    if (!user) return;
    const batch = writeBatch(db);
    for (const s of stocks) {
      batch.delete(doc(db, 'users', user.uid, 'stocks', s.id));
    }
    for (const f of funds) {
      batch.delete(doc(db, 'users', user.uid, 'funds', f.id));
    }
    for (const c of cashAccounts) {
      batch.delete(doc(db, 'users', user.uid, 'cashAccounts', c.id));
    }
    for (const snap of snapshots) {
      batch.delete(doc(db, 'users', user.uid, 'dailySnapshots', snap.id));
    }
    try {
      await batch.commit();
      pushToast('info', '已清空所有資產資料');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}`);
    }
  }, [user, stocks, funds, cashAccounts, snapshots, pushToast]);

  const value = useMemo<PortfolioContextValue>(
    () => ({
      user,
      authLoading,
      dataLoading,
      profile,
      fxRates,
      stocks,
      funds,
      cashAccounts,
      snapshots,
      metrics,
      isSyncingPrices,
      lastSyncSummary,
      toasts,
      dismissToast,
      pushToast,
      signInWithGoogle,
      logout,
      addStock,
      updateStock,
      quickUpdateStockPrice,
      deleteStock,
      addFund,
      updateFund,
      quickUpdateFundNav,
      updateFundConstituents,
      deleteFund,
      addCashAccount,
      updateCashAccount,
      quickUpdateCashBalance,
      deleteCashAccount,
      updateFxRates,
      recordDailySnapshot,
      deleteDailySnapshot,
      syncAllDailyPrices,
      fetchFundHoldings,
      loadSampleData,
      clearAllData,
    }),
    [
      user,
      authLoading,
      dataLoading,
      profile,
      fxRates,
      stocks,
      funds,
      cashAccounts,
      snapshots,
      metrics,
      isSyncingPrices,
      lastSyncSummary,
      toasts,
      dismissToast,
      pushToast,
      signInWithGoogle,
      logout,
      addStock,
      updateStock,
      quickUpdateStockPrice,
      deleteStock,
      addFund,
      updateFund,
      quickUpdateFundNav,
      updateFundConstituents,
      deleteFund,
      addCashAccount,
      updateCashAccount,
      quickUpdateCashBalance,
      deleteCashAccount,
      updateFxRates,
      recordDailySnapshot,
      deleteDailySnapshot,
      syncAllDailyPrices,
      fetchFundHoldings,
      loadSampleData,
      clearAllData,
    ],
  );

  return <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>;
}

export function usePortfolio() {
  const ctx = useContext(PortfolioContext);
  if (!ctx) {
    throw new Error('usePortfolio must be used within PortfolioProvider');
  }
  return ctx;
}
