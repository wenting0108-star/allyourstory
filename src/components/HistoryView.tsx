import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, BookmarkPlus, Trash2 } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';
import { formatPercent, formatTwd, getTwPnlColorClass } from '../lib/portfolioMath';

export function HistoryView() {
  const { snapshots, recordDailySnapshot, deleteDailySnapshot, pushToast } = usePortfolio();
  const [saving, setSaving] = useState(false);

  const reversed = [...snapshots].reverse();

  const handleRecordToday = async () => {
    setSaving(true);
    try {
      await recordDailySnapshot();
      pushToast('success', '已更新並儲存今日資產淨值快照');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">每日資產淨值歷史紀錄</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              每次執行一鍵每日更新或手動儲存快照時，記錄當日總資產與各部位台幣市值
            </p>
          </div>
          <button
            type="button"
            onClick={handleRecordToday}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <BookmarkPlus className="w-3.5 h-3.5" />
            {saving ? '寫入中...' : '立即記錄今日淨值'}
          </button>
        </div>

        {reversed.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-[#0F172A]">尚無歷史淨值快照</p>
            <p className="text-xs text-[#64748B] mt-1">
              點擊右上角「立即記錄今日淨值」或執行每日報價更新，即可開始累積每日變化紀錄。
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                  <th className="py-3 px-6 text-left">日期</th>
                  <th className="py-3 px-3 text-right">總資產（台幣）</th>
                  <th className="py-3 px-3 text-right">較前筆變動</th>
                  <th className="py-3 px-3 text-right">股票市值</th>
                  <th className="py-3 px-3 text-right">基金市值</th>
                  <th className="py-3 px-3 text-right">現金餘額</th>
                  <th className="py-3 px-3 text-right">累計損益 / 報酬率</th>
                  <th className="py-3 px-3 text-right">USD/TWD</th>
                  <th className="py-3 px-6 text-right">刪除</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {reversed.map((snap, idx) => {
                  const prev = reversed[idx + 1];
                  const delta = prev ? snap.totalTwd - prev.totalTwd : null;
                  const pnlColor = getTwPnlColorClass(snap.unrealizedPnlTwd);
                  return (
                    <tr key={snap.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3.5 px-6 num-tabular font-medium text-[#0F172A]">
                        {snap.date}
                      </td>
                      <td className="py-3.5 px-3 text-right num-tabular font-semibold text-[#0F172A]">
                        {formatTwd(snap.totalTwd)}
                      </td>
                      <td className="py-3.5 px-3 text-right num-tabular">
                        {delta !== null ? (
                          <span
                            className={`inline-flex items-center gap-0.5 font-medium ${getTwPnlColorClass(
                              delta,
                            )}`}
                          >
                            {delta > 0 ? (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            ) : delta < 0 ? (
                              <ArrowDownRight className="w-3.5 h-3.5" />
                            ) : null}
                            {formatTwd(delta, true)}
                          </span>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-right num-tabular text-[#0F172A]">
                        {formatTwd(snap.stocksTwd)}
                      </td>
                      <td className="py-3.5 px-3 text-right num-tabular text-[#0F172A]">
                        {formatTwd(snap.fundsTwd)}
                      </td>
                      <td className="py-3.5 px-3 text-right num-tabular text-[#0F172A]">
                        {formatTwd(snap.cashTwd)}
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <div className={`num-tabular font-medium ${pnlColor}`}>
                          {formatTwd(snap.unrealizedPnlTwd, true)}
                        </div>
                        <div className={`text-xs num-tabular ${pnlColor}`}>
                          {formatPercent(snap.returnRate)}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right num-tabular text-xs text-[#64748B]">
                        {snap.usdTwdRate.toFixed(2)}
                      </td>
                      <td className="py-3.5 px-6 text-right">
                        <button
                          type="button"
                          onClick={() => deleteDailySnapshot(snap.id)}
                          className="p-1.5 text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                          aria-label={`刪除 ${snap.date} 紀錄`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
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
