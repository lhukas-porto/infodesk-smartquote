import dns from 'dns/promises';

export const config = {
  runtime: 'nodejs'
};

function parseBrlPrice(raw: string | number): number {
  if (typeof raw === 'number') return raw > 0 ? Number(raw.toFixed(2)) : 0;
  if (!raw || typeof raw !== 'string') return 0;

  const clean = raw.replace(/R\$\s*/gi, '').trim();
  if (clean.includes(',')) {
    const normalized = clean.replace(/\./g, '').replace(',', '.');
    const num = parseFloat(normalized);
    return isNaN(num) ? 0 : Number(num.toFixed(2));
  }
  const num = parseFloat(clean);
  return isNaN(num) ? 0 : Number(num.toFixed(2));
}

function identifyStoreFromUrl(url: string): string {
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host.includes('mercadolivre') || host.includes('mercadolibre') || host.includes('meli.la')) return 'Mercado Livre';
    if (host.includes('amazon')) return 'Amazon';
    if (host.includes('kabum')) return 'KaBuM!';
    if (host.includes('kalunga')) return 'Kalunga';
    if (host.includes('magazineluiza') || host.includes('magalu')) return 'Magazine Luiza';
    if (host.includes('pichau')) return 'Pichau';
    if (host.includes('terabyteshop')) return 'TerabyteShop';
    if (host.includes('leroymerlin')) return 'Leroy Merlin';
    if (host.includes('casasbahia')) return 'Casas Bahia';
    if (host.includes('americanas')) return 'Americanas';
    return host;
  } catch {
    return 'Fornecedor';
  }
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').toLowerCase();
  if (
    clean === '::1' ||
    clean === '::' ||
    clean === '0.0.0.0' ||
    clean.startsWith('fe80:') ||
    clean.startsWith('fc00:') ||
    clean.startsWith('fd00:')
  ) {
    return true;
  }
  const ipv4Match = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  return false;
}

