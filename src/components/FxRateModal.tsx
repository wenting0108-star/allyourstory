import React, { useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import type { FxRates } from '../types/portfolio';

interface Props {
  onClose: () => void;
}

export function FxRateModal({ onClose }: Props) {
  const { fxRates, updateFxRates, pushToast } = usePortfolio();
  const [form, setForm] = useState<FxRates>({ ...fxRates });
  const [fetching, setFetching] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleFetchLive = async () => {
    setFetching(true);
    try {
      const res = await fetch('/api/market/fx');
      if (!res.ok) throw new Error('無法取得即時匯率');
      const data = (await res.json()) as { rates: FxRates };
      if (data.rates) {
        setForm(data.rates);
        pushToast('success', '已抓取最新市場參考匯率');
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : '匯率抓取失敗');
    } finally {
      setFetching(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateFxRates(form);
      pushToast('success', '已儲存換算匯率設定');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const fields: Array<{ code: keyof FxRates; label: string }> = [
    { code: 'USD', label: '美元 USD → 台幣 TWD' },
    { code: 'JPY', label: '日圓 JPY → 台幣 TWD' },
    { code: 'EUR', label: '歐元 EUR → 台幣 TWD' },
    { code: 'HKD', label: '港幣 HKD → 台幣 TWD' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4">
      <div className="bg-white border border-[#E2E8F0] rounded-xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#0F172A]">外幣換算匯率設定</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#0F172A] rounded-lg transition-colors cursor-pointer"
            aria-label="關閉視窗"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-[#64748B]">
              用於將美股、外幣基金與外幣現金換算為新台幣總覽。
            </p>
            <button
              type="button"
              onClick={handleFetchLive}
              disabled={fetching}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#1E3A5F] border border-[#E2E8F0] hover:bg-[#F8FAFC] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fetching ? 'animate-spin' : ''}`} />
              {fetching ? '抓取中...' : '抓取即時匯率'}
            </button>
          </div>

          <div className="space-y-3">
            {fields.map((f) => (
              <label key={f.code} className="block">
                <span className="block text-xs font-medium text-[#0F172A] mb-1.5">{f.label}</span>
                <input
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  required
                  value={form[f.code]}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      [f.code]: parseFloat(e.target.value) || 0,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm num-tabular bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg focus:outline-none focus:border-[#1E3A5F] focus:bg-white"
                />
              </label>
            ))}
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-[#64748B] hover:text-[#0F172A] rounded-lg transition-colors cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? '儲存中...' : '儲存匯率'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
