import React, { useState } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { formatCurrency, formatTwd, getFxRateToTwd, type ComputedCash } from '../lib/portfolioMath';
import type { CurrencyCode } from '../types/portfolio';

interface Props {
  onOpenFxModal: () => void;
}

interface CashFormState {
  name: string;
  accountType: string;
  currency: CurrencyCode;
  balance: string;
  note: string;
}

const EMPTY_CASH_FORM: CashFormState = {
  name: '',
  accountType: '活存',
  currency: 'TWD',
  balance: '',
  note: '',
};

export function CashView({ onOpenFxModal }: Props) {
  const {
    metrics,
    fxRates,
    addCashAccount,
    updateCashAccount,
    quickUpdateCashBalance,
    deleteCashAccount,
  } = usePortfolio();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<ComputedCash | null>(null);
  const [form, setForm] = useState<CashFormState>(EMPTY_CASH_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [inlineId, setInlineId] = useState<string | null>(null);
  const [inlineVal, setInlineVal] = useState('');

  const openCreateModal = () => {
    setEditingAccount(null);
    setForm(EMPTY_CASH_FORM);
    setModalOpen(true);
  };

  const openEditModal = (acc: ComputedCash) => {
    setEditingAccount(acc);
    setForm({
      name: acc.name,
      accountType: acc.accountType,
      currency: acc.currency,
      balance: String(acc.balance),
      note: acc.note,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const balance = parseFloat(form.balance);
    if (!form.name.trim() || Number.isNaN(balance) || balance < 0) return;

    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        accountType: form.accountType.trim() || '活存',
        currency: form.currency,
        balance,
        note: form.note.trim(),
      };
      if (editingAccount) {
        await updateCashAccount(editingAccount.id, payload);
      } else {
        await addCashAccount(payload);
      }
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const commitInlineBalance = async (id: string) => {
    const val = parseFloat(inlineVal);
    if (!Number.isNaN(val) && val >= 0) {
      await quickUpdateCashBalance(id, val);
    }
    setInlineId(null);
  };

  return (
    <div className="space-y-6">
      {/* Cash Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">現金總餘額（台幣換算）</div>
          <div className="mt-2 text-2xl font-bold text-[#0F172A] num-tabular">
            {formatTwd(metrics.cashTwd)}
          </div>
          <div className="mt-1.5 text-xs text-[#64748B]">
            共 {metrics.cashAccounts.length} 個手動管理帳戶
          </div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">現金佔總資產比重</div>
          <div className="mt-2 text-2xl font-bold text-[#0F172A] num-tabular">
            {metrics.totalTwd > 0 ? ((metrics.cashTwd / metrics.totalTwd) * 100).toFixed(1) : '0.0'}%
          </div>
          <div className="mt-1.5 text-xs text-[#64748B]">總資產 {formatTwd(metrics.totalTwd)}</div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-[#64748B]">目前外幣換算匯率</div>
            <div className="mt-2 text-sm font-semibold text-[#0F172A] num-tabular">
              USD {fxRates.USD.toFixed(2)} · JPY {fxRates.JPY.toFixed(4)}
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenFxModal}
            className="mt-2 text-xs font-medium text-[#1E3A5F] hover:underline text-left cursor-pointer"
          >
            調整外幣換算匯率
          </button>
        </div>
      </section>

      {/* Cash Accounts Table with Instant Inline Balance Edit */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">現金與銀行帳戶餘額</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              點擊任一帳戶餘額數字即可原地手動輸入更新，立即同步至總資產圓餅圖
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            新增現金帳戶
          </button>
        </div>

        {metrics.cashAccounts.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#0F172A]">尚未建立現金帳戶</p>
            <p className="text-xs text-[#64748B] mt-1">
              點選「新增現金帳戶」手動記錄台幣交割戶、活存、定存或外幣現金餘額。
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-6 text-left">帳戶名稱與類型</th>
                  <th className="py-3 px-4 text-left">幣別與匯率</th>
                  <th className="py-3 px-4 text-right">手動輸入餘額（原幣）</th>
                  <th className="py-3 px-4 text-right">台幣等值</th>
                  <th className="py-3 px-4 text-right">佔總資產</th>
                  <th className="py-3 px-6 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {metrics.cashAccounts.map((acc) => {
                  const rate = getFxRateToTwd(acc.currency, fxRates);
                  return (
                    <tr key={acc.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-3.5 px-6">
                        <div className="font-semibold text-[#0F172A]">{acc.name}</div>
                        <div className="text-xs text-[#64748B] mt-0.5 flex items-center gap-1.5">
                          <span>{acc.accountType}</span>
                          {acc.note && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-xs">{acc.note}</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-xs text-[#64748B] num-tabular">
                        {acc.currency}
                        {acc.currency !== 'TWD' && ` (× ${rate.toFixed(3)})`}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {inlineId === acc.id ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              autoFocus
                              value={inlineVal}
                              onChange={(e) => setInlineVal(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') commitInlineBalance(acc.id);
                                if (e.key === 'Escape') setInlineId(null);
                              }}
                              className="w-32 px-2.5 py-1 text-sm text-right num-tabular border border-[#1E3A5F] rounded bg-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => commitInlineBalance(acc.id)}
                              className="p-1 text-[#1E3A5F] hover:bg-[#F1F5F9] rounded cursor-pointer"
                              aria-label="儲存餘額"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setInlineId(null)}
                              className="p-1 text-[#64748B] hover:bg-[#F1F5F9] rounded cursor-pointer"
                              aria-label="取消"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setInlineId(acc.id);
                              setInlineVal(String(acc.balance));
                            }}
                            className="inline-flex items-center gap-1.5 num-tabular font-semibold text-[#0F172A] hover:text-[#1E3A5F] cursor-pointer group"
                            title="點擊直接修改餘額"
                          >
                            <span>
                              {formatCurrency(
                                acc.balance,
                                acc.currency,
                                acc.currency === 'TWD' || acc.currency === 'JPY' ? 0 : 2,
                              )}
                            </span>
                            <Pencil className="w-3 h-3 text-[#94A3B8] opacity-60 group-hover:opacity-100" />
                          </button>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right num-tabular font-semibold text-[#0F172A]">
                        {formatTwd(acc.balanceTwd)}
                      </td>

                      <td className="py-3.5 px-4 text-right num-tabular text-[#64748B]">
                        {acc.weightPercent.toFixed(1)}%
                      </td>

                      <td className="py-3.5 px-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(acc)}
                            className="p-1.5 text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg cursor-pointer"
                            aria-label={`編輯 ${acc.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCashAccount(acc.id)}
                            className="p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                            aria-label={`刪除 ${acc.name}`}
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

      {/* Add / Edit Cash Account Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0F172A]">
                {editingAccount ? '編輯現金帳戶' : '新增現金帳戶'}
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

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <label className="block">
                <span className="block text-xs font-medium text-[#0F172A] mb-1">帳戶名稱 *</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  placeholder="例如 國泰世華交割戶、玉山美元活存"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                />
              </label>

              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">帳戶類型</span>
                  <select
                    value={form.accountType}
                    onChange={(e) => setForm((p) => ({ ...p, accountType: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F]"
                  >
                    <option value="活存">活存</option>
                    <option value="交割戶">交割戶</option>
                    <option value="定存">定存</option>
                    <option value="外幣活存">外幣活存</option>
                    <option value="現金">現金</option>
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#0F172A] mb-1">幣別</span>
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

              <label className="block">
                <span className="block text-xs font-medium text-[#0F172A] mb-1">
                  目前餘額（{form.currency}） *
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.balance}
                  onChange={(e) => setForm((p) => ({ ...p, balance: e.target.value }))}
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
                  placeholder="例如：緊急預備金、美股加碼資金"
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
                  {submitting ? '儲存中...' : editingAccount ? '儲存變更' : '新增帳戶'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
