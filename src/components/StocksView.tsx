import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import {
  formatCurrency,
  formatNumber,
  formatPercent,
  formatTwd,
  getTwPnlColorClass,
  type ComputedStock,
} from '../lib/portfolioMath';
import type { CurrencyCode, MarketType } from '../types/portfolio';

interface Props {
  highlightedStockId: string | null;
  onClearHighlight: () => void;
  onJumpToFund: (fundId: string) => void;
}

interface StockFormState {
  symbol: string;
  name: string;
  market: MarketType;
  currency: CurrencyCode;
  shares: string;
  avgCost: string;
  currentPrice: string;
  note: string;
}

const EMPTY_FORM: StockFormState = {
  symbol: '',
  name: '',
  market: 'TW',
  currency: 'TWD',
  shares: '',
  avgCost: '',
  currentPrice: '',
  note: '',
};

export function StocksView({ highlightedStockId, onClearHighlight, onJumpToFund }: Props) {
  const { metrics, addStock, updateStock, quickUpdateStockPrice, deleteStock } = usePortfolio();

  const [marketFilter, setMarketFilter] = useState<'ALL' | 'TW' | 'US'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingStock, setEditingStock] = useState<ComputedStock | null>(null);
  const [form, setForm] = useState<StockFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [inlinePriceId, setInlinePriceId] = useState<string | null>(null);
  const [inlinePriceVal, setInlinePriceVal] = useState('');

  const filteredStocks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return metrics.stocks.filter((s) => {
      if (marketFilter !== 'ALL' && s.market !== marketFilter) return false;
      if (!q) return true;
      return s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q);
    });
  }, [metrics.stocks, marketFilter, searchTerm]);

  const openCreateModal = () => {
    setEditingStock(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (stock: ComputedStock) => {
    setEditingStock(stock);
    setForm({
      symbol: stock.symbol,
      name: stock.name,
      market: stock.market,
      currency: stock.currency,
      shares: String(stock.shares),
      avgCost: String(stock.avgCost),
      currentPrice: String(stock.currentPrice),
      note: stock.note,
    });
    setModalOpen(true);
  };

  const handleMarketChange = (nextMarket: MarketType) => {
    setForm((prev) => ({
      ...prev,
      market: nextMarket,
      currency: nextMarket === 'TW' ? 'TWD' : nextMarket === 'US' ? 'USD' : prev.currency,
    }));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const shares = parseFloat(form.shares);
    const avgCost = parseFloat(form.avgCost);
    const currentPrice = parseFloat(form.currentPrice);
    if (!form.symbol.trim() || !form.name.trim()) return;
    if (Number.isNaN(shares) || shares < 0 || Number.isNaN(avgCost) || avgCost < 0) return;

    setSubmitting(true);
    try {
      const payload = {
        symbol: form.symbol.trim().toUpperCase(),
        name: form.name.trim(),
        market: form.market,
        currency: form.currency,
        shares,
        avgCost,
        currentPrice: Number.isNaN(currentPrice) ? avgCost : Math.max(0, currentPrice),
        priceSource: 'manual' as const,
        priceUpdatedAt: new Date().toISOString(),
        note: form.note.trim(),
      };
      if (editingStock) {
        await updateStock(editingStock.id, payload);
      } else {
        await addStock(payload);
      }
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const startInlinePrice = (stock: ComputedStock) => {
    setInlinePriceId(stock.id);
    setInlinePriceVal(String(stock.currentPrice));
  };

  const commitInlinePrice = async (id: string) => {
    const num = parseFloat(inlinePriceVal);
    if (!Number.isNaN(num) && num >= 0) {
      await quickUpdateStockPrice(id, num);
    }
    setInlinePriceId(null);
  };

  return (
    <div className="space-y-6">
      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">股票總市值（台幣換算）</div>
          <div className="mt-2 text-2xl font-bold text-[#0F172A] num-tabular">
            {formatTwd(metrics.stocksTwd)}
          </div>
          <div className="mt-1.5 text-xs text-[#64748B] num-tabular">
            佔總資產 {metrics.totalTwd > 0 ? ((metrics.stocksTwd / metrics.totalTwd) * 100).toFixed(1) : '0.0'}%
          </div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">股票總投入成本</div>
          <div className="mt-2 text-2xl font-bold text-[#0F172A] num-tabular">
            {formatTwd(metrics.stocksCostTwd)}
          </div>
          <div className="mt-1.5 text-xs text-[#64748B]">共 {metrics.stocks.length} 檔持股</div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">股票未實現損益與成本報酬率</div>
          <div
            className={`mt-2 text-2xl font-bold num-tabular flex items-center gap-1 ${getTwPnlColorClass(
              metrics.stocksPnlTwd,
            )}`}
          >
            {metrics.stocksPnlTwd > 0 ? (
              <ArrowUpRight className="w-5 h-5 shrink-0" />
            ) : metrics.stocksPnlTwd < 0 ? (
              <ArrowDownRight className="w-5 h-5 shrink-0" />
            ) : null}
            <span>{formatTwd(metrics.stocksPnlTwd, true)}</span>
          </div>
          <div className={`mt-1.5 text-xs font-semibold num-tabular ${getTwPnlColorClass(metrics.stocksReturnRate)}`}>
            成本報酬率 {formatPercent(metrics.stocksReturnRate)}
          </div>
        </div>
      </section>

      {/* Toolbar & Table */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] rounded-lg">
              {(
                [
                  { id: 'ALL', label: '全部股票' },
                  { id: 'TW', label: '台股' },
                  { id: 'US', label: '美股' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMarketFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    marketFilter === tab.id
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="搜尋代號或名稱..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white w-48"
              />
            </div>

            {highlightedStockId && (
              <button
                type="button"
                onClick={onClearHighlight}
                className="text-xs text-[#0284C7] hover:underline cursor-pointer whitespace-nowrap"
              >
                清除連動高亮
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            新增股票部位
          </button>
        </div>

        {filteredStocks.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#0F172A]">目前沒有符合條件的股票紀錄</p>
            <p className="text-xs text-[#64748B] mt-1">
              點選右上角「新增股票部位」開始建立台股或美股持股明細。
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-6 text-left">股票代號與名稱</th>
                  <th className="py-3 px-3 text-right">持有股數</th>
                  <th className="py-3 px-3 text-right">平均成本</th>
                  <th className="py-3 px-3 text-right">最新股價（可快編）</th>
                  <th className="py-3 px-3 text-right">投入成本（台幣）</th>
                  <th className="py-3 px-3 text-right">最新市值（台幣）</th>
                  <th className="py-3 px-3 text-right">損益金額 / 報酬率</th>
                  <th className="py-3 px-6 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredStocks.map((s) => {
                  const isHighlighted = highlightedStockId === s.id;
                  const pnlColor = getTwPnlColorClass(s.pnlTwd);
                  return (
                    <tr
                      key={s.id}
                      className={`transition-colors ${
                        isHighlighted ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="py-3.5 px-6">
                        <div className="font-semibold text-[#0F172A] flex items-center gap-2">
                          <span>{s.name}</span>
                          <span className="text-xs font-normal text-[#64748B] num-tabular">
                            {s.symbol}
                          </span>
                        </div>
                        <div className="text-xs text-[#64748B] mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span>{s.market === 'TW' ? '台股' : s.market === 'US' ? '美股' : '其他'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{s.currency}</span>
                          <span aria-hidden="true">·</span>
                          <span>{s.priceSource === 'auto' ? '自動報價' : '手動價'}</span>
                        </div>
                        {s.linkedFunds.length > 0 && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#0284C7]">
                            <Layers className="w-3 h-3 shrink-0" />
                            <span>另有基金間接持有：</span>
                            {s.linkedFunds.map((lf) => (
                              <button
                                key={lf.fundId}
                                type="button"
                                onClick={() => onJumpToFund(lf.fundId)}
                                className="hover:underline cursor-pointer"
                              >
                                {lf.fundName} ({formatTwd(lf.indirectTwd)})
                              </button>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right num-tabular text-[#0F172A]">
                        {formatNumber(s.shares, 4)}
                      </td>

                      <td className="py-3.5 px-3 text-right num-tabular text-[#64748B]">
                        {formatCurrency(s.avgCost, s.currency, s.currency === 'TWD' ? 2 : 2)}
                      </td>

                      <td className="py-3.5 px-3 text-right">
                        {inlinePriceId === s.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              autoFocus
                              value={inlinePriceVal}
                              onChange={(e) => setInlinePriceVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitInlinePrice(s.id);
                                if (e.key === 'Escape') setInlinePriceId(null);
                              }}
                              className="w-24 px-2 py-1 text-xs text-right num-tabular border border-[#1E3A5F] rounded bg-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => commitInlinePrice(s.id)}
                              className="p-1 text-[#1E3A5F] hover:bg-[#F1F5F9] rounded cursor-pointer"
                              aria-label="儲存股價"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setInlinePriceId(null)}
                              className="p-1 text-[#64748B] hover:bg-[#F1F5F9] rounded cursor-pointer"
                              aria-label="取消"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startInlinePrice(s)}
                            className="inline-flex items-center gap-1.5 num-tabular font-medium text-[#0F172A] hover:text-[#1E3A5F] cursor-pointer group"
                            title="點擊手動修改最新股價"
                          >
                            <span>{formatCurrency(s.currentPrice, s.currency, 2)}</span>
                            <Pencil className="w-3 h-3 text-[#94A3B8] opacity-60 group-hover:opacity-100" />
                          </button>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right num-tabular text-[#64748B]">
                        {formatTwd(s.costTwd)}
                      </td>

                      <td className="py-3.5 px-3 text-right">
                        <div className="num-tabular font-semibold text-[#0F172A]">
                          {formatTwd(s.marketValueTwd)}
                        </div>
                        {s.currency !== 'TWD' && (
                          <div className="text-[11px] text-[#64748B] num-tabular">
                            {formatCurrency(s.marketValueNative, s.currency, 2)}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-3 text-right">
                        <div className={`num-tabular font-semibold inline-flex items-center gap-0.5 ${pnlColor}`}>
                          {s.pnlTwd > 0 ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : s.pnlTwd < 0 ? (
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          ) : null}
                          <span>{formatTwd(s.pnlTwd, true)}</span>
                        </div>
                        <div className={`text-xs font-semibold num-tabular ${pnlColor}`}>
                          {formatPercent(s.returnRate)}
                        </div>
                      </td>

                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(s)}
                            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer"
                            aria-label={`編輯 ${s.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteStock(s.id)}
                            className="p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg transition-colors cursor-pointer"
                            aria-label={`刪除 ${s.name}`}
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

      {/* Add / Edit Stock Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0F172A]">
                {editingStock ? '編輯股票部位' : '新增股票部位'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg cursor-pointer"
                aria-label="關閉"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">市場別</span>
                  <select
                    value={form.market}
                    onChange={(e) => handleMarketChange(e.target.value as MarketType)}
                    className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F]"
                  >
                    <option value="TW">台股（TW）</option>
                    <option value="US">美股（US）</option>
                    <option value="OTHER">其他市場</option>
                  </select>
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

              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">
                    股票代號 *
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={24}
                    placeholder={form.market === 'TW' ? '例如 2330.TW 或 0050' : '例如 NVDA 或 VOO'}
                    value={form.symbol}
                    onChange={(e) => setForm((p) => ({ ...p, symbol: e.target.value }))}
                    className="w-full px-3 py-2 text-sm num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">
                    股票名稱 *
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    placeholder={form.market === 'TW' ? '例如 台積電' : '例如 NVIDIA'}
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">持有股數 *</span>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    required
                    value={form.shares}
                    onChange={(e) => setForm((p) => ({ ...p, shares: e.target.value }))}
                    className="w-full px-3 py-2 text-sm num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">
                    平均成本 ({form.currency}) *
                  </span>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    required
                    value={form.avgCost}
                    onChange={(e) => setForm((p) => ({ ...p, avgCost: e.target.value }))}
                    className="w-full px-3 py-2 text-sm num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">
                    目前股價 ({form.currency})
                  </span>
                  <input
                    type="number"
                    step="0.0001"
                    min="0"
                    placeholder="留空同成本"
                    value={form.currentPrice}
                    onChange={(e) => setForm((p) => ({ ...p, currentPrice: e.target.value }))}
                    className="w-full px-3 py-2 text-sm num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                  />
                </label>
              </div>

              <label className="block">
                <span className="block text-xs font-medium text-[#0F172A] mb-1">備註（選填）</span>
                <input
                  type="text"
                  maxLength={200}
                  value={form.note}
                  onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
                  placeholder="例如：長期存股、定期定額"
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                />
              </label>

              <div className="pt-3 border-t border-[#E2E8F0] flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#64748B] hover:text-[#0F172A] rounded-lg cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                >
                  {submitting ? '儲存中...' : editingStock ? '儲存變更' : '新增股票'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
