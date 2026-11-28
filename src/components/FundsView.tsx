import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  ExternalLink,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import {
  formatCurrency,
  formatNumber,
  formatPercent,
  formatTwd,
  getTodayDateKey,
  getTwPnlColorClass,
  normalizeHoldingKey,
  type ComputedFund,
} from '../lib/portfolioMath';
import type { CurrencyCode, FundConstituent } from '../types/portfolio';

interface Props {
  selectedFundId: string | null;
  onSelectFundId: (id: string | null) => void;
  onJumpToStock: (stockId: string) => void;
}

interface FundFormState {
  name: string;
  code: string;
  category: string;
  currency: CurrencyCode;
  units: string;
  avgNav: string;
  currentNav: string;
  navDate: string;
  note: string;
}

const EMPTY_FUND_FORM: FundFormState = {
  name: '',
  code: '',
  category: '台股科技',
  currency: 'TWD',
  units: '',
  avgNav: '',
  currentNav: '',
  navDate: getTodayDateKey(),
  note: '',
};

export function FundsView({ selectedFundId, onSelectFundId, onJumpToStock }: Props) {
  const {
    metrics,
    addFund,
    updateFund,
    quickUpdateFundNav,
    updateFundConstituents,
    deleteFund,
    fetchFundHoldings,
    pushToast,
  } = usePortfolio();

  const [fundModalOpen, setFundModalOpen] = useState(false);
  const [editingFund, setEditingFund] = useState<ComputedFund | null>(null);
  const [form, setForm] = useState<FundFormState>(EMPTY_FUND_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [inlineNavId, setInlineNavId] = useState<string | null>(null);
  const [inlineNavVal, setInlineNavVal] = useState('');

  // Linked Constituent Holdings Editor & Auto-Fetch state
  const [editingConstituents, setEditingConstituents] = useState(false);
  const [draftConstituents, setDraftConstituents] = useState<FundConstituent[]>([]);
  const [fetchingHoldings, setFetchingHoldings] = useState(false);
  const [holdingCitations, setHoldingCitations] = useState<Array<{ title: string; uri: string }>>([]);
  const [savingConstituents, setSavingConstituents] = useState(false);

  // Auto-select first fund when available
  useEffect(() => {
    if (metrics.funds.length > 0 && (!selectedFundId || !metrics.funds.some((f) => f.id === selectedFundId))) {
      onSelectFundId(metrics.funds[0].id);
    } else if (metrics.funds.length === 0 && selectedFundId) {
      onSelectFundId(null);
    }
  }, [metrics.funds, selectedFundId, onSelectFundId]);

  const activeFund = useMemo(
    () => metrics.funds.find((f) => f.id === selectedFundId) ?? null,
    [metrics.funds, selectedFundId],
  );

  // Build quick lookup from normalized stock key -> direct stock holding
  const directStockMap = useMemo(() => {
    const map = new Map<string, { id: string; symbol: string; name: string; marketValueTwd: number }>();
    for (const s of metrics.stocks) {
      const key = normalizeHoldingKey(s.symbol, s.name);
      map.set(key, {
        id: s.id,
        symbol: s.symbol,
        name: s.name,
        marketValueTwd: s.marketValueTwd,
      });
    }
    return map;
  }, [metrics.stocks]);

  // Reset editor state when switching selected fund
  useEffect(() => {
    setEditingConstituents(false);
    setHoldingCitations([]);
  }, [selectedFundId]);

  const openCreateModal = () => {
    setEditingFund(null);
    setForm({ ...EMPTY_FUND_FORM, navDate: getTodayDateKey() });
    setFundModalOpen(true);
  };

  const openEditModal = (fund: ComputedFund) => {
    setEditingFund(fund);
    setForm({
      name: fund.name,
      code: fund.code,
      category: fund.category,
      currency: fund.currency,
      units: String(fund.units),
      avgNav: String(fund.avgNav),
      currentNav: String(fund.currentNav),
      navDate: fund.navDate || getTodayDateKey(),
      note: fund.note,
    });
    setFundModalOpen(true);
  };

  const handleFundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const units = parseFloat(form.units);
    const avgNav = parseFloat(form.avgNav);
    const currentNav = parseFloat(form.currentNav);
    if (!form.name.trim() || Number.isNaN(units) || units < 0 || Number.isNaN(avgNav) || avgNav < 0) {
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        code: form.code.trim(),
        category: form.category.trim(),
        currency: form.currency,
        units,
        avgNav,
        currentNav: Number.isNaN(currentNav) ? avgNav : Math.max(0, currentNav),
        navDate: form.navDate || getTodayDateKey(),
        navSource: 'manual' as const,
        constituents: editingFund ? editingFund.constituents : [],
        note: form.note.trim(),
      };
      if (editingFund) {
        await updateFund(editingFund.id, payload);
      } else {
        await addFund(payload);
      }
      setFundModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const commitInlineNav = async (id: string) => {
    const val = parseFloat(inlineNavVal);
    if (!Number.isNaN(val) && val >= 0) {
      await quickUpdateFundNav(id, val, getTodayDateKey());
    }
    setInlineNavId(null);
  };

  const startEditingConstituents = () => {
    if (!activeFund) return;
    setDraftConstituents(
      activeFund.constituents.length > 0
        ? activeFund.constituents.map((c) => ({ ...c }))
        : [{ ticker: '', name: '', weightPercent: 0 }],
    );
    setEditingConstituents(true);
  };

  const handleAutoFetchHoldings = async () => {
    if (!activeFund) return;
    setFetchingHoldings(true);
    setHoldingCitations([]);
    try {
      const result = await fetchFundHoldings(activeFund.name, activeFund.code);
      if (result.constituents.length === 0) {
        pushToast('info', '查無該基金最新公開前十大持股，請手動輸入成分股明細');
        return;
      }
      setDraftConstituents(result.constituents);
      setHoldingCitations(result.citations || []);
      setEditingConstituents(true);
      pushToast('success', `已查得 ${result.constituents.length} 檔主要持股，請核對後點選「儲存持股明細」`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : '查詢基金持股明細失敗');
    } finally {
      setFetchingHoldings(false);
    }
  };

  const handleSaveConstituents = async () => {
    if (!activeFund) return;
    const cleaned = draftConstituents
      .map((c) => ({
        ticker: c.ticker.trim().toUpperCase().slice(0, 24),
        name: c.name.trim().slice(0, 80),
        weightPercent: Math.max(0, Math.min(100, Number(c.weightPercent) || 0)),
      }))
      .filter((c) => c.name.length > 0);

    const totalWeight = cleaned.reduce((sum, c) => sum + c.weightPercent, 0);
    if (totalWeight > 100.01) {
      pushToast('error', `持股權重總和不可超過 100%（目前為 ${totalWeight.toFixed(2)}%）`);
      return;
    }

    setSavingConstituents(true);
    try {
      await updateFundConstituents(activeFund.id, cleaned.slice(0, 20));
      setEditingConstituents(false);
    } finally {
      setSavingConstituents(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Fund Summary KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">基金總市值（台幣換算）</div>
          <div className="mt-2 text-2xl font-bold text-[#0F172A] num-tabular">
            {formatTwd(metrics.fundsTwd)}
          </div>
          <div className="mt-1.5 text-xs text-[#64748B] num-tabular">
            佔總資產 {metrics.totalTwd > 0 ? ((metrics.fundsTwd / metrics.totalTwd) * 100).toFixed(1) : '0.0'}%
          </div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">基金總投入成本</div>
          <div className="mt-2 text-2xl font-bold text-[#0F172A] num-tabular">
            {formatTwd(metrics.fundsCostTwd)}
          </div>
          <div className="mt-1.5 text-xs text-[#64748B]">共 {metrics.funds.length} 檔基金</div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">基金未實現損益與報酬率</div>
          <div
            className={`mt-2 text-2xl font-bold num-tabular flex items-center gap-1 ${getTwPnlColorClass(
              metrics.fundsPnlTwd,
            )}`}
          >
            {metrics.fundsPnlTwd > 0 ? (
              <ArrowUpRight className="w-5 h-5 shrink-0" />
            ) : metrics.fundsPnlTwd < 0 ? (
              <ArrowDownRight className="w-5 h-5 shrink-0" />
            ) : null}
            <span>{formatTwd(metrics.fundsPnlTwd, true)}</span>
          </div>
          <div className={`mt-1.5 text-xs font-semibold num-tabular ${getTwPnlColorClass(metrics.fundsReturnRate)}`}>
            總報酬率 {formatPercent(metrics.fundsReturnRate)}
          </div>
        </div>
      </section>

      {/* Multi-Fund Table */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">多檔基金部位損益明細</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              點選任一基金列，下方即連動顯示該基金的前十大持股與你的間接持有換算金額
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            新增基金部位
          </button>
        </div>

        {metrics.funds.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#0F172A]">目前尚未新增基金部位</p>
            <p className="text-xs text-[#64748B] mt-1">
              新增多檔台股或境外基金後，可追蹤每日淨值損益並連動穿透持股明細。
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-6 text-left">基金名稱與計價幣別</th>
                  <th className="py-3 px-3 text-right">持有單位數</th>
                  <th className="py-3 px-3 text-right">平均成本淨值</th>
                  <th className="py-3 px-3 text-right">最新淨值（可快編）</th>
                  <th className="py-3 px-3 text-right">成本（台幣）</th>
                  <th className="py-3 px-3 text-right">市值（台幣）</th>
                  <th className="py-3 px-3 text-right">損益 / 報酬率</th>
                  <th className="py-3 px-3 text-right">連動持股</th>
                  <th className="py-3 px-6 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {metrics.funds.map((f) => {
                  const isSelected = activeFund?.id === f.id;
                  const pnlColor = getTwPnlColorClass(f.pnlTwd);
                  return (
                    <tr
                      key={f.id}
                      onClick={() => onSelectFundId(f.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#F0F9FF]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="py-3.5 px-6">
                        <div className="flex items-center gap-2">
                          <ChevronRight
                            className={`w-4 h-4 shrink-0 transition-transform ${
                              isSelected ? 'text-[#0284C7] rotate-90' : 'text-[#94A3B8]'
                            }`}
                          />
                          <div>
                            <div className="font-semibold text-[#0F172A]">{f.name}</div>
                            <div className="text-xs text-[#64748B] mt-0.5 flex flex-wrap items-center gap-1.5">
                              {f.category && (
                                <>
                                  <span>{f.category}</span>
                                  <span aria-hidden="true">·</span>
                                </>
                              )}
                              <span>{f.currency}</span>
                              {f.navDate && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="num-tabular">淨值日 {f.navDate}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right num-tabular text-[#0F172A]">
                        {formatNumber(f.units, 4)}
                      </td>

                      <td className="py-3.5 px-3 text-right num-tabular text-[#64748B]">
                        {formatCurrency(f.avgNav, f.currency, 2)}
                      </td>

                      <td
                        className="py-3.5 px-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {inlineNavId === f.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              step="0.0001"
                              min="0"
                              autoFocus
                              value={inlineNavVal}
                              onChange={(e) => setInlineNavVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitInlineNav(f.id);
                                if (e.key === 'Escape') setInlineNavId(null);
                              }}
                              className="w-24 px-2 py-1 text-xs text-right num-tabular border border-[#1E3A5F] rounded bg-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => commitInlineNav(f.id)}
                              className="p-1 text-[#1E3A5F] hover:bg-[#F1F5F9] rounded cursor-pointer"
                              aria-label="儲存淨值"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setInlineNavId(null)}
                              className="p-1 text-[#64748B] hover:bg-[#F1F5F9] rounded cursor-pointer"
                              aria-label="取消"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setInlineNavId(f.id);
                              setInlineNavVal(String(f.currentNav));
                            }}
                            className="inline-flex items-center gap-1.5 num-tabular font-medium text-[#0F172A] hover:text-[#1E3A5F] cursor-pointer group"
                            title="點擊手動更新基金最新淨值"
                          >
                            <span>{formatCurrency(f.currentNav, f.currency, 2)}</span>
                            <Pencil className="w-3 h-3 text-[#94A3B8] opacity-60 group-hover:opacity-100" />
                          </button>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right num-tabular text-[#64748B]">
                        {formatTwd(f.costTwd)}
                      </td>

                      <td className="py-3.5 px-3 text-right">
                        <div className="num-tabular font-semibold text-[#0F172A]">
                          {formatTwd(f.marketValueTwd)}
                        </div>
                        {f.currency !== 'TWD' && (
                          <div className="text-[11px] text-[#64748B] num-tabular">
                            {formatCurrency(f.marketValueNative, f.currency, 2)}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right">
                        <div className={`num-tabular font-semibold inline-flex items-center gap-0.5 ${pnlColor}`}>
                          {f.pnlTwd > 0 ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : f.pnlTwd < 0 ? (
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          ) : null}
                          <span>{formatTwd(f.pnlTwd, true)}</span>
                        </div>
                        <div className={`text-xs font-semibold num-tabular ${pnlColor}`}>
                          {formatPercent(f.returnRate)}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 text-right num-tabular text-xs text-[#0284C7] font-medium">
                        {f.constituents.length > 0 ? `${f.constituents.length} 檔明細` : '尚未設定'}
                      </td>

                      <td
                        className="py-3.5 px-6 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(f)}
                            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer"
                            aria-label={`編輯 ${f.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteFund(f.id)}
                            className="p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg transition-colors cursor-pointer"
                            aria-label={`刪除 ${f.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Linked Constituent Holdings Panel */}
      {activeFund && (
        <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#0284C7]" />
                <h3 className="text-base font-semibold text-[#0F172A]">
                  {activeFund.name} — 連動持股明細
                </h3>
              </div>
              <p className="text-xs text-[#64748B] mt-1 flex flex-wrap items-center gap-2">
                <span className="num-tabular">基金現值 {formatTwd(activeFund.marketValueTwd)}</span>
                <span aria-hidden="true">·</span>
                <span className="num-tabular">
                  已登錄持股權重合計 {activeFund.totalConstituentWeight.toFixed(2)}%
                </span>
                <span aria-hidden="true">·</span>
                <span>自動比對股票部位並換算實際間接持股金額</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoFetchHoldings}
                disabled={fetchingHoldings}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1E3A5F] border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${fetchingHoldings ? 'animate-spin' : ''}`} />
                {fetchingHoldings ? '搜尋最新持股中...' : '自動查詢最新前十大持股'}
              </button>
              {!editingConstituents && (
                <button
                  type="button"
                  onClick={startEditingConstituents}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  編輯持股明細
                </button>
              )}
            </div>
          </div>

          {editingConstituents ? (
            <div className="p-6 space-y-4">
              {holdingCitations.length > 0 && (
                <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-x-3 gap-y-1 pb-3 border-b border-[#E2E8F0]">
                  <span className="font-medium text-[#0F172A]">查詢來源參考：</span>
                  {holdingCitations.slice(0, 4).map((c) => (
                    <a
                      key={c.uri}
                      href={c.uri}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#0284C7] hover:underline"
                    >
                      <span className="max-w-52 truncate">{c.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <div className="grid grid-cols-12 gap-3 text-xs font-medium text-[#64748B] px-1">
                  <div className="col-span-3">股票代號（用於連動）</div>
                  <div className="col-span-5">個股名稱 *</div>
                  <div className="col-span-3 text-right">佔基金權重 (%) *</div>
                  <div className="col-span-1 text-right">移除</div>
                </div>

                {draftConstituents.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-3 items-center">
                    <input
                      type="text"
                      maxLength={24}
                      placeholder="2330.TW / NVDA"
                      value={row.ticker}
                      onChange={(e) =>
                        setDraftConstituents((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, ticker: e.target.value } : item,
                          ),
                        )
                      }
                      className="col-span-3 px-3 py-2 text-xs num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                    />
                    <input
                      type="text"
                      maxLength={80}
                      placeholder="例如 台積電"
                      value={row.name}
                      onChange={(e) =>
                        setDraftConstituents((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, name: e.target.value } : item,
                          ),
                        )
                      }
                      className="col-span-5 px-3 py-2 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={row.weightPercent}
                      onChange={(e) =>
                        setDraftConstituents((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, weightPercent: parseFloat(e.target.value) || 0 }
                              : item,
                          ),
                        )
                      }
                      className="col-span-3 px-3 py-2 text-xs text-right num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                    />
                    <div className="col-span-1 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftConstituents((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 text-[#64748B] hover:text-[#DC2626] rounded cursor-pointer"
                        aria-label="移除列"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  disabled={draftConstituents.length >= 20}
                  onClick={() =>
                    setDraftConstituents((prev) => [
                      ...prev,
                      { ticker: '', name: '', weightPercent: 0 },
                    ])
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A5F] hover:underline cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  新增一檔成分股（最多 20 檔）
                </button>

                <div className="flex items-center gap-3">
                  <span className="text-xs text-[#64748B] num-tabular">
                    權重小計：
                    {draftConstituents
                      .reduce((s, c) => s + (Number(c.weightPercent) || 0), 0)
                      .toFixed(2)}
                    %
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingConstituents(false)}
                    className="px-3.5 py-2 text-xs font-medium text-[#64748B] hover:text-[#0F172A] rounded-lg cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveConstituents}
                    disabled={savingConstituents}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {savingConstituents ? '儲存中...' : '儲存持股明細'}
                  </button>
                </div>
              </div>
            </div>
          ) : activeFund.constituents.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-sm font-medium text-[#0F172A]">此基金尚未設定成分股明細</p>
              <p className="text-xs text-[#64748B] mt-1">
                點擊「自動查詢最新前十大持股」或「編輯持股明細」，即可將此基金市值自動連動換算至個股曝險。
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                    <th className="py-3 px-6 text-left">成分股代號與名稱</th>
                    <th className="py-3 px-4 text-right">佔基金權重</th>
                    <th className="py-3 px-4 text-right">換算間接持有（台幣）</th>
                    <th className="py-3 px-4 text-right">佔總資產比例</th>
                    <th className="py-3 px-6 text-left">股票部位連動狀態</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {activeFund.constituents.map((c, idx) => {
                    const indirectTwd = (activeFund.marketValueTwd * c.weightPercent) / 100;
                    const portfolioShare =
                      metrics.totalTwd > 0 ? (indirectTwd / metrics.totalTwd) * 100 : 0;
                    const key = normalizeHoldingKey(c.ticker, c.name);
                    const directMatch = directStockMap.get(key);

                    return (
                      <tr key={`${c.ticker}-${c.name}-${idx}`} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-6">
                          <span className="font-medium text-[#0F172A]">{c.name}</span>
                          {c.ticker && (
                            <span className="ml-2 text-xs text-[#64748B] num-tabular">
                              {c.ticker}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2 justify-end">
                            <div className="w-16 h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden hidden sm:block">
                              <div
                                className="h-full bg-[#0284C7]"
                                style={{ width: `${Math.min(100, c.weightPercent * 5)}%` }}
                              />
                            </div>
                            <span className="num-tabular font-medium text-[#0F172A]">
                              {c.weightPercent.toFixed(2)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right num-tabular font-semibold text-[#0F172A]">
                          {formatTwd(indirectTwd)}
                        </td>
                        <td className="py-3 px-4 text-right num-tabular text-[#64748B]">
                          {portfolioShare.toFixed(2)}%
                        </td>
                        <td className="py-3 px-6">
                          {directMatch ? (
                            <button
                              type="button"
                              onClick={() => onJumpToStock(directMatch.id)}
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0284C7] hover:underline cursor-pointer"
                            >
                              <span>
                                已直接持有（直接 {formatTwd(directMatch.marketValueTwd)} · 合計{' '}
                                {formatTwd(directMatch.marketValueTwd + indirectTwd)}）
                              </span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </button>
                          ) : (
                            <span className="text-xs text-[#94A3B8]">僅透過基金持有</span>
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
      )}

      {/* Add / Edit Fund Modal */}
      {fundModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0F172A]">
                {editingFund ? '編輯基金部位' : '新增基金部位'}
              </h3>
              <button
                type="button"
                onClick={() => setFundModalOpen(false)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg cursor-pointer"
                aria-label="關閉"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleFundSubmit} className="p-6 space-y-4">
              <label className="block">
                <span className="block text-xs font-medium text-[#0F172A] mb-1">基金完整名稱 *</span>
                <input
                  type="text"
                  required
                  maxLength={120}
                  placeholder="例如 安聯台灣科技基金、野村優質基金"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                />
              </label>

              <div className="grid grid-cols-3 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">
                    代碼/ISIN（選填）
                  </span>
                  <input
                    type="text"
                    maxLength={40}
                    placeholder="選填"
                    value={form.code}
                    onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                    className="w-full px-3 py-2 text-sm num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">分類</span>
                  <input
                    type="text"
                    maxLength={40}
                    placeholder="台股科技"
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">計價幣別</span>
                  <select
                    value={form.currency}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, currency: e.target.value as CurrencyCode }))
                    }
                    className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F]"
                  >
                    <option value="TWD">TWD 台幣</option>
                    <option value="USD">USD 美元</option>
                    <option value="JPY">JPY 日圓</option>
                    <option value="EUR">EUR 歐元</option>
                    <option value="HKD">HKD 港幣</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">持有單位數 *</span>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    required
                    value={form.units}
                    onChange={(e) => setForm((p) => ({ ...p, units: e.target.value }))}
                    className="w-full px-3 py-2 text-sm num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">
                    平均成本淨值 *
                  </span>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    required
                    value={form.avgNav}
                    onChange={(e) => setForm((p) => ({ ...p, avgNav: e.target.value }))}
                    className="w-full px-3 py-2 text-sm num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">最新淨值</span>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    placeholder="留空同成本"
                    value={form.currentNav}
                    onChange={(e) => setForm((p) => ({ ...p, currentNav: e.target.value }))}
                    className="w-full px-3 py-2 text-sm num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">淨值日期</span>
                  <input
                    type="date"
                    value={form.navDate}
                    onChange={(e) => setForm((p) => ({ ...p, navDate: e.target.value }))}
                    className="w-full px-3 py-2 text-sm num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">備註（選填）</span>
                  <input
                    type="text"
                    maxLength={200}
                    value={form.note}
                    onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
                    placeholder="例如：每月 6 號扣款"
                    className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>
              </div>

              <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setFundModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#64748B] hover:text-[#0F172A] rounded-lg cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting ? '儲存中...' : editingFund ? '儲存變更' : '新增基金'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
