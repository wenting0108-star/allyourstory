import { useState } from 'react';
import {
  CalendarClock,
  ExternalLink,
  Layers,
  LogOut,
  PieChart,
  RefreshCw,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { CashView } from './components/CashView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FundsView } from './components/FundsView';
import { FxRateModal } from './components/FxRateModal';
import { HistoryView } from './components/HistoryView';
import { OverviewView } from './components/OverviewView';
import { SignInScreen } from './components/SignInScreen';
import { StocksView } from './components/StocksView';
import { PortfolioProvider, usePortfolio } from './context/PortfolioContext';
import type { ActiveView } from './types/portfolio';

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  icon: typeof PieChart;
}> = [
  { id: 'overview', label: '資產總覽', icon: PieChart },
  { id: 'stocks', label: '股票部位', icon: TrendingUp },
  { id: 'funds', label: '基金與持股', icon: Layers },
  { id: 'cash', label: '現金帳戶', icon: Wallet },
  { id: 'history', label: '每日紀錄', icon: CalendarClock },
];

function formatSyncTime(iso: string): string {
  if (!iso) return '尚未同步';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-TW', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function DashboardShell() {
  const {
    user,
    authLoading,
    dataLoading,
    profile,
    fxRates,
    isSyncingPrices,
    lastSyncSummary,
    toasts,
    dismissToast,
    logout,
    syncAllDailyPrices,
    clearAllData,
    stocks,
    funds,
    cashAccounts,
  } = usePortfolio();

  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [highlightedStockId, setHighlightedStockId] = useState<string | null>(null);
  const [selectedFundId, setSelectedFundId] = useState<string | null>(null);
  const [fxModalOpen, setFxModalOpen] = useState(false);
  const [showSyncBanner, setShowSyncBanner] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-sm text-[#64748B]">驗證帳號連線中...</div>
      </div>
    );
  }

  if (!user) {
    return <SignInScreen />;
  }

  const handleNavigate = (
    view: ActiveView,
    opts?: { highlightStockId?: string; selectFundId?: string },
  ) => {
    setActiveView(view);
    if (opts?.highlightStockId) {
      setHighlightedStockId(opts.highlightStockId);
    }
    if (opts?.selectFundId) {
      setSelectedFundId(opts.selectFundId);
    }
  };

  const handleSyncPrices = async () => {
    setShowSyncBanner(true);
    await syncAllDailyPrices();
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeView) ?? NAV_ITEMS[0];
  const hasAnyData = stocks.length > 0 || funds.length > 0 || cashAccounts.length > 0;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-white border-r border-[#E2E8F0]">
        <div className="h-16 px-6 flex items-center border-b border-[#E2E8F0]">
          <span className="text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
            金庫
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#1E3A5F] text-white'
                    : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E2E8F0] space-y-3">
          <button
            type="button"
            onClick={() => setFxModalOpen(true)}
            className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#F8FAFC] transition-colors cursor-pointer"
          >
            <div className="text-[11px] text-[#64748B]">參考匯率（點擊修改）</div>
            <div className="text-xs font-semibold text-[#0F172A] num-tabular mt-0.5">
              USD/TWD {fxRates.USD.toFixed(2)}
            </div>
          </button>

          <div className="px-3 pt-2 border-t border-[#E2E8F0] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#0F172A] truncate">
                {user.displayName || '個人帳戶'}
              </div>
              <div className="text-[11px] text-[#64748B] truncate">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer shrink-0"
              title="登出"
              aria-label="登出"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0 pb-16 lg:pb-0">
        {/* Top Bar Contract: Breadcrumb — Contextual Metadata — Single Primary Action */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-xs border-b border-[#E2E8F0] px-4 sm:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2 min-w-0">
            <span className="lg:hidden text-base font-bold text-[#0F172A] whitespace-nowrap">
              金庫
            </span>
            <span className="lg:hidden text-[#CBD5E1]" aria-hidden="true">
              /
            </span>
            <h1 className="text-base font-semibold text-[#0F172A] truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="hidden md:flex items-center gap-3 text-xs text-[#64748B] whitespace-nowrap">
            <button
              type="button"
              onClick={() => setFxModalOpen(true)}
              className="hover:text-[#0F172A] transition-colors cursor-pointer num-tabular"
            >
              USD/TWD {fxRates.USD.toFixed(2)}
            </button>
            <span aria-hidden="true">·</span>
            <span className="num-tabular">
              上次更新 {formatSyncTime(profile?.lastPriceSyncAt || '')}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSyncPrices}
              disabled={isSyncingPrices}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingPrices ? 'animate-spin' : ''}`} />
              <span>{isSyncingPrices ? '更新淨值中...' : '一鍵更新今日淨值'}</span>
            </button>
          </div>
        </header>

        {/* Sync Result Summary Banner (when items failed or citations available) */}
        {lastSyncSummary && showSyncBanner && (
          <div className="mx-4 sm:mx-8 mt-5 bg-white border border-[#E2E8F0] rounded-xl px-5 py-3.5 flex flex-wrap items-start justify-between gap-3 text-xs">
            <div className="space-y-1.5 min-w-0">
              <div className="text-[#0F172A] font-medium">
                每日淨值同步結果（{formatSyncTime(lastSyncSummary.syncedAt)}）：已更新股票{' '}
                <span className="num-tabular font-semibold">{lastSyncSummary.stocksUpdated}</span>{' '}
                檔、基金{' '}
                <span className="num-tabular font-semibold">{lastSyncSummary.fundsUpdated}</span> 檔
              </div>
              {(lastSyncSummary.stocksFailed.length > 0 ||
                lastSyncSummary.fundsFailed.length > 0) && (
                <div className="text-[#64748B]">
                  未自動取得報價（請至對應頁面點擊價格手動覆寫）：
                  {[...lastSyncSummary.stocksFailed, ...lastSyncSummary.fundsFailed].join('、')}
                </div>
              )}
              {lastSyncSummary.citations.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#64748B]">
                  <span>淨值檢索來源：</span>
                  {lastSyncSummary.citations.slice(0, 4).map((c) => (
                    <a
                      key={c.uri}
                      href={c.uri}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#0284C7] hover:underline"
                    >
                      <span className="max-w-44 truncate">{c.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowSyncBanner(false)}
              className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer shrink-0"
              aria-label="關閉同步摘要"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-8 py-6 max-w-7xl w-full mx-auto">
          {dataLoading ? (
            <div className="space-y-6 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-28 bg-white border border-[#E2E8F0] rounded-xl"
                  />
                ))}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 h-80 bg-white border border-[#E2E8F0] rounded-xl" />
                <div className="lg:col-span-6 h-80 bg-white border border-[#E2E8F0] rounded-xl" />
              </div>
            </div>
          ) : (
            <>
              {activeView === 'overview' && <OverviewView onNavigate={handleNavigate} />}
              {activeView === 'stocks' && (
                <StocksView
                  highlightedStockId={highlightedStockId}
                  onClearHighlight={() => setHighlightedStockId(null)}
                  onJumpToFund={(fundId) => handleNavigate('funds', { selectFundId: fundId })}
                />
              )}
              {activeView === 'funds' && (
                <FundsView
                  selectedFundId={selectedFundId}
                  onSelectFundId={setSelectedFundId}
                  onJumpToStock={(stockId) =>
                    handleNavigate('stocks', { highlightStockId: stockId })
                  }
                />
              )}
              {activeView === 'cash' && <CashView onOpenFxModal={() => setFxModalOpen(true)} />}
              {activeView === 'history' && <HistoryView />}
            </>
          )}

          {/* Quiet Footer with Account Utility */}
          {!dataLoading && hasAnyData && (
            <footer className="mt-10 pt-5 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-4 text-xs text-[#64748B]">
              <span>金庫 · 所有金額已依參考匯率統一換算為新台幣（TWD）· 台股紅漲綠跌配色</span>
              <div className="flex items-center gap-4">
                {!confirmClear ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1 text-[#64748B] hover:text-[#DC2626] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    清空全部資料
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-2">
                    <span className="text-[#DC2626] font-medium">確定清空所有部位？</span>
                    <button
                      type="button"
                      onClick={async () => {
                        setConfirmClear(false);
                        await clearAllData();
                      }}
                      className="text-[#DC2626] font-semibold hover:underline cursor-pointer"
                    >
                      確定清空
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClear(false)}
                      className="text-[#64748B] hover:underline cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                )}
              </div>
            </footer>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (height 56px, well under 15% cap) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white border-t border-[#E2E8F0] grid grid-cols-5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#1E3A5F]' : 'text-[#64748B]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full px-1">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* FX Modal */}
      {fxModalOpen && <FxRateModal onClose={() => setFxModalOpen(false)} />}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-16 lg:bottom-6 right-4 sm:right-6 z-50 space-y-2 max-w-sm w-full pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto bg-white border rounded-lg px-4 py-3 text-xs shadow-sm flex items-start justify-between gap-3 ${
                t.type === 'error'
                  ? 'border-[#DC2626]/40 text-[#991B1B]'
                  : t.type === 'success'
                    ? 'border-[#1E3A5F]/30 text-[#0F172A]'
                    : 'border-[#E2E8F0] text-[#475569]'
              }`}
            >
              <span className="leading-relaxed">{t.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-[#94A3B8] hover:text-[#0F172A] cursor-pointer shrink-0"
                aria-label="關閉通知"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PortfolioProvider>
        <DashboardShell />
      </PortfolioProvider>
    </ErrorBoundary>
  );
}
