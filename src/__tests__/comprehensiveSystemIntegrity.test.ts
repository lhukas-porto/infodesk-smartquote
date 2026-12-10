import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import {
  isSyntheticConsolidatedItem,
  areOnlySyntheticConsolidatedItems,
  healAndRecoverQuote
} from '../services/quoteHealingService';
import {
  deduplicateDirectPurchases,
  sanitizeDraftQuote,
  doesQuoteNeedDraftSanitization
} from '../utils/storage';
import {
  calculateCommercialUnitPrice,
  calculateMarkupFromUnitPrice,
  recalculateQuoteTotals
} from '../services/pricingEngine';
import { normalizeToOfficialCategory } from '../utils/aiEmailParser';
import { extractQuoteItemsWithAI } from '../services/multiItemExtractorService';
import { ProcurementItem, Quote, QuoteItem } from '../types';

async function runSuite() {
  console.log('\n🧪 Iniciando Suíte de Integridade Completa do Sistema (Todos os Setores)...');

  // 1. Itens sintéticos consolidados nunca devem mascarar itens reais
  const syntheticItem: QuoteItem = {
    id: 'item-healed-123',
    itemNumber: 1,
    name: 'Plantas',
    description: 'Item consolidado da proposta: Plantas',
    quantity: 1,
    unit: 'Un.',
    costPrice: 1021.38,
    markupPercent: 25.16,
    taxPercent: 9.1,
    unitPrice: 1408,
    totalPrice: 1408,
    showImage: false
  };
  assert.strictEqual(isSyntheticConsolidatedItem(syntheticItem), true);
  assert.strictEqual(areOnlySyntheticConsolidatedItems([syntheticItem]), true);

  const realItem: QuoteItem = {
    id: 'real-1',
    itemNumber: 1,
    name: 'Planta artificial Ficus Lyrata com vaso preto',
    description: '',
    quantity: 1,
    unit: 'Un.',
    costPrice: 70,
    markupPercent: 35,
    taxPercent: 9.1,
    unitPrice: 107,
    totalPrice: 107,
    showImage: true
  };
  assert.strictEqual(isSyntheticConsolidatedItem(realItem), false);
  assert.strictEqual(areOnlySyntheticConsolidatedItems([syntheticItem, realItem]), false);

  const healedRes = await healAndRecoverQuote({
    id: 'q-plantas',
    code: 'PL-01',
    subject: 'Plantas',
    clientCompany: 'Cliente Teste',
    contactPerson: 'Comprador',
    clientEmail: 'teste@cliente.com',
    clientPhone: '',
    city: 'Brasília',
    openingText: 'Prezado cliente,',
    createdAt: '2026-12-09T10:00:00.000Z',
    date: '09 de dezembro de 2026',
    validityDays: '05 (cinco) dias',
    paymentTerms: 'Faturado',
    deliveryDays: '10 dias',
    warrantyTerms: '6 meses',
    items: [],
    totalCost: 1021.38,
    totalProfit: 257.22,
    totalAmount: 1408,
    averageMargin: 25.16,
    status: 'sent'
  });
  assert.strictEqual(healedRes.healed, true);
  assert.strictEqual(healedRes.source, 'financial_reconstitution');
  assert.strictEqual(areOnlySyntheticConsolidatedItems(healedRes.quote.items), true);
  console.log('✅ 1. Proteção contra sobrescrita por item sintético validada.');

  // 2. Deduplicação de Compras Diretas Avulsas (elimina clones idênticos, preserva itens distintos)
  const clones: ProcurementItem[] = [
    {
      id: '11111111-1111-4111-8111-111111111111',
      itemId: '11111111-1111-4111-8111-111111111111',
      quoteId: 'direct_purchases',
      quoteCode: 'COMPRA DIRETA',
      clientCompany: 'Ao CNC',
      name: 'Microfone sem fio Hollyland Lark M2S',
      quantity: 2,
      unit: 'Un.',
      quotedCostPrice: 772.69,
      quotedUnitPrice: 1100,
      quotedTotalPrice: 2200,
      supplier: 'Shopee',
      purchaseStatus: 'pending',
      taxPercent: 9.1,
      approvedAt: '2026-10-08T10:00:00.000Z',
      isDirectPurchase: true
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      itemId: '22222222-2222-4222-8222-222222222222',
      quoteId: 'direct_purchases',
      quoteCode: 'COMPRA DIRETA',
      clientCompany: 'Ao CNC',
      name: 'Microfone sem fio Hollyland Lark M2S',
      quantity: 2,
      unit: 'Un.',
      quotedCostPrice: 772.69,
      quotedUnitPrice: 1100,
      quotedTotalPrice: 2200,
      supplier: 'Shopee',
      purchaseStatus: 'purchased',
      actualCostPrice: 1500,
      taxPercent: 9.1,
      approvedAt: '2026-10-08T10:00:00.000Z',
      isDirectPurchase: true
    }
  ];
  const removedCloneIds: string[] = [];
  const dedupedDirect = deduplicateDirectPurchases(clones, removedCloneIds);
  assert.strictEqual(dedupedDirect.length, 1, 'Clones idênticos de compra avulsa devem ser reduzidos a 1');
  assert.strictEqual(dedupedDirect[0].purchaseStatus, 'purchased', 'Versão comprada deve vencer sobre pendente');
  assert.deepStrictEqual(removedCloneIds, ['11111111-1111-4111-8111-111111111111']);
  console.log('✅ 2. Deduplicação inteligente de compras avulsas e prioridade purchased validadas.');

  // 3. Engine de Preços, Dólar e Itens Opcionais
  const unitP = calculateCommercialUnitPrice(100, 10, 30, 10);
  const backMarkup = calculateMarkupFromUnitPrice(unitP, 100, 10, 10);
  assert.ok(Math.abs(backMarkup - 30) < 0.15, `Markup reverso esperado ~30, obtido ${backMarkup}`);

  const totals = recalculateQuoteTotals([
    { ...realItem, quantity: 2, costPrice: 100, shippingCost: 0, taxPercent: 10, markupPercent: 30, unitPrice: 150, totalPrice: 300, isOptional: false },
    { ...realItem, id: 'opt-1', quantity: 1, costPrice: 500, shippingCost: 0, taxPercent: 10, markupPercent: 30, unitPrice: 800, totalPrice: 800, isOptional: true }
  ]);
  assert.strictEqual(totals.totalAmount, 300, 'Itens opcionais não podem somar no totalAmount');
  assert.strictEqual(totals.totalCost, 200, 'Itens opcionais não podem somar no totalCost');
  console.log('✅ 3. Cálculos de preço, markup reverso e isolamento de opcionais validados.');

  // 4. Sanitização de Rascunho (sem dados residuais de compra/aprovação)
  const dirtyDraft: Quote = {
    id: 'quote-dirty',
    code: 'TEST-01',
    subject: 'Teste Sanitização',
    clientCompany: 'Empresa Teste',
    contactPerson: 'João',
    clientEmail: 'joao@empresa.com',
    clientPhone: '',
    city: 'Brasília',
    openingText: 'Prezado cliente,',
    createdAt: '2026-12-10T10:00:00.000Z',
    date: '10 de dezembro de 2026',
    validityDays: '05 (cinco) dias',
    paymentTerms: 'Faturado',
    deliveryDays: '10 dias',
    warrantyTerms: '6 meses',
    status: 'draft',
    sentAt: '2026-12-01T10:00:00.000Z',
    approvedAt: '2026-12-01T10:00:00.000Z',
    clientOrderNumber: 'OC-999',
    items: [{ ...realItem, approved: true, purchaseStatus: 'purchased', actualCostPrice: 50 }],
    totalCost: 70,
    totalProfit: 27,
    totalAmount: 107,
    averageMargin: 35
  };
  assert.strictEqual(doesQuoteNeedDraftSanitization(dirtyDraft), true);
  const cleanDraft = sanitizeDraftQuote(dirtyDraft);
  assert.strictEqual(cleanDraft.sentAt, undefined);
  assert.strictEqual(cleanDraft.approvedAt, undefined);
  assert.strictEqual(cleanDraft.clientOrderNumber, undefined);
  assert.strictEqual(cleanDraft.items[0].purchaseStatus, undefined);
  console.log('✅ 4. Sanitização de rascunhos com resíduos de compra/envio validada.');

  // 5. Categorização Oficial (apenas as 15 categorias do AGENTS.md)
  const officialCategories = new Set([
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
  ]);
  for (const raw of ['Armazenamento & SSDs', 'Ferramentas Elétricas', 'Refrigeração', 'Cabos HDMI', 'Desconhecida XYZ']) {
    const normalized = normalizeToOfficialCategory(raw);
    assert.ok(officialCategories.has(normalized), `Categoria '${normalized}' fora das 15 oficiais`);
  }
  console.log('✅ 5. Padronização das 15 categorias oficiais validada.');

  // 6. Multi-Item Extractor seguro em ambiente Node (sem localStorage)
  const extracted = await extractQuoteItemsWithAI('2 UN Cabo HDMI 2.0 3m\n5 UN Mouse sem fio Logitech');
  assert.ok(extracted.items.length >= 2, 'Deve extrair múltiplos itens no fallback sem localStorage');
  console.log('✅ 6. Multi-Item Extractor sem ReferenceError de localStorage validado.');

  // 7. Auditoria estática de conformidade: 0 placeholders nos componentes UI
  const componentsDir = path.resolve(process.cwd(), 'src/components');
  const componentFiles = fs.readdirSync(componentsDir).filter(f => f.endsWith('.tsx'));
  for (const file of componentFiles) {
    const content = fs.readFileSync(path.join(componentsDir, file), 'utf-8');
    assert.ok(!/placeholder\s*=\s*["'{]/.test(content), `Proibido usar placeholder= em ${file}`);
  }
  console.log(`✅ 7. Zero atributos placeholder= confirmados em todos os ${componentFiles.length} componentes UI.`);

  // 8. Integridade do SQL save_quote_atomic (sem colunas desalinhadas em schema.sql)
  const schemaSql = fs.readFileSync(path.resolve(process.cwd(), 'supabase/schema.sql'), 'utf-8');
  assert.ok(schemaSql.includes('dollar_price'), 'schema.sql deve incluir dollar_price em save_quote_atomic');
  assert.ok(schemaSql.includes('client_order_number'), 'schema.sql deve incluir client_order_number em save_quote_atomic');
  console.log('✅ 8. Integridade do script SQL save_quote_atomic validada.');

  console.log('\n🎉 TODOS OS TESTES DA SUÍTE DE INTEGRIDADE PASSARAM COM 100% DE SUCESSO!\n');
}

runSuite().catch(err => {
  console.error('❌ Falha na suíte de integridade:', err);
  process.exit(1);
});
