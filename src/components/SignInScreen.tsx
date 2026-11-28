import { ArrowRight, Layers, PieChart, RefreshCw, ShieldCheck } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';

export function SignInScreen() {
  const { signInWithGoogle } = usePortfolio();

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-between">
      <header className="max-w-6xl w-full mx-auto px-6 py-6 flex items-center justify-between">
        <span className="text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0">
          金庫
        </span>
        <span className="text-xs text-[#64748B] whitespace-nowrap">
          個人財富統整 · 台幣基準
        </span>
      </header>

      <main className="max-w-6xl w-full mx-auto px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <section className="lg:col-span-7 space-y-6">
          <p className="text-xs font-medium text-[#1E3A5F] tracking-wide">
            股票 · 基金連動持股 · 多幣別現金
          </p>
          <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-[#0F172A] leading-[1.15]">
            一眼看清每日總資產淨值與真實持股曝險
          </h1>
          <p className="text-base text-[#64748B] leading-relaxed max-w-xl">
            整合台美股成本報酬、多檔基金損益與前十大成分股穿透連動，搭配手動現金餘額與一鍵每日更新淨值，所有紀錄即時雲端同步於手機與電腦。
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={signInWithGoogle}
              className="inline-flex items-center gap-3 px-6 py-3 text-sm font-semibold text-white bg-[#1E3A5F] hover:bg-[#162C49] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              使用 Google 帳號登入並同步資產
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="pt-4 flex items-center gap-2 text-xs text-[#64748B]">
            <ShieldCheck className="w-4 h-4 text-[#1E3A5F] shrink-0" />
            <span>資料依個人帳號獨立加密隔離，僅限本人檢視與編輯</span>
          </div>
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-8 space-y-6">
          <h2 className="text-base font-semibold text-[#0F172A]">核心管理能力</h2>
          <div className="divide-y divide-[#E2E8F0]">
            <div className="py-4 first:pt-0 flex items-start gap-4">
              <PieChart className="w-5 h-5 text-[#1E3A5F] mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">總資產配置圓餅圖</h3>
                <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                  自動依最新匯率將外幣資產換算為新台幣，直觀掌握股票、基金與現金配置比重。
                </p>
              </div>
            </div>
            <div className="py-4 flex items-start gap-4">
              <Layers className="w-5 h-5 text-[#0284C7] mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">基金損益與連動持股明細</h3>
                <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                  展開任一基金檢視前十大成分股權重與換算金額，並自動與直接持股交叉比對重疊曝險。
                </p>
              </div>
            </div>
            <div className="py-4 last:pb-0 flex items-start gap-4">
              <RefreshCw className="w-5 h-5 text-[#DC2626] mt-0.5 shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">每日一鍵更新與手動微調</h3>
                <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                  收盤後一鍵抓取台美股報價、匯率與基金最新淨值，同時保留即時手動修改與每日淨值歷史曲線。
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="max-w-6xl w-full mx-auto px-6 py-6 text-xs text-[#64748B] border-t border-[#E2E8F0]">
        金庫 · 個人投資資產統整儀表板
      </footer>
    </div>
  );
}
