import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface YahooQuoteResult {
  price: number;
  currency?: string;
  name?: string;
  updatedAt: string;
}

async function fetchYahooSingle(rawSymbol: string): Promise<YahooQuoteResult | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(rawSymbol)}?range=5d&interval=1d`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'application/json',
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: {
            regularMarketPrice?: number;
            previousClose?: number;
            chartPreviousClose?: number;
            currency?: string;
            shortName?: string;
            regularMarketTime?: number;
          };
        }>;
      };
    };
    const meta = data?.chart?.result?.[0]?.meta;
    if (!meta) return null;
    const price = meta.regularMarketPrice ?? meta.previousClose ?? meta.chartPreviousClose;
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
      return null;
    }
    const updatedAt = meta.regularMarketTime
      ? new Date(meta.regularMarketTime * 1000).toISOString()
      : new Date().toISOString();
    return {
      price: Number(price.toFixed(4)),
      currency: meta.currency,
      name: meta.shortName,
      updatedAt,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchStockFromYahoo(symbol: string, market: string): Promise<YahooQuoteResult | null> {
  const clean = symbol.trim().toUpperCase();
  if (!clean) return null;

  if (market === 'TW' && !clean.endsWith('.TW') && !clean.endsWith('.TWO')) {
    const tw = await fetchYahooSingle(`${clean}.TW`);
    if (tw) return tw;
    const two = await fetchYahooSingle(`${clean}.TWO`);
    if (two) return two;
  }
  return fetchYahooSingle(clean);
}

const DEFAULT_FX: Record<'USD' | 'JPY' | 'EUR' | 'HKD', number> = {
  USD: 32.5,
  JPY: 0.215,
  EUR: 34.8,
  HKD: 4.18,
};

async function fetchLiveFxRates(): Promise<{
  rates: Record<'USD' | 'JPY' | 'EUR' | 'HKD', number>;
  source: 'yahoo' | 'fallback';
}> {
  const pairs: Array<['USD' | 'JPY' | 'EUR' | 'HKD', string]> = [
    ['USD', 'USDTWD=X'],
    ['JPY', 'JPYTWD=X'],
    ['EUR', 'EURTWD=X'],
    ['HKD', 'HKDTWD=X'],
  ];

  const results = await Promise.all(
    pairs.map(async ([code, ticker]) => {
      const q = await fetchYahooSingle(ticker);
      return [code, q?.price ?? null] as const;
    }),
  );

  let anyYahoo = false;
  const rates: Record<'USD' | 'JPY' | 'EUR' | 'HKD', number> = { ...DEFAULT_FX };
  for (const [code, price] of results) {
    if (typeof price === 'number' && price > 0) {
      rates[code] = Number(price.toFixed(4));
      anyYahoo = true;
    }
  }
  return { rates, source: anyYahoo ? 'yahoo' : 'fallback' };
}

function extractJsonFromText(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      try {
        return JSON.parse(candidate.slice(objStart, objEnd + 1));
      } catch {
        // continue
      }
    }
    const arrStart = candidate.indexOf('[');
    const arrEnd = candidate.lastIndexOf(']');
    if (arrStart !== -1 && arrEnd > arrStart) {
      try {
        return JSON.parse(candidate.slice(arrStart, arrEnd + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function extractCitations(response: unknown): Array<{ title: string; uri: string }> {
  const resp = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{ web?: { title?: string; uri?: string } }>;
      };
    }>;
  };
  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const citations: Array<{ title: string; uri: string }> = [];
  for (const c of chunks) {
    if (c.web?.uri && !seen.has(c.web.uri)) {
      seen.add(c.web.uri);
      citations.push({
        title: c.web.title || c.web.uri,
        uri: c.web.uri,
      });
    }
  }
  return citations.slice(0, 8);
}

app.get('/api/market/fx', async (_req, res) => {
  try {
    const { rates, source } = await fetchLiveFxRates();
    res.json({
      rates,
      source,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '無法取得匯率資訊',
    });
  }
});

app.post('/api/market/quotes', async (req, res) => {
  try {
    const body = req.body as {
      stocks?: Array<{ id: string; symbol: string; name: string; market: string; currency: string }>;
      funds?: Array<{ id: string; name: string; code?: string; currency: string }>;
    };

    const stocks = Array.isArray(body?.stocks) ? body.stocks.slice(0, 50) : [];
    const funds = Array.isArray(body?.funds) ? body.funds.slice(0, 30) : [];

    const fxPromise = fetchLiveFxRates();

    const stockResults: Record<
      string,
      { price?: number; updatedAt?: string; source: 'yahoo' | 'search' | 'failed'; error?: string }
    > = {};
    const fundResults: Record<
      string,
      { nav?: number; navDate?: string; source: 'yahoo' | 'search' | 'failed'; error?: string }
    > = {};

    const unresolvedStocks: typeof stocks = [];
    const unresolvedFunds: typeof funds = [];

    // Step 1: Fast direct market quotes via Yahoo Finance for stocks & ETF-coded funds
    await Promise.all([
      ...stocks.map(async (s) => {
        const quote = await fetchStockFromYahoo(s.symbol, s.market);
        if (quote) {
          stockResults[s.id] = {
            price: quote.price,
            updatedAt: quote.updatedAt,
            source: 'yahoo',
          };
        } else {
          unresolvedStocks.push(s);
        }
      }),
      ...funds.map(async (f) => {
        const code = (f.code || '').trim();
        // Try Yahoo only if code looks like a Yahoo ticker (e.g., 0P000..., QQQ, SPY, or ends with .TW)
        if (code && (/^0P[0-9A-Z]+$/i.test(code) || /^[A-Z0-9]{1,6}(\.TW|\.TWO)?$/i.test(code))) {
          const quote = await fetchYahooSingle(code);
          if (quote) {
            fundResults[f.id] = {
              nav: quote.price,
              navDate: quote.updatedAt.slice(0, 10),
              source: 'yahoo',
            };
            return;
          }
        }
        unresolvedFunds.push(f);
      }),
    ]);

    let citations: Array<{ title: string; uri: string }> = [];

    // Step 2: Gemini Google Search Grounding for mutual fund NAVs and unresolved stocks
    if (unresolvedStocks.length > 0 || unresolvedFunds.length > 0) {
      const ai = getGeminiClient();
      if (ai) {
        const promptLines: string[] = [
          '請使用 Google 搜尋查詢以下股票的最新收盤價或即時股價，以及共同基金的最新公告淨值（NAV）與淨值日期。',
          '嚴格以純 JSON 物件回傳，不要包含任何解說文字，格式如下：',
          '{"stocks":{"<id>":{"price":123.45,"date":"YYYY-MM-DD"}},"funds":{"<id>":{"nav":12.34,"date":"YYYY-MM-DD"}}}',
          '若確實查無某項報價或淨值，該項目請不要列入或設 price/nav 為 null，切勿猜測或編造數字。',
        ];

        if (unresolvedStocks.length > 0) {
          promptLines.push('\n需要查詢的股票清單：');
          for (const s of unresolvedStocks) {
            promptLines.push(`- id="${s.id}" | 代號="${s.symbol}" | 名稱="${s.name}" | 市場="${s.market}" | 幣別="${s.currency}"`);
          }
        }
        if (unresolvedFunds.length > 0) {
          promptLines.push('\n需要查詢的基金清單：');
          for (const f of unresolvedFunds) {
            promptLines.push(`- id="${f.id}" | 基金名稱="${f.name}" | 代碼="${f.code || ''}" | 計價幣別="${f.currency}"`);
          }
        }

        try {
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: promptLines.join('\n'),
            config: {
              tools: [{ googleSearch: {} }],
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });

          citations = extractCitations(response);
          const parsed = extractJsonFromText(response.text || '') as {
            stocks?: Record<string, { price?: number | null; date?: string }>;
            funds?: Record<string, { nav?: number | null; date?: string }>;
          } | null;

          for (const s of unresolvedStocks) {
            const hit = parsed?.stocks?.[s.id];
            if (hit && typeof hit.price === 'number' && Number.isFinite(hit.price) && hit.price > 0) {
              stockResults[s.id] = {
                price: Number(hit.price.toFixed(4)),
                updatedAt: hit.date ? `${hit.date}T00:00:00.000Z` : new Date().toISOString(),
                source: 'search',
              };
            } else {
              stockResults[s.id] = {
                source: 'failed',
                error: '查無最新報價，請手動輸入',
              };
            }
          }

          for (const f of unresolvedFunds) {
            const hit = parsed?.funds?.[f.id];
            if (hit && typeof hit.nav === 'number' && Number.isFinite(hit.nav) && hit.nav > 0) {
              fundResults[f.id] = {
                nav: Number(hit.nav.toFixed(4)),
                navDate: typeof hit.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(hit.date)
                  ? hit.date
                  : new Date().toISOString().slice(0, 10),
                source: 'search',
              };
            } else {
              fundResults[f.id] = {
                source: 'failed',
                error: '查無最新淨值，請手動輸入',
              };
            }
          }
        } catch (aiErr) {
          const message = aiErr instanceof Error ? aiErr.message : '搜尋報價服務暫時無法使用';
          for (const s of unresolvedStocks) {
            stockResults[s.id] = { source: 'failed', error: message };
          }
          for (const f of unresolvedFunds) {
            fundResults[f.id] = { source: 'failed', error: message };
          }
        }
      } else {
        for (const s of unresolvedStocks) {
          stockResults[s.id] = { source: 'failed', error: '無法自動查詢，請手動輸入' };
        }
        for (const f of unresolvedFunds) {
          fundResults[f.id] = { source: 'failed', error: '基金淨值查詢需要 API 金鑰，請手動輸入' };
        }
      }
    }

    const { rates: fxRates } = await fxPromise;

    res.json({
      fxRates,
      stockResults,
      fundResults,
      citations,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '更新報價時發生錯誤',
    });
  }
});

app.post('/api/market/fund-holdings', async (req, res) => {
  try {
    const { fundName, fundCode } = req.body as { fundName?: string; fundCode?: string };
    const cleanName = (fundName || '').trim();
    if (!cleanName || cleanName.length > 120) {
      res.status(400).json({ error: '請提供有效的基金名稱' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: '尚未設定 Gemini API 金鑰，請手動新增持股明細' });
      return;
    }

    const prompt = [
      `請使用 Google 搜尋查詢共同基金「${cleanName}」${fundCode ? `（代碼：${fundCode}）` : ''}最新揭露的前十大持股明細（Top Holdings）與各檔持股比重百分比。`,
      '嚴格以純 JSON 陣列回傳，最多 10 筆，格式如下，不要加其他解說文字：',
      '[{"ticker":"2330.TW","name":"台積電","weightPercent":9.85}]',
      '規則：',
      '1. 台股代號請使用 4 碼數字加 .TW（例如 2330.TW、2454.TW），美股請使用標準美股代號（例如 NVDA、AAPL、MSFT）；若查無標準代號可留空字串 ""。',
      '2. weightPercent 為數字（例如 9.85 代表 9.85%），介於 0 到 100。',
      '3. 若確實查無最新持股明細，請回傳空陣列 []，切勿編造。',
    ].join('\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const citations = extractCitations(response);
    const parsed = extractJsonFromText(response.text || '');
    const list = Array.isArray(parsed) ? parsed : [];

    const constituents = list
      .filter(
        (item): item is { ticker?: string; name?: string; weightPercent?: number } =>
          item !== null && typeof item === 'object',
      )
      .map((item) => ({
        ticker: typeof item.ticker === 'string' ? item.ticker.trim().slice(0, 24) : '',
        name: typeof item.name === 'string' ? item.name.trim().slice(0, 80) : '',
        weightPercent:
          typeof item.weightPercent === 'number' &&
          Number.isFinite(item.weightPercent) &&
          item.weightPercent >= 0 &&
          item.weightPercent <= 100
            ? Number(item.weightPercent.toFixed(2))
            : 0,
      }))
      .filter((item) => item.name.length > 0 && item.weightPercent > 0)
      .slice(0, 15);

    res.json({
      constituents,
      citations,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '查詢基金持股明細失敗',
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
