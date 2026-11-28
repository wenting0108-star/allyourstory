import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BookmarkPlus,
  ExternalLink,
  Layers,
  Plus,
  Sparkles,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { formatPercent, formatTwd, getTwPnlColorClass } from '../lib/portfolioMath';
import type { ActiveView } from '../types/portfolio';

interface Props {
  onNavigate: (view: ActiveView, opts?: { highlightStockId?: string; selectFundId?: string }) => void;
}

const ASSET_COLORS = {
  stocks: '#1E3A5F',
  funds: '#0284C7',
  cash: '#94A3B8',
};

const TOP_HOLDING_PALETTE = [
  '#1E3A5F',
  '#0284C7',
  '#3B82F6',
  '#475569',
  '#64748B',
  '#94A3B8',
];

export function OverviewView({ onNavigate }: Props) {
  const {
    metrics,
    snapshots,
    stocks,
    funds,
    cashAccounts,
    recordDailySnapshot,
    loadSampleData,
    pushToast,
  } = usePortfolio();

  const [pieMode, setPieMode] = useState<'category' | 'top'>('category');
  const [savingSnap, setSavingSnap] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);

  const isEmpty = stocks.length === 0 && funds.length === 0 && cashAccounts.length === 0;

  const categoryPieData = useMemo(() => {
    const items = [
      {
        key: 'stocks' as const,
        name: '股票部位',
        value: Math.max(0, Math.round(metrics.stocksTwd)),
        color: ASSET_COLORS.stocks,
        percent: metrics.totalTwd > 0 ? (metrics.stocksTwd / metrics.totalTwd) * 100 : 0,
        targetView: 'stocks' as ActiveView,
      },
      {
        key: 'funds' as const,
        name: '基金部位',
        value: Math.max(0, Math.round(metrics.fundsTwd)),
        color: ASSET_COLORS.funds,
        percent: metrics.totalTwd > 0 ? (metrics.fundsTwd / metrics.totalTwd) * 100 : 0,
        targetView: 'funds' as ActiveView,
      },
      {
        key: 'cash' as const,
        name: '現金部位',
        value: Math.max(0, Math.round(metrics.cashTwd)),
        color: ASSET_COLORS.cash,
        percent: metrics.totalTwd > 0 ? (metrics.cashTwd / metrics.totalTwd) * 100 : 0,
        targetView: 'cash' as ActiveView,
      },
    ];
    return items;
  }, [metrics]);

  const topHoldingsPieData = useMemo(() => {
    const combined: Array<{ name: string; value: number; targetView: ActiveView }> = [
      ...metrics.stocks.map((s) => ({
        name: `${s.symbol} ${s.name}`,
        value: Math.round(s.marketValueTwd),
        targetView: 'stocks' as ActiveView,
      })),
      ...metrics.funds.map((f) => ({
        name: f.name,
        value: Math.round(f.marketValueTwd),
        targetView: 'funds' as ActiveView,
      })),
      ...(metrics.cashTwd > 0
        ? [{ name: '現金合計', value: Math.round(metrics.cashTwd), targetView: 'cash' as ActiveView }]
        : []),
    ]
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value);

    const topFive = combined.slice(0, 5);
    const restSum = combined.slice(5).reduce((sum, item) => sum + item.value, 0);
    const list = restSum > 0 ? [...topFive, { name: '其他標的', value: restSum, targetView: 'overview' as ActiveView }] : topFive;

    return list.map((item, idx) => ({
      ...item,
      color: TOP_HOLDING_PALETTE[idx % TOP_HOLDING_PALETTE.length],
      percent: metrics.totalTwd > 0 ? (item.value / metrics.totalTwd) * 100 : 0,
    }));
  }, [metrics]);

  const activePieData = pieMode === 'category' ? categoryPieData : topHoldingsPieData;
  const nonZeroPieData = activePieData.filter((d) => d.value > 0);

  const dailyDelta = useMemo(() => {
    if (snapshots.length < 2) return null;
    const latest = snapshots[snapshots.length - 1];
    const prev = snapshots[snapshots.length - 2];
    const diff = latest.totalTwd - prev.totalTwd;
    const pct = prev.totalTwd > 0 ? (diff / prev.totalTwd) * 100 : 0;
    return { diff, pct, prevDate: prev.date, latestDate: latest.date };
  }, [snapshots]);

  const handleSaveSnapshot = async () => {
    setSavingSnap(true);
    try {
      await recordDailySnapshot();
      pushToast('success', '已儲存今日總資產淨值快照');
    } finally {
      setSavingSnap(false);
    }
  };

  const handleLoadSample = async () => {
    setLoadingSample(true);
    try {
      await loadSampleData();
    } finally {
      setLoadingSample(false);
    }
  };

  if (isEmpty) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-10 max-w-2xl mx-auto mt-8 text-center">
        <h2 className="text-xl font-bold text-[#0F172A]">開始建立你的個人資產總覽</h2>
        <p className="text-sm text-[#64748B] mt-3 leading-relaxed">
          目前帳戶尚未有股票、基金或現金紀錄。你可以立即新增第一筆部位，或先載入一份台灣投資人範例組合來體驗總資產圓餅圖、基金連動持股與一鍵更新淨值功能。
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={loadingSample}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {loadingSample ? '載入範例中...' : '載入台灣投資人範例組合'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('stocks')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0F172A] border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            手動新增第一筆股票
          </button>
          <button
            type="button"
            onClick={() => onNavigate('cash')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0F172A] border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            輸入現金餘額
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Row 1: 4-Column Full-Width KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">總資產淨值（台幣基準）</div>
          <div className="mt-2 text-2xl font-bold text-[#0F172A] num-tabular tracking-tight">
            {formatTwd(metrics.totalTwd)}
          </div>
          <div className="mt-2 text-xs text-[#64748B] flex items-center gap-1.5">
            <span>股票 {stocks.length} 檔</span>
            <span aria-hidden="true">·</span>
            <span>基金 {funds.length} 檔</span>
            <span aria-hidden="true">·</span>
            <span>現金 {cashAccounts.length} 戶</span>
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">投資總投入成本（股＋基）</div>
          <div className="mt-2 text-2xl font-bold text-[#0F172A] num-tabular tracking-tight">
            {formatTwd(metrics.totalInvestedCostTwd)}
          </div>
          <div className="mt-2 text-xs text-[#64748B] num-tabular">
            投資現值 {formatTwd(metrics.stocksTwd + metrics.fundsTwd)}
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">累計未實現損益與報酬率</div>
          <div
            className={`mt-2 text-2xl font-bold num-tabular tracking-tight flex items-center gap-1 ${getTwPnlColorClass(
              metrics.totalUnrealizedPnlTwd,
            )}`}
          >
            {metrics.totalUnrealizedPnlTwd > 0 ? (
              <ArrowUpRight className="w-5 h-5 shrink-0" />
            ) : metrics.totalUnrealizedPnlTwd < 0 ? (
              <ArrowDownRight className="w-5 h-5 shrink-0" />
            ) : null}
            <span>{formatTwd(metrics.totalUnrealizedPnlTwd, true)}</span>
          </div>
          <div className={`mt-2 text-xs font-semibold num-tabular ${getTwPnlColorClass(metrics.totalReturnRate)}`}>
            成本報酬率 {formatPercent(metrics.totalReturnRate)}
          </div>
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">
            {dailyDelta ? `較前期快照變動（${dailyDelta.prevDate}）` : '現金流動性佔比'}
          </div>
          {dailyDelta ? (
            <>
              <div
                className={`mt-2 text-2xl font-bold num-tabular tracking-tight flex items-center gap-1 ${getTwPnlColorClass(
                  dailyDelta.diff,
                )}`}
              >
                {dailyDelta.diff > 0 ? (
                  <ArrowUpRight className="w-5 h-5 shrink-0" />
                ) : dailyDelta.diff < 0 ? (
                  <ArrowDownRight className="w-5 h-5 shrink-0" />
                ) : null}
                <span>{formatTwd(dailyDelta.diff, true)}</span>
              </div>
              <div className={`mt-2 text-xs font-semibold num-tabular ${getTwPnlColorClass(dailyDelta.pct)}`}>
                日變動 {formatPercent(dailyDelta.pct)}
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 text-2xl font-bold text-[#0F172A] num-tabular tracking-tight">
                {formatTwd(metrics.cashTwd)}
              </div>
              <div className="mt-2 text-xs text-[#64748B] num-tabular">
                佔總資產 {metrics.totalTwd > 0 ? ((metrics.cashTwd / metrics.totalTwd) * 100).toFixed(1) : '0.0'}%
              </div>
            </>
          )}
        </div>
      </section>

      {/* Row 2: 2-Column Main Visuals — Total Asset Pie Chart + Daily Net Worth Curve */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 6 cols: Total Asset Allocation Pie Chart */}
        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">總資產配置圓餅圖</h2>
              <p className="text-xs text-[#64748B] mt-0.5">點擊區塊或右側明細可直接檢視該資產部位</p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
              <button
                type="button"
                onClick={() => setPieMode('category')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  pieMode === 'category'
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                資產類別
              </button>
              <button
                type="button"
                onClick={() => setPieMode('top')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  pieMode === 'top'
                    ? 'bg-white text-[#0F172A] shadow-xs'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                主要標的
              </button>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-6 items-center flex-1">
            <div className="md:col-span-6 h-60 relative">
              {nonZeroPieData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={nonZeroPieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={62}
                      outerRadius={94}
                      paddingAngle={2}
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      onClick={(_, index) => {
                        const target = nonZeroPieData[index]?.targetView;
                        if (target && target !== 'overview') {
                          onNavigate(target);
                        }
                      }}
                      className="cursor-pointer focus:outline-none"
                    >
                      {nonZeroPieData.map((entry, idx) => (
                        <Cell key={`${entry.name}-${idx}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val) => [formatTwd(Number(val ?? 0)), '市值']}
                      contentStyle={{
                        backgroundColor: '#FFFFFF',
                        border: '1px solid #E2E8F0',
                        borderRadius: '8px',
                        fontSize: '12px',
                        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-xs text-[#64748B]">
                  尚無資產金額資料
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                <span className="text-[11px] text-[#64748B]">總計</span>
                <span className="text-sm font-bold text-[#0F172A] num-tabular mt-0.5">
                  {formatTwd(metrics.totalTwd)}
                </span>
              </div>
            </div>

            <div className="md:col-span-6 divide-y divide-[#E2E8F0]">
              {activePieData.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onClick={() => {
                    if (item.targetView !== 'overview') onNavigate(item.targetView);
                  }}
                  className="w-full py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-sm font-medium text-[#0F172A] truncate">{item.name}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold text-[#0F172A] num-tabular">
                      {formatTwd(item.value)}
                    </div>
                    <div className="text-xs text-[#64748B] num-tabular">{item.percent.toFixed(1)}%</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Sub-summary row for Stocks & Funds ROI */}
          <div className="mt-5 pt-4 border-t border-[#E2E8F0] grid grid-cols-2 gap-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">股票部位報酬率</span>
              <span className={`font-semibold num-tabular ${getTwPnlColorClass(metrics.stocksReturnRate)}`}>
                {formatPercent(metrics.stocksReturnRate)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">基金部位報酬率</span>
              <span className={`font-semibold num-tabular ${getTwPnlColorClass(metrics.fundsReturnRate)}`}>
                {formatPercent(metrics.fundsReturnRate)}
              </span>
            </div>
          </div>
        </div>

        {/* Right 6 cols: Daily Net Worth Trend Chart */}
        <div className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">每日總資產淨值走勢</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                每次點擊更新或儲存快照即自動留存當日淨值紀錄
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveSnapshot}
              disabled={savingSnap}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A5F] border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              {savingSnap ? '紀錄中...' : '儲存今日快照'}
            </button>
          </div>

          <div className="mt-5 flex-1 min-h-60">
            {snapshots.length > 0 ? (
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={snapshots} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="netWorthFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#1E3A5F" stopOpacity={0.16} />
                      <stop offset="100%" stopColor="#1E3A5F" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(v: string) => v.slice(5)}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v: number) => `${(v / 10000).toFixed(0)}萬`}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={56}
                    domain={['auto', 'auto']}
                  />
                  <Tooltip
                    formatter={(val) => [formatTwd(Number(val ?? 0)), '總資產淨值']}
                    labelFormatter={(label) => `日期 ${String(label ?? '')}`}
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      border: '1px solid #E2E8F0',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="totalTwd"
                    stroke="#1E3A5F"
                    strokeWidth={2}
                    fill="url(#netWorthFill)"
                    dot={{ r: 3, fill: '#1E3A5F', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#1E3A5F' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-60 flex flex-col items-center justify-center text-center px-4">
                <p className="text-sm font-medium text-[#0F172A]">尚未建立每日淨值快照</p>
                <p className="text-xs text-[#64748B] mt-1">
                  點擊右上角「一鍵更新今日淨值」或「儲存今日快照」即可開始累積走勢曲線。
                </p>
              </div>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#64748B]">
            <span>已累積 {snapshots.length} 筆每日淨值紀錄</span>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-[#1E3A5F] font-medium hover:underline cursor-pointer whitespace-nowrap"
            >
              檢視完整每日明細
            </button>
          </div>
        </div>
      </section>

      {/* Row 3: Look-Through Top Stock Exposures (Direct Stocks + Indirect Fund Constituents) */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A] flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#0284C7]" />
              穿透式前十大持股曝險（合併直接持股與基金成分股）
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              自動將各檔基金之持股權重依市值換算為間接持有金額，協助辨識重疊集中風險
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('funds')}
            className="text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer whitespace-nowrap"
          >
            管理基金持股明細
          </button>
        </div>

        {metrics.lookThrough.length === 0 ? (
          <div className="px-6 py-10 text-center text-xs text-[#64748B]">
            新增股票或於基金部位建立成分股權重後，系統將自動計算穿透持股總覽。
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-6 text-left">標的代號與名稱</th>
                  <th className="py-3 px-4 text-right">直接持股（台幣）</th>
                  <th className="py-3 px-4 text-right">基金間接持有（台幣）</th>
                  <th className="py-3 px-4 text-right">穿透合計曝險</th>
                  <th className="py-3 px-4 text-right">佔總資產</th>
                  <th className="py-3 px-6 text-left">來源基金連動</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {metrics.lookThrough.slice(0, 10).map((item) => {
                  const hasBoth = item.directTwd > 0 && item.indirectTwd > 0;
                  return (
                    <tr key={item.key} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3 px-6">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#0F172A]">{item.name}</span>
                          <span className="text-xs text-[#64748B] num-tabular">{item.ticker}</span>
                        </div>
                        {hasBoth && (
                          <div className="text-[11px] text-[#0284C7] mt-0.5">
                            直接持股與基金重疊持有
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right num-tabular text-[#0F172A]">
                        {item.directTwd > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              item.directStockId &&
                              onNavigate('stocks', { highlightStockId: item.directStockId })
                            }
                            className="hover:text-[#1E3A5F] hover:underline cursor-pointer"
                          >
                            {formatTwd(item.directTwd)}
                          </button>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right num-tabular text-[#0F172A]">
                        {item.indirectTwd > 0 ? (
                          formatTwd(item.indirectTwd)
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right num-tabular font-semibold text-[#0F172A]">
                        {formatTwd(item.totalTwd)}
                      </td>
                      <td className="py-3 px-4 text-right num-tabular text-[#64748B]">
                        {item.portfolioWeightPercent.toFixed(2)}%
                      </td>
                      <td className="py-3 px-6">
                        {item.fundSources.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#64748B]">
                            {item.fundSources.map((fs, i) => (
                              <button
                                key={`${fs.fundId}-${i}`}
                                type="button"
                                onClick={() => onNavigate('funds', { selectFundId: fs.fundId })}
                                className="inline-flex items-center gap-1 hover:text-[#1E3A5F] hover:underline cursor-pointer"
                              >
                                <span>
                                  {fs.fundName} ({fs.weightPercent}%)
                                </span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-[#94A3B8]">純直接持股</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
