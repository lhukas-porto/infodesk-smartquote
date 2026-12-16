import { 
  resolveProductModelAndPartNumber, 
  extractModelAndPartNumberFromText, 
  generateFallbackProductCode,
  KNOWN_BRANDS 
} from './productModelExtractor';
import { getLearnedSupplierForUrl } from '../services/supplierLearningService';

export interface ParsedItem {
  name: string;
  description: string;
  rawSearchQuery?: string;
  quantity: number;
  unit: string;
  estimatedCost?: number;
  itemCode?: string;
  partNumber?: string;
  ncm?: string;
  imageUrl?: string;
  sourceUrl?: string;
}

// Lines that represent sub-attributes of a product, NOT new products
const ATTRIBUTE_PREFIXES = [
  'tipo:',
  'marca:',
  'marca/origem:',
  'origem:',
  'código:',
  'codigo:',
  'código/referência:',
  'codigo/referencia:',
  'referência:',
  'referencia:',
  'ref:',
  'ref.:',
  'lubrificação:',
  'lubrificacao:',
  'óleo:',
  'oleo:',
  'aplicação:',
  'aplicacao:',
  'compatibilidade:',
  'part number:',
  'p/n:',
  'pn:',
  'sku:',
  'modelo:',
  'cor:',
  'tamanho:',
  'dimensões:',
  'dimensoes:',
  'peso:',
  'voltagem:',
  'tensão:',
  'tensao:',
  'potência:',
  'potencia:',
  'especificação:',
  'especificacao:',
  'especificações:',
  'especificacoes:',
  'detalhes:',
  'observação:',
  'observacao:',
  'obs:',
  'obs.:',
  'nota:',
  'garantia:',
  'prazo:',
  'entrega:',
  'pagamento:',
  'faturamento:',
  'local:',
  'endereço:',
  'endereco:',
  'contato:',
  'telefone:',
  'e-mail:',
  'email:',
  'atenciosamente,',
  'att,',
  'grato,',
  'obrigado,'
];

function isAttributeLine(line: string): boolean {
  const lower = line.toLowerCase().trim();
  return ATTRIBUTE_PREFIXES.some(prefix => lower.startsWith(prefix));
}

// Common conversational sentences in emails that should never be items
const CONVERSATIONAL_PATTERNS = [
  /^(prezado|caro|olá|ola|bom dia|boa tarde|boa noite|oi\b)/i,
  /^(solicito|solicitamos|gostaria|favor|pedimos|segue|enviamos|encaminho|venho por meio)/i,
  /^(orçamento|cotacao|cotação|proposta|valores|preços|precos)\s+(para|de|dos|das|referente)/i,
  /^(em anexo|conforme|atenciosamente|att|grato|obrigado|agradeço|abraço|cordialmente)/i,
  /^(qualquer dúvida|ficamos à disposição|no aguardo|aguardo retorno|urgente)/i,
  /^(prazo de entrega|condições de pagamento|condicoes de pagamento|faturamento|local de entrega|dados para faturamento)/i,
  /^(cnpj|inscrição|inscricao|endereço|endereco|telefone|contato|e-mail|email)/i,
  /^(total|subtotal|vlr|valor total|valor unitário|condições)/i
];

function isConversationalLine(line: string): boolean {
  const lower = line.toLowerCase().trim();
  if (lower.length < 4) return true;
  return CONVERSATIONAL_PATTERNS.some(regex => regex.test(lower));
}

/**
 * Detects lines containing CNPJs, phone numbers, zip codes, URLs or registration numbers
 * that should NEVER be parsed as a product item.
 */
function isRegistrationOrContactLine(line: string): boolean {
  const clean = line.trim();
  // CNPJ pattern (formatted or broken like "00.180.842/0001-11" or "/0001-11")
  if (/\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-\d{2}\b/.test(clean)) return true;
  if (/^\/?\d{4}-\d{2}$/.test(clean)) return true;
  if (/\bcnpj\b|\bie\b|\binscrição\b/i.test(clean)) return true;
  // CEP pattern: "70000-000" or "CEP:"
  if (/\b\d{5}-\d{3}\b/.test(clean) || /\bcep\b/i.test(clean)) return true;
  // Phone/WhatsApp pattern
  if (/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?(?:9\d{4}|\d{4})[-\s]?\d{4}\b/.test(clean) && !/[a-zA-Z]{4,}/.test(clean)) return true;
  // URLs or emails
  if (/^(?:https?:\/\/|www\.)\S+$/i.test(clean) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) return true;
  return false;
}

function isHeaderOrMetadata(line: string): boolean {
  const lower = line.toLowerCase().trim();
  if (!lower) return true;
  if (['req', 'descrição', 'descricao', 'qtd', 'quant', 'un', 'item', 'cód', 'cod', 'discriminacao', 'discriminação'].includes(lower)) return true;
  if (/^(convite enviado por|código da cotação|codigo da cotacao|rodada|empresa|cnpj|endereço de entrega|endereco de entrega|endereço de cobrança|endereco de cobranca|contato|email|e-mail|telefone|dados para faturamento|local de entrega)\b/i.test(lower)) return true;
  return isConversationalLine(line) || isRegistrationOrContactLine(line);
}


/**
 * Returns true if a line has strong signals of being an actual product:
 * - Starts with a quantity pattern: 1x, 2 UN, Item 1, 01 - ...
 * - Contains technical/product keywords with specs (ex: mm, cm, v, w, polegadas, cabo, disco, cadeira, etc.)
 * - Matches part-number or sku format
 */
function isLikelyProductStart(line: string): boolean {
  const clean = line.trim();
  if (isConversationalLine(clean) || isTableFooterLine(clean) || isAttributeLine(clean)) return false;

  // Numbered list: "1.", "1 -", "Item 1", "01)"
  if (/^(?:item\s*\d+|\d+[\.\)\-–])\s+/i.test(clean)) return true;

  // Quantity + Unit: "1 UN -", "5 pçs", "10 caixas de", "2x"
  if (/^\d+(?:[.,]\d+)?\s*(?:unidades?|un\.?|und\.?|pçs?|peças?|cx\.?|caixas?|kg|litros?|mts?|m²?|pares?|kits?|x)\b/i.test(clean)) return true;

  // Standalone product structure (ex: "Disco de Serra 250mm...", "Cadeira Giratória NR17...", "Monitor 27...")
  // Must not look like a conversational sentence (e.g. "Precisamos disso com urgência")
  const productNounPattern = /^(disco|cadeira|mesa|teclado|mouse|monitor|cabo|fonte|nobreak|switch|roteador|impressora|toner|cartucho|papel|bateria|lampada|lâmpada|ferramenta|parafuso|filtro|oleo|óleo|placa|modulo|módulo|leitor|suporte|armario|armário|gaveteiro|estante|projetor|sensor|adaptador|conversor|alicativo|alicativo|furadeira|parafusadeira|chave|conector|tubo|bomba|motor|válvula|valvula|pneu|rolamento|correia|engrenagem|disco|broca|solda|painel|disjuntor|rele|relé|transformador|camera|câmera|dvr|hd|ssd|memoria|memória|processador|gabinete|servidor|rack)\b/i;
  
  if (productNounPattern.test(clean) && clean.length >= 6) return true;

  return false;
}


/**
 * Returns true for lines that represent table footers, signatures or column-header rows
 * that must NOT be treated as product items.
 */
function isTableFooterLine(line: string): boolean {
  const lower = line.toLowerCase().trim();
  if (!lower || lower.length < 2) return true;
  // Footer keywords
  if (/^total\b/i.test(lower)) return true;
  if (/^subtotal\b/i.test(lower)) return true;
  if (/^(atenciosamente|att,?|grato,?|obrigado,?|abraços)/i.test(lower)) return true;
  // Column-header rows: lines that contain ONLY label words (no description words)
  if (/^(item|quant\.?|qtd\.?|un\.?|und\.?|vlr\.?|valor|unit\.?|total|descri|discrimin|material|especif)/i.test(lower) &&
    lower.length < 80 && /^[\w\s.,/]+$/.test(lower)) {
    // If the line itself looks like a header row (all caps labels)
    const words = lower.split(/\s+/);
    const headerWords = ['item', 'quant', 'qtd', 'un', 'und', 'vlr', 'valor', 'unit', 'total', 'descri', 'discrimin', 'material', 'especif'];
    const matchCount = words.filter(w => headerWords.some(h => w.startsWith(h))).length;
    if (matchCount >= 2) return true;
  }
  return false;
}

function parseQuantity(rawQty: string): number {
  if (!rawQty) return 1;
  const clean = rawQty.replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '');
  const parsed = parseFloat(clean);
  return isNaN(parsed) || parsed <= 0 ? 1 : Math.round(parsed * 100) / 100;
}


/**
 * Enhanced HTML Table Parser supporting complex quotation tables:
 * - Multi-level headers (e.g. MATERIAL/SERVIÇO spanning top, sub-headers below)
 * - Headers: REQ, ITEM, TEXTO BREVE, DESCRIÇÃO TÉCNICA, MARCA, MODELO, QNTD/QUANTIDADE
 * - Sub-rows for Observações / Especificações Técnicas attached to the main item
 * - Inline product images (<img> tags)
 * - Table footer filtering (notes like "A marca pode ser substituída...")
 */
export function parseHtmlTable(html: string): ParsedItem[] {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const tables = doc.querySelectorAll('table');
    if (!tables || tables.length === 0) return [];

    const items: ParsedItem[] = [];

    tables.forEach(table => {
      const rows = Array.from(table.querySelectorAll('tr'));
      if (rows.length < 2) return;

      // 0. Check if table is a 2-column Key-Value Form / Portal Notification (e.g. CONVITE ENVIADO POR)
      // where column 0 has labels (Empresa, CNPJ, Endereço, Contato, Itens da Cotação, etc.)
      const isKeyValueCard = rows.some(r => {
        const firstCell = r.querySelector('th, td')?.textContent?.toLowerCase().trim() || '';
        return (
          firstCell.includes('itens da cotação') || 
          firstCell.includes('itens da cotacao') || 
          firstCell.includes('itens do pedido') ||
          firstCell.includes('itens solicitados') ||
          firstCell.includes('itens da proposta')
        );
      });

      if (isKeyValueCard) {
        rows.forEach(r => {
          const cells = Array.from(r.querySelectorAll('th, td'));
          if (cells.length >= 2) {
            const label = cells[0].textContent?.toLowerCase().trim() || '';
            if (
              label.includes('itens da cotação') || 
              label.includes('itens da cotacao') || 
              label.includes('itens do pedido') || 
              label.includes('itens solicitados') ||
              label.includes('itens da proposta')
            ) {
              // The items are located strictly in cells[1]!
              const valueCell = cells[1];
              if (valueCell.querySelector('table')) {
                const subTableItems = parseHtmlTable(valueCell.innerHTML);
                items.push(...subTableItems);
              } else {
                const textContent = valueCell.textContent?.trim() || '';
                const extracted = parseSmartText(textContent);
                if (extracted.length > 0) {
                  items.push(...extracted);
                } else if (textContent.length > 3) {
                  const match = textContent.match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Z]{1,5})\s*[-–]\s*(.+)$/);
                  if (match) {
                    items.push({
                      name: match[3].trim(),
                      description: '',
                      rawSearchQuery: match[3].trim(),
                      quantity: parseQuantity(match[1]),
                      unit: match[2].toUpperCase().startsWith('CX') ? 'Cx.' : 'Un.',
                      estimatedCost: 0,
                      sourceUrl: ''
                    });
                  }
                }
              }
            }
          }
        });
        return;
      }

      // 1. Identify Header Row (look in the first 4 rows for the row with most column indicators)
      let headerRowIdx = -1;
      let bestScore = 0;

      for (let r = 0; r < Math.min(rows.length, 4); r++) {
        const cells = Array.from(rows[r].querySelectorAll('th, td'));
        let score = 0;
        cells.forEach(c => {
          const t = c.textContent?.toLowerCase().trim() || '';
          if (/\b(qntd|qtd|quant|quantidade)\b/i.test(t)) score += 3;
          if (/\b(texto breve|item\s*\(material\)|descri[çc][aã]o|especifica[çc][aã]o|discrimin|material|produto)\b/i.test(t)) score += 3;
          if (/\b(marca|fabricante|origem)\b/i.test(t)) score += 2;
          if (/\b(modelo|model|ref|req|c[oó]digo)\b/i.test(t)) score += 2;
          if (t === 'item' || t === 'un' || t === 'und') score += 1;
        });

        if (score > bestScore) {
          bestScore = score;
          headerRowIdx = r;
        }
      }

      if (headerRowIdx === -1 || bestScore < 3) {
        // Not a standard product table
        return;
      }

      // 2. Map Column Indices from the identified Header Row
      const headerCells = Array.from(rows[headerRowIdx].querySelectorAll('th, td'));
      let qtyColIdx = -1;
      let unitColIdx = -1;
      let shortNameColIdx = -1;
      let descColIdx = -1;
      let brandColIdx = -1;
      let modelColIdx = -1;
      let reqColIdx = -1;
      let itemNumColIdx = -1;

      headerCells.forEach((cell, idx) => {
        const text = cell.textContent?.toLowerCase().trim() || '';
        
        if (/\b(qntd|qtd|quant|quantidade)\b/i.test(text)) {
          qtyColIdx = idx;
        } else if (/\b(und|unidade)\b/i.test(text) || text === 'un') {
          unitColIdx = idx;
        } else if (/\b(texto breve|item\s*\(material\)|material|produto)\b/i.test(text)) {
          shortNameColIdx = idx;
        } else if (/\b(descri[çc][aã]o|especifica[çc][aã]o|especifica[çc][oõ]es|detalhes|discrimin)\b/i.test(text)) {
          descColIdx = idx;
        } else if (/\b(marca|fabricante|marca\/origem|marca\/fabricante)\b/i.test(text)) {
          brandColIdx = idx;
        } else if (/\b(modelo|model)\b/i.test(text)) {
          modelColIdx = idx;
        } else if (/\b(req|c[oó]digo|codigo|ref|refer[eê]ncia|part\s*number|p\/n|pn)\b/i.test(text)) {
          reqColIdx = idx;
        } else if (text === 'item' || text === 'nº' || text === 'n') {
          // If next rows have "UND", "UN", this column is unit; otherwise item number
          itemNumColIdx = idx;
        }
      });

      // If unit column wasn't explicitly named but itemNum column exists and first data row has "UND"/"UN", assign unitColIdx
      const firstDataRow = rows[headerRowIdx + 1];
      if (firstDataRow && itemNumColIdx >= 0 && unitColIdx < 0) {
        const sampleCellText = firstDataRow.querySelectorAll('td, th')[itemNumColIdx]?.textContent?.trim().toUpperCase() || '';
        if (['UND', 'UN', 'PC', 'PÇ', 'CX', 'KG', 'M', 'LT'].includes(sampleCellText)) {
          unitColIdx = itemNumColIdx;
          itemNumColIdx = -1;
        }
      }

      // If no separate shortName column, let descCol serve as name
      if (shortNameColIdx < 0 && descColIdx >= 0) {
        shortNameColIdx = descColIdx;
      } else if (descColIdx < 0 && shortNameColIdx >= 0) {
        descColIdx = shortNameColIdx;
      }

      // If neither was identified, check if there are at least 2 columns
      if (shortNameColIdx < 0 && descColIdx < 0) {
        // Fallback: use first non-qty column
        headerCells.forEach((_, idx) => {
          if (idx !== qtyColIdx && shortNameColIdx < 0) {
            shortNameColIdx = idx;
            descColIdx = idx;
          }
        });
      }

      if (shortNameColIdx < 0 && qtyColIdx < 0) return;

      // 3. Process Data Rows
      const dataRows = rows.slice(headerRowIdx + 1);
      let lastItem: ParsedItem | null = null;

      dataRows.forEach(row => {
        const cells = Array.from(row.querySelectorAll('td, th'));
        if (cells.length === 0) return;

        const fullRowText = cells.map(c => c.textContent?.trim() || '').join(' ').trim();
        const fullRowLower = fullRowText.toLowerCase();

        // 3a. Ignore table footer or generic condition lines
        if (
          fullRowLower.includes('a marca pode ser substituída') ||
          fullRowLower.includes('marca pode ser substituida') ||
          fullRowLower.startsWith('total') ||
          fullRowLower.startsWith('subtotal') ||
          fullRowLower.includes('condições de pagamento') ||
          fullRowLower.includes('prazo de entrega')
        ) {
          return;
        }

        // 3b. Check for Observation / Sub-specs row attached to the previous item
        // e.g. Left cell: "Observações" and Right cell: technical specs
        const firstCellText = cells[0]?.textContent?.trim().toLowerCase() || '';
        const isObsRow = (
          firstCellText.includes('observa') ||
          firstCellText.includes('especifica') ||
          firstCellText.includes('detalhes') ||
          (cells.length <= 2 && (fullRowLower.includes('especificações técnicas') || fullRowLower.includes('especificacoes tecnicas') || fullRowLower.includes('frequência:')))
        );

        if (isObsRow && lastItem) {
          const obsContent = cells.slice(cells.length > 1 ? 1 : 0).map(c => c.textContent?.trim() || '').filter(Boolean).join('\n');
          if (obsContent) {
            lastItem.description = lastItem.description ? `${lastItem.description}\n${obsContent}` : obsContent;
            lastItem.rawSearchQuery = `${lastItem.rawSearchQuery} | ${obsContent.replace(/\s+/g, ' ')}`;
            // Extract potential part number / code from observations (e.g. "D026319", "SN: 300-01384")
            const subCodeMatch = obsContent.match(/\b([A-Z0-9]{5,15})\b/);
            if (subCodeMatch && !lastItem.itemCode) {
              lastItem.itemCode = subCodeMatch[1];
            }
          }
          return;
        }

        // 3c. Extract fields from regular item row
        let rawQty = qtyColIdx >= 0 && cells[qtyColIdx] ? cells[qtyColIdx].textContent?.trim() || '1' : '1';
        let rawUnit = unitColIdx >= 0 && cells[unitColIdx] ? cells[unitColIdx].textContent?.trim() || 'Un.' : 'Un.';
        let rawShortName = shortNameColIdx >= 0 && cells[shortNameColIdx] ? cells[shortNameColIdx].textContent?.trim() || '' : '';
        let rawDesc = descColIdx >= 0 && cells[descColIdx] ? cells[descColIdx].textContent?.trim() || '' : '';
        let rawBrand = brandColIdx >= 0 && cells[brandColIdx] ? cells[brandColIdx].textContent?.trim() || '' : '';
        let rawModel = modelColIdx >= 0 && cells[modelColIdx] ? cells[modelColIdx].textContent?.trim() || '' : '';
        let reqCode = reqColIdx >= 0 && cells[reqColIdx] ? cells[reqColIdx].textContent?.trim() || '' : '';

        // Extract inline image if present (ignore broken or internal cid: URLs)
        const imgElem = row.querySelector('img');
        let inlineImageUrl: string | undefined = imgElem?.getAttribute('src') || undefined;
        if (inlineImageUrl && (inlineImageUrl.startsWith('cid:') || (!inlineImageUrl.startsWith('http') && !inlineImageUrl.startsWith('data:')))) {
          inlineImageUrl = undefined;
        }

        // Clean up multi-line descriptions inside a single cell (e.g. Kombi example)
        let detailedLines: string[] = [];
        if (rawDesc) {
          detailedLines = rawDesc.split(/\n|<br\s*\/?>/i).map(l => l.trim()).filter(Boolean);
        }

        // If no shortName was provided, use the first line of the detailed description
        let mainName = rawShortName || detailedLines[0] || rawDesc;

        // Skip invalid or conversational rows
        if (!mainName || mainName.length < 3 || isHeaderOrMetadata(mainName) || isConversationalLine(mainName)) {
          return;
        }

        // Clean up brand if it includes label "Marca: X"
        if (rawBrand) {
          rawBrand = rawBrand.replace(/^marca[:\s]*/i, '').trim();
        }
        if (rawModel) {
          rawModel = rawModel.replace(/^modelo[:\s]*/i, '').trim();
        }

        // If brand/model were not separate columns, extract from multiline specs if present
        if (!rawBrand) {
          const brandMatch = rawDesc.match(/(?:marca|marca\/origem|fabricante)[:\s]+([^\n\r,;]+)/i);
          if (brandMatch) rawBrand = brandMatch[1].trim();
        }
        if (!reqCode) {
          const codeMatch = rawDesc.match(/(?:código\/referência|código|referência|ref|cód)[:\s.]+([A-Za-z0-9\-_.]+)/i);
          if (codeMatch) reqCode = codeMatch[1].trim();
        }

        // Format clean standardized product name
        let formattedName = mainName;
        if (rawBrand && !formattedName.toLowerCase().includes(rawBrand.toLowerCase())) {
          formattedName = `${formattedName} - ${rawBrand}`;
        }
        if (rawModel && !formattedName.toLowerCase().includes(rawModel.toLowerCase())) {
          formattedName = `${formattedName} (${rawModel})`;
        }

        // Normalize unit
        const u = rawUnit.toUpperCase();
        let normalizedUnit = 'Un.';
        if (u.includes('CX') || u.includes('CAIXA')) normalizedUnit = 'Cx.';
        else if (u.includes('KG')) normalizedUnit = 'Kg';
        else if (u.includes('LT') || u.includes('LITRO')) normalizedUnit = 'Lt.';
        else if (u.includes('MT') || u.includes('METRO')) normalizedUnit = 'M';
        else if (u.includes('PAR')) normalizedUnit = 'Par';
        else if (u.includes('KIT')) normalizedUnit = 'Kit';

        const qty = parseQuantity(rawQty);

        // Build comprehensive search query preserving all technical keywords
        const searchParts = [
          formattedName,
          reqCode,
          rawBrand,
          rawModel,
          ...detailedLines.slice(1)
        ].filter(Boolean);
        const fullSearchRef = Array.from(new Set(searchParts)).join(' - ');
        const searchQuery = encodeURIComponent(fullSearchRef.slice(0, 180).trim());

        const parsedItem: ParsedItem = {
          name: formattedName.slice(0, 120).trim(),
          description: rawDesc !== mainName ? rawDesc : '',
          rawSearchQuery: fullSearchRef,
          quantity: qty,
          unit: normalizedUnit,
          itemCode: reqCode || undefined,
          imageUrl: inlineImageUrl,
          estimatedCost: 0,
          sourceUrl: ''
        };

        items.push(parsedItem);
        lastItem = parsedItem;
      });
    });

    return items;
  } catch {
    return [];
  }
}


/**
 * Parses multi-line unstructured text, preserving grouped item specs for search reference only.
 */
