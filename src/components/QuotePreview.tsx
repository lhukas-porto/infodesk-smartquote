import { reportError } from '../services/errorReporter';
import React, { useRef, useState, useEffect, useMemo } from 'react';
import { 
  Printer, 
  Send, 
  ArrowLeft, 
  Copy, 
  Check,
  Download,
  FileSpreadsheet
} from 'lucide-react';
import { CompanySettings, Quote } from '../types';
import { 
  formatCompanyPrefix, 
  formatContactPerson, 
  extractDeliveryExceptionDetails, 
  formatProposalValidityText,
  shouldDisplayShippingInProposal,
  calculateA4ProposalSpacers
} from '../utils/aiEmailParser';
import { resolveCompanyCandidates } from '../utils/companyLogoResolver';
import { findMatchingClientCompany } from '../utils/clientLogoEmailHelper';

interface QuotePreviewProps {
  quote: Quote;
  settings: CompanySettings;
  onBackToEdit: () => void;
  onSendEmail: (logoUrl?: string) => void;
  sourceTab?: 'builder' | 'history' | 'purchases' | 'dashboard';
  isEmailModalOpen?: boolean;
}

export const QuotePreview: React.FC<QuotePreviewProps> = ({
  quote,
  settings,
  onBackToEdit,
  onSendEmail,
  sourceTab = 'builder',
  isEmailModalOpen = false
}) => {
  const documentRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const a4Spacers = useMemo(() => calculateA4ProposalSpacers(quote, settings), [quote, settings]);
  const [downloadingDoc, setDownloadingDoc] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isEmailModalOpen) return;
        e.preventDefault();
        onBackToEdit();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onBackToEdit, isEmailModalOpen]);

  const cleanPhone = (settings.phone || '61 3033-5373').replace(/[()]/g, '').trim();
  const cleanWhatsapp = (settings.whatsapp || '61 9 9627-2630').replace(/[()]/g, '').trim();

  const getResolvedOpeningText = (openingText?: string, defaultText?: string) => {
    const fallback = 'Em atenção à solicitação de Vossa Senhoria, temos a grata satisfação de submeter à apreciação a nossa proposta de preços para fornecimento dos produtos relacionados a seguir:';
    const chosen = (openingText && openingText.trim()) || (defaultText && defaultText.trim()) || fallback;
    if (chosen === 'Em atenção...' || chosen === 'Em atenção' || chosen.length < 15 || chosen.startsWith('Em atenção ao que foi solicitado')) {
      return fallback;
    }
    return chosen;
  };

  const handlePrint = () => {
    window.print();
  };

  // Resolução da Logo do Cliente para exibição elegante no bloco de destinatário (Opção 2)
  const clientLogoCandidates = React.useMemo(() => {
    const list: string[] = [];

    // 1. Prioriza o ícone oficial salvo no cadastro da empresa (para refletir alterações imediatas em todas as propostas)
    const registered = findMatchingClientCompany(quote.clientCompany);
    if (registered?.logoUrl && registered.logoUrl.trim()) {
      list.push(registered.logoUrl.trim());
    }

    // 2. Fallback para logoUrl salva na proposta
    if (quote.clientLogoUrl && quote.clientLogoUrl.trim()) {
      list.push(quote.clientLogoUrl.trim());
    }

    const effectiveWebsite = registered?.website;
    const effectiveLogoUrl = registered?.logoUrl || quote.clientLogoUrl;
    const effectiveContacts = (registered?.contacts && registered.contacts.length > 0)
      ? registered.contacts
      : (quote.clientEmail ? [{ id: 'quote-ct', name: quote.contactPerson || '', email: quote.clientEmail, phone: quote.clientPhone || '' }] : []);

    const resolved = resolveCompanyCandidates({
      name: quote.clientCompany,
      website: effectiveWebsite,
      logoUrl: effectiveLogoUrl,
      contacts: effectiveContacts
    });

    list.push(...resolved);

    return Array.from(new Set(list.filter(Boolean)));
  }, [quote.clientCompany, quote.clientEmail, quote.clientPhone, quote.contactPerson, quote.clientLogoUrl]);

  const [clientLogoIndex, setClientLogoIndex] = useState(0);

  useEffect(() => {
    setClientLogoIndex(0);
  }, [quote.clientCompany, quote.clientEmail, quote.clientLogoUrl]);

  const currentClientLogo = clientLogoCandidates[clientLogoIndex];

  const handleDownloadDoc = async () => {
    try {
      setDownloadingDoc(true);
      const { exportQuoteToWord } = await import('../utils/wordExport');
      await exportQuoteToWord(quote, settings);
    } catch (err) {
      console.error('Erro ao gerar proposta em Word:', err);
      reportError('Falha ao gerar proposta em Word (.docx)', err, 'QuotePreview - handleDownloadDoc');
      alert('Não foi possível gerar o arquivo Word (.docx). Por favor, tente novamente.');
    } finally {
      setDownloadingDoc(false);
    }
  };

  const handleCopyToClipboard = () => {
    const text = `PROPOSTA COMERCIAL — INFODESK\n\n` +
      `Ao ${quote.clientCompany}\n` +
      (quote.contactPerson ? `${formatContactPerson(quote.contactPerson)}\n` : '') +
      `E-mail: ${quote.clientEmail}\n\n` +
      `${getResolvedOpeningText(quote.openingText, settings.defaultOpeningText)}\n\n` +
      quote.items.filter(i => !i.isOptional).map(i => `${i.itemNumber}. ${i.name} | Qtd: ${i.quantity} ${i.unit} | Unit: R$ ${Number(i.unitPrice || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | Total: R$ ${Number(i.totalPrice || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join('\n') +
      `\n\nTotal Geral: R$ ${quote.totalAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\n\n` +
      `Condições Gerais:\n` +
      `- Validade: ${formatProposalValidityText(quote.validityDays)}\n` +
      `- Pagamento: ${quote.paymentTerms}\n` +
      `- Prazo de Entrega: ${quote.deliveryDays}\n` +
      `- Garantia: ${quote.warrantyTerms}\n` +
      (shouldDisplayShippingInProposal(quote) && quote.shippingTerms ? `- ${quote.shippingTerms.toLowerCase().startsWith('frete') ? quote.shippingTerms : `Frete: ${quote.shippingTerms}`}\n` : '') +
      (() => {
        const clean = (quote.observations || quote.notes || '').trim().replace(/^(obs(\.|ervação|ervações)?\s*:\s*)/i, '').trim();
        return clean ? `- *Obs: ${clean}*\n\n` : '\n';
      })() +
      `${quote.city || (settings.cityState ? settings.cityState.split('-')[0].trim() : 'Brasília')}, ${quote.date}.\n\n` +
      `${settings.representativeName}\n` +
      `Tel: ${cleanPhone} / WhatsApp: ${cleanWhatsapp}\n` +
      `${settings.companyName}\n` +
      `${settings.address} – ${settings.cityState}\n` +
      `CNPJ: ${settings.cnpj}  I.E.: ${settings.stateRegistration}`;

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 print:space-y-0 print:m-0 print:p-0">
      
      {/* Top Action Toolbar (Hidden during Print) */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        <button
          onClick={onBackToEdit}
          className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 rounded-xl text-xs font-semibold transition cursor-pointer active:scale-95"
          title="Voltar à tela anterior"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>
            {sourceTab === 'history' 
              ? 'Voltar ao Histórico' 
              : sourceTab === 'purchases' 
                ? 'Voltar a Compras' 
                : sourceTab === 'dashboard'
                  ? 'Voltar ao Dashboard'
                  : 'Voltar à Cotação'}
          </span>

        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleCopyToClipboard}
            className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-medium transition"
            title="Copiar texto puro para WhatsApp"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copiado!' : 'Copiar Texto'}</span>
          </button>

          <button
            onClick={handleDownloadDoc}
            disabled={downloadingDoc}
            className="flex items-center gap-1.5 px-3 py-2 border border-blue-200 bg-blue-50/50 hover:bg-blue-100/60 text-blue-700 rounded-xl text-xs font-semibold transition"
            title="Baixar proposta comercial oficial em Microsoft Word (.docx)"
          >
            <Download className="w-3.5 h-3.5 text-blue-600" />
            <span>{downloadingDoc ? 'Gerando Word...' : 'Exportar Word (.docx)'}</span>
          </button>

          <button
            onClick={async () => {
              try {
                const { exportCostSheetToExcel } = await import('../utils/excelExport');
                await exportCostSheetToExcel(quote);
              } catch (err) {
                console.error('Erro ao exportar planilha Excel:', err);
                reportError('Falha ao exportar planilha Excel (.xlsx)', err, 'QuotePreview - handleDownloadExcel');
              }
            }}
            className="flex items-center gap-1.5 px-3 py-2 border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded-xl text-xs font-bold transition shadow-2xs active:scale-95"
            title="Baixar planilha de custos e precificação detalhada no Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Exportar Excel (.xlsx)</span>
          </button>

          <button
            onClick={async () => {
              try {
                setDownloadingPdf(true);
                const { downloadQuotePdf } = await import('../utils/pdfExport');
                await downloadQuotePdf(quote, settings, currentClientLogo);
              } catch (err) {
                console.error('Erro ao gerar PDF da proposta:', err);
                reportError('Falha ao exportar PDF oficial', err, 'QuotePreview - downloadQuotePdf');
                alert('Não foi possível gerar o PDF. Você também pode usar a opção Imprimir / PDF.');
              } finally {
                setDownloadingPdf(false);
              }
            }}
            disabled={downloadingPdf}
            className="flex items-center gap-1.5 px-3 py-2 border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-800 rounded-xl text-xs font-bold transition shadow-2xs active:scale-95 cursor-pointer disabled:opacity-50"
            title="Baixar proposta comercial oficial em PDF idêntica ao e-mail com fotos e formatação exata"
          >
            <Download className="w-3.5 h-3.5 text-sky-600" />
            <span>{downloadingPdf ? 'Gerando PDF...' : 'Exportar PDF'}</span>
          </button>

          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-medium transition"
            title="Imprimir ou Salvar em PDF"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir / PDF</span>
          </button>

          <button
            onClick={() => onSendEmail(currentClientLogo)}
            className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-semibold shadow-sm shadow-blue-500/20 transition"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Enviar ao Cliente</span>
          </button>
        </div>
      </div>

      {/* Visual Proposal Page (Identical replica of Infodesk's official document) */}
      <div className="flex justify-start sm:justify-center overflow-x-auto max-w-full pb-8 print:block print:w-full print:m-0 print:p-0">
        <div 
          ref={documentRef}
          id="quote-preview-document"
          className={`print-page ${a4Spacers.estimatedPageCount <= 1 ? 'is-single-page' : 'is-multi-page'} bg-white text-black w-full shadow-2xl rounded-sm border border-slate-200 flex flex-col`}
          style={{ 
            fontFamily: 'Verdana, Geneva, sans-serif',
            width: '21cm',
            minHeight: '29.7cm',
            maxWidth: '21cm',
            boxSizing: 'border-box',
            paddingTop: '0.75cm',
            paddingRight: '1.32cm',
            paddingBottom: '0.45cm',
            paddingLeft: '2.0cm'
          }}
        >
          {/* Main Top & Center Content */}
          <div className="flex-1 flex flex-col">
            {/* Header with Original Infodesk Logo */}
            <div className="mb-6 text-left">
              <img 
                src="/infodesk-logo.png" 
                alt="Infodesk" 
                className="object-contain"
                style={{ width: '8.56cm', height: '2.08cm' }}
              />
            </div>

            {/* Client Destination Info */}
            <div 
              className="text-black mb-5 flex items-center gap-4"
              style={{ fontFamily: 'Verdana, Geneva, sans-serif' }}
            >
              {currentClientLogo && clientLogoIndex < clientLogoCandidates.length && (
                <div 
                  className="w-14 h-14 flex items-center justify-center shrink-0"
                  style={{ width: '1.45cm', height: '1.45cm' }}
                >
                  <img
                    key={currentClientLogo}
                    src={currentClientLogo}
                    alt={quote.clientCompany || 'Cliente'}
                    className="w-full h-full object-contain"
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      if (img.naturalWidth <= 3 || img.naturalHeight <= 3) {
                        setClientLogoIndex(prev => prev + 1);
                      }
                    }}
                    onError={() => setClientLogoIndex(prev => prev + 1)}
                  />
                </div>
              )}
              <div className="flex-1">
                <p 
                  className="font-bold text-black tracking-normal"
                  style={{ fontFamily: 'Verdana, Geneva, sans-serif', fontSize: '12pt', lineHeight: '1.5', fontWeight: 'bold' }}
                >
                  {formatCompanyPrefix(quote.clientCompany)}
                </p>
                <p 
                  className="font-bold text-black tracking-normal"
                  style={{ fontFamily: 'Verdana, Geneva, sans-serif', fontSize: '12pt', lineHeight: '1.5', fontWeight: 'bold' }}
                >
                  {formatContactPerson(quote.contactPerson)}
                </p>
                <p 
                  className="text-black font-bold"
                  style={{ fontFamily: 'Verdana, Geneva, sans-serif', fontSize: '8pt', lineHeight: '1.35', fontWeight: 'bold', marginTop: '4px' }}
                >
                  E-mail: <a href={`mailto:${(quote.clientEmail || '').toLowerCase()}`} className="text-[#0000ff] underline font-bold" style={{ fontSize: '8pt', fontWeight: 'bold' }}>{(quote.clientEmail || '').toLowerCase()}</a>
                </p>
                {quote.clientPhone && (
                  <p 
                    className="text-black font-bold"
                    style={{ fontFamily: 'Verdana, Geneva, sans-serif', fontSize: '8pt', lineHeight: '1.35', fontWeight: 'bold', marginTop: '2px' }}
                  >
                    Telefone: <span className="font-bold" style={{ fontSize: '8pt', fontWeight: 'bold' }}>{quote.clientPhone}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Opening Paragraph */}
            <p 
              className="text-justify text-black mb-5"
              style={{ fontFamily: 'Verdana, Geneva, sans-serif', fontSize: '9pt', textAlign: 'justify', lineHeight: '1.35', textIndent: '1.25cm' }}
            >
              {getResolvedOpeningText(quote.openingText, settings.defaultOpeningText)}
            </p>

            {/* Product Items Table */}
            <div className="mb-5">
              <table 
                className="w-full text-left border-collapse"
                style={{ fontFamily: 'Verdana, Geneva, sans-serif', fontSize: '10pt', maxWidth: '18.52cm' }}
              >
                <thead>
                  <tr className="font-bold text-black">
                    <th className="p-1.5 text-center font-bold whitespace-nowrap" style={{ fontSize: '10pt', fontWeight: 'bold', border: '0.5pt solid #000000', width: '6%' }}>Item</th>
                    <th className="p-1.5 text-center font-bold" style={{ fontSize: '10pt', fontWeight: 'bold', border: '0.5pt solid #000000', width: '46%' }}>Descrição do Produto</th>
                    <th className="p-1.5 text-center font-bold whitespace-nowrap" style={{ fontSize: '10pt', fontWeight: 'bold', border: '0.5pt solid #000000', width: '6%' }}>Qtd.</th>
                    <th className="p-1.5 text-center font-bold whitespace-nowrap" style={{ fontSize: '10pt', fontWeight: 'bold', border: '0.5pt solid #000000', width: '6%' }}>Un.</th>
                    <th className="p-1.5 text-center font-bold whitespace-nowrap" style={{ fontSize: '10pt', fontWeight: 'bold', border: '0.5pt solid #000000', width: '18%' }}>Preço unit.</th>
                    <th className="p-1.5 text-center font-bold whitespace-nowrap" style={{ fontSize: '10pt', fontWeight: 'bold', border: '0.5pt solid #000000', width: '18%' }}>Preço total</th>
                  </tr>
                </thead>
                <tbody>
                  {quote.items.filter(it => !it.isOptional).map((item) => {
                    const excDetails = extractDeliveryExceptionDetails(quote.deliveryDays);
                    const isException = excDetails.hasException && excDetails.itemNumbers.includes(item.itemNumber);
                    return (
                    <tr key={item.id}>
                      <td className="p-1.5 text-center align-middle" style={{ fontSize: '10pt', border: '0.5pt solid #000000', verticalAlign: 'middle' }}>
                        {item.itemNumber}
                      </td>
                      <td className="p-1.5 text-left align-middle" style={{ fontSize: '10pt', border: '0.5pt solid #000000', verticalAlign: 'middle' }}>
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-medium">{item.name}</span>
                          {isException && (
                            <span className="inline-block px-1.5 py-0.5 bg-amber-50 text-amber-800 border border-amber-300 rounded text-[7.5pt] font-bold shrink-0">
                              Prazo: {excDetails.days} dias úteis
                            </span>
                          )}
                        </div>
                        {item.showImage && item.imageUrl && (
                          <div className="mt-2 mb-1 flex justify-start">
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              style={{
                                maxHeight: '2.71cm',
                                maxWidth: '4cm',
                                width: 'auto',
                                height: 'auto',
                                objectFit: 'contain'
                              }}
                              className="rounded-none bg-transparent"
                            />
                          </div>
                        )}
                      </td>
                      <td className="p-1.5 text-center align-middle" style={{ fontSize: '10pt', border: '0.5pt solid #000000', verticalAlign: 'middle' }}>
                        {item.quantity}
                      </td>
                      <td className="p-1.5 text-center align-middle" style={{ fontSize: '10pt', border: '0.5pt solid #000000', verticalAlign: 'middle' }}>
                        {item.unit || 'Un.'}
                      </td>
                      <td className="p-1.5 text-center whitespace-nowrap align-middle" style={{ fontSize: '10pt', border: '0.5pt solid #000000', verticalAlign: 'middle' }}>
                        R$ {Number(item.unitPrice || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="p-1.5 text-center whitespace-nowrap align-middle" style={{ fontSize: '10pt', border: '0.5pt solid #000000', verticalAlign: 'middle' }}>
                        R$ {Number(item.totalPrice || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tabela de Itens Opcionais / Upgrades Sugeridos */}
            {(() => {
              const optionalItems = (quote.items || []).filter(it => it.isOptional);
              if (optionalItems.length === 0) return null;
              const optionalTotal = optionalItems.reduce((acc, it) => acc + ((it.unitPrice || 0) * (it.quantity || 1)), 0);

              return (
                <div className="mb-5 sq-avoid-break">
                  <div className="mb-1.5 text-left">
                    <span className="font-bold uppercase tracking-wider text-[8pt] bg-slate-100 px-2 py-0.5 border border-slate-300 inline-block text-slate-800">
                      Itens Opcionais / Sugestões de Upgrade (Valores Adicionais):
                    </span>
                  </div>
                  <table 
                    className="w-full text-left border-collapse"
                    style={{ fontFamily: 'Verdana, Geneva, sans-serif', fontSize: '9pt', maxWidth: '18.52cm' }}
                  >
                    <thead>
                      <tr className="font-bold text-black bg-slate-50">
                        <th className="p-1 text-center font-bold" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000', width: '6%' }}>Item</th>
                        <th className="p-1 text-center font-bold" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000', width: '46%' }}>Descrição do Item Opcional</th>
                        <th className="p-1 text-center font-bold" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000', width: '6%' }}>Qtd.</th>
                        <th className="p-1 text-center font-bold" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000', width: '6%' }}>Un.</th>
                        <th className="p-1 text-center font-bold" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000', width: '18%' }}>Preço unit.</th>
                        <th className="p-1 text-center font-bold" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000', width: '18%' }}>Preço total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {optionalItems.map((item, optIdx) => (
                        <tr key={item.id}>
                          <td className="p-1 text-center align-middle" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000' }}>
                            Op-{optIdx + 1}
                          </td>
                          <td className="p-1 text-left align-middle" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000' }}>
                            <span className="font-medium">{item.name}</span>
                          </td>
                          <td className="p-1 text-center align-middle" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000' }}>
                            {item.quantity}
                          </td>
                          <td className="p-1 text-center align-middle" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000' }}>
                            {item.unit || 'Un.'}
                          </td>
                          <td className="p-1 text-center whitespace-nowrap align-middle" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000' }}>
                            R$ {Number(item.unitPrice || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="p-1 text-center whitespace-nowrap align-middle" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000' }}>
                            R$ {Number(item.totalPrice || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))}
                      <tr>
                        <td colSpan={5} className="p-1 text-right font-bold" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000' }}>
                          Subtotal Opcionais:
                        </td>
                        <td className="p-1 text-center font-bold whitespace-nowrap" style={{ fontSize: '8.5pt', border: '0.5pt solid #000000' }}>
                          R$ {optionalTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              );
            })()}

            {/* General Conditions */}
            <div 
              className="text-black sq-avoid-break"
              style={{ fontFamily: 'Verdana, Geneva, sans-serif', fontSize: '10pt', lineHeight: '1.5', marginBottom: 0 }}
            >
              <p className="font-bold underline mb-2" style={{ fontFamily: 'Verdana, Geneva, sans-serif', fontSize: '12pt', fontWeight: 'bold', textDecoration: 'underline' }}>Condições gerais:</p>
              <p style={{ fontSize: '10pt', lineHeight: '1.5' }}>➤&nbsp; Validade da proposta: {formatProposalValidityText(quote.validityDays)}</p>
              <p style={{ fontSize: '10pt', lineHeight: '1.5' }}>➤&nbsp; Condições de pagamento: {quote.paymentTerms}</p>
              <p style={{ fontSize: '10pt', lineHeight: '1.5' }}>➤&nbsp; Prazo de entrega: {quote.deliveryDays}</p>
              <p style={{ fontSize: '10pt', lineHeight: '1.5' }}>➤&nbsp; Garantia: {quote.warrantyTerms}</p>
              {shouldDisplayShippingInProposal(quote) && quote.shippingTerms && (
                <p className="font-bold" style={{ fontSize: '10pt', lineHeight: '1.5' }}>
                  ➤&nbsp; {quote.shippingTerms.toLowerCase().startsWith('frete') ? quote.shippingTerms : `Frete: ${quote.shippingTerms}`}
                </p>
              )}
              {(() => {
                const clean = (quote.observations || quote.notes || '').trim().replace(/^(obs(\.|ervação|ervações)?\s*:\s*)/i, '').trim();
                if (!clean) return null;
                return (
                  <p className="font-bold" style={{ fontSize: '10pt', lineHeight: '1.5', fontWeight: 'bold', whiteSpace: 'pre-line' }}>
                    ➤&nbsp; <strong style={{ fontWeight: 'bold' }}>Obs:</strong> <strong style={{ fontWeight: 'bold' }}>{clean}</strong>
                  </p>
                );
              })()}
            </div>

            {/* Date & Signature */}
            <div 
              className="flex flex-col items-end text-right ml-auto text-black sq-avoid-break"
              style={{ 
                fontFamily: 'Verdana, Geneva, sans-serif', 
                fontSize: '10pt',
                marginTop: `${Math.min(24, Math.max(16, a4Spacers.spacerAfterConditions))}px`
              }}
            >
              <div>
                <p style={{ fontSize: '10pt' }}>{quote.city || (settings.cityState ? settings.cityState.split('-')[0].trim() : 'Brasília')}, {quote.date}.</p>
              </div>

              <div 
                className="space-y-0.5 text-right" 
                style={{ 
                  fontSize: '10pt',
                  marginTop: `${Math.min(16, Math.max(10, a4Spacers.spacerAfterDate))}px`
                }}
              >
                <p className="text-black font-normal" style={{ fontSize: '10pt' }}>{settings.representativeName || 'Lucas Porto'}</p>
                <div className="flex items-center justify-end gap-1.5 text-black" style={{ fontSize: '10pt' }}>
                  <img src="/phone-icon.png" alt="Telefone" className="w-3.5 h-3.5 object-contain inline-block" />
                  <span style={{ fontSize: '10pt' }}>{cleanPhone}</span>
                </div>
                <div className="flex items-center justify-end gap-1.5" style={{ fontSize: '10pt' }}>
                  <img src="/whatsapp-icon.png" alt="WhatsApp" className="w-3.5 h-3.5 object-contain inline-block" />
                  <a 
                    href={`https://api.whatsapp.com/send?phone=55${cleanWhatsapp.replace(/\D/g, '')}`} 
                    target="_blank" 
                    rel="noreferrer" 
                    className="text-[#0000ff] underline whitespace-nowrap"
                    style={{ fontSize: '10pt' }}
                  >
                    {cleanWhatsapp.replace(/\s+/g, '\u00A0')}
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Divider & Company Details */}
          <div 
            className="pt-2 pb-1 text-black space-y-0.5 text-center font-bold sq-avoid-break shrink-0"
            style={{ 
              borderTop: '0.5pt solid #000000', 
              fontFamily: 'Verdana, Geneva, sans-serif', 
              fontSize: '9.5pt', 
              fontWeight: 'bold',
              marginTop: a4Spacers.estimatedPageCount <= 1 ? 'auto' : '28px'
            }}
          >
            <p className="font-bold" style={{ fontSize: '9.5pt', fontWeight: 'bold' }}>{settings.companyName || 'Lucas Porto da Fonseca-ME'}</p>
            <p className="font-bold" style={{ fontSize: '9.5pt', fontWeight: 'bold' }}>{settings.address || 'CLSW 304 Bloco A Sala 108 – Sudoeste'} – {settings.cityState || 'Brasília - DF'}</p>
            <p className="flex items-center justify-center gap-12 font-bold" style={{ fontSize: '9.5pt', fontWeight: 'bold' }}>
              <span style={{ fontSize: '9.5pt', fontWeight: 'bold' }}>CNPJ: {settings.cnpj || '15.266.716/0001-02'}</span>
              <span style={{ fontSize: '9.5pt', fontWeight: 'bold' }}>I.E.: {settings.stateRegistration || '07.602.330/001-92'}</span>
            </p>
          </div>
        </div>
      </div>

    </div>
  );
};