async function isSafeExternalUrl(url: string): Promise<boolean> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      isPrivateOrReservedIp(host)
    ) {
      return false;
    }
    const records = await dns.lookup(host, { all: true }).catch(() => []);
    if (!records || records.length === 0) return false;
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractPriceAndDetailsFromHtml(html: string): { price: number | null; title?: string; inStock: boolean } {
  if (!html || html.length < 50) return { price: null, inStock: false };

  let extractedPrice: number | null = null;
  let extractedTitle: string | undefined = undefined;
  let inStock = true;

  // 1. Schema.org JSON-LD (Altamente confiável)
  try {
    const jsonLdMatches = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
    if (jsonLdMatches) {
      for (const block of jsonLdMatches) {
        const rawJson = block.replace(/<\/?script[^>]*>/gi, '').trim();
        try {
          const parsed = JSON.parse(rawJson);
          const inspectItem = (obj: any) => {
            if (!obj || typeof obj !== 'object') return;
            if (obj.name && !extractedTitle && typeof obj.name === 'string') {
              extractedTitle = obj.name.trim();
            }
            if (obj.offers) {
              const offerList = Array.isArray(obj.offers) ? obj.offers : [obj.offers];
              for (const off of offerList) {
                if (off) {
                  const p = parseBrlPrice(off.price || off.lowPrice || off.priceSpecification?.price);
                  if (p > 0 && (!extractedPrice || p < extractedPrice)) {
                    extractedPrice = p;
                  }
                  if (off.availability && typeof off.availability === 'string') {
                    if (off.availability.includes('OutOfStock') || off.availability.includes('Discontinued')) {
                      inStock = false;
                    }
                  }
                }
              }
            }
            if (Array.isArray(obj['@graph'])) {
              for (const sub of obj['@graph']) {
                inspectItem(sub);
              }
            }
          };
          inspectItem(parsed);
        } catch {
          // ignore json parse error
        }
      }
    }
  } catch {
    // ignore
  }

  // 2. OpenGraph e Meta Tags
  if (!extractedTitle) {
    const titleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<title>([^<]+)<\/title>/i);
    if (titleMatch && titleMatch[1]) {
      extractedTitle = titleMatch[1].trim();
    }
  }

  if (!extractedPrice) {
    const metaPatterns = [
      /<meta[^>]+(?:property|name)=["'](?:product:price:amount|og:price:amount)["'][^>]+content=["']([0-9.,]+)["']/i,
      /<meta[^>]+content=["']([0-9.,]+)["'][^>]+(?:property|name)=["'](?:product:price:amount|og:price:amount)["']/i,
      /<meta[^>]+(?:itemprop)=["']price["'][^>]+content=["']([0-9.,]+)["']/i,
      /<meta[^>]+content=["']([0-9.,]+)["'][^>]+(?:itemprop)=["']price["']/i
    ];
    for (const pat of metaPatterns) {
      const match = html.match(pat);
      if (match && match[1]) {
        const p = parseBrlPrice(match[1]);
        if (p > 0) {
          extractedPrice = p;
          break;
        }
      }
    }
  }

  // 3. Padrões específicos de e-commerce brasileiro
  if (!extractedPrice) {
    // Mercado Livre: andes-money-amount__fraction + andes-money-amount__cents
    const mlFraction = html.match(/class=["'][^"']*andes-money-amount__fraction[^"']*["']>([0-9.]+)</i);
    if (mlFraction && mlFraction[1]) {
      const centsMatch = html.match(/class=["'][^"']*andes-money-amount__cents[^"']*["']>([0-9]{2})</i);
      const fractionPart = mlFraction[1].replace(/\./g, '');
      const centsPart = centsMatch && centsMatch[1] ? centsMatch[1] : '00';
      const num = parseFloat(`${fractionPart}.${centsPart}`);
      if (!isNaN(num) && num > 0) {
        extractedPrice = Number(num.toFixed(2));
      }
    }
  }

  if (!extractedPrice) {
    // Amazon: a-offscreen ou a-price-whole
    const amazonOffscreen = html.match(/class=["'][^"']*a-offscreen[^"']*["']>R\$\s*([0-9.,]+)</i);
    if (amazonOffscreen && amazonOffscreen[1]) {
      const p = parseBrlPrice(amazonOffscreen[1]);
      if (p > 0) extractedPrice = p;
    } else {
      const amazonWhole = html.match(/class=["'][^"']*a-price-whole[^"']*["']>([0-9.]+)[<,\s]/i);
      if (amazonWhole && amazonWhole[1]) {
        const fractionMatch = html.match(/class=["'][^"']*a-price-fraction[^"']*["']>([0-9]{2})</i);
        const fraction = fractionMatch && fractionMatch[1] ? fractionMatch[1] : '00';
        const num = parseFloat(`${amazonWhole[1].replace(/\./g, '')}.${fraction}`);
        if (!isNaN(num) && num > 0) extractedPrice = Number(num.toFixed(2));
      }
    }
  }

  if (!extractedPrice) {
    // KaBuM / Pichau / Magazine Luiza
    const genericMatches = [
      /class=["'][^"']*finalPrice[^"']*["'][^>]*>R\$\s*([0-9.,]+)/i,
      /preco_desconto["']\s*:\s*["']?([0-9.,]+)["']?/i,
      /data-testid=["']price-value["'][^>]*>R\$\s*([0-9.,]+)/i,
      /class=["'][^"']*price-template__text[^"']*["'][^>]*>R\$\s*([0-9.,]+)/i
    ];
    for (const pat of genericMatches) {
      const match = html.match(pat);
      if (match && match[1]) {
        const p = parseBrlPrice(match[1]);
        if (p > 0) {
          extractedPrice = p;
          break;
        }
      }
    }
  }

  // Checagem de estoque por texto
  if (html.includes('Produto esgotado') || html.includes('Avise-me quando chegar') || html.includes('Sem estoque') || html.includes('Ops! Já vendemos todo o estoque')) {
    inStock = false;
  }

  return { price: extractedPrice, title: extractedTitle, inStock };
}

export default async function handler(req: any, res: any) {
  if (!res.status) {
    res.status = (code: number) => ({
      json: (data: any) => {
        res.statusCode = code;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(data));
      },
      end: () => {
        res.statusCode = code;
        res.end();
      }
    });
  }

  const origin = (req.headers?.origin as string) || '';
  const isAllowedOrigin =
    !origin ||
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:') ||
    origin === 'https://infodesk-smartquote.vercel.app' ||
    (/^https:\/\/infodesk-smartquote[a-z0-9-]*\.vercel\.app$/.test(origin));

  res.setHeader('Access-Control-Allow-Origin', isAllowedOrigin ? (origin || '*') : 'null');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!isAllowedOrigin && origin) {
    return res.status(403).json({ success: false, error: 'Acesso negado: origem não autorizada.' });
  }

  // Rate limiter simples em memória (60 req/min por IP)
  const clientIp = (req.headers?.['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'unknown';
  const nowRate = Date.now();
  const rateStore: Map<string, { count: number; resetAt: number }> = (globalThis as any).__scrapeUrlRateMap || ((globalThis as any).__scrapeUrlRateMap = new Map());
  const rec = rateStore.get(clientIp);
  if (!rec || nowRate > rec.resetAt) {
    rateStore.set(clientIp, { count: 1, resetAt: nowRate + 60000 });
  } else if (rec.count >= 60) {
    return res.status(429).json({ success: false, error: 'Limite de requisições excedido. Tente novamente em instantes.' });
  } else {
    rec.count++;
  }

  let targetUrl = '';
  if (req.method === 'GET') {
    targetUrl = (req.query?.url as string) || '';
  } else if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    targetUrl = body?.url || '';
  }

  if (!targetUrl || !targetUrl.startsWith('http')) {
    return res.status(400).json({ success: false, error: 'Parâmetro url é obrigatório e deve iniciar com http:// ou https://' });
  }

  if (!(await isSafeExternalUrl(targetUrl))) {
    return res.status(400).json({ success: false, error: 'URL inválida ou direcionada para rede privada (SSRF bloqueado).' });
  }

  const store = identifyStoreFromUrl(targetUrl);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    let currentUrl = targetUrl;
    let response: Response | null = null;
    const requestHeaders = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7',
      'Sec-Ch-Ua': '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
      'Sec-Ch-Ua-Mobile': '?0',
      'Sec-Ch-Ua-Platform': '"Windows"',
      'Sec-Fetch-Dest': 'document',
      'Sec-Fetch-Mode': 'navigate',
      'Sec-Fetch-Site': 'none',
      'Sec-Fetch-User': '?1',
      'Cache-Control': 'no-cache'
    };

    for (let hop = 0; hop < 4; hop++) {
      response = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: 'manual',
        headers: requestHeaders
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) break;
        const nextUrl = new URL(location, currentUrl).toString();
        if (!(await isSafeExternalUrl(nextUrl))) {
          return res.status(400).json({ success: false, error: 'Redirecionamento para endereço não autorizado (SSRF bloqueado).' });
        }
        currentUrl = nextUrl;
        continue;
      }
      break;
    }

    if (!response) {
      return res.status(502).json({ success: false, error: 'Sem resposta do servidor de destino.' });
    }

    if (!response.ok) {
      return res.status(200).json({
        success: false,
        store,
        error: `Servidor da loja retornou status HTTP ${response.status}`
      });
    }

    const htmlLen = Number(response.headers.get('content-length') || 0);
    if (htmlLen > 5 * 1024 * 1024) {
      return res.status(413).json({ success: false, store, error: 'Página excede o limite de 5MB.' });
    }
    const html = (await response.text()).slice(0, 5 * 1024 * 1024);
    const { price, title, inStock } = extractPriceAndDetailsFromHtml(html);

    if (price && price > 0) {
      return res.status(200).json({
        success: true,
        price,
        priceFormatted: `R$ ${price.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        store,
        inStock,
        title
      });
    }

    return res.status(200).json({
      success: false,
      store,
      title,
      error: 'Preço não identificado no HTML da loja (conteúdo gerado por script ou protegido).'
    });
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    return res.status(200).json({
      success: false,
      store,
      error: isTimeout ? 'Tempo limite de 9s excedido ao conectar com a loja.' : (err?.message || 'Erro ao carregar página.')
    });
  } finally {
    clearTimeout(timeout);
  }
}