export function parseSmartText(text: string): ParsedItem[] {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const items: ParsedItem[] = []

  // ─── TABULAR TEXT FORMAT DETECTOR ─────────────────────────────────────────
  // Detects emails formatted as plain-text tables like:
  //   ITEM  QUANT.  UN.  DISCRIMINAÇÃO  VLR. UNIT.  VALOR TOTAL
  //   1     5       UN.  CADEIRA P/ ARQUIBANCADAS NA COR AZUL   -
  //
  // Strategy: look for a header row containing "discrimin" (or "descri" / "material")
  // alongside "quant" or "qtd" — then parse subsequent data rows.
  const tableHeaderLineIdx = lines.findIndex(l => {
    const lower = l.toLowerCase();
    return (
      (lower.includes('discrimin') || lower.includes('descri') || lower.includes('especif') || lower.includes('material')) &&
      (lower.includes('quant') || lower.includes('qtd') || lower.includes('un.') || lower.includes('item'))
    );
  });

  if (tableHeaderLineIdx >= 0) {
    // Parse columns from the header
    const headerLine = lines[tableHeaderLineIdx].toLowerCase();
    // Find column keyword positions by splitting on 2+ spaces or tab
    const headerParts = lines[tableHeaderLineIdx].split(/\s{2,}|\t/).map(p => p.trim());

    // Map column indices
    let itemColIdx = -1, qtyColIdx = -1, unColIdx = -1, descColIdx = -1;
    headerParts.forEach((h, idx) => {
      const hl = h.toLowerCase();
      if (hl === 'item' || hl === 'nº' || hl === 'n') itemColIdx = idx;
      else if (hl.startsWith('quant') || hl.startsWith('qtd') || hl === 'q') qtyColIdx = idx;
      else if (hl === 'un.' || hl === 'un' || hl === 'und' || hl === 'unidade') unColIdx = idx;
      else if (hl.startsWith('discrimin') || hl.startsWith('descri') || hl.startsWith('material') || hl.startsWith('especif')) descColIdx = idx;
    });
    // Fallback if split didn't work well — use regex heuristics on data rows
    const hasGoodColumns = descColIdx >= 0 || qtyColIdx >= 0;

    const dataLines = lines.slice(tableHeaderLineIdx + 1);
    for (const line of dataLines) {
      // Skip footer lines (TOTAL, subtotal, blank rows, signatures)
      if (isTableFooterLine(line)) continue;

      const parts = line.split(/\s{2,}|\t/).map(p => p.trim());
      if (parts.length < 2) continue;

      let qty = 1;
      let unit = 'Un.';
      let descRaw = '';

      if (hasGoodColumns && parts.length >= 3) {
        // Use detected column positions
        if (qtyColIdx >= 0 && parts[qtyColIdx]) qty = parseQuantity(parts[qtyColIdx]);
        if (unColIdx >= 0 && parts[unColIdx]) {
          const u = parts[unColIdx].toLowerCase();
          unit = u.startsWith('cx') ? 'Cx.' : u.startsWith('kg') ? 'Kg' : 'Un.';
        }
        if (descColIdx >= 0 && parts[descColIdx]) {
          descRaw = parts.slice(descColIdx).join(' ');
        } else {
          // Take the longest part as description
          descRaw = parts.reduce((a, b) => (b.length > a.length ? b : a), '');
        }
      } else {
        // Fallback: first numeric = qty, first short alpha = unit, rest = description
        const firstNumMatch = line.match(/^(\d+)\s+(\d+(?:[.,]\d+)?)\s+(un\.?|cx\.?|kg|pç\.?|pc\.?)\s+(.+)$/i);
        if (firstNumMatch) {
          // "1  5  UN.  CADEIRA ..."  format
          qty = parseQuantity(firstNumMatch[2]);
          unit = firstNumMatch[3].toLowerCase().startsWith('cx') ? 'Cx.' : 'Un.';
          descRaw = firstNumMatch[4];
        } else {
          descRaw = parts.reduce((a, b) => (b.length > a.length ? b : a), '');
          const numericParts = parts.filter(p => /^\d+([.,]\d+)?$/.test(p));
          if (numericParts.length >= 2) qty = parseQuantity(numericParts[1]);
          else if (numericParts.length === 1) qty = parseQuantity(numericParts[0]);
        }
      }

      // Clean up description — remove trailing dashes, prices, asterisks
      descRaw = descRaw.replace(/\*+/g, '').replace(/\s*[-–]\s*$/, '').replace(/R?\$[\d.,\s]+$/, '').trim();
      if (!descRaw || descRaw.length < 3) continue;
      if (isTableFooterLine(descRaw)) continue;

      const fullSearchContext = descRaw;
      const query = encodeURIComponent(fullSearchContext.slice(0, 200));
      items.push({
        name: descRaw.slice(0, 120).trim(),
        description: '',
        rawSearchQuery: fullSearchContext,
        quantity: qty,
        unit,
        estimatedCost: 0,
        sourceUrl: ''
      });
    }

    // If we found items with the table parser, look for follow-up description lines (* description *)
    // and append them as rawSearchQuery context to the last parsed item
    if (items.length > 0) {
      const followUpLines = lines.slice(tableHeaderLineIdx + 1 + items.length);
      followUpLines.forEach(fl => {
        const clean = fl.replace(/\*/g, '').trim();
        if (clean.length > 5 && !isTableFooterLine(clean) && items.length > 0) {
          const last = items[items.length - 1];
          if (!last.rawSearchQuery?.includes(clean)) {
            last.rawSearchQuery = `${last.rawSearchQuery} | ${clean}`;
          }
        }
      });
      return items;
    }
  }
  // ─── END TABULAR DETECTOR ─────────────────────────────────────────────────

  let currentItem: {
    name: string;
    specs: string[];
    quantity: number;
    unit?: string;
    itemCode?: string;
  } | null = null;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    // If line starts with "Itens da Cotação: 2 UN..." or similar, strip prefix to parse the product
    const itemsHeaderMatch = line.match(/^(?:itens\s+da\s+cota[çc][aã]o|itens\s+do\s+pedido|itens\s+solicitados|itens\s+da\s+proposta)[:\s-]+(.+)$/i);
    if (itemsHeaderMatch) {
      line = itemsHeaderMatch[1].trim();
    }

    if (isHeaderOrMetadata(line)) continue;
    if (isTableFooterLine(line)) continue;

    const reqCodeMatch = line.match(/(?:código|item|cód|solicitação|ref|part\s*number|código\/referência|referência)[:.\s]+([A-Z0-9\-_]+)/i);
    if (reqCodeMatch && currentItem) {
      currentItem.itemCode = reqCodeMatch[1];
      currentItem.specs.push(line);
      continue;
    }

    if (line.match(/^(\d+([.,]\d+)?)\s*(un|unidades?|pçs?|peças?|cx|caixas?|kits?|pares?|kg|litros?|m)?$/i)) {
      const match = line.match(/^(\d+([.,]\d+)?)\s*(un|unidades?|pçs?|peças?|cx|caixas?|kits?|pares?|kg|litros?|m)?$/i);
      if (match && currentItem) {
        currentItem.quantity = parseQuantity(match[1]);
        if (match[3]) {
          currentItem.unit = match[3].toLowerCase().startsWith('cx') ? 'Cx.' : 'Un.';
        }
      }
      continue;
    }

    // Pattern 1: Numbered item list (e.g. "1. Cabo flexível..." or "Item 01 - ...")
    // NOTE: Must strictly require a valid separator and NOT match CNPJ prefixes or date formats
    const numberedMatch = line.match(/^(?:item\s*(\d+)[:.‐-]?|(\d{1,3})[\.\)\-–]\s+)\s*(?:(\d+([.,]\d+)?)\s*(un|unidades?|pçs?|cx|x)?\s*(?:de|da|do)?)?\s*([a-zA-ZÀ-ÿ].+)$/i);
    
    // Pattern 2: Quantity prefix "5 unidades de ..."
    const qtyPrefixMatch = line.match(/^(\d{1,4})\s*(?:\([a-zA-Zà-ÿ\s]+\))?\s*(unidades?|un|peças?|pçs?|cx|caixas?|x)\s*(?:de|da|do)?\s*([a-zA-ZÀ-ÿ].+)$/i);

    // Pattern 3: "1 UN - Descrição do produto..." or "1 UN – descrição"
    // Handles lines like: "1 UN - Disco de Serra Circular 250 x 30 mm com 80 Dentes LU3A0200 -"
    const qtyUnitDashMatch = line.match(/^(\d+(?:[.,]\d+)?)\s+(UN\.?|UNID\.?|CX\.?|KG\.?|PC\.?|PÇ\.?|MT?\.?|LT?\.?|M²?|ROLO|PARES?|KITS?)\s*[-–]\s*([a-zA-ZÀ-ÿ0-9].+?)(?:\s*[-–]\s*)?$/i);

    if (numberedMatch || qtyPrefixMatch || qtyUnitDashMatch) {
      let namePart = '';
      let rawQty = '1';
      let unit = 'Un.';

      if (qtyUnitDashMatch) {
        rawQty = qtyUnitDashMatch[1];
        const unitStr = qtyUnitDashMatch[2];
        namePart = qtyUnitDashMatch[3].replace(/\s*[-–]\s*$/, '').trim();
        unit = unitStr.toLowerCase().startsWith('cx') ? 'Cx.'
          : unitStr.toLowerCase().startsWith('kg') ? 'Kg'
          : unitStr.toLowerCase().startsWith('lt') || unitStr.toLowerCase() === 'l' ? 'Lt.'
          : 'Un.';
      } else if (numberedMatch) {
        rawQty = numberedMatch[3] || '1';
        namePart = numberedMatch[6].trim();
        unit = numberedMatch[5]?.toLowerCase().startsWith('cx') ? 'Cx.' : 'Un.';
      } else if (qtyPrefixMatch) {
        rawQty = qtyPrefixMatch[1];
        const unitStr = qtyPrefixMatch[2];
        namePart = qtyPrefixMatch[3].trim();
        unit = unitStr.toLowerCase().startsWith('cx') ? 'Cx.' : 'Un.';
      }

      // Check if extracted name is actually metadata, CNPJ or contact
      if (isHeaderOrMetadata(namePart) || isRegistrationOrContactLine(namePart) || isConversationalLine(namePart)) {
        continue;
      }

      // Save previous item
      if (currentItem && currentItem.name) {
        const fullSearchContext = Array.from(new Set([currentItem.name, ...currentItem.specs])).filter(Boolean).join(' | ');
        const query = encodeURIComponent(`${fullSearchContext} ${currentItem.itemCode || ''}`.slice(0, 200).trim());
        items.push({
          name: currentItem.name,
          description: '',
          rawSearchQuery: [fullSearchContext, currentItem.itemCode].filter(Boolean).join(' | '),
          quantity: currentItem.quantity || 1,
          unit: currentItem.unit || 'Un.',
          itemCode: currentItem.itemCode,
          estimatedCost: 0,
          sourceUrl: ''
        });
      }

      currentItem = { name: namePart, specs: [namePart], quantity: parseQuantity(rawQty), unit };
      continue;
    }

    // Detect orphaned reference/part-number line following a product item
    // e.g. "FREUD-F03FS05061-000" — standalone alphanumeric code, no spaces or description words
    const isOrphanRefCode = /^[A-Z][A-Z0-9]{1,15}[-\/][A-Z0-9\-]{3,25}$/i.test(line) && line.split(' ').length <= 2;
    if (isOrphanRefCode && currentItem && !isRegistrationOrContactLine(line)) {
      currentItem.itemCode = line.trim();
      currentItem.specs.push(line.trim());
      continue;
    }

    // If we already have an active item and this line is part of its specifications for search reference
    if (currentItem && currentItem.name) {
      if (line.length > 2 && !isConversationalLine(line) && !isRegistrationOrContactLine(line)) {
        currentItem.specs.push(line);
      }
    } else if (isLikelyProductStart(line) && !isRegistrationOrContactLine(line)) {
      // Only start an item if the line actually looks like a product (has noun/specs, not greeting or conversational)
      currentItem = {
        name: line.trim(),
        specs: [line.trim()],
        quantity: 1,
        unit: 'Un.'
      };
    }
  }

  // Flush last item
  if (currentItem && currentItem.name) {
    const fullSearchContext = Array.from(new Set([currentItem.name, ...currentItem.specs])).filter(Boolean).join(' | ');
    const query = encodeURIComponent(`${fullSearchContext} ${currentItem.itemCode || ''}`.slice(0, 200).trim());
    items.push({
      name: currentItem.name,
      description: '',
      rawSearchQuery: fullSearchContext,
      quantity: currentItem.quantity || 1,
      unit: currentItem.unit || 'Un.',
      itemCode: currentItem.itemCode,
      estimatedCost: 0,
      sourceUrl: ''
    });
  }

  // Final validation: filter out any accidental conversational items or contact/CNPJ lines
  const validItems = items.filter(it => {
    const n = it.name.toLowerCase().trim();
    if (n.length < 3) return false;
    if (isConversationalLine(n)) return false;
    if (isRegistrationOrContactLine(n)) return false;
    if (isTableFooterLine(n)) return false;
    // Quantity sanity check: reject unreal quantities generated by CNPJ fragments (ex: > 100,000 without keyword)
    if (it.quantity > 50000 && !/^(parafuso|arruela|rebite|prego|resistor|capacitor|conector)\b/i.test(n)) {
      return false;
    }
    return true;
  });

  return validItems;
}



/**
 * Helper to convert HTML to clean plain text with preserved linebreaks.
 */
function htmlToPlainText(html: string): string {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    // Replace breaks with newlines
    doc.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
    // Append newlines to block elements
    doc.querySelectorAll('tr, p, div, li, h1, h2, h3, h4, td, th').forEach(el => el.append('\n'));
    return doc.body.textContent || '';
  } catch {
    return html.replace(/<[^>]+>/g, '\n');
  }
}

/**
 * Remove blocos de respostas e históricos de conversas de e-mails ("Em ... escreveu:", "De: ... Para: ...")
 * para evitar que produtos mencionados em mensagens anteriores do thread sejam duplicados.
 */
function cleanEmailReplyQuotes(text: string): string {
  if (!text) return '';
  const replyMarkers = [
    /\n\s*Em\s+[a-zà-ÿ]{3,9},?\s+\d+.*escreveu:/i,
    /\n\s*On\s+[a-z]{3,9},?\s+[A-Za-z0-9\s,]+wrote:/i,
    /\n\s*-{3,}\s*Mensagem original\s*-{3,}/i,
    /\n\s*-{3,}\s*Original Message\s*-{3,}/i,
    /\n\s*De:\s+.*?\nEnviado\s+em:\s+/i,
    /\n\s*From:\s+.*?\nSent:\s+/i
  ];
  for (const marker of replyMarkers) {
    const idx = text.search(marker);
    if (idx > 50) {
      return text.slice(0, idx);
    }
  }
  return text;
}

/**
 * Unified extractor for both HTML emails (with tables) and plain text.
 */
export function extractItemsFromEmailContent(rawTextOrHtml: string): ParsedItem[] {
  if (!rawTextOrHtml || rawTextOrHtml.trim().length === 0) return [];

  const cleanedRaw = cleanEmailReplyQuotes(rawTextOrHtml);
  const isHtml = cleanedRaw.includes('<table') || cleanedRaw.includes('<tr') || cleanedRaw.includes('</div>') || cleanedRaw.includes('</p>');

  let rawItems: ParsedItem[] = [];

  if (isHtml) {
    // 1. Try extracting from true product HTML tables first
    const tableItems = parseHtmlTable(cleanedRaw);
    if (tableItems.length > 0) {
      rawItems = tableItems;
    } else {
      // 2. If no product table was found in the HTML, extract clean plain text and parse line-by-line
      const textContent = cleanEmailReplyQuotes(htmlToPlainText(cleanedRaw));
      const textItems = parseSmartText(textContent);
      rawItems = textItems;
    }
  } else {
    // 3. Fallback: Parse as raw text
    rawItems = parseSmartText(cleanedRaw);
  }

  // Deduplicação inteligente de itens extraídos do mesmo e-mail (evita repetições de histórico)
  const seenKeys = new Set<string>();
  const dedupedItems: ParsedItem[] = [];

  for (const it of rawItems) {
    const normName = normalizeSearchText(it.name);
    const pn = (it.itemCode || '').trim().toLowerCase();
    const qty = it.quantity || 1;
    const key = `${normName}|${pn}|${qty}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      dedupedItems.push(it);
    }
  }

  return dedupedItems;
}


/**
 * Extracts the full company/institution name from email headers, sender, subject and body.
 */

export function extractFullCompanyName(
  senderName: string = '',
  senderCompany: string = '',
  subject: string = '',
  body: string = ''
): string {
  // 1. Procurar nome de empresa entre colchetes no Assunto (padrão muito comum em portais corporativos)
  // Exemplo: Cotação-[018808][CONDOMINIO DO CONJUNTO COMERCIAL BRASILIA SHOPPING AND TOWERS]
  if (subject) {
    const bracketMatches = Array.from(subject.matchAll(/\[([A-Za-zÀ-ÿ0-9\s.\-&/]{4,90})\]/g));
    for (const bMatch of bracketMatches) {
      const candidate = bMatch[1].trim();
      // Descartar se for puramente números (ex: [018808]) ou tags de assunto gerais
      if (
        !/^\d+$/.test(candidate) && 
        !/^(cotação|cotacao|urgente|proposta|solicitação|pedido|sp|df|mg|rj|compras)$/i.test(candidate)
      ) {
        return candidate;
      }
    }
  }

  // 2. Procurar em tabelas estruturadas de convite/portal no corpo do e-mail
  // Exemplo: "Empresa: CONDOMINIO DO CONJUNTO COMERCIAL BRASILIA SHOPPING AND TOWERS"
  if (body) {
    const tableMatch = body.match(/(?:^|[\r\n\t])\s*(?:empresa|cliente|raz[aã]o\s+social|institui[çc][aã]o)\s*[:\t]+\s*([A-Za-zÀ-ÿ0-9\s.\-&/]{4,90})/i);
    if (tableMatch) {
      let candidate = tableMatch[1].trim();
      candidate = candidate.split(/\b(?:cnpj|endere[çc]o|contato|telefone|inscri[çc][aã]o|c[oó]digo|rodada)\b/i)[0].trim();
      if (
        candidate.length >= 4 &&
        !/^(foi convidada|solicita|gostaria|favor|prezado|informamos|acesso|portal|sua empresa)/i.test(candidate) &&
        !/^(solicitante|comprador|compras|empresa|cliente)$/i.test(candidate)
      ) {
        return candidate;
      }
    }
  }

  const fullText = `${senderCompany} ${senderName} ${subject} ${body}`;

  // 3. Verificar empresas conhecidas ou condomínios expressos
  const knownCompanies = [
    { name: 'Iate Clube de Brasília', keywords: ['iate clube', 'iatebsb', 'iate de brasilia'] },
    { name: 'Universidade Brasileira de Educação Católica - UBEC', keywords: ['ubec', 'educação católica', 'catolica de brasilia', 'unileste', 'catolica de santa catarina'] },
    { name: 'Casa Shopping Paulo Octávio', keywords: ['paulo octávio', 'paulo octavio', 'pauloctavio', 'casa shopping'] },
    { name: 'CNC — Confederação Nacional do Comércio', keywords: ['cnc', 'confederação nacional do comércio', 'confederacao nacional do comercio'] },
    { name: 'Inframerica Concessionária do Aeroporto de Brasília', keywords: ['inframerica', 'aeroporto de brasília', 'aeroporto de brasilia'] }
  ];

  const lower = fullText.toLowerCase();
  for (const comp of knownCompanies) {
    if (comp.keywords.some(k => lower.includes(k))) {
      return comp.name;
    }
  }

  // 4. Procurar nomes que comecem com CONDOMÍNIO / SHOPPING no texto
  const condoMatch = fullText.match(/\b(CONDOM[IÍ]NIO\s+[A-ZÀ-ÿ0-9\s.\-&/]{6,70})\b/i);
  if (condoMatch) {
    const c = condoMatch[1].trim().replace(/[\n\r]+/g, ' ');
    if (c.length >= 10 && !c.toLowerCase().includes('foi convidada')) return c;
  }

  // 5. Procurar nomes institucionais explícitos (Universidades, Clubes, Hospitais, Fundações, etc.)
  const explicitMatch = fullText.match(/(?:Centro Universit[aá]rio|Universidade|Faculdade|Col[eé]gio|Hospital|Fundação|Instituto|Prefeitura|Secretaria|Tribunal|Minist[eé]rio|C[aâ]mara|Associação|Ind[uú]stria|Com[eé]rcio|Distribuidora|Transportadora|Iate\s+Clube|Clube|Country\s+Club|Sindicato|Federa[çc][aã]o|Confedera[çc][aã]o|Conselho|Ordem|SESC|SENAC|SESI|SENAI)\s+[A-Za-zÀ-ÿ0-9\s.\-]{3,60}/i);
  if (explicitMatch) {
    let cleaned = explicitMatch[0].trim().replace(/[\n\r]+/g, ' ');
    // Se no assunto colou o nome do comprador após hífen (ex: "IATE CLUBE DE BRASÍLIA - DANIEL"):
    cleaned = cleaned.split(/\s*[-—]\s*(?:sr\.|sra\.|contato|comprador|[A-Z][a-z]+|[A-Z]{3,})/)[0].trim();
    if (cleaned.length > 5 && !/^(solicita|or[çc]amento|urgente|cota[çc][aã]o)/i.test(cleaned)) {
      return cleaned;
    }
  }

  // 6. Procurar rótulo explícito "Empresa:", "Cliente:" que EXIJA dois pontos ou tab (NÃO espaço solto!)
  const labelMatch = fullText.match(/(?:empresa|cliente|raz[aã]o\s+social|institui[çc][aã]o)[:\t]+\s*([A-Za-zÀ-ÿ0-9\s.\-&]{3,70})/i);
  if (labelMatch) {
    let candidate = labelMatch[1].trim();
    candidate = candidate.split(/\b(?:cnpj|endere[çc]o|contato|telefone|inscri[çc][aã]o|c[oó]digo|rodada)\b/i)[0].trim();
    if (
      candidate.length >= 3 && 
      !/^(foi convidada|solicita|gostaria|favor|prezado|informamos|acesso|portal|sua empresa)/i.test(candidate) &&
      !/^(solicitante|comprador|compras|empresa|cliente)$/i.test(candidate)
    ) {
      return candidate;
    }
  }

  // 7. Procurar sufixo societário (LTDA, S/A, ME, EPP, EIRELI) com limites estritos de palavra \b
  // ATENÇÃO: É terminantemente proibido casar com letras soltas sem limite de palavra (para não casar com "ORÇAMENTO" ou "daniel.melo")
  const corpMatch = fullText.match(/\b([A-ZÀ-ÿ0-9\s.&]{4,50}\s+\b(?:LTDA|S\/A|S\.A\.|ME|EPP|EIRELI)\b)/i);
  if (corpMatch) {
    const candidate = corpMatch[1].trim().replace(/[\n\r]+/g, ' ');
    if (
      !/^(solicita|or[çc]amento|urgente|cota[çc][aã]o|pedido|proposta|prezado)/i.test(candidate) &&
      !candidate.toLowerCase().includes('solicita') &&
      !candidate.toLowerCase().includes('orçamento') &&
      !candidate.toLowerCase().includes('orcamento')
    ) {
      return candidate;
    }
  }

  if (senderCompany && senderCompany.length > 3 && !senderCompany.includes('@') && !senderCompany.toLowerCase().includes('solicitante')) {
    return senderCompany;
  }

  // Se não encontrou, NUNCA inventar: retorna vazio!
  return '';
}

/**
 * Extracts the destination city and state (ex: "Coronel Fabriciano - MG", "São Paulo - SP", "Brasília - DF")
 */
export function extractDeliveryLocation(emailBody: string = '', fullEmailContext: string = ''): string {
  const combined = `${fullEmailContext} ${emailBody}`;

  const cityUfMatch = combined.match(/(?:entrega|destino|local|cidade|munic[ií]pio|unidade|campus|filial|faturamento|endereço)[:\s]*([A-Za-zÀ-ÿ\s]{3,30})\s*[-–/]\s*([A-Z]{2})/i);
  if (cityUfMatch) {
    const city = cityUfMatch[1].trim();
    const uf = cityUfMatch[2].toUpperCase();
    if (city.length > 2 && !city.match(/(?:setembro|outubro|novembro|dezembro|janeiro|fevereiro|março|abril|maio|junho|julho|agosto)/i)) {
      return `${city} - ${uf}`;
    }
  }

  const knownCities = [
    { city: 'Coronel Fabriciano - MG', keywords: ['coronel fabriciano', 'fabriciano', 'ipatinga', 'timoteo', 'timóteo', 'vale do aço', 'leste de minas'] },
    { city: 'Joinville - SC', keywords: ['joinville', 'joinvile', 'santa catarina', 'sc '] },
    { city: 'Itabira - MG', keywords: ['itabira'] },
    { city: 'Belo Horizonte - MG', keywords: ['belo horizonte', 'bh ', 'contagem', 'betim'] },
    { city: 'Brasília - DF', keywords: ['brasília', 'brasilia', 'distrito federal', ' df', 'asa norte', 'asa sul', 'taguatinga'] },
    { city: 'Goiânia - GO', keywords: ['goiânia', 'goiania', 'aparecida de goiânia', ' anapolis', 'anápolis'] },
    { city: 'São Paulo - SP', keywords: ['são paulo', 'sao paulo', 'campinas', 'guarulhos', 'santos', 'ribeirão preto'] },
    { city: 'Rio de Janeiro - RJ', keywords: ['rio de janeiro', 'niterói', 'niteroi', 'duque de caxias'] },
    { city: 'Curitiba - PR', keywords: ['curitiba', 'londrina', 'maringá'] },
    { city: 'Porto Alegre - RS', keywords: ['porto alegre', 'caxias do sul', 'canoas'] },
    { city: 'Salvador - BA', keywords: ['salvador', 'feira de santana', 'lauro de freitas'] },
    { city: 'Recife - PE', keywords: ['recife', 'olinda', 'jaboatão'] },
    { city: 'Fortaleza - CE', keywords: ['fortaleza', 'caucaia', 'maracanaú'] },
    { city: 'Manaus - AM', keywords: ['manaus'] },
    { city: 'Belém - PA', keywords: ['belém', 'belem', 'anandeua'] },
    { city: 'Vitória - ES', keywords: ['vitória', 'vitoria', 'vila velha', 'serra'] }
  ];

  const lower = combined.toLowerCase();
  for (const item of knownCities) {
    if (item.keywords.some(k => lower.includes(k))) {
      return item.city;
    }
  }

  const dddMatch = combined.match(/\((31|32|33|34|35|37|38)\)/);
  if (dddMatch) return 'Minas Gerais - MG';
  const dddDf = combined.match(/\(61\)/);
  if (dddDf) return 'Brasília - DF';
  const dddSp = combined.match(/\((11|12|13|14|15|16|17|18|19)\)/);
  if (dddSp) return 'São Paulo - SP';
  const dddRj = combined.match(/\((21|22|24)\)/);
  if (dddRj) return 'Rio de Janeiro - RJ';

  return 'Brasília';
}

/**
 * Verifica se a localidade de entrega informada corresponde a Brasília / Distrito Federal.
 * Regra do Lucas: Toda vez que o lugar de entrega for Brasília, a opção de exibir frete na proposta vem desmarcada.
 */
export function isBrasiliaDelivery(location?: string | null): boolean {
  if (!location) return true; // Por padrão na Infodesk, propostas sem destino explícito são para Brasília
  const normalized = location
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (!normalized) return true;

  // Cidades/regiões do Distrito Federal e termos comuns
  return (
    normalized.includes('brasilia') ||
    normalized.includes('distrito federal') ||
    /\b(bsb|df)\b/.test(normalized) ||
    normalized.includes('asa norte') ||
    normalized.includes('asa sul') ||
    normalized.includes('taguatinga') ||
    normalized.includes('aguas claras') ||
    normalized.includes('ceilandia') ||
    normalized.includes('guara') ||
    normalized.includes('sobradinho') ||
    normalized.includes('samambaia') ||
    normalized.includes('sudoeste') ||
    normalized.includes('octogonal') ||
    normalized.includes('lago sul') ||
    normalized.includes('lago norte') ||
    normalized.includes('nucleo bandeirante') ||
    normalized.includes('gama') ||
    normalized.includes('planaltina') ||
    normalized.includes('santa maria') ||
    normalized.includes('recanto das emas') ||
    normalized.includes('riacho fundo') ||
    normalized.includes('vicente pires') ||
    normalized.includes('scia') ||
    normalized.includes('estrutural') ||
    normalized.includes('park way') ||
    normalized.includes('sia') ||
    normalized.includes('snor') ||
    normalized.includes('varjao') ||
    normalized.includes('itapoa')
  );
}

/**
 * Determina se a cláusula de frete deve ser exibida na proposta impressa/PDF/Word/WhatsApp.
 * Prioridade:
 * 1. Escolha explícita do usuário (se showShippingInProposal for booleano true/false)
 * 2. Se for indefinido: se for Brasília -> desmarcado (false); se for fora de Brasília -> marcado (true).
 */
export function shouldDisplayShippingInProposal(quote?: {
  showShippingInProposal?: boolean;
  deliveryLocation?: string;
  city?: string;
  shippingTerms?: string;
}): boolean {
  if (!quote) return false;
  if (!quote.shippingTerms || !quote.shippingTerms.trim()) return false;
  if (quote.showShippingInProposal !== undefined) {
    return quote.showShippingInProposal;
  }
  return !isBrasiliaDelivery(quote.deliveryLocation || quote.city);
}

/**
 * Converte qualquer número inteiro para extenso em português brasileiro (ex: 1 -> "um", 40 -> "quarenta", 120 -> "cento e vinte")
 */
export function getPortugueseNumberWord(n: number): string {
  const num = Math.round(Number(n));
  if (isNaN(num) || num <= 0) return String(n);

  const units = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  const teens = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const tens = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const hundreds = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

  if (num === 100) return 'cem';

  if (num < 10) return units[num];
  if (num >= 10 && num < 20) return teens[num - 10];
  if (num >= 20 && num < 100) {
    const t = Math.floor(num / 10);
    const u = num % 10;
    return u === 0 ? tens[t] : `${tens[t]} e ${units[u]}`;
  }
  if (num >= 100 && num < 1000) {
    const h = Math.floor(num / 100);
    const rest = num % 100;
    if (rest === 0) return num === 100 ? 'cem' : hundreds[h];
    return `${hundreds[h]} e ${getPortugueseNumberWord(rest)}`;
  }

  if (num >= 1000 && num < 1000000) {
    const th = Math.floor(num / 1000);
    const rest = num % 1000;
    const thWord = th === 1 ? 'mil' : `${getPortugueseNumberWord(th)} mil`;
    if (rest === 0) return thWord;
    const separator = (rest < 100 || rest % 100 === 0) ? ' e ' : ' ';
    return `${thWord}${separator}${getPortugueseNumberWord(rest)}`;
  }

  return String(num);
}

/**
 * Generates the standardized official phrase: "em até 10 (dez) dias úteis após autorização de fornecimento."
 */
export function formatDeliveryDaysText(daysCount: number): string {
  const count = Math.max(1, Math.round(daysCount));
  const word = getPortugueseNumberWord(count);
  const dayUnit = count === 1 ? 'dia útil' : 'dias úteis';
  const padded = count < 10 ? `0${count}` : `${count}`;
  return `em até ${padded} (${word}) ${dayUnit} após autorização de fornecimento.`;
}

/**
 * Generates the standardized official phrase with optional item exceptions:
 * Ex: "em até 10 (dez) dias úteis após autorização de fornecimento. Exceto para os itens 1, 3 e 4 em até 20 (vinte) dias úteis após autorização de fornecimento."
 */
export function formatDeliveryDaysWithException(
  standardDays: number,
  exceptionItemNumbers: number[] = [],
  exceptionDays?: number
): string {
  const basePhrase = formatDeliveryDaysText(standardDays);
  if (!exceptionItemNumbers || exceptionItemNumbers.length === 0 || !exceptionDays) {
    return basePhrase;
  }

  const sorted = [...new Set(exceptionItemNumbers)].sort((a, b) => a - b);
  let itemsStr = '';
  if (sorted.length === 1) {
    itemsStr = `o item ${sorted[0]}`;
  } else if (sorted.length === 2) {
    itemsStr = `os itens ${sorted[0]} e ${sorted[1]}`;
  } else {
    const last = sorted[sorted.length - 1];
    const initial = sorted.slice(0, -1).join(', ');
    itemsStr = `os itens ${initial} e ${last}`;
  }

  const excCount = Math.max(1, Math.round(exceptionDays));
  const excWord = getPortugueseNumberWord(excCount);
  const excDayUnit = excCount === 1 ? 'dia útil' : 'dias úteis';
  const excPadded = excCount < 10 ? `0${excCount}` : `${excCount}`;

  return `${basePhrase} Exceto para ${itemsStr} em até ${excPadded} (${excWord}) ${excDayUnit} após autorização de fornecimento.`;
}

/**
 * Extracts the numeric days from the phrase (default 10)
 */
export function extractDeliveryDaysNumber(text: string | undefined): number {
  if (!text) return 10;
  const match = text.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 10;
}

/**
 * Extracts exception items and exception days from delivery phrase if present:
 * Ex: "... Exceto para o item 1 em até 25 (vinte e cinco) dias úteis..."
 */
export function extractDeliveryExceptionDetails(text: string | undefined): { itemNumbers: number[]; days: number; hasException: boolean } {
  if (!text || !text.includes('Exceto para')) {
    return { itemNumbers: [], days: 20, hasException: false };
  }

  const parts = text.split(/Exceto para/i);
  const exceptionPart = parts[1] || '';

  // Extract days from the exception part (ex: "em até 25 (vinte e cinco) dias úteis")
  const daysMatch = exceptionPart.match(/em até (\d+)/i) || exceptionPart.match(/(\d+)\s*(?:\([^)]+\)\s*)?dias/i);
  const days = daysMatch ? parseInt(daysMatch[1], 10) : 20;

  // Extract item numbers before "em até"
  const itemNumbers: number[] = [];
  const itemsSection = exceptionPart.split(/em até/i)[0] || '';
  const numMatches = itemsSection.match(/\d+/g);
  if (numMatches) {
    numMatches.forEach(n => {
      const parsed = parseInt(n, 10);
      if (!isNaN(parsed) && parsed > 0 && !itemNumbers.includes(parsed)) {
        itemNumbers.push(parsed);
      }
    });
  }

  return {
    itemNumbers,
    days,
    hasException: itemNumbers.length > 0
  };
}

/**
 * Formata Validade da Proposta no padrão oficial Infodesk: "05 (cinco) dias ou enquanto durar o estoque."
 */
export function formatValidityDaysText(daysCount: number): string {
  const count = Math.max(1, Math.round(daysCount));
  const word = getPortugueseNumberWord(count);
  const dayUnit = count === 1 ? 'dia' : 'dias';
  const padded = count < 10 ? `0${count}` : `${count}`;
  return `${padded} (${word}) ${dayUnit} ou enquanto durar o estoque.`;
}

/**
 * Garante que o texto de validade da proposta inclua sempre o complemento oficial:
 * "ou enquanto durar o estoque."
 */
export function formatProposalValidityText(validityText: string | undefined): string {
  if (!validityText || !validityText.trim()) {
    return '05 (cinco) dias ou enquanto durar o estoque.';
  }
  let clean = validityText.trim().replace(/\.+$/, '');
  if (/enquanto\s+durar\s+o\s+estoque/i.test(clean)) {
    return `${clean}.`;
  }
  return `${clean} ou enquanto durar o estoque.`;
}

export function extractValidityDaysNumber(text: string | undefined): number {
  if (!text) return 5;
  const match = text.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 5;
}

/**
 * Formata Condições de Pagamento: "30 dias" ou "A vista" ou "28 dias faturado"
 */
export function formatPaymentTermsDays(daysCount: number): string {
  if (daysCount === 0) return 'À vista.';
  return `${daysCount} dias`;
}

export function extractPaymentDaysNumber(text: string | undefined): number {
  if (!text) return 30;
  const match = text.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 30;
}

/**
 * Formata Termos de Garantia: "06 (seis) meses balcão para defeitos de fabricação." ou "na rede autorizada"
 */
export function formatWarrantyMonthsText(monthsCount: number, warrantyType: 'balcao' | 'autorizada' = 'balcao'): string {
  const count = Math.max(1, Math.round(monthsCount));
  const word = getPortugueseNumberWord(count);
  const unit = count === 1 ? 'mês' : 'meses';
  const padded = count < 10 ? `0${count}` : `${count}`;
  const typeText = warrantyType === 'autorizada' ? 'na rede autorizada' : 'balcão';
  return `${padded} (${word}) ${unit} ${typeText} para defeitos de fabricação.`;
}

export function extractWarrantyType(text: string | undefined): 'balcao' | 'autorizada' {
  if (!text) return 'balcao';
  const lower = text.toLowerCase();
  return (lower.includes('autorizada') || lower.includes('rede autorizada')) ? 'autorizada' : 'balcao';
}

export function extractWarrantyMonthsNumber(text: string | undefined): number {
  if (!text) return 6;
  const match = text.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 6;
}

/**
 * Strips out dots, spaces, slashes and special chars from Part Number and NCM (as requested by Lucas)
 * Se não for código real ou for placeholder genérico, retorna string vazia para preenchimento manual.
 */
export function cleanAlphanumericCode(code: string | undefined): string {
  if (!code) return '';
  const cleaned = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const genericPlaceholders = new Set([
    'PARTNUMBER', 'PN', 'MODELO', 'MODEL', 'GENERICO', 'GENERICA', 'GENERIC', 
    'NA', 'ND', 'SN', 'SEMNUMERO', 'SEMPARTNUMBER', 'SEMCODIGO', 'UNKNOWN', 
    'NONE', 'AUTO', 'DEFAULT', 'NENHUM', 'NULL', 'UNDEFINED', 'BRANCO', 'VAZIO'
  ]);
  if (genericPlaceholders.has(cleaned)) {
    return '';
  }
  return cleaned;
}

export function cleanNcmCode(ncm: string | undefined): string {
  if (!ncm) return '';
  const digits = ncm.replace(/\D/g, '');
  return digits.length > 0 ? digits.slice(0, 8) : '';
}

/**
 * Valida se o NCM retornado pela IA/busca tem 8 dígitos válidos e é coerente com o produto.
 * Se não conseguir confirmar ou houver conflito fiscal óbvio (ex: 8471 em utensílio de copa), retorna '' (em branco).
 */
export function validateAndSanitizeNcm(
  ncm: string | undefined,
  productName?: string,
  description?: string,
  category?: string
): string {
  const digits = cleanNcmCode(ncm);
  if (digits.length !== 8) return '';
  if (/^(\d)\1{7}$/.test(digits) || digits === '12345678' || digits === '87654321') return '';

  if (!productName && !category) return digits;

  const expectedCat = inferOfficialCategoryFromProduct(productName || '', description, undefined, category);
  const ncmCat = getCategoryFromNcm(digits);

  // Bloqueia NCM de Informática (8471*) em produtos que claramente NÃO são Informática/Redes/Impressão
  if (
    digits.startsWith('8471') &&
    expectedCat !== 'Informática, Hardware & Periféricos' &&
    expectedCat !== 'Redes, Conectividade & Telefonia' &&
    expectedCat !== 'Impressão & Automação Comercial' &&
    expectedCat !== 'Diversos & Sazonais'
  ) {
    return '';
  }

  // Bloqueia NCM de Ração Animal (2309*) em produtos que NÃO são Pet Shop
  if (digits.startsWith('2309') && expectedCat !== 'Pet Shop & Veterinária' && expectedCat !== 'Diversos & Sazonais') {
    return '';
  }

  // Bloqueia NCM de Alimentos/Bebidas (cap 09,17,18,19,21,22) em eletrônicos/ferramentas/TI/elétrica
  const cap = digits.slice(0, 2);
  if (['09', '17', '18', '19', '21', '22'].includes(cap) && expectedCat !== 'Eletrodomésticos, Refrigeração & Copa' && expectedCat !== 'Diversos & Sazonais') {
    return '';
  }

  // Se o produto é claramente Pet Shop, bloqueia NCM de eletrônicos (84/85)
  if (expectedCat === 'Pet Shop & Veterinária' && (cap === '84' || cap === '85') && ncmCat !== 'Pet Shop & Veterinária') {
    return '';
  }

  return digits;
}

export const OFFICIAL_CATEGORIES = [
  'Informática, Hardware & Periféricos',
  'Redes, Conectividade & Telefonia',
  'Áudio, Vídeo & Apresentação',
  'Monitores, Displays & TVs',
  'Energia, Nobreaks & Baterias',
  'Impressão & Automação Comercial',
  'Papelaria, Artes & Material de Escritório',
  'Elétrica & Iluminação Tática',
  'Construção, Acabamento & Marcenaria',
  'Ferramentas & Instrumentos de Medição',
  'Equipamentos & Insumos Industriais',
  'Eletrodomésticos, Refrigeração & Copa',
  'Limpeza, Higiene & Descartáveis',
  'Pet Shop & Veterinária',
  'Diversos & Sazonais'
] as const;

export type OfficialCategory = typeof OFFICIAL_CATEGORIES[number];

/**
 * Normaliza e enquadra rigorosamente qualquer categoria (legada, importada ou digitada)
 * em um dos 15 macro-departamentos oficiais do Infodesk SmartQuote (Regra Oficial do Lucas).
 */
export function normalizeToOfficialCategory(rawCategory?: string): string {
  if (!rawCategory || !rawCategory.trim()) return 'Diversos & Sazonais';
  const clean = rawCategory.trim();
  
  // 1. Se já for uma categoria oficial exata (ou com caixa diferente), retorna a oficial formatada
  const officialMatch = OFFICIAL_CATEGORIES.find(c => c.toLowerCase() === clean.toLowerCase());
  if (officialMatch) {
    return officialMatch;
  }

  // 2. Se for uma categoria cadastrada pelo usuário no sistema (localStorage), preserva fielmente
  if (typeof localStorage !== 'undefined') {
    try {
      const saved = localStorage.getItem('infodesk_registered_categories');
      if (saved) {
        const customCategories: string[] = JSON.parse(saved);
        if (Array.isArray(customCategories)) {
          const match = customCategories.find(c => c.toLowerCase() === clean.toLowerCase());
          if (match) return match;
        }
      }
    } catch { /* noop */ }
  }

  const norm = clean.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 1. Informática, Hardware & Periféricos
  if (
    norm.includes('informatica') || 
    norm.includes('hardware') || 
    norm.includes('periferico') || 
    norm.includes('armazenamento') || 
    norm.includes('ssd') || 
    norm.includes('memoria') || 
    norm.includes('teclado') || 
    norm.includes('mouse') ||
    norm.includes('computador') ||
    norm.includes('notebook') ||
    norm.includes('pelicula') ||
    norm.includes('capa') ||
    norm.includes('capinha') ||
    norm.includes('case') ||
    norm.includes('tablet')
  ) {
    return 'Informática, Hardware & Periféricos';
  }

  // 2. Redes, Conectividade & Telefonia
  if (
    norm.includes('rede') || 
    norm.includes('conectividade') || 
    norm.includes('telefonia') || 
    norm.includes('telefone') || 
    norm.includes('celular') ||
    norm.includes('smartphone') ||
    norm.includes('switch') || 
    norm.includes('roteador') || 
    norm.includes('furukawa') || 
    norm.includes('patch cord') || 
    norm.includes('keystone') ||
    norm.includes('cabo de rede')
  ) {
    return 'Redes, Conectividade & Telefonia';
  }

  // 3. Áudio, Vídeo & Apresentação
  if (
    norm.includes('audio') || 
    norm.includes('som') || 
    norm.includes('headset') || 
    norm.includes('microfone') || 
    norm.includes('webcam') || 
    norm.includes('projetor') || 
    norm.includes('apresentacao') ||
    norm.includes('video')
  ) {
    return 'Áudio, Vídeo & Apresentação';
  }

  // 4. Monitores, Displays & TVs
  if (
    norm.includes('monitor') || 
    norm.includes('display') || 
    norm.includes('tv') || 
    norm.includes('televis') || 
    norm.includes('tela')
  ) {
    return 'Monitores, Displays & TVs';
  }

  // 5. Energia, Nobreaks & Baterias
  if (
    norm.includes('energia') || 
    norm.includes('nobreak') || 
    norm.includes('estabilizador') || 
    norm.includes('bateria') || 
    norm.includes('pilha') || 
    norm.includes('carregador') ||
    norm.includes('fonte')
  ) {
    return 'Energia, Nobreaks & Baterias';
  }

  // 6. Impressão & Automação Comercial
  if (
    norm.includes('impress') || 
    norm.includes('toner') || 
    norm.includes('cartucho') || 
    norm.includes('rotulador') || 
    norm.includes('etiqueta') || 
    norm.includes('codigo de barra') || 
    norm.includes('automacao') ||
    norm.includes('leitor')
  ) {
    return 'Impressão & Automação Comercial';
  }

  // 7. Papelaria, Artes & Material de Escritório
  if (
    norm.includes('papelaria') || 
    norm.includes('escritorio') || 
    norm.includes('caneta') || 
    norm.includes('lapis') || 
    norm.includes('prancheta') || 
    norm.includes('pasta') || 
    norm.includes('arte')
  ) {
    return 'Papelaria, Artes & Material de Escritório';
  }

  // 8. Elétrica & Iluminação Tática
  if (
    norm.includes('eletrica') || 
    norm.includes('iluminacao') || 
    norm.includes('cabo flexivel') || 
    norm.includes('eletroduto') || 
    norm.includes('disjuntor') || 
    norm.includes('lanterna') || 
    norm.includes('lampada')
  ) {
    return 'Elétrica & Iluminação Tática';
  }

  // 9. Construção, Acabamento & Marcenaria
  if (
    norm.includes('construcao') || 
    norm.includes('acabamento') || 
    norm.includes('marcenaria') || 
    norm.includes('cimento') || 
    norm.includes('tinta') || 
    norm.includes('piso') || 
    norm.includes('parafuso') || 
    norm.includes('bucha') || 
    norm.includes('mdf') ||
    norm.includes('vidro') ||
    norm.includes('porta') ||
    norm.includes('fechadura')
  ) {
    return 'Construção, Acabamento & Marcenaria';
  }

  // 10. Ferramentas & Instrumentos de Medição
  if (
    norm.includes('ferramenta') || 
    norm.includes('medicao') || 
    norm.includes('alicate') || 
    norm.includes('chave') || 
    norm.includes('parafusadeira') || 
    norm.includes('trena') || 
    norm.includes('termometro')
  ) {
    return 'Ferramentas & Instrumentos de Medição';
  }

  // 11. Equipamentos & Insumos Industriais
  if (
    norm.includes('industrial') || 
    norm.includes('insumo') || 
    norm.includes('valvula') || 
    norm.includes('hidraulica') || 
    norm.includes('conexao') || 
    norm.includes('vedacao') || 
    norm.includes('seringa') || 
    norm.includes('laser')
  ) {
    return 'Equipamentos & Insumos Industriais';
  }

  // 12. Eletrodomésticos, Refrigeração & Copa
  if (
    norm.includes('eletrodomestico') || 
    norm.includes('refrigeracao') || 
    norm.includes('copa') || 
    norm.includes('cozinha') || 
    norm.includes('geladeira') || 
    norm.includes('frigobar') || 
    norm.includes('adega') || 
    norm.includes('cervejeira') || 
    norm.includes('microondas') || 
    norm.includes('cooktop') || 
    norm.includes('fogao') || 
    norm.includes('purificador') || 
    norm.includes('bebedouro') || 
    norm.includes('cafeteira') || 
    norm.includes('organizador de pia') ||
    norm.includes('cumbuca') ||
    norm.includes('utensilio')
  ) {
    return 'Eletrodomésticos, Refrigeração & Copa';
  }

  // 13. Limpeza, Higiene & Descartáveis
  if (
    norm.includes('limpeza') || 
    norm.includes('higiene') || 
    norm.includes('descartavel') || 
    norm.includes('alcool') || 
    norm.includes('dispenser') || 
    norm.includes('papel toalha') || 
    norm.includes('sabonete') || 
    norm.includes('estopa')
  ) {
    return 'Limpeza, Higiene & Descartáveis';
  }

  // 14. Pet Shop & Veterinária
  if (
    norm.includes('pet') || 
    norm.includes('veterinaria') || 
    norm.includes('racao') || 
    norm.includes('animal') || 
    norm.includes('cachorro') || 
    norm.includes('gato')
  ) {
    return 'Pet Shop & Veterinária';
  }

  // 15. Diversos & Sazonais (Fallback padrão seguro)
  return 'Diversos & Sazonais';
}

/**
 * Classificação inteligente e criteriosa de produtos baseada em nome, descrição e NCM.
 * Evita falsos positivos (ex: açucareiro/abridor/acendedor caindo em Informática, ou HDMI/DisplayPort em Elétrica).
 */
export function inferOfficialCategoryFromProduct(
  name: string,
  description?: string,
  ncm?: string,
  currentCategory?: string
): OfficialCategory {
  const combined = normalizeSearchText(`${name || ''} ${description || ''}`);
  const titleOnly = normalizeSearchText(name || '');

  // Match por palavra/expressão inteira (evita falsos positivos como 'racao' em 'configuracao'/'geracao' ou 'gato' em 'obrigatorio')
  const hasWordIn = (text: string, keywords: string[]): boolean => {
    if (!text) return false;
    return keywords.some(kw => {
      const escaped = kw.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
      return re.test(text);
    });
  };
  const hasAny = (keywords: string[]) => hasWordIn(titleOnly, keywords) || hasWordIn(combined, keywords);

  // 1. Redes, Conectividade & Telefonia
  if (hasAny([
    'access point', 'roteador', 'router', 'unifi', 'ubiquiti', 'deco x50', 'tp-link', 'mikrotik',
    'starlink', 'furukawa', 'patch cord', 'patch panel', 'keystone', 'rj45', 'rj-45', 'bluetooth',
    'wi-fi', 'wifi', 'ethernet', 'fibra optica', 'telefone ip', 'lantronix', 'servidor de dispositivo',
    'switch', 'cabo de rede', 'cat5e', 'cat6', 'cat6a', 'repetidor wi-fi', 'smartphone', 'celular',
    'iphone', 'moto g06', 'moto g17', 'galaxy a07', 'galaxy a17', 'galaxy a57', 'galaxy s25', 'redmi'
  ])) {
    return 'Redes, Conectividade & Telefonia';
  }

  // 2. Energia, Nobreaks & Baterias (antes de Informática para capturar Baterias e Carregadores de Notebook/USB-C)
  if (hasAny([
    'nobreak', 'no-break', 'estabilizador', 'bateria', 'baterias', 'pilha', 'pilhas',
    'carregador de pilha', 'testador de pilha', 'carregador de parede', 'carregador para notebook',
    'carregador rapido', 'carregador turbo', 'inversor', 'filtro de linha'
  ])) {
    return 'Energia, Nobreaks & Baterias';
  }

  // 3. Monitores, Displays & TVs (antes de Informática para capturar Monitores USB-C e Suportes de Monitor)
  if (hasAny([
    'monitor', 'monitores', 'smart tv', 'televisor', 'tela de projecao',
    'antena hdtv', 'antena digital', 'suporte de tv', 'painel led', 'moldura touchscreen'
  ])) {
    return 'Monitores, Displays & TVs';
  }

  // 4. Áudio, Vídeo & Apresentação (antes de Informática para capturar Headsets/Microfones USB-C)
  if (hasAny([
    'hdmi', 'displayport', 'vga', 'dvi', 'webcam', 'microfone', 'headset', 'caixa de som',
    'projetor', 'gimbal', 'softbox', 'ring light', 'mesa de som', 'amplificador', 'hollyland', 'roland',
    'camera', 'mirrorless', 'sony zv-e10'
  ])) {
    return 'Áudio, Vídeo & Apresentação';
  }

  // 5. Impressão & Automação Comercial (antes de Informática para capturar Scanners e Impressoras)
  if (hasAny([
    'impressora', 'impressora 3d', 'bambu lab', 'creality', 'scanner portatil', 'toner', 'cartucho',
    'rotulador', 'etiqueta termica', 'leitor de codigo', 'codigo de barras', 'laminadora',
    'plastificadora', 'pager', 'zebra', 'elgin', 'bematech'
  ])) {
    return 'Impressão & Automação Comercial';
  }

  // 6. Eletrodomésticos, Refrigeração & Copa (antes de Informática/NCM 8471 para capturar utensílios e eletros)
  if (hasAny([
    'lavadora', 'tanquinho', 'maquina de lavar', 'secadora', 'centrifuga', 'depurador', 'suggar',
    'mini processador', 'kitchenaid', 'liquidificador', 'batedeira', 'air fryer', 'fritadeira',
    'aspirador de po', 'ventilador', 'ar condicionado', 'acucareiro', 'abridor de lata', 'abridor',
    'acendedor', 'travessa', 'boleira', 'suqueira', 'cumbuca', 'taca', 'tacas', 'xicara', 'xicaras',
    'talher', 'talheres', 'garrafa termica', 'chaleira', 'cafeteira', 'geladeira', 'frigobar',
    'adega', 'cervejeira', 'cooktop', 'microondas', 'micro-ondas', 'purificador', 'bebedouro',
    'organizador de pia', 'porta guardanapo', 'porta guardanapos', 'jarra', 'copo', 'copos',
    'prato', 'pratos', 'tigela', 'bowl', 'balde de gelo', 'cesto de paes', 'colher', 'conchas',
    'espatula', 'faca', 'garfo', 'pegador', 'pote', 'suporte para saches', 'bomboniere', 'cafe',
    'frigideira', 'panela', 'cacarola', 'wolff', 'nadir', 'germer', 'chuveiro'
  ])) {
    return 'Eletrodomésticos, Refrigeração & Copa';
  }

  // 7. Informática, Hardware & Periféricos
  if (hasAny([
    'notebook', 'laptop', 'macbook', 'ultrabook', 'chromebook', 'computador', 'desktop',
    'mini pc', 'workstation', 'servidor rack', 'tablet', 'galaxy tab', 'ipad', 'apple pencil', 'kindle',
    'ssd', 'nvme', 'hd', 'pendrive', 'pen drive', 'teclado', 'mouse', 'mousepad',
    'processador', 'memoria ram', 'ddr4', 'ddr5', 'placa mae', 'placa de video',
    'pelicula de vidro', 'pelicula para tablet', 'capa para tablet', 'capa protetora samsung para galaxy tab',
    'capa protetora seymac', 'capa com teclado', 'suporte para notebook', 'suporte notebook',
    'hub usb', 'dock station', 'docking', 'gabinete', 'cooler', 'water cooler', 'fonte atx',
    'cabo usb', 'cabo apple usb-c', 'adaptador usb', 'usb-c', 'type-c', 'leitor de cartao',
    'leitor biometrico', 'suporte articulado mesa', 'suporte de parede articulado para tablet'
  ])) {
    return 'Informática, Hardware & Periféricos';
  }

  // 8. Pet Shop & Veterinária (apenas palavras inteiras reais de pet/veterinária)
  if (hasAny(['racao', 'racoes', 'royal canin', 'veterinario', 'veterinaria', 'caminha pet', 'cama pet', 'coleira', 'petisco', 'cachorro', 'gato', 'gatos', 'caes'])) {
    return 'Pet Shop & Veterinária';
  }

  // 9. Limpeza, Higiene & Descartáveis
  if (hasAny([
    'alcool 70', 'alcool em gel', 'desinfetante', 'detergente', 'papel toalha', 'papel higienico',
    'sabonete', 'dispenser', 'borrifador', 'estopa', 'assento sanitario', 'odorizador',
    'vassoura', 'rodo', 'esponja', 'saco de lixo', 'luva descartavel', 'descartavel', 'descartaveis'
  ])) {
    return 'Limpeza, Higiene & Descartáveis';
  }

  // 10. Elétrica & Iluminação Tática
  if (hasAny([
    'abracadeira', 'hellerman', 'hellermanntyton', 'acionador de emergencia', 'alarme de incendio',
    'eletroduto', 'disjuntor', 'cabo flexivel', 'cabo de cobre', 'corfio', 'caixa de luz', 'tomada', 'interruptor',
    'lanterna tatica', 'lampada', 'haste de aterramento', 'conector cabo-haste', 'refletor', 'reator', 'capacitor'
  ])) {
    return 'Elétrica & Iluminação Tática';
  }

  // 11. Construção, Acabamento & Marcenaria
  if (hasAny([
    'cimento', 'areia', 'massa pva', 'massa acrilica', 'tinta parede', 'gesso', 'piso vinilico',
    'rodape', 'mdf', 'parafuso', 'parafusos', 'bucha', 'buchas', 'fechadura', 'dobradica', 'rejunte',
    'cadeado', 'cantoneira', 'adesivo instantaneo', 'tek bond', 'caixa organizadora'
  ])) {
    return 'Construção, Acabamento & Marcenaria';
  }

  // 12. Ferramentas & Instrumentos de Medição
  if (hasAny([
    'alicate', 'chave combinada', 'chave de fenda', 'serra', 'parafusadeira', 'furadeira',
    'trena', 'termometro', 'paquimetro', 'multimetro', 'carrinho de transporte', 'calibracao rbc', 'escada',
    'bolsa ferramentas', 'vonder', 'lupa'
  ])) {
    return 'Ferramentas & Instrumentos de Medição';
  }

  // 13. Equipamentos & Insumos Industriais
  if (hasAny([
    'nordson', 'seringa industrial', 'agulha dosadora', 'ponta dosadora', 'lente de laser',
    'laser co2', 'filamento 3d', 'valvula', 'manometro', 'compressor', 'alcool isopropilico',
    'alca de drigalski', 'limpa contato', 'oleo lubrificante', 'wd 40'
  ])) {
    return 'Equipamentos & Insumos Industriais';
  }

  // 14. Papelaria, Artes & Material de Escritório
  if (hasAny([
    'caneta', 'lapis', 'caderno', 'giz', 'tinta artistica', 'tela de pintura', 'pincel',
    'prancheta', 'binder', 'clipe', 'clipes', 'grampeador', 'pasta catalogo', 'livro',
    'ima fixador', 'cadeira', 'escrivaninha', 'bandeja para pintura', 'quadro branco'
  ])) {
    return 'Papelaria, Artes & Material de Escritório';
  }

  // 15. NCM como apoio caso nenhum termo específico tenha casado
  if (ncm && ncm.replace(/\D/g, '').length >= 4) {
    const byNcm = getCategoryFromNcm(ncm);
    if (byNcm && byNcm !== 'Diversos & Sazonais') {
      return byNcm as OfficialCategory;
    }
  }

  // Preserva categoria oficial apenas quando não for fallback genérico antigo (Diversos, Pet Shop ou Informática sem evidência)
  if (currentCategory) {
    const normCurrent = normalizeToOfficialCategory(currentCategory);
    if (
      normCurrent &&
      normCurrent !== 'Diversos & Sazonais' &&
      normCurrent !== 'Pet Shop & Veterinária' &&
      normCurrent !== 'Informática, Hardware & Periféricos'
    ) {
      return normCurrent as OfficialCategory;
    }
  }

  return 'Diversos & Sazonais';
}

/**
 * Identifica e padroniza a Categoria Comercial do produto com base no código NCM Fiscal oficial (8 dígitos).
 * O NCM é a Nomenclatura Comum do Mercosul, dividida em Capítulos (2 dígitos), Posições (4 dígitos) e Subposições.
 */
export function getCategoryFromNcm(ncmCode: string | undefined, fallbackCategory?: string): string {
  if (!ncmCode) return fallbackCategory ? normalizeToOfficialCategory(fallbackCategory) : 'Diversos & Sazonais';
  const clean = ncmCode.replace(/\D/g, '').padEnd(8, '0');
  const cap = clean.slice(0, 2);
  const pos = clean.slice(0, 4);

  // 1. Alimentos, Bebidas, Café e Copa
  if (cap === '09' || cap === '17' || cap === '18' || cap === '19' || cap === '21' || cap === '22') {
    return 'Eletrodomésticos, Refrigeração & Copa';
  }

  // 2. Pet Shop & Veterinária (Alimentos para animais NCM 2309)
  if (pos === '2309') return 'Pet Shop & Veterinária';

  // 3. Limpeza, Higiene & Descartáveis
  if (pos === '3401' || pos === '3402' || cap === '33' || cap === '34' || pos === '4818' || pos === '3923') {
    return 'Limpeza, Higiene & Descartáveis';
  }

  // 4. Papelaria, Artes & Material de Escritório
  if (pos === '4820' || cap === '48' || cap === '49' || pos === '9608' || pos === '9609' || cap === '96' || pos === '9401' || pos === '9403') {
    return 'Papelaria, Artes & Material de Escritório';
  }

  // 5. Impressão & Automação Comercial
  if (pos === '8443' || pos === '8470') {
    return 'Impressão & Automação Comercial';
  }

  // 6. Monitores, Displays & TVs
  if (pos === '8528' || pos === '8529') {
    return 'Monitores, Displays & TVs';
  }

  // 7. Áudio, Vídeo & Apresentação
  if (pos === '8518' || pos === '8519' || pos === '8521' || pos === '8522' || pos === '8525' || pos === '9006') {
    return 'Áudio, Vídeo & Apresentação';
  }

  // 8. Redes, Conectividade & Telefonia
  if (pos === '8517') {
    return 'Redes, Conectividade & Telefonia';
  }

  // 9. Informática, Hardware & Periféricos
  if (pos === '8471' || pos === '8473') {
    return 'Informática, Hardware & Periféricos';
  }

  // 10. Energia, Nobreaks & Baterias
  if (pos === '8504' || pos === '8506' || pos === '8507') {
    return 'Energia, Nobreaks & Baterias';
  }

  // 11. Elétrica & Iluminação Tática
  if (pos === '8535' || pos === '8536' || pos === '8537' || pos === '8544' || pos === '8513' || pos === '9405' || pos === '7408' || pos === '8532') {
    return 'Elétrica & Iluminação Tática';
  }

  // 12. Eletrodomésticos, Refrigeração & Copa
  if (pos === '8418' || pos === '8415' || pos === '8414' || pos === '8421' || pos === '8422' || pos === '8450' || pos === '8516' || pos === '3924' || pos === '7013') {
    return 'Eletrodomésticos, Refrigeração & Copa';
  }

  // 13. Construção, Acabamento & Marcenaria
  if (cap === '25' || cap === '68' || cap === '69' || cap === '32' || cap === '44' || pos === '3506' || pos === '8301' || pos === '7318' || cap === '73' || cap === '76') {
    return 'Construção, Acabamento & Marcenaria';
  }

  // 14. Ferramentas & Instrumentos de Medição
  if (cap === '82' || pos === '8467' || cap === '90' || pos === '8716') {
    return 'Ferramentas & Instrumentos de Medição';
  }

  // 15. Equipamentos & Insumos Industriais
  if (pos === '8481' || pos === '8413' || pos === '7017' || cap === '29' || cap === '84' || cap === '39' || cap === '40') {
    return 'Equipamentos & Insumos Industriais';
  }

  return fallbackCategory ? normalizeToOfficialCategory(fallbackCategory) : 'Diversos & Sazonais';
}

// Re-exporta as funções matemáticas oficiais de precificação como Single Source of Truth
export { applyCommercialPriceRounding, calculateCommercialUnitPrice } from '../services/pricingEngine';

export interface ProductCandidateListing {
  id: string;
  name: string;
  partNumber: string;
  ncm: string;
  imageUrl: string;
  cost: number;
  supplier: string;
  directUrl: string;
}

export interface StandardizedProductData {
  standardizedName: string;
  partNumber: string;
  ncm: string;
  imageUrl: string;
  category: string;
  estimatedCost: number;
  supplier: string;
  sourceUrl: string;
  candidateListings?: ProductCandidateListing[];
}

const knownProductKnowledgeBase: {
  keywords: string[];
  name: string;
  partNumber: string;
  ncm: string;
  imageUrl: string;
  category: string;
  cost: number;
  supplier: string;
  directUrl: string;
  candidates?: ProductCandidateListing[];
}[] = [
  {
    keywords: ['sacola', 'plastica', 'plástica', '25x35', '1000'],
    name: 'Sacola Plástica Alça Camiseta 25x35cm Branca (Pacote com 1000 Unidades)',
    partNumber: 'SAC-2535-1000',
    ncm: '39232190',
    imageUrl: 'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?w=500&auto=format&fit=crop&q=80',
    category: 'Embalagens & Descartáveis',
    cost: 48.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['carbon block', 'frisbel', '4.1/2', 'filtro', '127815'],
    name: 'Refil Elemento Filtrante Carbon Block 4.1/2" Compatível Frisbel',
    partNumber: '127815',
    ncm: '84212100',
    imageUrl: '/carbon-block-frisbel.jpg',
    category: 'Filtros & Purificadores',
    cost: 32.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['torneira boia', '1.1/2', 'caixa de água', 'caixa de agua', '127936'],
    name: 'Torneira Boia 1.1/2 Polegada para Caixa de Água Alta Vazão',
    partNumber: '127936',
    ncm: '84818099',
    imageUrl: 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?w=500&auto=format&fit=crop&q=80',
    category: 'Hidráulica',
    cost: 65.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['base de corte', 'brw', 'dupla face a3', '127956'],
    name: 'Base de Corte Dupla Face A3 45x30cm BRW',
    partNumber: '127956',
    ncm: '39269090',
    imageUrl: 'https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?w=500&auto=format&fit=crop&q=80',
    category: 'Papelaria & Escritório',
    cost: 42.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['antena', 'panorama', 'ebf-s4-5bl', 'd026319', 'rádio', 'radio', 'antenas'],
    name: 'Antena Móvel Panorama Antennas EBF-S4-5BL 450-470 MHz BNC Macho',
    partNumber: 'EBF-S4-5BL',
    ncm: '85177110',
    imageUrl: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500&auto=format&fit=crop&q=80',
    category: 'Radiocomunicação & Antenas',
    cost: 280.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['sepura', '300-01384', '30001384', 'sc2020', 'sc2021', 'cabo usb'],
    name: 'Cabo de Programação USB Sepura para Rádio SC2020 / SC2021 (300-01384)',
    partNumber: '30001384',
    ncm: '85444200',
    imageUrl: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=500&auto=format&fit=crop&q=80',
    category: 'Cabos & Conectores',
    cost: 350.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['motorola', 'moto g35', 'g35', 'smartphone'],
    name: 'Smartphone Motorola Moto G35 5G 128GB 4GB RAM',
    partNumber: 'MOTOG35',
    ncm: '85171300',
    imageUrl: 'https://images.unsplash.com/photo-1598327105666-5b89351aff97?w=500&auto=format&fit=crop&q=80',
    category: 'Smartphones & Celulares',
    cost: 890.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['samsung', 'galaxy tab', 'tab a11', 'tab a9', 'tablet', 'sansung'],
    name: 'Tablet Samsung Galaxy Tab A9/A11 64GB 4GB RAM Wi-Fi 8.7"',
    partNumber: 'SMX110',
    ncm: '84713012',
    imageUrl: 'https://images.unsplash.com/photo-1561154464-82e9adf32764?w=500&auto=format&fit=crop&q=80',
    category: 'Tablets',
    cost: 780.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['rotulador', 'pt80', 'brother', 'eletrônico', 'pt-80'],
    name: 'Rotulador Eletrônico Portátil Brother PT80 Azul',
    partNumber: 'PT80',
    ncm: '84433299',
    imageUrl: 'https://m.media-amazon.com/images/I/71YyM5nZ0NL._AC_SL1500_.jpg',
    category: 'Identificação & Rotuladores',
    cost: 180.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['refil', 'filtro', 'cix08ax', 'consul', 'purificador'],
    name: 'Refil Filtro Purificador de Água Consul CIX08AX',
    partNumber: 'CIX08AX',
    ncm: '84212100',
    imageUrl: 'https://images.unsplash.com/photo-1585837575652-267c041d77d4?w=500&auto=format&fit=crop&q=80',
    category: 'Filtros & Purificadores',
    cost: 89.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['escada', 'aluminio', 'alumínio', 'degraus', '120kg'],
    name: 'Escada de Alumínio Doméstica Reforçada 120kg',
    partNumber: 'ESC-ALUM',
    ncm: '76169900',
    imageUrl: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?w=500&auto=format&fit=crop&q=80',
    category: 'Ferramentas & Acesso',
    cost: 140.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['relogio', 'relógio', 'parede', 'redondo'],
    name: 'Relógio de Parede Redondo Silencioso Fundo Branco 30cm',
    partNumber: 'REL-PAR',
    ncm: '91052100',
    imageUrl: 'https://images.unsplash.com/photo-1563861826100-9cb868fdbe1c?w=500&auto=format&fit=crop&q=80',
    category: 'Utilidades & Escritório',
    cost: 45.00,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['post-it', 'post it', '3m', 'hb004657233', 'bloco de notas'],
    name: 'Bloco de Notas Adesivas Post-it 3M 76x76mm 540 folhas Multicor (HB004657233)',
    partNumber: 'HB004657233',
    ncm: '48201000',
    imageUrl: 'https://m.media-amazon.com/images/I/71wLp8n-2lL._AC_SL1500_.jpg',
    category: 'Papelaria & Escritório',
    cost: 28.50,
    supplier: '',
    directUrl: ''
  },
  {
    keywords: ['kombi', '10320041s', 'nakata', 'setor', 'direcao', 'direção'],
    name: 'Caixa de Setor de Direção Mecânica Nakata 10320041S Kombi 1.4 Flex (2006 a 2014) Peça Completa',
    partNumber: '10320041S',
    ncm: '87089481',
    imageUrl: 'https://http2.mlstatic.com/D_NQ_NP_2X_784534-MLB54942918848_042023-F.webp',
    category: 'Autopeças & Direção',
    cost: 489.00,
    supplier: 'Mercado Livre / Nakata Autopeças Oficial',
    directUrl: 'https://produto.mercadolivre.com.br/MLB-3381987521-caixa-setor-de-direcao-kombi-14-flex-2006-a-2014-nakata-10320041s-_JM',
    candidates: [
      {
        id: 'kombi-nakata-10320041s',
        name: 'Caixa Setor de Direção Mecânica Nakata 10320041S Kombi 1.4 Flex Completa',
        partNumber: '10320041S',
        ncm: '87089481',
        imageUrl: 'https://http2.mlstatic.com/D_NQ_NP_2X_784534-MLB54942918848_042023-F.webp',
        cost: 489.00,
        supplier: 'Mercado Livre / Nakata Oficial',
        directUrl: 'https://produto.mercadolivre.com.br/MLB-3381987521-caixa-setor-de-direcao-kombi-14-flex-2006-a-2014-nakata-10320041s-_JM'
      },
      {
        id: 'kombi-trw',
        name: 'Caixa Setor de Direção Mecânica Kombi 1.4 Flex 2006 a 2014 Completa Original TRW',
        partNumber: '2374150531',
        ncm: '87089481',
        imageUrl: 'https://http2.mlstatic.com/D_NQ_NP_2X_784534-MLB54942918848_042023-F.webp',
        cost: 549.00,
        supplier: 'Mercado Livre / TRW Autopeças',
        directUrl: 'https://produto.mercadolivre.com.br/MLB-4059310888-caixa-setor-de-direco-kombi-14-flex-2012-2013-original-trw-_JM'
      }
    ]
  },
  {
    keywords: ['kombi', 'direcao', 'direção', 'setor', 'caixa'],
    name: 'Caixa Setor de Direção Mecânica Kombi 1.4 Flex 2006 a 2014 Completa Original TRW',
    partNumber: '2374150531',
    ncm: '87089481',
    imageUrl: 'https://http2.mlstatic.com/D_NQ_NP_2X_784534-MLB54942918848_042023-F.webp',
    category: 'Autopeças & Direção',
    cost: 549.00,
    supplier: 'Mercado Livre / Vendedor Oficial TRW Autopeças',
    directUrl: 'https://produto.mercadolivre.com.br/MLB-4059310888-caixa-setor-de-direco-kombi-14-flex-2012-2013-original-trw-_JM',
    candidates: [
      {
        id: 'kombi-nakata-cand',
        name: 'Caixa Setor de Direção Mecânica Nakata 10320041S Kombi 1.4 Flex Completa',
        partNumber: '10320041S',
        ncm: '87089481',
        imageUrl: 'https://http2.mlstatic.com/D_NQ_NP_2X_784534-MLB54942918848_042023-F.webp',
        cost: 489.00,
        supplier: 'Mercado Livre / Nakata Oficial',
        directUrl: 'https://produto.mercadolivre.com.br/MLB-3381987521-caixa-setor-de-direcao-kombi-14-flex-2006-a-2014-nakata-10320041s-_JM'
      },
      {
        id: 'kombi-trw',
        name: 'Caixa Setor de Direção Mecânica Kombi 1.4 Flex 2006 a 2014 Completa Original TRW',
        partNumber: '2374150531',
        ncm: '87089481',
        imageUrl: 'https://http2.mlstatic.com/D_NQ_NP_2X_784534-MLB54942918848_042023-F.webp',
        cost: 549.00,
        supplier: 'Mercado Livre / TRW Autopeças',
        directUrl: 'https://produto.mercadolivre.com.br/MLB-4059310888-caixa-setor-de-direco-kombi-14-flex-2012-2013-original-trw-_JM'
      }
    ]
  },
  {
    keywords: ['organizador', 'pia', 'tramontina', 'plurale'],
    name: 'Organizador de pia Tramontina Plurale em plástico e aço inox',
    partNumber: '94534000',
    ncm: '39249000',
    imageUrl: 'https://tramontina.vtexassets.com/arquivos/ids/236166/94534000PDM001G.jpg',
    category: 'Acessórios & Utensílios',
    cost: 78.50,
    supplier: 'Mercado Livre / Tramontina Oficial',
    directUrl: 'https://produto.mercadolivre.com.br/MLB-2089417845-organizador-de-pia-tramontina-plurale-em-inox-e-plastico-_JM',
    candidates: [
      {
        id: 'tram-plurale-inox',
        name: 'Organizador de pia Tramontina Plurale em plástico e aço inox',
        partNumber: '94534000',
        ncm: '39249000',
        imageUrl: 'https://tramontina.vtexassets.com/arquivos/ids/236166/94534000PDM001G.jpg',
        cost: 78.50,
        supplier: 'Mercado Livre / Loja Oficial Tramontina',
        directUrl: 'https://produto.mercadolivre.com.br/MLB-2089417845-organizador-de-pia-tramontina-plurale-em-inox-e-plastico-_JM'
      },
      {
        id: 'tram-plurale-preto',
        name: 'Organizador de Pia Plurale Preto e Inox Tramontina',
        partNumber: '94534001',
        ncm: '39249000',
        imageUrl: 'https://tramontina.vtexassets.com/arquivos/ids/236166/94534000PDM001G.jpg',
        cost: 74.90,
        supplier: 'Amazon Brasil / Tramontina Store',
        directUrl: 'https://www.amazon.com.br/dp/B07QNZS4LW'
      }
    ]
  },
  {
    keywords: ['dell', '27', 's2722qc', '4k', 'monitor'],
    name: 'Monitor Dell 27 4K UHD S2722QC IPS USB-C',
    partNumber: '210BBYQ',
    ncm: '85285200',
    imageUrl: 'https://i.dell.com/is/image/DellContent/content/dam/ss2/product-images/dell-client-products/peripherals/monitors/s-series/s2722qc/media-gallery/monitor-s2722qc-gallery-1.psd?fmt=png-alpha&wid=500',
    category: 'Monitores',
    cost: 1850.00,
    supplier: 'Mercado Livre / Dell Oficial',
    directUrl: 'https://produto.mercadolivre.com.br/MLB-2849182394-monitor-dell-27-4k-uhd-s2722qc-ips-usb-c-pivot-alto-falantes-_JM',
    candidates: [
      {
        id: 'dell-s2722qc-ml',
        name: 'Monitor Dell 27 4K UHD S2722QC IPS USB-C Pivot',
        partNumber: '210BBYQ',
        ncm: '85285200',
        imageUrl: 'https://i.dell.com/is/image/DellContent/content/dam/ss2/product-images/dell-client-products/peripherals/monitors/s-series/s2722qc/media-gallery/monitor-s2722qc-gallery-1.psd?fmt=png-alpha&wid=500',
        cost: 1850.00,
        supplier: 'Mercado Livre / Loja Oficial Dell',
        directUrl: 'https://produto.mercadolivre.com.br/MLB-2849182394-monitor-dell-27-4k-uhd-s2722qc-ips-usb-c-pivot-alto-falantes-_JM'
      }
    ]
  },
  {
    keywords: ['brother', 'dcp', 't720dw', 't720', 'impressora', 'multifuncional'],
    name: 'Multifuncional Brother DCP-T720DW Tanque de Tinta Wi-Fi Duplex',
    partNumber: 'DCPT720DW',
    ncm: '84433111',
    imageUrl: 'https://www.brother.com.br/-/media/brother/product-catalog-media/images/2021/04/14/19/27/dcpt720dw_front.png',
    category: 'Impressão',
    cost: 1450.00,
    supplier: 'Mercado Livre / Brother Distribuição',
    directUrl: 'https://produto.mercadolivre.com.br/MLB-2149581923-impressora-multifuncional-brother-dcp-t720dw-tanque-wifi-duplex-_JM'
  },
  {
    keywords: ['apc', 'back-ups', 'nobreak', '1500', '1500va'],
    name: 'Nobreak APC Back-UPS Pro 1500VA Bivolt Senoidal',
    partNumber: 'BR1500MS2',
    ncm: '85044040',
    imageUrl: 'https://www.se.com/br/pt/assets/pim/141088/BR1500MS2-PNG.png',
    category: 'Energia',
    cost: 920.00,
    supplier: 'Mercado Livre / Schneider Electric',
    directUrl: 'https://produto.mercadolivre.com.br/MLB-1948192840-nobreak-apc-back-ups-pro-1500va-bivolt-br1500ms2-_JM'
  },
  {
    keywords: ['logitech', 'mx keys', 'teclado'],
    name: 'Teclado Sem Fio Logitech MX Keys S Bluetooth USB-C',
    partNumber: '920011558',
    ncm: '84716052',
    imageUrl: 'https://resource.logitech.com/w_692,c_lpad,ar_4:3,q_auto,f_auto,dpr_1.0/d_transparent.gif/content/dam/logitech/en/products/keyboards/mx-keys-s/gallery/mx-keys-s-top-graphite-us.png',
    category: 'Periféricos',
    cost: 480.00,
    supplier: 'Mercado Livre / Logitech Store',
    directUrl: 'https://produto.mercadolivre.com.br/MLB-3419847192-teclado-sem-fio-logitech-mx-keys-s-bluetooth-usb-c-grafite-_JM'
  },
  {
    keywords: ['kingston', 'ssd', 'kc3000', 'nv2', '1tb'],
    name: 'SSD Kingston KC3000 1TB M.2 2280 NVMe PCIe 4.0',
    partNumber: 'SKC3000S1024G',
    ncm: '84717010',
    imageUrl: 'https://media.kingston.com/kingston/product/ktc-product-ssd-kc3000-1-zm-lg.jpg',
    category: 'Armazenamento',
    cost: 410.00,
    supplier: 'Mercado Livre / Kingston Brasil',
    directUrl: 'https://produto.mercadolivre.com.br/MLB-2649182341-ssd-kingston-kc3000-1tb-m2-nvme-pcie-40-7000mbs-_JM'
  },
  {
    keywords: ['cisco', 'switch', 'cbs250', '24'],
    name: 'Switch Cisco CBS250-24T-4G 24 Portas Gigabit Managed',
    partNumber: 'CBS25024T4G',
    ncm: '85176239',
    imageUrl: 'https://www.cisco.com/c/dam/en/us/products/switches/business-250-series-smart-switches/cbs250-24t-4g-front.png',
    category: 'Redes',
    cost: 2150.00,
    supplier: 'Mercado Livre / Distribuição Cisco',
    directUrl: 'https://produto.mercadolivre.com.br/MLB-2948192841-switch-cisco-business-cbs250-24t-4g-24-portas-gigabit-_JM'
  },
  {
    keywords: ['notebook', 'dell', 'inspiron', 'i5'],
    name: 'Notebook Dell Inspiron 15 15.6 FHD Core i5 16GB 512GB SSD',
    partNumber: 'I15I1200M40P',
    ncm: '84713019',
    imageUrl: 'https://i.dell.com/is/image/DellContent/content/dam/ss2/product-images/dell-client-products/notebooks/inspiron-notebooks/15-3520/media-gallery/black/notebook-inspiron-15-3520-black-gallery-1.psd?fmt=png-alpha&wid=500',
    category: 'Computadores',
    cost: 2890.00,
    supplier: 'Mercado Livre / Dell Brasil',
    directUrl: 'https://produto.mercadolivre.com.br/MLB-3589445123-notebook-dell-inspiron-15-intel-core-i5-16gb-512gb-ssd-fhd-_JM'
  }
];

export type WordCaseStyle = 'uppercase' | 'lowercase' | 'sentence' | 'title';

/**
 * Aplica estilos de capitalização estilo Microsoft Word:
 * - 'uppercase': TODAS EM MAIÚSCULAS
 * - 'lowercase': todas em minúsculas
 * - 'sentence': Primeira da frase maiúscula
 * - 'title': Primeira De Cada Palavra Maiúscula (mantendo conectivos menores em minúsculo se aplicável)
 */
export function applyTextCase(text: string, style: WordCaseStyle): string {
  if (!text) return '';

  // Extrai e preserva espaços ou pontuações ao redor da palavra/seleção
  const match = text.match(/^(\s*)(.*?)(\s*)$/s);
  if (!match) return text;
  const [, leadingSpace, core, trailingSpace] = match;
  if (!core) return text;

  let transformed = core;

  switch (style) {
    case 'uppercase':
      transformed = core.toUpperCase();
      break;

    case 'lowercase':
      transformed = core.toLowerCase();
      break;

    case 'sentence': {
      // Primeira letra em maiúscula, restante em minúsculo
      transformed = core.charAt(0).toUpperCase() + core.slice(1).toLowerCase();
      break;
    }

    case 'title': {
      // Primeira de cada palavra em maiúscula
      const lowerConnectors = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'com', 'para', 'por', 'a', 'o', 'as', 'os', 'um', 'uma', 'no', 'na', 'nos', 'nas']);
      const words = core.split(/(\s+|[-/])/);
      transformed = words.map((w, idx) => {
        if (!w || /^\s+$/.test(w) || /^[-/]$/.test(w)) return w;
        const lower = w.toLowerCase();
        // Preservar minúsculo para conectivos no meio da frase
        if (idx > 0 && lowerConnectors.has(lower)) {
          return lower;
        }
        return lower.charAt(0).toUpperCase() + lower.slice(1);
      }).join('');
      break;
    }

    default:
      transformed = core;
  }

  return leadingSpace + transformed + trailingSpace;
}

/**
 * Formata a descrição do produto com apenas a primeira letra em maiúscula
 * e todo o restante em minúsculo (sentence case estrito), conforme solicitado pelo usuário.
 * Ex: "CHÁ PRETO E VERDE TWININGS..." -> "Chá preto e verde twinings..."
 * Ex: "Cafe Torrado e Moido Tradicional Vacuo 500g" -> "Cafe torrado e moido tradicional vacuo 500g"
 */
export function formatProductSentenceCase(text: string): string {
  return applyTextCase(text, 'sentence');
}

/**
 * Determina o próximo estilo de capitalização em um ciclo inteligente e sem travas:
 * REGRA DO LUCAS: A PRIMEIRA AÇÃO ao apertar o botão Aa deve ser SEMPRE deixar MINÚSCULO!
 * - Primeiro clique (texto misto, Title Case, maiúsculo, original) -> 'lowercase' (minúsculo)
 * - Cliques contínuos: 'lowercase' -> 'title' -> 'sentence' -> 'uppercase' -> 'lowercase'
 */
export function getNextTextCase(text: string, currentCycleStyle?: WordCaseStyle): WordCaseStyle {
  if (!text) return 'lowercase';
  const trimmed = text.trim();
  const hasMultipleWords = /\s+/.test(trimmed);

  // Se faz parte de uma sequência ativa de cliques no botão Aa
  if (currentCycleStyle) {
    switch (currentCycleStyle) {
      case 'lowercase':
        return 'title';
      case 'title':
        return hasMultipleWords ? 'sentence' : 'uppercase';
      case 'sentence':
        return 'uppercase';
      case 'uppercase':
        return 'lowercase';
    }
  }

  const isAllLower = trimmed === trimmed.toLowerCase() && trimmed !== trimmed.toUpperCase();

  // Se o texto já estiver 100% minúsculo antes de qualquer clique, avança para Title
  if (isAllLower) {
    return 'title';
  }

  // REGRA DO LUCAS: A PRIMEIRA AÇÃO ao apertar o botão Aa deve ser SEMPRE deixar minúsculo!
  return 'lowercase';
}

/**
 * Detecta de forma inteligente o trecho do texto a ser modificado:
 * 1. Se há seleção explícita pelo usuário (arraste ou duplo clique), retorna [start, end].
 * 2. Se o cursor está sobre ou adjacente a uma palavra (sem seleção ativa), isola essa 1 palavra!
 * 3. Se nenhuma palavra específica for encontrada, retorna o texto inteiro [0, length].
 */
export function getWordOrSelectionRange(
  fullText: string,
  selectionStart: number | null,
  selectionEnd: number | null
): { start: number; end: number; isFullText: boolean } {
  if (!fullText) return { start: 0, end: 0, isFullText: true };

  // 1. Há seleção explícita destacada
  if (selectionStart !== null && selectionEnd !== null && selectionEnd > selectionStart) {
    return { start: selectionStart, end: selectionEnd, isFullText: false };
  }

  // 2. Cursor posicionado em um ponto específico (ex: clicou em cima da palavra)
  if (selectionStart !== null) {
    const cursor = selectionStart;
    let wordStart = cursor;
    let wordEnd = cursor;

    // Se o cursor estiver exatamente colado ao final de uma palavra e antes de espaço
    if (wordStart > 0 && (cursor >= fullText.length || /\s/.test(fullText[cursor])) && !/\s/.test(fullText[cursor - 1])) {
      wordStart--;
      wordEnd--;
    }

    // Recua até o início da palavra
    while (wordStart > 0 && !/\s/.test(fullText[wordStart - 1])) {
      wordStart--;
    }
    // Avança até o fim da palavra
    while (wordEnd < fullText.length && !/\s/.test(fullText[wordEnd])) {
      wordEnd++;
    }

    if (wordEnd > wordStart && !/^\s+$/.test(fullText.substring(wordStart, wordEnd))) {
      return { start: wordStart, end: wordEnd, isFullText: false };
    }
  }

  // 3. Fallback: texto completo
  return { start: 0, end: fullText.length, isFullText: true };
}

/**
 * Mescla intervalos selecionados que se sobreponham ou sejam contíguos
 */
export function mergeSelectedRanges(ranges: Array<{ start: number; end: number }>): Array<{ start: number; end: number }> {
  if (ranges.length <= 1) return ranges;
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const current = sorted[i];
    const prev = merged[merged.length - 1];

    if (current.start <= prev.end) {
      prev.end = Math.max(prev.end, current.end);
    } else {
      merged.push(current);
    }
  }
  return merged;
}

/**
 * Aplica transformação de caixa (case) a múltiplos trechos independentes (estilo Ctrl do Word),
 * substituindo da direita para a esquerda para manter a integridade dos índices.
 */
export function applyCaseToRanges(
  fullText: string,
  ranges: Array<{ start: number; end: number }>,
  targetStyle: WordCaseStyle
): { newText: string; newRanges: Array<{ start: number; end: number }> } {
  if (!ranges || ranges.length === 0) {
    const newText = applyTextCase(fullText, targetStyle);
    return { newText, newRanges: [] };
  }

  // Ordena os ranges de trás para frente (decrescente por start)
  const sortedDesc = [...ranges].sort((a, b) => b.start - a.start);
  let currentText = fullText;
  const updatedRanges: Array<{ start: number; end: number }> = [];

  for (const r of sortedDesc) {
    const part = currentText.substring(r.start, r.end);
    const transformed = applyTextCase(part, targetStyle);
    currentText = currentText.substring(0, r.start) + transformed + currentText.substring(r.end);
    updatedRanges.unshift({
      start: r.start,
      end: r.start + transformed.length
    });
  }

  return { newText: currentText, newRanges: updatedRanges };
}

export function isExactProductUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  let clean = url.trim();
  if (!clean) return false;

  if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
    clean = `https://${clean}`;
  }

  const lower = clean.toLowerCase();

  // 1. Rejeita mecanismos de busca e páginas de listagem/categoria (preserva links de produtos do Google Shopping / aclk)
  if ((lower.includes('google.com') || lower.includes('google.com.br')) && !lower.includes('/aclk') && !lower.includes('/shopping/product/')) return false;
  if (lower.includes('bing.com') || lower.includes('yahoo.com')) return false;
  if (lower.includes('lista.mercadolivre.com.br')) return false;

  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.trim();
    const pathLower = pathname.toLowerCase();
    const searchLower = (parsed.search || '').toLowerCase();

    // 2. Se não houver pathname ou for apenas "/", é a homepage da loja (ex: mercadolivre.com.br, kabum.com.br)
    if (!pathname || pathname === '/' || pathname === '') {
      return false;
    }

    // Rejeita rotas explícitas de busca ou categoria no pathname (sem penalizar hashes de rastreio como #polycard_client=search-nordic ou #D[A:...])
    if (
      pathLower.startsWith('/busca') ||
      pathLower.includes('/busca/') ||
      pathLower === '/search' ||
      pathLower.startsWith('/search/') ||
      pathLower === '/s' ||
      pathLower.startsWith('/s/') ||
      pathLower.startsWith('/c/') ||
      pathLower.startsWith('/categorias')
    ) {
      return false;
    }

    // Se não for rota de produto conhecida e tiver query típica de busca na loja
    if ((searchLower.includes('?q=') || searchLower.includes('&q=') || searchLower.includes('query=') || searchLower.includes('busca=')) && !lower.includes('/aclk') && !lower.includes('/shopping/product/')) {
      return false;
    }

    // 3. Validação para Mercado Livre: aceita todas as rotas reais de anúncio, catálogo (/p/MLB), user product (/up/MLBU), afiliados (/sec/, /social/) e links curtos (meli.la)
    if (host.includes('mercadolivre') || host.includes('mercadolibre') || host === 'meli.la' || host.endsWith('.meli.la')) {
      if (host === 'meli.la' || host.endsWith('.meli.la')) {
        return pathname.length > 1;
      }
      const isMlbProduct =
        host.startsWith('produto.') ||
        host.startsWith('oferta.') ||
        host.startsWith('click') ||
        pathLower.includes('/mlb-') ||
        pathLower.includes('/mlb') ||
        pathLower.includes('/p/mlb') ||
        pathLower.includes('/up/mlb') ||
        pathLower.startsWith('/sec/') ||
        pathLower.startsWith('/social/') ||
        pathLower.includes('/jm/item') ||
        /\bmlbu?[-\d]/i.test(pathname) ||
        /\bmlbu?[-\d]/i.test(searchLower) ||
        (pathLower.length > 4 &&
          !pathLower.startsWith('/ofertas') &&
          !pathLower.startsWith('/historico') &&
          !pathLower.startsWith('/ajuda') &&
          !pathLower.startsWith('/navigation'));
      if (!isMlbProduct) {
        return false;
      }
      return true;
    }

    // 4. Para qualquer outro e-commerce, o caminho precisa ter profundidade de produto
    if (pathname.length <= 4 || pathLower === '/home' || pathLower === '/index.html') {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function extractStoreNameFromUrl(url?: string): string {
  if (!url) return '';
  try {
    let cleanUrl = url.trim();
    if (!cleanUrl) return '';

    // Se o usuário digitou sem protocolo (ex: kalunga.com.br ou www.kabum.com.br)
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = `https://${cleanUrl}`;
    }

    let hostname = '';
    try {
      const parsed = new URL(cleanUrl);
      hostname = parsed.hostname.toLowerCase();
    } catch {
      // Se a URL ainda está incompleta durante a digitação
      hostname = cleanUrl.replace(/^https?:\/\//, '').split('/')[0].toLowerCase();
    }

    // Remove subdomínios técnicos comuns
    hostname = hostname.replace(/^(www\.|vendas\.|loja\.|lojas\.|compre\.|shop\.|m\.|br\.)+/, '');

    // Links de busca do Google não são fornecedores
    if (hostname.includes('google.') && (cleanUrl.includes('/search') || cleanUrl.includes('/url'))) {
      return '';
    }

    // 1. APRENDIZADO CONTÍNUO (Diretriz do Lucas): Consulta primeiro a memória de fornecedores salvos em outros produtos
    const learned = getLearnedSupplierForUrl(cleanUrl);
    if (learned) {
      return learned;
    }

    if (hostname.includes('palaciodasferramentas')) return 'Palácio das Ferramentas';
    if (hostname.includes('dutramaquinas')) return 'Dutra Máquinas';
    if (hostname.includes('lojadomecanico')) return 'Loja do Mecânico';
    if (hostname.includes('ferramentaskennedy')) return 'Ferramentas Kennedy';
    if (hostname.includes('anhangueraferramentas')) return 'Anhanguera Ferramentas';
    if (hostname.includes('dutotec')) return 'Dutotec';
    if (hostname.includes('comprasparaguai')) return 'Compras Paraguai';
    if (hostname.includes('lojasparaguai')) return 'Lojas Paraguai';
    if (hostname.includes('casanissei') || hostname.includes('nissei')) return 'Casa Nissei';
    if (hostname.includes('cellshop')) return 'Cellshop';
    if (hostname.includes('madridcenter') || hostname.includes('madrid')) return 'Madrid Center';
    if (hostname.includes('megaeletronicos')) return 'Mega Eletrônicos';
    if (hostname.includes('atacadogames')) return 'Atacado Games';
    if (hostname.includes('atacadocollections')) return 'Atacado Collections';
    if (hostname.includes('balaodainformatica')) return 'Balão da Informática';
    if (hostname.includes('gkinfostore')) return 'GK Info Store';
    if (hostname.includes('patoloco')) return 'Patoloco';
    if (hostname.includes('guerradigital')) return 'Guerra Digital';
    if (hostname.includes('waz.com') || hostname === 'waz.com.br') return 'WAZ Hardware';
    if (hostname.includes('ibyte')) return 'Ibyte';
    if (hostname.includes('oficinadosbits')) return 'Oficina dos Bits';
    if (hostname.includes('hardstore')) return 'Hardstore';
    if (hostname.includes('fgtec')) return 'FGTEC Informática';
    if (hostname.includes('inpower')) return 'InPower';
    if (hostname.includes('gigantec')) return 'Gigantec';
    if (hostname.includes('shopinfo')) return 'Shopinfo';
    if (hostname.includes('chipart')) return 'Chipart';
    if (hostname.includes('mirandacomputacao')) return 'Miranda Computação';
    if (hostname.includes('nagem')) return 'Nagem';
    if (hostname.includes('starlink')) return 'Starlink';
    if (hostname.includes('mercadolivre') || hostname.includes('mercado-livre') || hostname.includes('mercadolibre') || hostname === 'meli.la' || hostname.endsWith('.meli.la')) return 'Mercado Livre';
    if (hostname.includes('kabum')) return 'KaBuM!';
    if (hostname.includes('amazon')) return 'Amazon';
    if (hostname.includes('magazineluiza') || hostname.includes('magalu')) return 'Magazine Luiza';
    if (hostname.includes('dell')) return 'Dell Brasil';
    if (hostname.includes('lenovo')) return 'Lenovo';
    if (hostname.includes('samsung')) return 'Samsung';
    if (hostname.includes('apple')) return 'Apple';
    if (hostname.includes('pichau')) return 'Pichau';
    if (hostname.includes('terabyteshop') || hostname.includes('terabyte')) return 'Terabyte';
    if (hostname.includes('kalunga')) return 'Kalunga';
    if (hostname.includes('casasbahia')) return 'Casas Bahia';
    if (hostname.includes('pontofrio') || hostname.includes('ponto.')) return 'Ponto Frio';
    if (hostname.includes('extra.com')) return 'Extra';
    if (hostname.includes('fastshop')) return 'Fast Shop';
    if (hostname.includes('shopee')) return 'Shopee';
    if (hostname.includes('aliexpress')) return 'AliExpress';
    if (hostname.includes('agis')) return 'Agis Distribuição';
    if (hostname.includes('fischer')) return 'Fischer Oficial';
    if (hostname.includes('eletrolux') || hostname.includes('electrolux')) return 'Electrolux';
    if (hostname.includes('brastemp')) return 'Brastemp';
    if (hostname.includes('consul')) return 'Consul';
    if (hostname.includes('suggar')) return 'Suggar';
    if (hostname.includes('philco')) return 'Philco';
    if (hostname.includes('leroymerlin')) return 'Leroy Merlin';
    if (hostname.includes('carrefour')) return 'Carrefour';
    if (hostname.includes('dufrio')) return 'Dufrio';
    if (hostname.includes('centralbrasilinstrumentos') || hostname.includes('centralbrasil')) return 'Central Brasil Instrumentos';
    if (hostname.includes('notecom')) return 'Notecom';
    if (hostname.includes('testequity')) return 'TestEquity';
    if (hostname.includes('lojaeletrica')) return 'Loja Elétrica';
    if (hostname.includes('leomadeiras')) return 'Léo Madeiras';
    if (hostname.includes('ultramaquinas')) return 'Ultra Máquinas';
    if (hostname.includes('comercialalvorada')) return 'Comercial Alvorada';
    if (hostname.includes('sipolatti')) return 'Sipolatti';
    if (hostname.includes('intelbras')) return 'Intelbras';

    // Para outros domínios, formata inteligentemente separando hífens ou capitalizando
    const basePart = hostname.split('.')[0];
    if (basePart && basePart.length > 2) {
      if (basePart.includes('-')) {
        return basePart.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      }
      return basePart.charAt(0).toUpperCase() + basePart.slice(1);
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Higieniza o nome de fornecedor/loja.
 * Se o fornecedor for genérico, ausente ou placeholder (ex: 'Genérica', 'Sem Fornecedor', 'Fornecedor Local'),
 * retorna estritamente em branco ('') conforme a diretriz do Lucas.
 */
export function sanitizeSupplierName(supplier?: string | null): string {
  if (!supplier) return '';
  const clean = supplier.trim();
  const lower = clean.toLowerCase();

  const invalidNames = [
    'genérica',
    'generica',
    'genérico',
    'generico',
    'marca genérica',
    'marca generica',
    'fornecedor genérico',
    'fornecedor generico',
    'loja genérica',
    'loja generica',
    'sem marca',
    'sem fornecedor',
    'não informado',
    'nao informado',
    'não localizada',
    'nao localizada',
    'sob consulta',
    'n/a',
    'n/d',
    'fabricante nacional / importado',
    'nacional / importado',
    'fornecedor local',
    'fornecedor',
    'local',
    'e-commerce nacional',
    'mercado nacional',
    'mercado local',
    'nome da loja',
    'undefined',
    'null'
  ];

  if (invalidNames.includes(lower)) {
    return '';
  }

  if (/^gen[eé]ric[ao]s?$/i.test(clean) || /^loja\s+gen[eé]ric[ao]s?$/i.test(clean)) {
    return '';
  }

  return clean;
}

/**
 * Resolve o fornecedor de um item com fallback em cascata inteligente:
 * 1. Fornecedor preenchido explicitamente (diferente de 'Fornecedor Local' ou 'Genérica')
 * 2. Loja/distribuidor extraído do Link de Compra (sourceUrl)
 * 3. Dados do produto vinculado no Catálogo de Produtos
 * 4. Marcas e fabricantes conhecidos no título/descrição
 * Se não houver fornecedor válido, retorna estritamente em branco ('').
 */
export function resolveSupplierName(
  item: {
    supplier?: string;
    sourceUrl?: string;
    source_url?: string;
    productId?: string;
    product_id?: string;
    partNumber?: string;
    part_number?: string;
    name?: string;
  },
  catalogProducts?: Array<{
    id: string;
    supplier?: string;
    sourceUrl?: string;
    source_url?: string;
    partNumber?: string;
    part_number?: string;
    name?: string;
  }>
): string {
  // 1. Fornecedor explícito preenchido no item
  const supp = sanitizeSupplierName(item.supplier);
  if (supp) {
    return supp;
  }

  // 2. Extração inteligente via Link Direto de Compra (sourceUrl)
  const fromUrl = sanitizeSupplierName(extractStoreNameFromUrl(item.sourceUrl || item.source_url));
  if (fromUrl) {
    return fromUrl;
  }

  // 3. Correspondência com o Catálogo de Produtos
  if (catalogProducts && catalogProducts.length > 0) {
    const prod = catalogProducts.find(p => 
      (item.productId && p.id === item.productId) ||
      (item.product_id && p.id === item.product_id) ||
      (item.partNumber && p.partNumber && p.partNumber.trim().toLowerCase() === item.partNumber.trim().toLowerCase()) ||
      (item.part_number && p.part_number && p.part_number.trim().toLowerCase() === item.part_number.trim().toLowerCase()) ||
      (item.name && p.name && p.name.trim().toLowerCase() === item.name.trim().toLowerCase())
    );

    if (prod) {
      const prodSupp = sanitizeSupplierName(prod.supplier);
      if (prodSupp) {
        return prodSupp;
      }
      const prodUrlStore = sanitizeSupplierName(extractStoreNameFromUrl(prod.sourceUrl || prod.source_url));
      if (prodUrlStore) return prodUrlStore;
    }
  }

  // 4. Detecção por marcas / fabricantes conhecidos no nome do item
  const nameLower = (item.name || '').toLowerCase();
  if (nameLower.includes('furukawa')) return 'Furukawa Electric';
  if (nameLower.includes('schneider')) return 'Schneider Electric';
  if (nameLower.includes('cisco')) return 'Cisco Distribuição';
  if (nameLower.includes('dell')) return 'Dell Brasil';
  if (nameLower.includes('logitech')) return 'Logitech Store';
  if (nameLower.includes('kingston')) return 'Kingston Brasil';
  if (nameLower.includes('brother')) return 'Brother Distribuição';
  if (nameLower.includes('zebra')) return 'Zebra';
  if (nameLower.includes('consul')) return 'Consul';
  if (nameLower.includes('electrolux') || nameLower.includes('eletrolux')) return 'Electrolux';
  if (nameLower.includes('brastemp')) return 'Brastemp';

  // Se não encontrou fornecedor legítimo, retorna em branco conforme diretriz do Lucas
  return '';
}

/**
 * Busca e retorna a imagem correta em alta definição estritamente de acordo com a
 * Descrição Padronizada do Produto (Comercial).
 */
export function resolveImageForDescription(description: string): string {
  if (!description) return '';
  const query = description.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 1. Match em catálogo de produtos conhecidos
  for (const item of knownProductKnowledgeBase) {
    if (item.imageUrl && item.keywords.some(k => query.includes(k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')))) {
      return item.imageUrl;
    }
  }

  // 2. Classificação precisa por termos da Descrição Padronizada Comercial
  if (query.includes('adega') || query.includes('vinho')) {
    return 'https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('cervejeira') || query.includes('cerveja')) {
    return 'https://images.unsplash.com/photo-1571613316887-6f8d5cbf7ef7?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('cooktop') || query.includes('fogao') || query.includes('inducao') || query.includes('bocas')) {
    return 'https://images.unsplash.com/photo-1588854337236-6889d631faa8?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('forno') || query.includes('microondas') || query.includes('micro-ondas')) {
    return 'https://images.unsplash.com/photo-1585659722983-3a675dabf23d?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('coifa') || query.includes('depurador') || query.includes('exaustor')) {
    return 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('refrigerador') || query.includes('geladeira') || query.includes('frost free') || query.includes('bottom')) {
    return 'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('frigobar')) {
    return 'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('purificador') || query.includes('filtro') || query.includes('bebedouro') || query.includes('carbon block') || query.includes('refil')) {
    return 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('smart tv') || query.includes('televis') || query.includes('tv 4k') || query.includes('tv 65') || query.includes('tv 55') || query.includes('polegadas')) {
    return 'https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('churrasqueira') || query.includes('grill') || query.includes('espeto')) {
    return 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('cirandinha') || query.includes('lavatorio') || query.includes('manicure') || query.includes('salao') || query.includes('poltrona') || query.includes('tulipa') || query.includes('cabecote')) {
    return 'https://images.unsplash.com/photo-1560066984-138dadb4c035?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('cabo de rede') || query.includes('cat6') || query.includes('cat5') || query.includes('furukawa')) {
    return 'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('switch') || query.includes('roteador') || query.includes('cisco') || query.includes('ubiquiti')) {
    return 'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('notebook') || query.includes('laptop') || query.includes('dell inspiron') || query.includes('macbook')) {
    return 'https://i.dell.com/is/image/DellContent/content/dam/ss2/product-images/dell-client-products/notebooks/inspiron-notebooks/15-3520/media-gallery/black/notebook-inspiron-15-3520-black-gallery-1.psd?fmt=png-alpha&wid=600';
  }
  if (query.includes('monitor')) {
    return 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('teclado') || query.includes('mouse')) {
    return 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('nobreak') || query.includes('estabilizador')) {
    return 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('smartphone') || query.includes('celular') || query.includes('motorola') || query.includes('samsung galaxy')) {
    return 'https://images.unsplash.com/photo-1598327105666-5b89351aff97?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('tablet') || query.includes('ipad')) {
    return 'https://images.unsplash.com/photo-1561154464-82e9adf32764?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('kombi') || query.includes('setor de direcao') || query.includes('nakata')) {
    return 'https://http2.mlstatic.com/D_NQ_NP_2X_784534-MLB54942918848_042023-F.webp';
  }
  if (query.includes('organizador de pia') || query.includes('plurale') || query.includes('tramontina')) {
    return 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('base de corte') || query.includes('brw') || query.includes('papelaria')) {
    return 'https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('valvula') || query.includes('redutora') || query.includes('bermad')) {
    return 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('junta') || query.includes('genebre') || query.includes('epdm') || query.includes('tubulacao')) {
    return 'https://images.unsplash.com/photo-1504917599217-d4dc5ebe6122?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('torneira') || query.includes('hidraulica')) {
    return 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('cafe') || query.includes('cafeteira') || query.includes('moido') || query.includes('graos')) {
    return 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=600&auto=format&fit=crop&q=80';
  }
  if (query.includes('cha') || query.includes('twinings') || query.includes('sache') || query.includes('infusao')) {
    return 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=600&auto=format&fit=crop&q=80';
  }

  return 'https://images.unsplash.com/photo-1526738549149-8e07eca6c147?w=600&auto=format&fit=crop&q=80';
}

/**
 * Searches and standardizes product description, clean Part Number, clean NCM, HD photo, and direct Marketplace links.
 * Accepts the full rawSearchQuery from the email (e.g. "Caixa de setor... | Tipo: Mecânica | Marca: NAKATA | Código: 10320041S | Aplicação: Kombi 1.4")
 */
export function resolveProductDetails(nameOrQuery: string, specs?: string, existingPartNumber?: string): StandardizedProductData {
  const raw = `${nameOrQuery} ${specs || ''}`;
  const query = raw.toLowerCase();

  // 1. Extract explicit part number / código from existing item or query
  let explicitCode = existingPartNumber && existingPartNumber.trim().length >= 2 ? existingPartNumber.trim() : '';
  if (!explicitCode) {
    const explicitCodeMatch = raw.match(
      /(?:código\/referência|código|referência|ref|part\s*number|p\/n|pn|cód)[:\s.]+([A-Za-z0-9\-_]{2,20})/i
    );
    if (explicitCodeMatch) {
      explicitCode = explicitCodeMatch[1].trim();
    }
  }

  // Also check for trailing or isolated numerical product code (e.g. "— 28003", " 28003", "Ref 10320041S")
  if (!explicitCode) {
    const trailingCodeMatch = raw.match(/(?:—|-|\b)\s*(?:cód[:\s]*)?([0-9]{4,8})\b/i);
    if (trailingCodeMatch) {
      explicitCode = trailingCodeMatch[1].trim();
    }
  }

  // 2. If we have an explicit code, try to match against knowledge base by that code first
  if (explicitCode) {
    const codeUpper = explicitCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
    for (const item of knownProductKnowledgeBase) {
      const itemPN = item.partNumber.replace(/[^A-Z0-9]/g, '').toUpperCase();
      if (itemPN === codeUpper || item.keywords.some(k => codeUpper.includes(k.toUpperCase().replace(/[^A-Z0-9]/g, '')))) {
        const hasExact = isExactProductUrl(item.directUrl);
        return {
          standardizedName: formatProductSentenceCase(item.name),
          partNumber: cleanAlphanumericCode(explicitCode || item.partNumber),
          ncm: cleanNcmCode(item.ncm),
          imageUrl: item.imageUrl,
          category: item.category,
          estimatedCost: item.cost,
          supplier: hasExact ? (item.supplier || extractStoreNameFromUrl(item.directUrl)) : '',
          sourceUrl: hasExact ? item.directUrl : '',
          candidateListings: item.candidates?.filter(c => isExactProductUrl(c.directUrl))
        };
      }
    }
  }

  // 3. Check knowledge base by keyword scoring — use lower threshold for full spec queries
  const isFullSpecQuery = raw.includes('|') || raw.includes('Tipo:') || raw.includes('Marca') || raw.includes('Aplicação');
  const matchThreshold = isFullSpecQuery ? 1 : 2;

  for (const item of knownProductKnowledgeBase) {
    const matchCount = item.keywords.filter(k => query.includes(k)).length;
    if (matchCount >= matchThreshold) {
      const hasExact = isExactProductUrl(item.directUrl);
      return {
        standardizedName: formatProductSentenceCase(item.name),
        partNumber: cleanAlphanumericCode(explicitCode || item.partNumber),
        ncm: cleanNcmCode(item.ncm),
        imageUrl: item.imageUrl,
        category: item.category,
        estimatedCost: item.cost,
        supplier: hasExact ? (item.supplier || extractStoreNameFromUrl(item.directUrl)) : '',
        sourceUrl: hasExact ? item.directUrl : '',
        candidateListings: item.candidates?.filter(c => isExactProductUrl(c.directUrl))
      };
    }
  }

  // 4. Dynamic generation for arbitrary product queries
  const cleanName = (nameOrQuery.split('|')[0])
    .replace(/^item\s*\d*[:\-.]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Preservar modelo e part number com prioridade máxima (Regra do Lucas)
  const resolvedCode = resolveProductModelAndPartNumber({
    nameOrQuery: cleanName,
    description: nameOrQuery,
    scannerPartNumber: explicitCode
  });
  let generatedPartNumber = resolvedCode.partNumber;

  // Category, NCM, Cost & Image heuristics — Curadoria visual HD por categoria oficial
  let ncm = '';
  let category = 'Diversos & Sazonais';
  let cost = 0;
  let defaultImage = resolveImageForDescription(cleanName);
  let supplier = '';

  if (query.includes('adega') || query.includes('vinho')) {
    category = 'Eletrodomésticos, Refrigeração & Copa';
    ncm = '84185090';
    cost = 1890.00;
    defaultImage = 'https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Venax Oficial';
  } else if (query.includes('cervejeira') || query.includes('cerveja')) {
    category = 'Eletrodomésticos, Refrigeração & Copa';
    ncm = '84185090';
    cost = 2150.00;
    defaultImage = 'https://images.unsplash.com/photo-1571613316887-6f8d5cbf7ef7?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Venax Brasil';
  } else if (query.includes('refrigerador') || query.includes('geladeira') || query.includes('frost free') || query.includes('bottom freez')) {
    category = 'Eletrodomésticos, Refrigeração & Copa';
    ncm = '84181000';
    cost = 2890.00;
    defaultImage = 'https://images.unsplash.com/photo-1571175443880-49e1d25b2bc5?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Eletrolux & LG';
  } else if (query.includes('frigobar')) {
    category = 'Eletrodomésticos, Refrigeração & Copa';
    ncm = '84182100';
    cost = 1450.00;
    defaultImage = 'https://images.unsplash.com/photo-1584269600464-37b1b58a9fe7?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Brastemp Loja Oficial';
  } else if (query.includes('coifa') || query.includes('depurador') || query.includes('exaustor')) {
    category = 'Eletrodomésticos, Refrigeração & Copa';
    ncm = '84146000';
    cost = 1680.00;
    defaultImage = 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Suggar Oficial';
  } else if (query.includes('cooktop') || query.includes('fogão') || query.includes('fogao')) {
    category = 'Eletrodomésticos, Refrigeração & Copa';
    ncm = '85166020';
    cost = 580.00;
    defaultImage = 'https://images.unsplash.com/photo-1588854337236-6889d631faa8?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Philco & Fischer';
  } else if (query.includes('forno') || query.includes('microondas') || query.includes('micro-ondas')) {
    category = 'Eletrodomésticos, Refrigeração & Copa';
    ncm = query.includes('micro') ? '85165000' : '85166010';
    cost = 990.00;
    defaultImage = 'https://images.unsplash.com/photo-1585659722983-3a675dabf23d?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Eletrolux Store';
  } else if (query.includes('purificador') || query.includes('filtro') || query.includes('bebedouro')) {
    category = 'Eletrodomésticos, Refrigeração & Copa';
    ncm = '84212100';
    cost = 650.00;
    defaultImage = 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Eletrolux & IBBL';
  } else if (query.includes('smart tv') || query.includes('televis') || query.includes('polegadas') || query.includes('tv 65')) {
    category = 'Monitores, Displays & TVs';
    ncm = '85287200';
    cost = 3490.00;
    defaultImage = 'https://images.unsplash.com/photo-1593359677879-a4bb92f829d1?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Samsung & LG';
  } else if (query.includes('churrasqueira') || query.includes('grill') || query.includes('espetos')) {
    category = 'Eletrodomésticos, Refrigeração & Copa';
    ncm = '85167990';
    cost = 1490.00;
    defaultImage = 'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Fischer Oficial';
  } else if (query.includes('cirandinha') || query.includes('lavatório') || query.includes('lavatorio') || query.includes('poltrona') || query.includes('tulipa') || query.includes('salão') || query.includes('cabeçote')) {
    category = 'Construção, Acabamento & Marcenaria';
    ncm = '94021000';
    cost = 890.00;
    defaultImage = 'https://images.unsplash.com/photo-1560066984-138dadb4c035?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Móveis p/ Salão de Beleza';
  } else if (query.includes('kombi') || query.includes('direção') || query.includes('direcao') || query.includes('setor') || query.includes('veículo') || query.includes('carro') || query.includes('auto') || query.includes('motor') || query.includes('freio') || query.includes('suspensão') || query.includes('amortecedor') || query.includes('peça')) {
    category = 'Diversos & Sazonais';
    supplier = 'Mercado Livre / Distribuidora de Peças Automotivas';
    
    if (query.includes('direção') || query.includes('direcao') || query.includes('setor') || query.includes('caixa')) {
      ncm = '87089481'; // Caixas de direção
      cost = 520.00;
      defaultImage = 'https://http2.mlstatic.com/D_NQ_NP_2X_784534-MLB54942918848_042023-F.webp';
      if (query.includes('kombi')) {
        generatedPartNumber = generatedPartNumber || '10320041S';
      }
    } else if (query.includes('freio') || query.includes('pastilha') || query.includes('disco')) {
      ncm = '87083090';
      cost = 180.00;
      defaultImage = 'https://images.unsplash.com/photo-1486006920555-c77dce18193b?w=500&auto=format&fit=crop&q=80';
    } else if (query.includes('amortecedor') || query.includes('suspensão')) {
      ncm = '87088000';
      cost = 340.00;
      defaultImage = 'https://images.unsplash.com/photo-1486006920555-c77dce18193b?w=500&auto=format&fit=crop&q=80';
    } else {
      ncm = '87089990';
      cost = 280.00;
      defaultImage = 'https://images.unsplash.com/photo-1486006920555-c77dce18193b?w=500&auto=format&fit=crop&q=80';
    }
  } else if (query.includes('monitor') || query.includes('tela') || query.includes('display')) {
    ncm = '85285200';
    category = 'Monitores, Displays & TVs';
    cost = 950.00;
    defaultImage = 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Distribuição Monitores';
  } else if (query.includes('impressora') || query.includes('toner') || query.includes('cartucho') || query.includes('multifuncional')) {
    ncm = '84433111';
    category = 'Impressão & Automação Comercial';
    cost = 890.00;
    defaultImage = 'https://images.unsplash.com/photo-1612815154858-60aa4c59eaa6?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Fornecedores Oficiais';
  } else if (query.includes('ssd') || query.includes('disco') || query.includes('hd ') || query.includes('memória')) {
    ncm = '84717010';
    category = 'Informática, Hardware & Periféricos';
    cost = 320.00;
    defaultImage = 'https://images.unsplash.com/photo-1597872200969-2b65d56bd16b?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Kingston Brasil';
  } else if (query.includes('teclado') || query.includes('mouse') || query.includes('headset')) {
    ncm = '84716052';
    category = query.includes('headset') ? 'Áudio, Vídeo & Apresentação' : 'Informática, Hardware & Periféricos';
    cost = 180.00;
    defaultImage = 'https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Periféricos';
  } else if (query.includes('switch') || query.includes('roteador') || query.includes('cabo') || query.includes('rede')) {
    ncm = '85176239';
    category = 'Redes, Conectividade & Telefonia';
    cost = 650.00;
    defaultImage = 'https://images.unsplash.com/photo-1544197150-b99a580bb7a8?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Cisco & Mikrotik';
  } else if (query.includes('nobreak') || query.includes('estabilizador') || query.includes('fonte')) {
    ncm = '85044040';
    category = 'Energia, Nobreaks & Baterias';
    cost = 490.00;
    defaultImage = 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / APC & SMS';
  } else if (query.includes('organizador') || query.includes('suporte') || query.includes('mesa') || query.includes('cadeira')) {
    ncm = '39249000';
    category = 'Eletrodomésticos, Refrigeração & Copa';
    cost = 95.00;
    defaultImage = 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=500&auto=format&fit=crop&q=80';
    supplier = 'Mercado Livre / Tramontina Store';
  } else if (query.includes('valvula') || query.includes('redutora') || query.includes('registro') || query.includes('bermad')) {
    ncm = '84811000';
    category = 'Equipamentos & Insumos Industriais';
    cost = 1580.00;
    defaultImage = 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=500&auto=format&fit=crop&q=80';
    supplier = 'Distribuidor Especializado em Hidráulica';
  } else if (query.includes('junta') || query.includes('expansao') || query.includes('genebre') || query.includes('epdm')) {
    ncm = '40169990';
    category = 'Equipamentos & Insumos Industriais';
    cost = 480.00;
    defaultImage = 'https://images.unsplash.com/photo-1504917599217-d4dc5ebe6122?w=500&auto=format&fit=crop&q=80';
    supplier = 'Distribuidor Genebre / Conexões';
  }

  return {
    standardizedName: formatProductSentenceCase(cleanName),
    partNumber: cleanAlphanumericCode(generatedPartNumber),
    ncm: cleanNcmCode(ncm),
    imageUrl: defaultImage,
    category: normalizeToOfficialCategory(category),
    estimatedCost: cost,
    supplier: '',
    sourceUrl: ''
  };
}

/**
 * Automatically applies grammatical gender agreement for the recipient company:
 * - Feminine entities (Universidade, Faculdade, Escola, Fundação, Associação, Prefeitura, Secretaria, etc.) -> "À Universidade..."
 * - Masculine entities (Condomínio, Hospital, Instituto, Shopping, Tribunal, Banco, Grupo, etc.) -> "Ao Condomínio...", "Ao Hospital..."
 * - Companies, concessionárias, and general legal entities -> "À Inframerica...", "À UBEC...", "À Interativa...", "À Frisbel..."
 */
export function formatCompanyPrefix(companyName: string, explicitPrefix?: string): string {
  if (!companyName) return '';
  const clean = companyName.trim();

  // If already starts with "Ao ", "À ", "A ", "Para "
  const match = clean.match(/^(ao|à|a|para)\s+(.*)/i);
  let baseName = clean;
  let hasExplicitPrefix = false;
  let userPrefix = '';

  if (match) {
    hasExplicitPrefix = true;
    userPrefix = match[1].toLowerCase();
    baseName = match[2].trim();
  }

  // If explicit prefix was specifically requested (e.g. from registered company preference)
  if (explicitPrefix) {
    const norm = explicitPrefix.toLowerCase() === 'ao' ? 'Ao' : 'À';
    return `${norm} ${baseName}`;
  }

  // Normalize lower base for linguistic detection
  const lower = baseName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // Masculine entities in Portuguese
  const masculineKeywords = [
    'condominio', 'shopping', 'hospital', 'instituto', 'tribunal', 'ministerio',
    'banco', 'colegio', 'centro', 'fundo', 'grupo', 'clube', 'departamento',
    'sindicato', 'cartorio', 'laboratorio', 'governo', 'municipio', 'posto',
    'hotel', 'parque', 'aeroporto', 'comando', 'senado', 'congresso',
    'tjdft', 'stj', 'stf', 'tcu', 'trf', 'tre', 'trt', 'mpt', 'mpf',
    'sesc', 'senai', 'sebrae', 'senac', 'sesi', 'crea', 'crm', 'cro',
    'sabin'
  ];

  const isMasculine = masculineKeywords.some(kw => {
    const regex = new RegExp(`(^|\\s|[—–-])${kw}(\\s|[—–-]|\$|s)`, 'i');
    return regex.test(lower);
  });

  // Se já possui prefixo explícito ("Ao", "À", "Para")
  if (hasExplicitPrefix) {
    // Se a entidade é comprovadamente masculina (ex: Sabin, Hospital, Laboratório) e estava com "À", corrige para "Ao"!
    if (isMasculine && userPrefix === 'à') {
      return `Ao ${baseName}`;
    }
    const prefixNormalized = (userPrefix === 'ao') ? 'Ao' : (userPrefix === 'para' ? 'Para' : 'À');
    return `${prefixNormalized} ${baseName}`;
  }

  // Corporate entities, companies, concessionárias are feminine in Portuguese ("a empresa") -> "À"
  const correctPrefix = isMasculine ? 'Ao' : 'À';
  return `${correctPrefix} ${baseName}`;
}

/**
 * Automatically adds the respectful title (Sr. or Srta.) based on the recipient's name:
 * - "Alex Pereira da Silva Vasconcellos" -> "A/C Sr. Alex Pereira da Silva Vasconcellos"
 * - "Alexandra Oliveira" -> "A/C Srta. Alexandra Oliveira"
 */
export function formatContactPerson(contactPerson: string): string {
  if (!contactPerson) return '';
  let clean = contactPerson.trim();
  
  // Strip existing "A/C" prefix if present
  clean = clean.replace(/^a\/c\s*:?\s*/i, '').trim();

  // Se for vazio ou nome genérico fictício, retorna vazio!
  if (!clean || /^(responsavel|responsável|cliente|comprador|solicitante|usuario|usuário)$/i.test(clean)) {
    return '';
  }

  // If already has title like "Sr.", "Srta.", "Sra.", "Dr.", "Dra."
  if (/^(sr\.|srta\.|sra\.|dr\.|dra\.|prof\.|profa\.)\s+/i.test(clean)) {
    return `A/C ${clean}`;
  }

  const firstName = clean.split(/\s+/)[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const femaleNames = new Set([
    'alexandra', 'gabriela', 'maria', 'ana', 'patricia', 'camila', 'juliana',
    'bruna', 'mariana', 'fernanda', 'beatriz', 'carolina', 'aline', 'amanda', 'larissa',
    'leticia', 'jessica', 'daniela', 'vanessa', 'renata', 'luana',
    'bianca', 'roberta', 'claudia', 'monica', 'paula', 'carla',
    'simone', 'luciana', 'andreia', 'viviane', 'cristina', 'helena', 'marina',
    'debora', 'priscila', 'sabrina', 'tamires', 'flavia', 'tatiane',
    'adriana', 'regina', 'solange', 'teresa', 'tereza', 'valeria', 'eliane',
    'isabela', 'isabella', 'clara', 'laura', 'sophia', 'sofia', 'livia', 'luiza',
    'lorena', 'alice', 'sarah', 'sara', 'yasmin', 'raquel', 'fatima', 'elisangela'
  ]);

  const maleExceptions = new Set(['lucas', 'luca', 'joshua', 'elias', 'isaia', 'matias', 'alex', 'alessandro']);

  const isFemale = femaleNames.has(firstName) || 
    (firstName.endsWith('a') && !maleExceptions.has(firstName));

  const title = isFemale ? 'Srta.' : 'Sr.';
  return `A/C ${title} ${clean}`;
}

/**
 * Extracts telephone / WhatsApp number of the sender from text, tables or signatures
 */
export function extractContactPhone(text: string): string | undefined {
  if (!text) return undefined;

  // 1. Procurar por rótulos explícitos (telefone, tel, fone, whatsapp, whats, celular, cel, ramal, contato)
  const labeled = text.match(/(?:telefone|tel|fone|whatsapp|whats|celular|cel|contato|ramal)[:\s]*(\+?55\s*)?(?:\(?0?[1-9]{2}\)?\s*)?(?:9\s*)?[0-9]{4,5}[-\s.]?[0-9]{4}\b/i);
  if (labeled) {
    const raw = labeled[0].replace(/^(?:telefone|tel|fone|whatsapp|whats|celular|cel|contato|ramal)[:\s]*/i, '').trim();
    return formatCleanPhone(raw);
  }

  // 2. Procurar padrão com DDD explícito: (XX) 9XXXX-XXXX ou (XX) XXXX-XXXX
  const dddMatch = text.match(/(?:\+?55\s*)?(?:\([1-9]{2}\)\s*|[1-9]{2}\s+)(?:9\s*)?[0-9]{4}[-\s.]?[0-9]{4}\b/);
  if (dddMatch) {
    return formatCleanPhone(dddMatch[0]);
  }

  // Se não encontrou, NUNCA inventar: retorna undefined!
  return undefined;
}

function formatCleanPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 13 && digits.startsWith('55')) {
    return `(${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 12 && digits.startsWith('55')) {
    return `(${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  return raw.trim();
}

/**
 * Extracts a real e-mail address from text or document
 */
export function isSystemOrNoReplyEmail(email: string): boolean {
  if (!email) return true;
  const lower = email.toLowerCase().trim();
  return (
    lower.includes('noreply') ||
    lower.includes('no-reply') ||
    lower.includes('naoresponder') ||
    lower.includes('nãoresponder') ||
    lower.includes('notificacao') ||
    lower.includes('notificacoes') ||
    lower.includes('mailer-daemon') ||
    lower.includes('portal@') ||
    lower.includes('baseb.com.br') ||
    lower.includes('nimbi.com.br') ||
    lower.includes('bionexo') ||
    lower.includes('bbmnet') ||
    lower.includes('exemplo') ||
    lower.includes('teste') ||
    lower.includes('cliente@empresa') ||
    lower.includes('google.com') ||
    lower.includes('microsoft.com')
  );
}

/**
 * Extracts a real e-mail address from text or document.
 * Prioritizes explicit labels ("Email: contato@...") and ignores automated system / portal senders.
 */
export function extractEmailFromText(text: string): string {
  if (!text) return '';

  // 1. Prioridade máxima: rótulo explícito "Email: ...", "E-mail: ..."
  const labelMatches = Array.from(text.matchAll(/(?:email|e-mail|contato|correio)[:\s\t]+([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/gi));
  for (const m of labelMatches) {
    const candidate = m[1].toLowerCase().trim();
    if (!isSystemOrNoReplyEmail(candidate)) {
      return candidate;
    }
  }

  // 2. Todos os emails válidos, filtrando remetentes de no-reply/portais
  const allEmails = text.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g);
  if (allEmails) {
    for (const em of allEmails) {
      const candidate = em.toLowerCase().trim();
      if (!isSystemOrNoReplyEmail(candidate)) {
        return candidate;
      }
    }
  }

  return '';
}

/**
 * Extracts real contact buyer name from text
 */
export function extractContactPersonFromText(text: string): string {
  if (!text) return '';

  // 1. Rótulos como Contato, Comprador, Solicitante, Responsável, A/C
  const labelMatch = text.match(/(?:Contato|Comprador|Solicitante|Respons[aá]vel|A\/C|Aos\s+cuidados\s+de|Att\.?)[:\s\t]+([A-Za-zÀ-ÿ\s]{3,60})/i);
  if (labelMatch) {
    let candidate = labelMatch[1].trim();
    // Trunca imediatamente caso o texto colado inclua o próximo campo (ex: "Sandra Costa Emailsandra...")
    candidate = candidate.split(/\b(?:email|e-mail|telefone|tel|fone|cel|cnpj|endere[çc]o|cargo|departamento|setor|itens|c[oó]digo|rodada)\b/i)[0].trim();
    if (candidate.length >= 3 && !/^(empresa|solicitante|responsavel|responsável|cliente|compras|ti|suprimentos|departamento|portal)$/i.test(candidate)) {
      return candidate;
    }
  }

  // 2. Padrão "De: Nome <email>" ou "From: Nome <email>"
  const fromMatch = text.match(/(?:De|From)[:\s]+([A-Za-zÀ-ÿ\s]{3,40})\s*<[^>]+>/i);
  if (fromMatch) {
    let candidate = fromMatch[1].trim();
    candidate = candidate.split(/\b(?:email|e-mail|telefone|cnpj|endere[çc]o)\b/i)[0].trim();
    if (candidate.length >= 3 && !/^(nao responder|no-reply|noreply|sistema|portal|atendimento)$/i.test(candidate)) {
      return candidate;
    }
  }

  return '';
}

/**
 * Gera o Código / Referência oficial da proposta no padrão exigido por Lucas:
 * "[NOME DA EMPRESA] [DATA SÓ COM NÚMEROS: DDMMAA]"
 * Exemplo: SABIN 050926
 * Com crítica inteligente: Se o código base já existir no banco/localStorage, gera incremental:
 * SABIN 050926-2, SABIN 050926-3, etc.
 */
export function generateQuoteCode(
  companyName?: string, 
  date: Date = new Date(),
  existingCodesOrQuotes?: (string | { code?: string })[]
): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yy = String(date.getFullYear()).slice(-2);
  const dateOnlyDigits = `${dd}${mm}${yy}`;

  let rawName = (companyName || '').trim();
  if (!rawName) return `COTACAO ${dateOnlyDigits}`;

  // Se começar com prefixo de destinatário ("À ", "Ao ", "A ", "Para "), remove apenas o prefixo
  let cleanName = rawName.replace(/^(ao|à|a|para)\s+/i, '').trim();

  // Verifica se a empresa está salva no cadastro de clientes para buscar exatamente como está gravada
  try {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('infodesk_client_companies') : null;
    let registeredList: any[] = [];
    if (saved) {
      registeredList = JSON.parse(saved);
    }
    if (!Array.isArray(registeredList)) {
      registeredList = [];
    }
    const cleanLower = cleanName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const found = registeredList.find((c: any) => {
      if (!c?.name) return false;
      const cLower = String(c.name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return cLower === cleanLower;
    });
    if (found && found.name) {
      cleanName = String(found.name).trim();
    }
  } catch {
    // fallback
  }

  // Remove caracteres que não podem compor nomes/referências, preservando estritamente
  // todas as letras com acentos (À-ÿ), maiúsculas e minúsculas como salvas
  cleanName = cleanName
    .replace(/[^a-zA-Z0-9À-ÿ\s_.-]/g, '')
    .replace(/\s+/g, ' ')
    .trim() || 'COTACAO';

  if (cleanName.length > 35) {
    cleanName = cleanName.slice(0, 35).trim();
  }

  // Mantém as mesmas propriedades de maiúsculas, minúsculas e acentuação de como está salvo no nome da empresa
  const baseCode = `${cleanName} ${dateOnlyDigits}`;

  // Coleta lista de códigos já existentes
  let existingSet = new Set<string>();

  if (Array.isArray(existingCodesOrQuotes) && existingCodesOrQuotes.length > 0) {
    existingCodesOrQuotes.forEach(it => {
      if (typeof it === 'string' && it.trim()) {
        existingSet.add(it.trim().toUpperCase());
      } else if (it && typeof it === 'object' && it.code) {
        existingSet.add(it.code.trim().toUpperCase());
      }
    });
  } else {
    // Busca do localStorage se não foi passado diretamente
    try {
      const saved = localStorage.getItem('infodesk_quotes');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          parsed.forEach((q: any) => {
            if (q?.code) existingSet.add(String(q.code).trim().toUpperCase());
          });
        }
      }
    } catch {
      // ignore
    }
  }

  // Crítica de unicidade: Se não existe, usa o baseCode. Se já existe, cria incremental (-2, -3, ...)
  if (!existingSet.has(baseCode.toUpperCase())) {
    return baseCode;
  }

  let counter = 2;
  while (counter <= 999) {
    const candidate = `${baseCode}-${counter}`;
    if (!existingSet.has(candidate.toUpperCase())) {
      return candidate;
    }
    counter++;
  }

  return `${baseCode}-${Date.now().toString().slice(-4)}`;
}

/**
 * Garante a geração de um código 100% exclusivo e sem colisões para salvar uma nova cotação / duplicata.
 * Verifica a lista em memória (quotes), o código atualmente aberto e todo o histórico do localStorage.
 * Se já existir por exemplo "CNC 210926" e "CNC 210926-2", incrementa automaticamente para "CNC 210926-3".
 */
export function getNextUniqueQuoteCode(
  companyName: string,
  existingQuotes?: (string | { code?: string })[],
  currentCode?: string
): string {
  const existingSet = new Set<string>();

  // 1. Coleta códigos dos orçamentos passados como parâmetro
  if (Array.isArray(existingQuotes)) {
    existingQuotes.forEach(q => {
      if (typeof q === 'string' && q.trim()) {
        existingSet.add(q.trim().toUpperCase());
      } else if (q && typeof q === 'object' && q.code) {
        existingSet.add(q.code.trim().toUpperCase());
      }
    });
  }

  // 2. Coleta o código atualmente na tela
  if (currentCode && currentCode.trim()) {
    existingSet.add(currentCode.trim().toUpperCase());
  }

  // 3. Coleta do localStorage para garantir persistência histórica
  try {
    const rawQuotes = typeof window !== 'undefined' ? localStorage.getItem('infodesk_quotes') : null;
    if (rawQuotes) {
      const parsed = JSON.parse(rawQuotes);
      if (Array.isArray(parsed)) {
        parsed.forEach((q: any) => {
          if (q?.code) existingSet.add(String(q.code).trim().toUpperCase());
        });
      }
    }
  } catch (e) {
    // ignore
  }

  try {
    const rawHistory = typeof window !== 'undefined' ? localStorage.getItem('infodesk_history_quotes') : null;
    if (rawHistory) {
      const parsed = JSON.parse(rawHistory);
      if (Array.isArray(parsed)) {
        parsed.forEach((q: any) => {
          if (q?.code) existingSet.add(String(q.code).trim().toUpperCase());
        });
      }
    }
  } catch (e) {
    // ignore
  }

  // Gera o código com base no cliente e data
  const baseCode = generateQuoteCode(companyName, new Date(), Array.from(existingSet));

  // Validação estrita de unicidade
  if (!existingSet.has(baseCode.toUpperCase())) {
    return baseCode;
  }

  const basePrefix = baseCode.replace(/-\d+$/, '');
  let counter = 2;
  while (counter <= 9999) {
    const candidate = `${basePrefix}-${counter}`;
    if (!existingSet.has(candidate.toUpperCase())) {
      return candidate;
    }
    counter++;
  }

  return `${basePrefix}-${Date.now().toString().slice(-4)}`;
}

/**
 * Função utilitária para sanitizar e escapar caracteres especiais de HTML,
 * prevenindo quebras visuais e injeção XSS nas propostas.
 */
export function escapeHtml(str: any): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Aplica máscara brasileira inteligente em números de telefone (fixo ou celular):
 * Ex: 6134032944 -> (61) 3403-2944
 * Ex: 61996272630 -> (61) 99627-2630 ou (61) 9 9627-2630
 * Permite digitação progressiva fluida.
 */
export function maskPhone(value: string): string {
  if (!value) return '';
  const digits = value.replace(/\D/g, '').slice(0, 11);

  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    // Telefone fixo: (XX) XXXX-XXXX
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  // Celular: (XX) 9XXXX-XXXX
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

/**
 * Interface com os espaçamentos dinâmicos calculados para harmonização exata em folha A4.
 */
export interface A4ProposalSpacers {
  spacerAfterConditions: number; // Distância entre Condições Gerais e Data
  spacerAfterDate: number;       // Distância entre Data e Nome do Responsável
  spacerBeforeFooter: number;    // Distância entre Telefones e Linha do Rodapé Fiscal
  estimatedPageCount: number;
}

/**
 * Calcula de forma inteligente e individualizada para cada orçamento a distribuição dos espaços em branco
 * a partir da data até o rodapé fiscal, garantindo que o documento ocupe perfeitamente a folha A4 com
 * total harmonia visual, sem aglomeração de textos ("tudo juntinho") nem quebras de página indesejadas.
 */
export function calculateA4ProposalSpacers(quote: any, settings?: any): A4ProposalSpacers {
  // Altura útil padrão de 1 folha A4 em pixels web (96 DPI: 29.7cm ≈ 1122px, menos margens de ~45px = 1077px)
  // Usamos 1020px como teto seguro para absorver variações de renderização de fontes e quebras de linha
  const PAGE_CAPACITY_PX = 1020;
  
  // 1. Cabeçalho com Logomarca Infodesk (8.56cm x 2.08cm + margem inferior)
  const headerHeight = 105;

  // 2. Bloco do Destinatário (Nome da Empresa, Contato, E-mail, Telefone e Logo se houver)
  const clientHeight = 115;

  // 3. Parágrafo de abertura ("Em atenção...")
  const introHeight = 65;

  // Cabeçalho pré-tabela acumulado na Página 1
  const preTableHeight = headerHeight + clientHeight + introHeight; // ~285px

  // 4. Tabela Oficial de Produtos
  const tableHeaderHeight = 38;
  const items = (quote?.items || []).filter((it: any) => !it.isOptional);
  const optionalItems = (quote?.items || []).filter((it: any) => it.isOptional);

  // Simulação precisa de paginação linha a linha (com repetição de thead a cada quebra)
  let currentPage = 1;
  let currentHeightOnPage = preTableHeight + tableHeaderHeight;

  items.forEach((item: any) => {
    const hasImage = Boolean(item.showImage && item.imageUrl);
    const nameLength = (item.name || '').length;
    // Se o item tem imagem ativa, ocupa ~150-170px (miniatura de até 2.71cm + paddings/bordas + nome em até 2 linhas)
    const rowHeight = hasImage ? (nameLength > 40 ? 170 : 150) : (nameLength > 40 ? 52 : 36);

    // Se a linha não couber na página atual, ocorre a quebra de página
    if (currentHeightOnPage + rowHeight > PAGE_CAPACITY_PX) {
      currentPage += 1;
      currentHeightOnPage = tableHeaderHeight + rowHeight;
    } else {
      currentHeightOnPage += rowHeight;
    }
  });

  // Itens Opcionais / Upgrades Sugeridos
  if (optionalItems.length > 0) {
    const optHeaderHeight = 28;
    if (currentHeightOnPage + optHeaderHeight > PAGE_CAPACITY_PX) {
      currentPage += 1;
      currentHeightOnPage = optHeaderHeight;
    } else {
      currentHeightOnPage += optHeaderHeight;
    }

    optionalItems.forEach(() => {
      const optRowHeight = 28;
      if (currentHeightOnPage + optRowHeight > PAGE_CAPACITY_PX) {
        currentPage += 1;
        currentHeightOnPage = tableHeaderHeight + optRowHeight;
      } else {
        currentHeightOnPage += optRowHeight;
      }
    });

    currentHeightOnPage += 28; // Subtotal
  }

  currentHeightOnPage += 16; // Margem inferior da tabela

  // 5. Bloco de Condições Gerais
  let conditionsHeight = 28; // Título "Condições gerais:"
  conditionsHeight += 4 * 22; // 4 linhas obrigatórias (Validade, Pagamento, Prazo, Garantia)
  
  if (shouldDisplayShippingInProposal(quote) && quote?.shippingTerms) {
    conditionsHeight += 22; // Linha de frete
  }

  const obs = (quote?.observations || quote?.notes || '').trim();
  if (obs) {
    const obsLines = obs.split(/\r?\n/).length;
    conditionsHeight += Math.max(1, obsLines) * 22 + 8;
  }

  // 6. Bloco de Data e Assinatura (textos fixos)
  const dateTextHeight = 22;
  const signatureTextHeight = 62; // Nome do responsável + Telefones

  // 7. Rodapé Fiscal Fixo na base
  const footerHeight = 68; // Linha divisória preta + 3 linhas de dados fiscais

  // Altura base somada dos blocos de encerramento
  const baseClosingHeight = conditionsHeight + dateTextHeight + signatureTextHeight + footerHeight;

  // Espaçadores mínimos de segurança
  const minSpacerAfterConditions = 16;
  const minSpacerAfterDate = 10;
  const minSpacerBeforeFooter = 20;
  const minClosingTotal = baseClosingHeight + minSpacerAfterConditions + minSpacerAfterDate + minSpacerBeforeFooter;

  // Verifica se o bloco de encerramento cabe na página atual ou se precisa quebrar para a próxima
  if (currentHeightOnPage + minClosingTotal > PAGE_CAPACITY_PX) {
    currentPage += 1;
    currentHeightOnPage = minClosingTotal;
  } else {
    currentHeightOnPage += minClosingTotal;
  }

  // Espaço livre remanescente na ÚLTIMA página para distribuição harmônica
  const freeSpace = Math.max(0, PAGE_CAPACITY_PX - currentHeightOnPage);

  // Cenário 1: Orçamento de 1 Página (caso mais comum de 1 a 3 itens)
  if (currentPage === 1) {
    const spacerAfterConditions = Math.max(16, Math.min(28, minSpacerAfterConditions + Math.round(freeSpace * 0.08)));
    const spacerAfterDate = Math.max(10, Math.min(18, minSpacerAfterDate + Math.round(freeSpace * 0.05)));
    const spacerBeforeFooter = Math.max(20, Math.min(36, minSpacerBeforeFooter + Math.round(freeSpace * 0.10)));

    return {
      spacerAfterConditions,
      spacerAfterDate,
      spacerBeforeFooter,
      estimatedPageCount: 1
    };
  }

  // Cenário 2: Orçamento Multi-Páginas (2+ páginas com itens distribuídos)
  // Encerramento contínuo, harmônico e compacto: nunca gera vácuos ou espaços gigantescos antes do rodapé
  return {
    spacerAfterConditions: 18,
    spacerAfterDate: 12,
    spacerBeforeFooter: 24,
    estimatedPageCount: currentPage
  };
}

/**
 * Gera o documento HTML oficial de Proposta Comercial da Infodesk para envio por e-mail ou visualização.
 * Mantém 100% de paridade e conformidade de layout com a tabela do Word/Excel,
 * estrutura tabular, cabeçalho e rodapé oficial da pré-visualização da proposta.
 */
export function generateProposalEmailHtml(
  quote: any, 
  settings: any, 
  options: { forEmailSend?: boolean; clientLogoUrl?: string } = {}
): string {
  const clientCompanyFormatted = escapeHtml(formatCompanyPrefix(quote.clientCompany));
  const contactPersonFormatted = escapeHtml(formatContactPerson(quote.contactPerson));
  const excDetails = extractDeliveryExceptionDetails(quote.deliveryDays);

  const cleanPhone = escapeHtml((settings.phone || '61 3033-5373').replace(/[()]/g, '').trim());
  const cleanWhatsapp = escapeHtml((settings.whatsapp || '61 9 9627-2630').replace(/[()]/g, '').trim());

  // Calcula os espaçadores harmônicos A4 de forma inteligente e individualizada por orçamento
  const a4Spacers = calculateA4ProposalSpacers(quote, settings);

  // Para envio oficial por e-mail pelo Gmail, usamos Content-ID (CID) inline MIME: cid:infodesk-logo
  // Para visualização no modal interno do navegador, usamos a logomarca oficial: /infodesk-logo.png
  const logoImageSrc = options.forEmailSend ? 'cid:infodesk-logo' : '/infodesk-logo.png';

  const itemsRows = (quote.items || []).map((item: any) => {
    const isException = excDetails.hasException && excDetails.itemNumbers.includes(item.itemNumber);
    // Se o item tem imagem ativa e URL válida, exibe na proposta (tanto embutidas Base64/CID quanto URLs remotas válidas)
    const hasImage = Boolean(item.showImage !== false && item.imageUrl && item.imageUrl.trim());
    const safeItemName = escapeHtml(item.name);
    const safeImageUrl = (item.imageUrl || '').startsWith('data:')
      ? item.imageUrl
      : encodeURI(item.imageUrl || '');

    return `
      <tr style="page-break-inside: avoid;">
        <td style="border: 0.5pt solid #000000; padding: 6px 4px; width: 6%; text-align: center; vertical-align: middle; white-space: nowrap; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">
          ${escapeHtml(item.itemNumber)}
        </td>
        <td style="border: 0.5pt solid #000000; padding: 6px 8px; width: 46%; text-align: left; vertical-align: middle; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">
          <div style="font-weight: normal; color: #000000;">
            ${safeItemName}
            ${isException ? `<span style="font-size: 8pt; color: #b45309; font-weight: bold; margin-left: 6px;">(Prazo diferenciado: ${escapeHtml(excDetails.days)} dias úteis)</span>` : ''}
          </div>
          ${hasImage ? `
            <table border="0" cellpadding="0" cellspacing="0" width="130" style="width: 130px; max-width: 130px; margin-top: 6px; margin-bottom: 4px; border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; page-break-inside: avoid;">
              <tr>
                <td width="130" align="left" valign="middle" style="width: 130px; max-width: 130px; padding: 0; margin: 0; line-height: 0; vertical-align: middle;">
                  <img src="${safeImageUrl}" alt="${safeItemName}" width="130" border="0" style="width: 130px; max-width: 130px; height: auto; max-height: 95px; object-fit: contain; display: block; border: 0; outline: none; text-decoration: none; -ms-interpolation-mode: bicubic;" />
                </td>
              </tr>
            </table>
          ` : ''}
        </td>
        <td style="border: 0.5pt solid #000000; padding: 6px 4px; width: 6%; text-align: center; vertical-align: middle; white-space: nowrap; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">
          ${escapeHtml(item.quantity)}
        </td>
        <td style="border: 0.5pt solid #000000; padding: 6px 4px; width: 6%; text-align: center; vertical-align: middle; white-space: nowrap; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">
          ${escapeHtml(item.unit || 'Un.')}
        </td>
        <td style="border: 0.5pt solid #000000; padding: 6px 6px; width: 18%; text-align: center; vertical-align: middle; white-space: nowrap; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">
          R$ ${Number(item.unitPrice || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </td>
        <td style="border: 0.5pt solid #000000; padding: 6px 6px; width: 18%; text-align: center; vertical-align: middle; white-space: nowrap; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">
          R$ ${Number(item.totalPrice || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </td>
      </tr>
    `;
  }).join('');

  const formattedShipping = (shouldDisplayShippingInProposal(quote) && quote.shippingTerms)
    ? (quote.shippingTerms.toLowerCase().startsWith('frete')
        ? quote.shippingTerms
        : `Frete: ${quote.shippingTerms}`)
    : '';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Proposta Comercial ${quote.code}</title>
</head>
<body style="margin: 0; padding: 20px; background-color: #ffffff; font-family: Verdana, Geneva, sans-serif; font-size: 10pt; line-height: 1.35; color: #000000;">
  <div style="max-width: 18.52cm; width: 100%; margin: 0 auto; background-color: #ffffff;">
    
    <!-- Logo Infodesk (8,56 x 2,08 cm) -->
    <div style="margin-bottom: 20px; text-align: left;">
      <img src="${logoImageSrc}" alt="Infodesk" width="324" height="79" style="width: 8.56cm; height: 2.08cm; max-width: 100%; object-fit: contain; display: block; border: 0;" />
    </div>

    <!-- Dados do Cliente / Solicitante (Com Logo do Cliente no Destinatário - Padrão Opção 2) -->
    <table border="0" cellpadding="0" cellspacing="0" width="100%" style="width: 100%; margin-bottom: 18px; border-collapse: collapse; font-family: Verdana, Geneva, sans-serif;">
      <tr>
        ${(options.clientLogoUrl && (!options.forEmailSend || options.clientLogoUrl.startsWith('data:') || options.clientLogoUrl.startsWith('cid:'))) ? `
          <td width="56" valign="middle" align="center" style="width: 56px; padding-right: 14px; vertical-align: middle; border: 0;">
            <img src="${options.clientLogoUrl}" alt="${clientCompanyFormatted}" width="50" height="50" border="0" style="width: 50px; height: 50px; max-width: 50px; max-height: 50px; object-fit: contain; display: block; margin: 0 auto; border: 0; outline: none; background: transparent;" />
          </td>
        ` : ''}
        <td valign="middle" style="vertical-align: middle; line-height: 1.5; font-family: Verdana, Geneva, sans-serif;">
          <p style="margin: 0; font-weight: bold; font-size: 12pt; line-height: 1.5; font-family: Verdana, Geneva, sans-serif; color: #000000;">${clientCompanyFormatted}</p>
          <p style="margin: 0; font-weight: bold; font-size: 12pt; line-height: 1.5; font-family: Verdana, Geneva, sans-serif; color: #000000;">${contactPersonFormatted}</p>
          <p style="margin: 4px 0 0 0; font-size: 8pt; font-weight: bold; line-height: 1.35; font-family: Verdana, Geneva, sans-serif; color: #000000;">E-mail: <a href="mailto:${(quote.clientEmail || '').toLowerCase()}" style="color: #0000ee; text-decoration: underline; font-size: 8pt; font-weight: bold;">${(quote.clientEmail || '').toLowerCase()}</a></p>
          ${quote.clientPhone ? `<p style="margin: 2px 0 0 0; font-size: 8pt; font-weight: bold; line-height: 1.35; font-family: Verdana, Geneva, sans-serif; color: #000000;">Telefone: ${quote.clientPhone}</p>` : ''}
        </td>
      </tr>
    </table>

    <!-- Parágrafo de Abertura -->
    <p style="text-align: justify; text-indent: 1.25cm; margin-bottom: 16px; font-size: 9pt; font-family: Verdana, Geneva, sans-serif; line-height: 1.35; color: #000000;">
      ${(() => {
        const fallback = 'Em atenção à solicitação de Vossa Senhoria, temos a grata satisfação de submeter à apreciação a nossa proposta de preços para fornecimento dos produtos relacionados a seguir:';
        const chosen = (quote.openingText && quote.openingText.trim()) || (settings.defaultOpeningText && settings.defaultOpeningText.trim()) || fallback;
        if (chosen === 'Em atenção...' || chosen === 'Em atenção' || chosen.length < 15 || chosen.startsWith('Em atenção ao que foi solicitado')) {
          return fallback;
        }
        return chosen;
      })()}
    </p>

    <!-- Tabela Oficial de Produtos -->
    <table style="width: 100%; max-width: 18.52cm; border-collapse: collapse; margin-bottom: 20px; font-family: Verdana, Geneva, sans-serif; font-size: 10pt;">
      <thead>
        <tr style="background-color: #ffffff;">
          <th style="border: 0.5pt solid #000000; padding: 6px 4px; width: 6%; text-align: center; font-weight: bold; font-size: 10pt; color: #000000; white-space: nowrap;">Item</th>
          <th style="border: 0.5pt solid #000000; padding: 6px 8px; width: 46%; text-align: center; font-weight: bold; font-size: 10pt; color: #000000;">Descrição do Produto</th>
          <th style="border: 0.5pt solid #000000; padding: 6px 4px; width: 6%; text-align: center; font-weight: bold; font-size: 10pt; color: #000000; white-space: nowrap;">Qtd.</th>
          <th style="border: 0.5pt solid #000000; padding: 6px 4px; width: 6%; text-align: center; font-weight: bold; font-size: 10pt; color: #000000; white-space: nowrap;">Un.</th>
          <th style="border: 0.5pt solid #000000; padding: 6px 6px; width: 18%; text-align: center; font-weight: bold; font-size: 10pt; color: #000000; white-space: nowrap;">Preço unit.</th>
          <th style="border: 0.5pt solid #000000; padding: 6px 6px; width: 18%; text-align: center; font-weight: bold; font-size: 10pt; color: #000000; white-space: nowrap;">Preço total</th>
        </tr>
      </thead>
      <tbody>
        ${itemsRows}
      </tbody>
    </table>

    <!-- Condições Gerais -->
    <div style="margin-bottom: 0px; font-size: 10pt; font-family: Verdana, Geneva, sans-serif; line-height: 1.5; color: #000000;">
      <p style="margin: 0 0 6px 0; font-size: 12pt; font-weight: bold; text-decoration: underline; font-family: Verdana, Geneva, sans-serif; color: #000000;">Condições gerais:</p>
      <p style="margin: 0 0 4px 0; font-size: 10pt; line-height: 1.5; color: #000000;">➤&nbsp; Validade da proposta: ${escapeHtml(formatProposalValidityText(quote.validityDays))}</p>
      <p style="margin: 0 0 4px 0; font-size: 10pt; line-height: 1.5; color: #000000;">➤&nbsp; Condições de pagamento: ${quote.paymentTerms}</p>
      <p style="margin: 0 0 4px 0; font-size: 10pt; line-height: 1.5; color: #000000;">➤&nbsp; Prazo de entrega: ${quote.deliveryDays}</p>
      <p style="margin: 0 0 4px 0; font-size: 10pt; line-height: 1.5; color: #000000;">➤&nbsp; Garantia: ${quote.warrantyTerms}</p>
      ${formattedShipping ? `<p style="margin: 0 0 4px 0; font-size: 10pt; line-height: 1.5; font-weight: bold; color: #000000;">➤&nbsp; ${formattedShipping}</p>` : ''}
      ${(() => {
        const clean = (quote.observations || quote.notes || '').trim().replace(/^(obs(\.|ervação|ervações)?\s*:\s*)/i, '').trim();
        if (!clean) return '';
        const formattedHtml = escapeHtml(clean).replace(/\n/g, '<br/>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;');
        return `<p style="margin: 0 0 4px 0; font-size: 10pt; line-height: 1.5; font-weight: bold; color: #000000; white-space: pre-line;">➤&nbsp; <strong style="font-weight: bold;">Obs:</strong> <strong style="font-weight: bold;">${formattedHtml}</strong></p>`;
      })()}
    </div>

    <!-- Espaçador Harmônico A4: Condições Gerais -> Data (Individualizado de acordo com o total de itens) -->
    <table border="0" cellpadding="0" cellspacing="0" width="100%" style="width: 100%; border-collapse: collapse; margin: 0; padding: 0;">
      <tr>
        <td height="${a4Spacers.spacerAfterConditions}" style="height: ${a4Spacers.spacerAfterConditions}px; line-height: ${a4Spacers.spacerAfterConditions}px; font-size: 1px; mso-line-height-rule: exactly;">&nbsp;</td>
      </tr>
    </table>

    <!-- Data e Assinatura Alinhadas à Direita -->
    <table border="0" cellpadding="0" cellspacing="0" width="100%" style="width: 100%; border-collapse: collapse; text-align: right; margin: 0; padding: 0;">
      <tr>
        <td align="right" style="text-align: right; font-size: 10pt; font-family: Verdana, Geneva, sans-serif; color: #000000; line-height: 1.4; padding: 0;">
          <p style="margin: 0; font-size: 10pt; color: #000000;">${quote.city || (settings.cityState ? settings.cityState.split('-')[0].trim() : 'Brasília')}, ${quote.date}.</p>
        </td>
      </tr>
      <!-- Espaçador Harmônico A4: Data -> Nome da Assinatura -->
      <tr>
        <td height="${a4Spacers.spacerAfterDate}" style="height: ${a4Spacers.spacerAfterDate}px; line-height: ${a4Spacers.spacerAfterDate}px; font-size: 1px; mso-line-height-rule: exactly;">&nbsp;</td>
      </tr>
      <tr>
        <td align="right" style="text-align: right; font-size: 10pt; font-family: Verdana, Geneva, sans-serif; color: #000000; line-height: 1.4; padding: 0;">
          <p style="margin: 0 0 2px 0; font-weight: normal; font-size: 10pt; color: #000000;">${settings.representativeName || 'Lucas Porto'}</p>
          
          <!-- Linha dos Telefones (com ícones oficiais) -->
          <table align="right" border="0" cellpadding="0" cellspacing="0" style="margin-left: auto; border-collapse: collapse; text-align: right; font-size: 10pt; font-family: Verdana, Geneva, sans-serif; margin-top: 2px;">
            <tr>
              <td style="padding: 0; vertical-align: middle; text-align: right; color: #000000; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">
                <img src="${options.forEmailSend ? 'cid:phone-icon' : '/phone-icon.png'}" alt="Telefone" width="14" height="14" style="width: 14px; height: 14px; vertical-align: middle; margin-right: 4px; border: 0; display: inline-block;" />
                <span style="color: #000000; font-size: 10pt; font-family: Verdana, Geneva, sans-serif; vertical-align: middle;">${cleanPhone}</span>
              </td>
            </tr>
            <tr>
              <td style="padding: 2px 0 0 0; vertical-align: middle; text-align: right; color: #000000; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">
                <img src="${options.forEmailSend ? 'cid:whatsapp-icon' : '/whatsapp-icon.png'}" alt="WhatsApp" width="14" height="14" style="width: 14px; height: 14px; vertical-align: middle; margin-right: 4px; border: 0; display: inline-block;" /><a href="https://api.whatsapp.com/send?phone=55${cleanWhatsapp.replace(/\D/g, '')}" target="_blank" rel="noreferrer" style="color: #0000ee; text-decoration: underline; font-size: 10pt; font-family: Verdana, Geneva, sans-serif; vertical-align: middle; display: inline-block; white-space: nowrap;">${cleanWhatsapp.replace(/\s+/g, '&nbsp;')}</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- Espaçador Harmônico A4: Assinatura -> Linha do Rodapé Fiscal -->
    <table border="0" cellpadding="0" cellspacing="0" width="100%" style="width: 100%; border-collapse: collapse; margin: 0; padding: 0;">
      <tr>
        <td height="${a4Spacers.spacerBeforeFooter}" style="height: ${a4Spacers.spacerBeforeFooter}px; line-height: ${a4Spacers.spacerBeforeFooter}px; font-size: 1px; mso-line-height-rule: exactly;">&nbsp;</td>
      </tr>
    </table>

    <!-- Rodapé Oficial com Dados Fiscais da Infodesk -->
    <div style="border-top: 0.5pt solid #000000; padding-top: 8px; text-align: center; font-size: 10pt; font-family: Verdana, Geneva, sans-serif; font-weight: bold; line-height: 1.35; color: #000000;">
      <p style="margin: 0; font-weight: bold; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">${settings.companyName || 'Lucas Porto da Fonseca-ME'}</p>
      <p style="margin: 2px 0 0 0; font-weight: bold; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">${settings.address || 'CLSW 304 Bloco A Sala 108 – Sudoeste'} – ${settings.cityState || 'Brasília - DF'}</p>
      <p style="margin: 2px 0 0 0; font-weight: bold; font-size: 10pt; font-family: Verdana, Geneva, sans-serif;">CNPJ: ${settings.cnpj || '15.266.716/0001-02'}&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;I.E.: ${settings.stateRegistration || '07.602.330/001-92'}</p>
    </div>

  </div>
</body>
</html>`;
}

/**
 * Constrói a descrição comercial executiva e técnica completa do produto (Padrão Infodesk Store).
 * Unifica a redação comercial e especificações técnicas estruturadas (marca, modelo, P/N, NCM, voltagem, dimensões).
 */
export function buildCompleteProductDescription(item?: {
  description?: string;
  specifications?: Array<{ label: string; value: string }> | Record<string, any>;
  weight?: string;
  dimensions?: string;
  brand?: string;
  model?: string;
  modelOrCode?: string;
  partNumber?: string;
  ncm?: string;
  category?: string;
  supplier?: string;
  observation?: string;
}): string {
  if (!item) return '';

  const parts: string[] = [];

  if (item.description && item.description.trim()) {
    parts.push(item.description.trim());
  }

  const specsList: string[] = [];
  if (Array.isArray(item.specifications)) {
    item.specifications.forEach(s => {
      if (s && s.label && s.value) {
        specsList.push(`• ${s.label}: ${s.value}`);
      }
    });
  } else if (item.specifications && typeof item.specifications === 'object') {
    Object.entries(item.specifications).forEach(([k, v]) => {
      if (k && v && typeof v === 'string') {
        specsList.push(`• ${k}: ${v}`);
      }
    });
  }

  const brandVal = (item.brand || '').trim();
  if (brandVal && brandVal !== 'Genérica' && brandVal !== 'Generica' && !specsList.some(s => s.toLowerCase().includes('marca') || s.toLowerCase().includes('fabricante'))) {
    specsList.push(`• Marca: ${brandVal}`);
  }

  const modelVal = (item.model || item.modelOrCode || '').trim();
  if (modelVal && !specsList.some(s => s.toLowerCase().includes('modelo'))) {
    specsList.push(`• Modelo: ${modelVal}`);
  }

  const partVal = (item.partNumber || '').trim();
  if (partVal && !specsList.some(s => s.toLowerCase().includes('part number') || s.toLowerCase().includes('código') || s.toLowerCase().includes('sku') || s.toLowerCase().includes('ref'))) {
    specsList.push(`• Part Number / SKU: ${partVal}`);
  }

  const ncmVal = (item.ncm || '').trim();
  if (ncmVal && !specsList.some(s => s.toLowerCase().includes('ncm'))) {
    specsList.push(`• NCM Fiscal: ${ncmVal}`);
  }

  if (item.weight && item.weight.trim() && !specsList.some(s => s.toLowerCase().includes('peso'))) {
    specsList.push(`• Peso aproximado: ${item.weight.trim()}`);
  }
  if (item.dimensions && item.dimensions.trim() && !specsList.some(s => s.toLowerCase().includes('dimens'))) {
    specsList.push(`• Dimensões: ${item.dimensions.trim()}`);
  }

  if (specsList.length > 0) {
    parts.push(`Especificações Técnicas:\n${specsList.join('\n')}`);
  }

  return parts.join('\n\n').trim();
}

/**
 * Constrói a URL oficial de pesquisa interna dentro do e-commerce do fornecedor especificado.
 * Evita telas 404 de links fabricados e permite que o comprador caia diretamente nas ofertas reais daquela loja.
 */
export function buildStoreSearchUrl(supplierName: string, query: string): string {
  const cleanStore = normalizeSearchText(supplierName);
  const cleanQ = (query || '').trim();
  const encodedQ = encodeURIComponent(cleanQ);
  if (!cleanQ) return '';

  if (cleanStore.includes('compras paraguai') || cleanStore.includes('comprasparaguai')) {
    return `https://www.comprasparaguai.com.br/busca/?q=${encodedQ}`;
  }
  if (cleanStore.includes('lojas paraguai') || cleanStore.includes('lojasparaguai')) {
    return `https://www.lojasparaguai.com.br/busca?q=${encodedQ}`;
  }
  if (cleanStore.includes('mercado livre') || cleanStore.includes('mercadolivre') || cleanStore.includes('mlb')) {
    const dashed = cleanQ.replace(/[^\w\sáàâãéèêíïóôõöúçñÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇÑ-]/g, '').trim().replace(/\s+/g, '-');
    return `https://lista.mercadolivre.com.br/${encodeURIComponent(dashed)}`;
  }
  if (cleanStore.includes('kabum')) {
    return `https://www.kabum.com.br/busca/${encodedQ}`;
  }
  if (cleanStore.includes('amazon')) {
    return `https://www.amazon.com.br/s?k=${encodedQ}`;
  }
  if (cleanStore.includes('magalu') || cleanStore.includes('magazine luiza')) {
    return `https://www.magazineluiza.com.br/busca/${encodedQ}`;
  }
  if (cleanStore.includes('kalunga')) {
    return `https://www.kalunga.com.br/busca/1?q=${encodedQ}`;
  }
  if (cleanStore.includes('leroy merlin') || cleanStore.includes('leroymerlin')) {
    return `https://www.leroymerlin.com.br/search?term=${encodedQ}`;
  }
  if (cleanStore.includes('dutra maquinas') || cleanStore.includes('dutramaquinas')) {
    return `https://www.dutramaquinas.com.br/busca?busca=${encodedQ}`;
  }
  if (cleanStore.includes('loja do mecanico') || cleanStore.includes('lojadomecanico')) {
    return `https://www.lojadomecanico.com.br/busca?q=${encodedQ}`;
  }
  if (cleanStore.includes('palacio das ferramentas') || cleanStore.includes('palaciodasferramentas')) {
    return `https://www.palaciodasferramentas.com.br/busca?q=${encodedQ}`;
  }
  if (cleanStore.includes('ferramentas kennedy') || cleanStore.includes('ferramentaskennedy')) {
    return `https://www.ferramentaskennedy.com.br/busca?q=${encodedQ}`;
  }
  if (cleanStore.includes('pichau')) {
    return `https://www.pichau.com.br/search?q=${encodedQ}`;
  }
  if (cleanStore.includes('terabyte')) {
    return `https://www.terabyteshop.com.br/busca?str=${encodedQ}`;
  }
  if (cleanStore.includes('casas bahia') || cleanStore.includes('casasbahia')) {
    return `https://www.casasbahia.com.br/s?k=${encodedQ}`;
  }
  if (cleanStore.includes('ponto frio') || cleanStore.includes('pontofrio')) {
    return `https://www.pontofrio.com.br/s?k=${encodedQ}`;
  }
  if (cleanStore.includes('fast shop') || cleanStore.includes('fastshop')) {
    return `https://www.fastshop.com.br/web/s/${encodedQ}`;
  }
  if (cleanStore.includes('shopee')) {
    return `https://shopee.com.br/search?keyword=${encodedQ}`;
  }
  if (cleanStore.includes('aliexpress')) {
    return `https://pt.aliexpress.com/wholesale?SearchText=${encodedQ}`;
  }
  if (cleanStore.includes('samsung')) {
    return `https://www.samsung.com/br/search/?searchvalue=${encodedQ}`;
  }
  if (cleanStore.includes('dell')) {
    return `https://www.dell.com/pt-br/search/${encodedQ}`;
  }
  if (cleanStore.includes('apple')) {
    return `https://www.apple.com/br/search/${encodedQ}`;
  }
  if (cleanStore.includes('dufrio')) {
    return `https://www.dufrio.com.br/busca?q=${encodedQ}`;
  }
  if (cleanStore.includes('central brasil')) {
    return `https://www.centralbrasilinstrumentos.com.br/busca?q=${encodedQ}`;
  }
  if (cleanStore.includes('intelbras')) {
    return `https://www.intelbras.com/pt-br/busca?q=${encodedQ}`;
  }

  // Fallback seguro: busca direcionada no Google Shopping combinando a loja e o termo
  const targetName = supplierName && supplierName.trim() ? `${supplierName.trim()} ${cleanQ}` : cleanQ;
  return `https://www.google.com/search?q=${encodeURIComponent(targetName)}&tbm=shop`;
}

/**
 * Verifica se a URL do produto pertence ou é semanticamente consistente com o fornecedor informado.
 * Exemplo:
 *  - supplier="Compras Paraguai", url="https://samsung.com/br/..." -> FALSE (Inconsistente!)
 *  - supplier="Compras Paraguai", url="https://comprasparaguai.com.br/..." -> TRUE
 *  - supplier="Samsung", url="https://samsung.com/br/..." -> TRUE
 */
export function isUrlConsistentWithSupplier(url?: string | null, supplier?: string | null): boolean {
  if (!url || typeof url !== 'string' || !url.trim()) return false;
  const cleanUrl = url.trim().toLowerCase();
  if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) return false;

  const cleanSupp = sanitizeSupplierName(supplier);
  if (!cleanSupp) {
    // Se não há fornecedor especificado, a URL não tem conflito com fornecedor
    return true;
  }

  const detectedStore = extractStoreNameFromUrl(cleanUrl);
  if (!detectedStore) {
    try {
      const parsed = new URL(cleanUrl);
      const host = parsed.hostname.toLowerCase().replace(/^(www\.|vendas\.|loja\.|shop\.)+/, '');
      const suppNorm = normalizeSearchText(cleanSupp).replace(/\s+/g, '');
      const hostNorm = host.replace(/[^a-z0-9]/g, '');
      return hostNorm.includes(suppNorm) || suppNorm.includes(hostNorm);
    } catch {
      return false;
    }
  }

  const normSupp = normalizeSearchText(cleanSupp).replace(/\s+/g, '');
  const normDet = normalizeSearchText(detectedStore).replace(/\s+/g, '');

  if (normSupp === normDet) return true;
  if (normSupp.includes(normDet) || normDet.includes(normSupp)) return true;

  // Aliases conhecidos
  const isMagalu = (normSupp.includes('magalu') || normSupp.includes('magazineluiza')) &&
                   (normDet.includes('magalu') || normDet.includes('magazineluiza'));
  if (isMagalu) return true;

  const isML = (normSupp.includes('mercadolivre') || normSupp.includes('mlb')) &&
               (normDet.includes('mercadolivre') || normDet.includes('mlb'));
  if (isML) return true;

  const isKabum = normSupp.includes('kabum') && normDet.includes('kabum');
  if (isKabum) return true;

  const isComprasParaguai = normSupp.includes('comprasparaguai') && normDet.includes('comprasparaguai');
  if (isComprasParaguai) return true;

  const isTerabyte = normSupp.includes('terabyte') && normDet.includes('terabyte');
  if (isTerabyte) return true;

  const isPonto = (normSupp.includes('pontofrio') || normSupp.includes('ponto')) &&
                  (normDet.includes('pontofrio') || normDet.includes('ponto'));
  if (isPonto) return true;

  return false;
}

/**
 * Reconcilia e blinda o vínculo entre Fornecedor e URL de Compra em todo o sistema.
 * 1. Rejeita URLs de fabricantes hallucinados quando a oferta veio de outra loja (ex: Compras Paraguai vs Samsung).
 * 2. Se a URL fornecida for inconsistente com o fornecedor, gera fallback seguro de busca direta na loja real (evitando 404).
 * 3. Se a URL estiver ausente mas o fornecedor for conhecido, constrói a busca oficial na loja.
 * 4. Se a URL estiver presente e o fornecedor ausente, extrai o fornecedor da URL automaticamente.
 */
export function reconcileSupplierAndProductUrl(
  productName: string,
  supplier?: string | null,
  rawUrl?: string | null
): { supplier: string; sourceUrl: string; isSearchFallback: boolean } {
  let cleanSupplier = sanitizeSupplierName(supplier);
  let cleanUrl = (rawUrl || '').trim();
  if (cleanUrl && !cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
    cleanUrl = `https://${cleanUrl}`;
  }

  // 1. Se veio URL exata de produto válida, analisa se a loja coincide
  if (cleanUrl && isExactProductUrl(cleanUrl)) {
    const storeFromUrl = extractStoreNameFromUrl(cleanUrl);

    // Se não havia fornecedor, o fornecedor se torna a loja detectada na URL
    if (!cleanSupplier) {
      cleanSupplier = storeFromUrl;
      return { supplier: cleanSupplier, sourceUrl: cleanUrl, isSearchFallback: false };
    }

    // Se já havia fornecedor, valida a consistência
    if (isUrlConsistentWithSupplier(cleanUrl, cleanSupplier)) {
      return { supplier: cleanSupplier, sourceUrl: cleanUrl, isSearchFallback: false };
    }

    // INCONSISTÊNCIA DETECTADA!
    // A URL aponta para um domínio diferente do fornecedor indicado (ex: Compras Paraguai vs samsung.com)
    // Descartamos a URL inconsistente e geramos a busca na loja real do fornecedor
    const storeSearchUrl = buildStoreSearchUrl(cleanSupplier, productName);
    return { supplier: cleanSupplier, sourceUrl: storeSearchUrl, isSearchFallback: true };
  }

  // 2. Se a URL não for de produto exato (ex: link de busca/listagem da loja como lista.mercadolivre.com.br),
  // mas ainda assim for uma URL válida consistente com a loja (ou se o fornecedor estava em branco)
  if (cleanUrl) {
    const storeFromUrl = extractStoreNameFromUrl(cleanUrl);
    if (!cleanSupplier && storeFromUrl) {
      cleanSupplier = storeFromUrl;
    }
    if (cleanSupplier && isUrlConsistentWithSupplier(cleanUrl, cleanSupplier)) {
      return { supplier: cleanSupplier, sourceUrl: cleanUrl, isSearchFallback: true };
    }
  }

  // 3. Se a URL estiver vazia ou inconsistente, mas tivermos o fornecedor
  if (cleanSupplier) {
    const storeSearchUrl = buildStoreSearchUrl(cleanSupplier, productName);
    return { supplier: cleanSupplier, sourceUrl: storeSearchUrl, isSearchFallback: true };
  }

  // 4. Se nenhum dos dois estiver disponível
  return { supplier: '', sourceUrl: cleanUrl || '', isSearchFallback: false };
}

/**
 * Constrói ou refina um link de compra direto para e-commerce.
 * Reconcilia fornecedor e URL com tolerância zero a links cruzados e páginas 404.
 */
export function buildDirectPurchaseUrl(
  productName: string,
  preferredStoreUrl?: string,
  preferredSupplier?: string
): { url: string; store: string } {
  const reconciled = reconcileSupplierAndProductUrl(productName, preferredSupplier, preferredStoreUrl);
  return {
    url: reconciled.sourceUrl,
    store: reconciled.supplier
  };
}

/**
 * Normaliza textos para buscas insensíveis a acentuação, cedilha e maiúsculas/minúsculas.
 * Ex: "Cotação" -> "cotacao", "MEMÓRIA" -> "memoria", "Preço" -> "preco"
 */
export function normalizeSearchText(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[çÇ]/g, 'c')
    .toLowerCase()
    .trim();
}

/**
 * Normaliza o código da proposta removendo acentos, caracteres invisíveis e padronizando maiúsculas.
 * Ex: "Inframérica 290926-4" -> "INFRAMERICA 290926-4"
 */
export function normalizeQuoteCode(code?: string | null): string {
  if (!code) return '';
  return code
    .toString()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase();
}

/**
 * Compara se duas propostas representam o mesmo registro no sistema (por ID ou Código normalizado com tolerância a acentos).
 */
export function isSameQuote(
  q1?: { id?: string | null; code?: string | null } | null,
  q2?: { id?: string | null; code?: string | null } | null
): boolean {
  if (!q1 || !q2) return false;
  const id1 = (q1.id || '').trim();
  const id2 = (q2.id || '').trim();
  if (id1 && id2 && id1 === id2) return true;

  const c1 = normalizeQuoteCode(q1.code);
  const c2 = normalizeQuoteCode(q2.code);
  if (c1 && c2 && c1 === c2) return true;

  if (id1 && c2 && normalizeQuoteCode(id1) === c2) return true;
  if (id2 && c1 && normalizeQuoteCode(id2) === c1) return true;

  return false;
}

/**
 * Gera o HTML formal do e-mail quando a proposta é enviada exclusivamente como PDF anexo.
 * Contém o cabeçalho Infodesk, identificação do cliente com favicon/logo, mensagem formal de encaminhamento,
 * resumo das condições comerciais principais e banner indicando o anexo oficial em PDF.
 */
export function generatePdfOnlyEmailHtml(
  quote: any,
  settings: any,
  options: { forEmailSend?: boolean; clientLogoUrl?: string; customMessage?: string } = {}
): string {
  const clientCompanyFormatted = escapeHtml(formatCompanyPrefix(quote.clientCompany));
  const contactPersonFormatted = escapeHtml(formatContactPerson(quote.contactPerson));
  const cleanPhone = escapeHtml((settings.phone || '61 3033-5373').replace(/[()]/g, '').trim());
  const cleanWhatsapp = escapeHtml((settings.whatsapp || '61 9 9627-2630').replace(/[()]/g, '').trim());
  const cleanRawWhatsapp = (settings.whatsapp || '61 9 9627-2630').replace(/\D/g, '');
  const logoImageSrc = options.forEmailSend ? 'cid:infodesk-logo' : '/infodesk-logo.png';
  const formattedTotal = Number(quote.totalAmount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const validityText = formatProposalValidityText(quote.validityDays);

  const customText = options.customMessage
    ? options.customMessage
        .split(/\r?\n\r?\n/)
        .map(p => `<p style="margin: 0 0 12px 0; text-align: justify; line-height: 1.5; color: #1e293b;">${escapeHtml(p).replace(/\r?\n/g, '<br/>')}</p>`)
        .join('')
    : `<p style="margin: 0 0 12px 0; text-align: justify; line-height: 1.5; color: #1e293b;">Em atenção à solicitação de Vossa Senhoria, temos a satisfação de encaminhar em anexo a nossa Proposta Comercial em formato PDF referente ao fornecimento dos materiais e equipamentos solicitados.</p>`;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Proposta Comercial ${escapeHtml(quote.code || '')} — Infodesk</title>
</head>
<body style="margin: 0; padding: 24px; background-color: #ffffff; font-family: Verdana, Geneva, sans-serif; font-size: 10pt; line-height: 1.45; color: #000000;">
  <table border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 680px; margin: 0 auto; background-color: #ffffff; font-family: Verdana, Geneva, sans-serif;">
    <tr>
      <td>
        <!-- Cabeçalho Infodesk -->
        <table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom: 24px;">
          <tr>
            <td align="left">
              <img src="${logoImageSrc}" alt="Infodesk" width="220" style="width: 220px; height: auto; display: block; border: 0;" />
            </td>
          </tr>
        </table>

        <!-- Destinatário com Ícone/Logo -->
        <table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom: 22px;">
          <tr>
            ${options.clientLogoUrl ? `
              <td width="48" valign="middle" align="center" style="width: 48px; padding-right: 14px; vertical-align: middle;">
                <img src="${options.clientLogoUrl}" alt="${clientCompanyFormatted}" width="42" height="42" style="width: 42px; height: 42px; max-width: 42px; max-height: 42px; object-fit: contain; display: block; border: 0;" />
              </td>
            ` : ''}
            <td valign="middle" style="line-height: 1.4; font-size: 11pt;">
              <div style="font-weight: bold; color: #000000; font-size: 11pt;">${clientCompanyFormatted}</div>
              <div style="font-weight: bold; color: #000000; font-size: 11pt;">${contactPersonFormatted}</div>
              ${quote.clientEmail ? `<div style="font-size: 8.5pt; font-weight: bold; margin-top: 4px; color: #000000;">E-mail: <a href="mailto:${(quote.clientEmail || '').toLowerCase()}" style="color: #0000ee; text-decoration: underline;">${(quote.clientEmail || '').toLowerCase()}</a></div>` : ''}
            </td>
          </tr>
        </table>

        <!-- Mensagem de Encaminhamento -->
        <div style="font-size: 10pt; color: #1e293b; margin-bottom: 20px;">
          ${customText}
        </div>

        <!-- Banner de Destaque do Anexo PDF -->
        <table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-bottom: 24px; background-color: #f8fafc; border: 1.5px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
          <tr>
            <td style="padding: 16px 20px;">
              <table border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td width="36" valign="middle" style="width: 36px; vertical-align: middle;">
                    <span style="font-size: 24px;">📎</span>
                  </td>
                  <td valign="middle" style="vertical-align: middle;">
                    <div style="font-size: 11pt; font-weight: bold; color: #0f172a;">Documento Oficial Anexo em PDF</div>
                    <div style="font-size: 9pt; color: #64748b; margin-top: 2px;">
                      Proposta Comercial nº <strong>${escapeHtml(quote.code || 'Infodesk')}</strong> • Contém a relação completa de itens, fotos, especificações técnicas e valores.
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Resumo das Condições Comerciais -->
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-top: 14px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 9.5pt; line-height: 1.6; color: #334155;">
                <tr>
                  <td width="50%" style="padding: 3px 0;"><strong>Valor Total:</strong> R$ ${formattedTotal}</td>
                  <td width="50%" style="padding: 3px 0;"><strong>Condições de Pagto:</strong> ${escapeHtml(quote.paymentTerms || 'Faturado.')}</td>
                </tr>
                <tr>
                  <td style="padding: 3px 0;"><strong>Prazo de Entrega:</strong> ${escapeHtml(quote.deliveryDays || 'Pronta Entrega')}</td>
                  <td style="padding: 3px 0;"><strong>Validade da Proposta:</strong> ${escapeHtml(validityText)}</td>
                </tr>
                <tr>
                  <td colspan="2" style="padding: 3px 0;"><strong>Garantia:</strong> ${escapeHtml(quote.warrantyTerms || '06 meses')}</td>
                </tr>
              </table>
            </td>
          </tr>
        </table>

        <!-- Parágrafo de Encerramento -->
        <p style="margin: 0 0 20px 0; font-size: 10pt; line-height: 1.5; color: #1e293b;">
          Permanecemos à inteira disposição de Vossa Senhoria para quaisquer esclarecimentos técnicos ou negociações.
        </p>

        <!-- Assinatura Oficial -->
        <table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin-top: 24px; margin-bottom: 28px;">
          <tr>
            <td align="left" style="font-size: 10pt; line-height: 1.45; color: #000000;">
              <div style="color: #64748b; font-size: 9pt;">Atenciosamente,</div>
              <div style="font-weight: bold; font-size: 10.5pt; margin-top: 4px;">${escapeHtml(settings.representativeName || 'Lucas Porto')}</div>
              <div style="font-size: 9pt; color: #475569;">${escapeHtml(settings.tradeName || 'Infodesk')} — Informática & Tecnologia</div>
              <div style="font-size: 9pt; color: #475569; margin-top: 4px;">
                Telefone: ${cleanPhone} &nbsp;|&nbsp; WhatsApp: <a href="https://api.whatsapp.com/send?phone=55${cleanRawWhatsapp}" style="color: #0000ee; text-decoration: underline;">${cleanWhatsapp}</a>
              </div>
            </td>
          </tr>
        </table>

        <!-- Rodapé Fiscal -->
        <table border="0" cellpadding="0" cellspacing="0" width="100%" style="border-top: 0.5pt solid #cbd5e1; padding-top: 10px; font-size: 8.5pt; color: #64748b; text-align: center;">
          <tr>
            <td align="center">
              <div><strong>${escapeHtml(settings.companyName || 'Lucas Porto da Fonseca ME')}</strong></div>
              <div>${escapeHtml(settings.address || 'CLSW 304 Bloco A Sala 108 – Sudoeste')} – ${escapeHtml(settings.cityState || 'Brasília - DF')}</div>
              <div style="margin-top: 2px;">CNPJ: ${escapeHtml(settings.cnpj || '15.266.716/0001-02')} &nbsp;&nbsp;•&nbsp;&nbsp; I.E.: ${escapeHtml(settings.stateRegistration || '07.602.330/001-92')}</div>
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;
}

export { 
  resolveProductModelAndPartNumber, 
  extractModelAndPartNumberFromText, 
  generateFallbackProductCode,
  KNOWN_BRANDS 
};

