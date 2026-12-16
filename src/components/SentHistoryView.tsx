import React, { useState, useMemo, useDeferredValue, useEffect } from 'react';
import { 
  Send, 
  CheckCircle2, 
  Eye, 
  FileEdit, 
  FileText, 
  Clock, 
  Search, 
  History, 
  Trash2,
  AlertTriangle,
  X,
  MessageSquare,
  TrendingUp,
  DollarSign,
  Filter,
  Check,
  ChevronRight,
  Sparkles,
  ArrowUpDown,
  Building2,
  User, 
  Mail, 
  Package,
  Calendar,
  CalendarDays,
  Copy,
  PackageCheck,
  ShoppingCart,
  Tag,
  Cloud,
  RefreshCw,
  RotateCcw
} from 'lucide-react';
import { Quote } from '../types';
import { normalizeSearchText } from '../utils/aiEmailParser';
import { parseQuoteTimestamp, isSameDay } from '../utils/dateUtils';
import { searchQuotesInSupabase } from '../services/supabase';
import { reportError } from '../services/errorReporter';
import { QuoteApprovalModal } from './QuoteApprovalModal';
import { WhatsAppQuoteModal, WhatsAppMessageMode } from './WhatsAppQuoteModal';
import { QuoteRecoveryModal } from './QuoteRecoveryModal';
import { formatBRL } from '../utils/currencyFormatter';

interface SentHistoryViewProps {
  quotes: Quote[];
  onOpenQuote: (quote: Quote) => void | Promise<void>;
  onEditQuote?: (quote: Quote) => void | Promise<void>;
  onDuplicateQuote?: (quote: Quote, updateCostsFromCatalog?: boolean) => void | Promise<void>;
  onDeleteQuote?: (quote: Quote) => void;
  onUpdateQuoteStatus?: (quoteId: string, newStatus: Quote['status'], quoteCode?: string) => void;
  onUpdateQuote?: (updatedQuote: Quote) => void;
  onPrepareQuoteForApproval?: (quote: Quote) => Promise<Quote>;
  onNavigateToPurchases?: () => void;
  initialStageFilter?: StageId | 'all';
  onStageFilterChange?: (stage: StageId | 'all') => void;
  stageFilterTrigger?: number;
  isVisible?: boolean;
  onRefreshQuotesFromCloud?: () => Promise<void>;
  onAddFoundQuoteFromCloud?: (quote: Quote) => void;
}

type StageId = 'draft' | 'sent' | 'negotiating' | 'approved' | 'lost';

interface StageStep {
  id: StageId;
  label: string;
  shortLabel: string;
  icon: React.ElementType;
  activeColor: string;
  activeBorder: string;
  activeBg: string;
  activeText: string;
}

const PIPELINE_STAGES: StageStep[] = [
  {
    id: 'draft',
    label: 'Rascunho',
    shortLabel: 'Rascunho',
    icon: FileEdit,
    activeColor: 'bg-red-600',
    activeBorder: 'border-red-300',
    activeBg: 'bg-red-50',
    activeText: 'text-red-900'
  },
  {
    id: 'sent',
    label: 'Enviada',
    shortLabel: 'Enviada',
    icon: Send,
    activeColor: 'bg-amber-600',
    activeBorder: 'border-amber-300',
    activeBg: 'bg-amber-50',
    activeText: 'text-amber-900'
  },
  {
    id: 'negotiating',
    label: 'Em Negociação',
    shortLabel: 'Negociação',
    icon: MessageSquare,
    activeColor: 'bg-amber-600',
    activeBorder: 'border-amber-300',
    activeBg: 'bg-amber-50',
    activeText: 'text-amber-900'
  },
  {
    id: 'approved',
    label: 'Fechada / Aprovada 🏆',
    shortLabel: 'Fechada',
    icon: CheckCircle2,
    activeColor: 'bg-emerald-600',
    activeBorder: 'border-emerald-300',
    activeBg: 'bg-emerald-50',
    activeText: 'text-emerald-900'
  }
];

export type HistoryDateFilter = 'today' | 'yesterday' | '7days' | 'thisMonth' | 'all' | 'specificDate' | 'customRange';

// Normaliza o status do quote para os estágios do pipeline (escopo de módulo para evitar TDZ em inicializadores de estado)
export const normalizeStatus = (q: Quote): StageId => {
  if (q.status === 'rejected' || q.status === 'lost') return 'lost';
  if (q.status === 'approved') return 'approved';
  if (q.status === 'negotiating') return 'negotiating';
  if (q.status === 'sent' || Boolean(q.sentAt)) return 'sent';
  if (q.code && q.code.trim().toUpperCase() === 'CNC 210926-3') return 'sent';
  return 'draft';
};

// Configuração visual semântica para cada estágio comercial (Esquema Semáforo)
export const getStageVisualConfig = (stage: StageId) => {
  switch (stage) {
    case 'draft':
      return {
        cardBorder: 'border-l-4 border-l-red-500 hover:border-red-600',
        badge: 'text-red-950 bg-red-50 border-red-300',
        label: 'Rascunho Pendente',
        icon: FileEdit
      };
    case 'sent':
      return {
        cardBorder: 'border-l-4 border-l-amber-500 hover:border-amber-600',
        badge: 'text-amber-950 bg-amber-50 border-amber-300',
        label: 'Enviada ao Cliente',
        icon: Send
      };
    case 'negotiating':
      return {
        cardBorder: 'border-l-4 border-l-amber-500 hover:border-amber-600',
        badge: 'text-amber-950 bg-amber-50 border-amber-300',
        label: 'Em Negociação Ativa',
        icon: MessageSquare
      };
    case 'approved':
      return {
        cardBorder: 'border-l-4 border-l-emerald-500 hover:border-emerald-600',
        badge: 'text-emerald-950 bg-emerald-50 border-emerald-300',
        label: 'Venda Fechada 🏆',
        icon: CheckCircle2
      };
    case 'lost':
    default:
      return {
        cardBorder: 'border-l-4 border-l-slate-400 hover:border-slate-500',
        badge: 'text-slate-700 bg-slate-100 border-slate-300',
        label: 'Proposta Perdida',
        icon: X
      };
  }
};

const SentHistoryViewComponent: React.FC<SentHistoryViewProps> = ({
  quotes,
  onOpenQuote,
  onEditQuote,
  onDuplicateQuote,
  onDeleteQuote,
  onUpdateQuoteStatus,
  onUpdateQuote,
  onPrepareQuoteForApproval,
  onNavigateToPurchases,
  initialStageFilter = 'all',
  onStageFilterChange,
  stageFilterTrigger,
  isVisible = true,
  onRefreshQuotesFromCloud,
  onAddFoundQuoteFromCloud
}) => {
  const [quoteForApproval, setQuoteForApproval] = useState<Quote | null>(null);
  const handleOpenApprovalModal = async (q: Quote) => {
    if (onPrepareQuoteForApproval) {
      try {
        const prepared = await onPrepareQuoteForApproval(q);
        setQuoteForApproval(prepared);
        return;
      } catch {
        // Fallback seguro para o objeto original
      }
    }
    setQuoteForApproval(q);
  };
  const [quoteForWhatsApp, setQuoteForWhatsApp] = useState<Quote | null>(null);
  // REGRA DE OURO DO LUCAS: Padrão histórico completo ('all') para que NENHUMA cotação anterior fique oculta!
  const [dateFilter, setDateFilter] = useState<HistoryDateFilter>('all');
  const [isSearchingCloud, setIsSearchingCloud] = useState<boolean>(false);
  const [cloudSearchedTerm, setCloudSearchedTerm] = useState<string | null>(null);
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [cloudFeedbackMsg, setCloudFeedbackMsg] = useState<string | null>(null);
  const [isRecoveryModalOpen, setIsRecoveryModalOpen] = useState<boolean>(false);
  const [recoveryInitialSearch, setRecoveryInitialSearch] = useState<string>('');

  const [specificDate, setSpecificDate] = useState<string>(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');

  const [selectedStageFilter, setSelectedStageFilter] = useState<StageId | 'all'>(initialStageFilter);
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [onlyFollowUpDue, setOnlyFollowUpDue] = useState(false);
  const [sortBy, setSortBy] = useState<'recent' | 'amount_desc' | 'amount_asc'>('recent');
  const [quoteToDelete, setQuoteToDelete] = useState<Quote | null>(null);
  const [quoteForDuplicate, setQuoteForDuplicate] = useState<Quote | null>(null);
  const [updateCostsOption, setUpdateCostsOption] = useState<boolean>(true);
  const [isDuplicating, setIsDuplicating] = useState<boolean>(false);
  const [whatsAppInitialMode, setWhatsAppInitialMode] = useState<WhatsAppMessageMode>('full');
  const [quoteForLoss, setQuoteForLoss] = useState<Quote | null>(null);
  const [selectedLossReason, setSelectedLossReason] = useState<string>('Preço / Concorrente mais barato');
  const [customLossReason, setCustomLossReason] = useState<string>('');

  const handleFullCloudSync = async () => {
    if (!onRefreshQuotesFromCloud || isSyncingCloud) return;
    setIsSyncingCloud(true);
    setCloudFeedbackMsg(null);
    try {
      await onRefreshQuotesFromCloud();
      setCloudFeedbackMsg('✅ Histórico sincronizado com a nuvem!');
      setTimeout(() => setCloudFeedbackMsg(null), 4000);
    } catch {
      setCloudFeedbackMsg('Aviso: Sincronização remota pendente.');
      setTimeout(() => setCloudFeedbackMsg(null), 4000);
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleCloudSearch = async () => {
    if (!searchTerm.trim() || isSearchingCloud) return;
    setIsSearchingCloud(true);
    const termToSearch = searchTerm.trim();
    setCloudSearchedTerm(termToSearch);
    try {
      const found = await searchQuotesInSupabase(termToSearch);
      if (found && found.length > 0) {
        found.forEach(q => {
          onAddFoundQuoteFromCloud?.(q);
        });
        setCloudFeedbackMsg(`✅ ${found.length} cotação(ões) encontrada(s) na nuvem e carregada(s)!`);
      } else {
        setCloudFeedbackMsg(`Nenhuma cotação com "${termToSearch}" encontrada no Supabase.`);
      }
    } catch (err) {
      reportError('Falha ao Consultar Histórico na Nuvem', err, `SentHistoryView - Busca: ${termToSearch}`);
      setCloudFeedbackMsg('Erro ao consultar banco na nuvem.');
    } finally {
      setIsSearchingCloud(false);
      setTimeout(() => setCloudFeedbackMsg(null), 5000);
    }
  };

  const LOSS_REASONS = [
    'Preço / Concorrente mais barato',
    'Prazo de entrega longo',
    'Falta de estoque / Produto indisponível',
    'Cancelamento / Desistência do cliente',
    'Cliente optou por outro modelo/marca',
    'Outro motivo'
  ];

  const handleConfirmLoss = () => {
    if (!quoteForLoss) return;
    const finalReason = selectedLossReason === 'Outro motivo' 
      ? (customLossReason.trim() || 'Outro motivo')
      : selectedLossReason;

    const updated: Quote = {
      ...quoteForLoss,
      status: 'lost',
      lossReason: finalReason
    };

    if (onUpdateQuote) {
      onUpdateQuote(updated);
    } else if (onUpdateQuoteStatus) {
      onUpdateQuoteStatus(quoteForLoss.id, 'lost', quoteForLoss.code);
    }
    setQuoteForLoss(null);
    setCustomLossReason('');
  };

  React.useEffect(() => {
    if (initialStageFilter !== undefined) {
      setSelectedStageFilter(initialStageFilter);
    }
  }, [initialStageFilter]);

  React.useEffect(() => {
    if (stageFilterTrigger && stageFilterTrigger > 0) {
      setSelectedStageFilter('draft');
      setSearchTerm('');
      setOnlyFollowUpDue(false);
      setDateFilter('all');
      try {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch {}
    }
  }, [stageFilterTrigger]);

  const handleSelectStage = (stage: StageId | 'all') => {
    setSelectedStageFilter(stage);
    onStageFilterChange?.(stage);
  };

  const formatDateBR = (isoDate: string): string => {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return isoDate;
  };

  const getDateFilterLabel = (filter: HistoryDateFilter): string => {
    switch (filter) {
      case 'today': return 'Hoje';
      case 'yesterday': return 'Ontem';
      case '7days': return 'Últimos 7 dias';
      case 'thisMonth': return 'Este Mês';
      case 'all': return 'Todo o Histórico';
      case 'specificDate': return specificDate ? `Dia ${formatDateBR(specificDate)}` : 'Por Dia';
      case 'customRange': 
        if (customStartDate && customEndDate) {
          return `${formatDateBR(customStartDate)} até ${formatDateBR(customEndDate)}`;
        }
        return 'Período Personalizado';
      default:
        return 'Hoje';
    }
  };

  // Formata data e horário do envio com suporte a fuso horário brasileiro no formato compacto (DD/MM/YYYY HH:mm)
  const formatQuoteDateTime = (q: Quote): { displayDate: string; displayTime?: string } => {
    let dateStr = '';
    let timeStr = '';

    // 1. Prioriza sentAt ou createdAt para data e hora exatas
    const tsSource = q.sentAt || q.createdAt;
    if (tsSource) {
      try {
        const d = new Date(tsSource);
        if (!isNaN(d.getTime())) {
          dateStr = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
          timeStr = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        }
      } catch {
        // ignore
      }
    }

    // 2. Se a data ainda não foi formatada, converte q.date para DD/MM/YYYY compacto
    if (!dateStr && q.date) {
      if (/^\d{2}\/\d{2}\/\d{4}$/.test(q.date.trim())) {
        dateStr = q.date.trim();
      } else {
        const parsed = parseQuoteTimestamp(q);
        if (parsed > 0) {
          const d = new Date(parsed);
          dateStr = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
        } else {
          dateStr = q.date;
        }
      }
    }

    return { 
      displayDate: dateStr || 'Data n/d', 
      displayTime: timeStr || undefined 
    };
  };

  // Timestamp preciso para ordenação por horário de envio / última atualização
  const getSortTimestamp = (q: Quote): number => {
    if (q.sentAt) {
      const t = new Date(q.sentAt).getTime();
      if (!isNaN(t) && t > 0) return t;
    }
    if (q.updatedAt) {
      const t = new Date(q.updatedAt).getTime();
      if (!isNaN(t) && t > 0) return t;
    }
    if (q.createdAt) {
      const t = new Date(q.createdAt).getTime();
      if (!isNaN(t) && t > 0) return t;
    }
    return parseQuoteTimestamp(q);
  };

  // Verifica se uma proposta enviada ou em negociação tem mais de 72 horas (> 3 dias) sem retorno
  const isFollowUpDue = (q: Quote): boolean => {
    const status = normalizeStatus(q);
    if (status !== 'sent' && status !== 'negotiating') return false;

    const timestamp = parseQuoteTimestamp(q);
    const diffHours = (Date.now() - timestamp) / (1000 * 60 * 60);
    return diffHours >= 72;
  };

  // 1. Filtra as cotações por DATA / PERÍODO (Padrão: Histórico Completo)
  const dateFilteredQuotes = useMemo(() => {
    if (isVisible === false) return [];
    const now = new Date();
    const todayFormatted = now.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });

    // Descarta apenas rascunhos que não tenham código comercial NEM empresa cliente NEM itens comerciais
    const validQuotes = quotes.filter(q => 
      (q.status && q.status !== 'draft') || 
      (Array.isArray(q.items) && q.items.length > 0) ||
      Boolean(q.code && q.code.trim()) ||
      Boolean(q.clientCompany && q.clientCompany.trim())
    );

    if (dateFilter === 'all') return validQuotes;

    if (dateFilter === 'today') {
      const todayMs = now.getTime();
      // Sempre traz para o dia atual os orçamentos que estão no status rascunho, atualizando a data dele para a data atual
      return validQuotes
        .filter(q => isSameDay(parseQuoteTimestamp(q), todayMs) || normalizeStatus(q) === 'draft')
        .map(q => {
          if (normalizeStatus(q) === 'draft' && !isSameDay(parseQuoteTimestamp(q), todayMs)) {
            return { ...q, date: todayFormatted };
          }
          return q;
        });
    }

    if (dateFilter === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      const yMs = y.getTime();
      return validQuotes.filter(q => isSameDay(parseQuoteTimestamp(q), yMs));
    }

    if (dateFilter === '7days') {
      const past7d = now.getTime() - (7 * 24 * 60 * 60 * 1000);
      return validQuotes.filter(q => parseQuoteTimestamp(q) >= past7d);
    }

    if (dateFilter === 'thisMonth') {
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
      return validQuotes.filter(q => parseQuoteTimestamp(q) >= startOfMonth);
    }

    if (dateFilter === 'specificDate') {
      if (!specificDate) return validQuotes;
      const parts = specificDate.split('-');
      if (parts.length === 3) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        const d = parseInt(parts[2], 10);
        const targetTime = new Date(y, m, d, 12, 0, 0).getTime();
        return validQuotes.filter(q => isSameDay(parseQuoteTimestamp(q), targetTime));
      }
      return validQuotes;
    }

    if (dateFilter === 'customRange') {
      const startMs = customStartDate ? new Date(`${customStartDate}T00:00:00`).getTime() : 0;
      const endMs = customEndDate ? new Date(`${customEndDate}T23:59:59`).getTime() : Number.MAX_SAFE_INTEGER;
      return validQuotes.filter(q => {
        const t = parseQuoteTimestamp(q);
        return t >= startMs && t <= endMs;
      });
    }

    return validQuotes;
  }, [quotes, dateFilter, specificDate, customStartDate, customEndDate, isVisible]);

  // 2. Totais e métricas por estágio calculados sobre o período ativo
  const stageStats = useMemo(() => {
    const stats: Record<StageId | 'all', { count: number; totalAmount: number }> = {
      all: { count: dateFilteredQuotes.length, totalAmount: 0 },
      draft: { count: 0, totalAmount: 0 },
      sent: { count: 0, totalAmount: 0 },
      negotiating: { count: 0, totalAmount: 0 },
      approved: { count: 0, totalAmount: 0 },
      lost: { count: 0, totalAmount: 0 },
    };

    dateFilteredQuotes.forEach(q => {
      const amt = q.totalAmount || 0;
      stats.all.totalAmount += amt;
      const st = normalizeStatus(q);
      stats[st].count += 1;
      stats[st].totalAmount += amt;
    });

    // Diretriz: Rascunhos em aberto devem sempre contabilizar todos os rascunhos válidos existentes
    const allValidDrafts = quotes.filter(q => 
      normalizeStatus(q) === 'draft' && 
      ((Array.isArray(q.items) && q.items.length > 0) || Boolean(q.code && q.code.trim()) || Boolean(q.clientCompany && q.clientCompany.trim()))
    );
    stats.draft.count = allValidDrafts.length;
    stats.draft.totalAmount = allValidDrafts.reduce((acc, q) => acc + (q.totalAmount || 0), 0);

    return stats;
  }, [dateFilteredQuotes, quotes]);

  const followUpRequiredQuotes = useMemo(() => {
    return dateFilteredQuotes.filter(isFollowUpDue);
  }, [dateFilteredQuotes]);

  // 3. Lista final filtrada por estágio, busca textual e ordenada
  const filteredQuotes = useMemo(() => {
    if (isVisible === false) return [];
    // Propostas comerciais válidas completas
    const validQuotes = quotes.filter(q => 
      (q.status && q.status !== 'draft') || 
      (Array.isArray(q.items) && q.items.length > 0) ||
      Boolean(q.code && q.code.trim()) ||
      Boolean(q.clientCompany && q.clientCompany.trim())
    );

    const hasSearch = Boolean(deferredSearchTerm.trim());

    // REGRA DE OURO DO LUCAS: Quando o usuário digita um termo de busca (ex: "SC 006342"),
    // a pesquisa DEVE varrer TODAS as propostas comerciais do sistema, sem ser restringida por data nem estágio!
    // Nenhuma cotação pode ficar oculta quando o usuário pesquisa por ela.
    if (hasSearch) {
      const rawTerm = deferredSearchTerm.trim();
      const term = normalizeSearchText(rawTerm);
      const termNoSpaces = term.replace(/[^a-z0-9]/gi, '');
      const tokens = term.split(/[\s\-–—/]+/).filter(t => t.length >= 2);

      return validQuotes
        .filter(q => {
          if (!term) return true;

          const comp = normalizeSearchText(q.clientCompany);
          const contact = normalizeSearchText(q.contactPerson);
          const code = normalizeSearchText(q.code);
          const codeNoSpaces = code.replace(/[^a-z0-9]/gi, '');
          const order = normalizeSearchText(q.clientOrderNumber);
          const orderNoSpaces = order.replace(/[^a-z0-9]/gi, '');
          const subject = normalizeSearchText(q.subject);
          const email = normalizeSearchText(q.clientEmail);
          const id = normalizeSearchText(q.id);

          const matchesCode = code.includes(term) || (termNoSpaces.length >= 3 && codeNoSpaces.includes(termNoSpaces));
          const matchesOrder = order.includes(term) || (termNoSpaces.length >= 3 && orderNoSpaces.includes(termNoSpaces));
          const matchesHeader = comp.includes(term) || contact.includes(term) || email.includes(term) || subject.includes(term) || id.includes(term);

          const itemMatch = Array.isArray(q.items) && q.items.some(it => {
            const name = normalizeSearchText(it.name);
            const desc = normalizeSearchText(it.description);
            const pn = normalizeSearchText(it.partNumber);
            const pnNoSpaces = pn.replace(/[^a-z0-9]/gi, '');
            const ncm = normalizeSearchText(it.ncm);
            const supp = normalizeSearchText(it.supplier);
            return (
              name.includes(term) ||
              desc.includes(term) ||
              pn.includes(term) ||
              (termNoSpaces.length >= 3 && pnNoSpaces.includes(termNoSpaces)) ||
              ncm.includes(term) ||
              supp.includes(term)
            );
          });

          // Correspondência inteligente por múltiplos tokens (ex: "SC 006342 - Equipamentos para ICMBIO"):
          // Quando o usuário pesquisa combinando código, assunto e cliente, confere se os termos estão presentes no conjunto da proposta
          const allTokensMatch = tokens.length > 1 && tokens.every(tok => {
            const inHeader = code.includes(tok) || comp.includes(tok) || subject.includes(tok) || order.includes(tok) || contact.includes(tok);
            if (inHeader) return true;
            return Array.isArray(q.items) && q.items.some(it => 
              normalizeSearchText(it.name).includes(tok) || 
              normalizeSearchText(it.partNumber).includes(tok)
            );
          });

          return matchesCode || matchesOrder || matchesHeader || itemMatch || allTokensMatch;
        })
        .sort((a, b) => {
          if (sortBy === 'amount_desc') return (b.totalAmount || 0) - (a.totalAmount || 0);
          if (sortBy === 'amount_asc') return (a.totalAmount || 0) - (b.totalAmount || 0);
          return getSortTimestamp(b) - getSortTimestamp(a);
        });
    }

    // Se NÃO há termo de busca, respeita os filtros normais de data e estágio selecionados
    let sourceList = dateFilteredQuotes;
    if (selectedStageFilter === 'draft') {
      const allDrafts = validQuotes.filter(q => normalizeStatus(q) === 'draft');
      const map = new Map<string, Quote>();
      sourceList.forEach(q => map.set(q.id, q));
      allDrafts.forEach(q => map.set(q.id, q));
      sourceList = Array.from(map.values());
    }

    return sourceList
      .filter(q => {
        const norm = normalizeStatus(q);
        if (selectedStageFilter !== 'all' && norm !== selectedStageFilter) return false;
        if (onlyFollowUpDue && !isFollowUpDue(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'amount_desc') return (b.totalAmount || 0) - (a.totalAmount || 0);
        if (sortBy === 'amount_asc') return (a.totalAmount || 0) - (b.totalAmount || 0);
        return getSortTimestamp(b) - getSortTimestamp(a);
      });
  }, [dateFilteredQuotes, quotes, selectedStageFilter, onlyFollowUpDue, deferredSearchTerm, sortBy]);

  // Busca automática na nuvem (Supabase) quando o usuário digita um código/cliente e não há resultado local
  useEffect(() => {
    if (isVisible === false) return;
    const term = deferredSearchTerm.trim();
    if (term.length < 3 || filteredQuotes.length > 0 || isSearchingCloud || cloudSearchedTerm === term) {
      return;
    }
    const timer = setTimeout(() => {
      handleCloudSearch();
    }, 350);
    return () => clearTimeout(timer);
  }, [deferredSearchTerm, filteredQuotes.length, isSearchingCloud, cloudSearchedTerm]);

  return (
    <div className="space-y-5 animate-fadeIn">
      
      {/* Header com Design System Oficial */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 bg-gradient-to-br from-amber-500 to-amber-700 text-white rounded-2xl shadow-sm shrink-0">
            <History className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="sq-page-title">
                Histórico Comercial
              </h1>
            </div>
            <p className="sq-page-subtitle">
              Pipeline de orçamentos, status de envio e follow-up.
            </p>
          </div>
        </div>

        {/* Resumo Rápido */}
        <div className="flex items-center gap-2">
          <div className="bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-right">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Volume em Propostas
            </span>
            <span className="text-sm font-bold font-mono text-slate-900">
              {formatBRL(stageStats.all.totalAmount)}
            </span>
          </div>
        </div>
      </div>

      {/* Cards de Métricas & Filtros Interativos (Chips Superiores - Semáforo) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
        {[
          { id: 'all', title: 'Todas', count: stageStats.all.count, amount: stageStats.all.totalAmount, badge: 'text-slate-700 bg-slate-100 border-slate-200', dot: 'bg-slate-400' },
          { id: 'draft', title: 'Rascunhos', count: stageStats.draft.count, amount: stageStats.draft.totalAmount, badge: 'text-red-900 bg-red-50 border-red-300 font-bold', dot: 'bg-red-500' },
          { id: 'sent', title: 'Enviadas', count: stageStats.sent.count, amount: stageStats.sent.totalAmount, badge: 'text-amber-950 bg-amber-50 border-amber-300 font-bold', dot: 'bg-amber-500' },
          { id: 'negotiating', title: 'Em Negociação', count: stageStats.negotiating.count, amount: stageStats.negotiating.totalAmount, badge: 'text-amber-950 bg-amber-50 border-amber-300 font-bold', dot: 'bg-amber-500 animate-pulse' },
          { id: 'followup', title: 'Retorno > 3d', count: followUpRequiredQuotes.length, amount: followUpRequiredQuotes.reduce((acc, q) => acc + (q.totalAmount || 0), 0), badge: 'text-orange-950 bg-orange-100 border-orange-300 font-bold', dot: 'bg-orange-500 animate-pulse' },
          { id: 'approved', title: 'Fechadas 🏆', count: stageStats.approved.count, amount: stageStats.approved.totalAmount, badge: 'text-emerald-900 bg-emerald-50 border-emerald-300 font-bold', dot: 'bg-emerald-500' },
          { id: 'lost', title: 'Perdidas', count: stageStats.lost.count, amount: stageStats.lost.totalAmount, badge: 'text-slate-700 bg-slate-100 border-slate-300 font-bold', dot: 'bg-slate-400' },
        ].map(card => {
          const isSelected = card.id === 'followup' 
            ? onlyFollowUpDue 
            : (selectedStageFilter === card.id && !onlyFollowUpDue);

          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                if (card.id === 'followup') {
                  setOnlyFollowUpDue(!onlyFollowUpDue);
                  setSelectedStageFilter('all');
                } else {
                  handleSelectStage(card.id as any);
                  setOnlyFollowUpDue(false);
                }
              }}
              className={`p-3 rounded-2xl border text-left transition-all duration-200 cursor-pointer flex flex-col justify-between hover:-translate-y-0.5 ${
                isSelected
                  ? card.id === 'draft'
                    ? 'bg-red-50/90 border-red-400 ring-2 ring-red-200 shadow-xs'
                    : card.id === 'sent' || card.id === 'negotiating'
                    ? 'bg-amber-50/90 border-amber-400 ring-2 ring-amber-200 shadow-xs'
                    : card.id === 'followup'
                    ? 'bg-orange-50/90 border-orange-400 ring-2 ring-orange-200 shadow-xs'
                    : card.id === 'approved'
                    ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-200 shadow-xs'
                    : 'bg-slate-100 border-slate-400 ring-2 ring-slate-300 shadow-xs'
                  : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/50 shadow-2xs'
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-xs font-bold text-slate-600 truncate flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${card.dot}`}></span>
                  <span className="truncate">{card.title}</span>
                </span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold shrink-0 ${card.badge}`}>
                  {card.count}
                </span>
              </div>
              <div className="font-mono text-xs font-bold text-slate-900 mt-1 tabular-nums">
                {formatBRL(card.amount)}
              </div>
            </button>
          );
        })}
      </div>

      {/* 🔔 Painel de Resgate de Vendas & Follow-up de Propostas */}
      {followUpRequiredQuotes.length > 0 && !onlyFollowUpDue && (
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-300 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-sm animate-pulse">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                Radar de Follow-up: {followUpRequiredQuotes.length} proposta{followUpRequiredQuotes.length > 1 ? 's' : ''} aguardando retorno há mais de 3 dias!
              </h4>
              <p className="text-xs text-amber-800 mt-0.5">
                Total acumulado de <strong>{formatBRL(followUpRequiredQuotes.reduce((acc, q) => acc + (q.totalAmount || 0), 0))}</strong> em negociações que podem esfriar. Envie um lembrete com 1 clique no WhatsApp.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setOnlyFollowUpDue(true);
              setSelectedStageFilter('all');
            }}
            className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow-sm shrink-0 active:scale-95 cursor-pointer"
          >
            <span>Ver {followUpRequiredQuotes.length} Propostas Pendentes</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Barra de Filtro de Datas & Períodos (Padrão: Hoje / Dia Corrente) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        
        {/* Esquerda: Contador de cotações no período selecionado */}
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-sky-50 text-sky-600 rounded-xl border border-sky-100 shrink-0">
            <Calendar className="w-4 h-4 text-sky-600" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-800">
                Período:
              </span>
              <span className="px-2 py-0.5 bg-sky-50 text-sky-700 border border-sky-200 rounded-lg text-xs font-mono font-bold">
                {getDateFilterLabel(dateFilter)}
              </span>
            </div>
            <span className="text-[10px] text-slate-400 font-medium">
              {stageStats.all.count} {stageStats.all.count === 1 ? 'proposta comercial no período' : 'propostas comerciais no período'}
              {stageStats.draft.count > 0 && ` • ${stageStats.draft.count} rascunho(s)`}
            </span>
          </div>
        </div>

        {/* Direita: Seletores Rápidos de Período & Busca por Dia / Intervalo */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-wrap w-full sm:w-auto">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-0.5 overflow-x-auto no-scrollbar max-w-full">
            <button
              type="button"
              onClick={() => setDateFilter('all')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                dateFilter === 'all' ? 'bg-white text-sky-700 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Todo o histórico de cotações (Padrão)"
            >
              Todas
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('today')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                dateFilter === 'today' ? 'bg-white text-sky-700 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Exibir cotações de hoje"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('yesterday')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                dateFilter === 'yesterday' ? 'bg-white text-sky-700 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Exibir cotações de ontem"
            >
              Ontem
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('7days')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                dateFilter === '7days' ? 'bg-white text-sky-700 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Últimos 7 dias"
            >
              7 dias
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('thisMonth')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                dateFilter === 'thisMonth' ? 'bg-white text-sky-700 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Cotações deste mês"
            >
              Este Mês
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('specificDate')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 flex items-center gap-1 ${
                dateFilter === 'specificDate' ? 'bg-white text-sky-700 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Filtrar por dia específico"
            >
              <Calendar className="w-3.5 h-3.5 text-sky-600" />
              <span>Por Dia</span>
            </button>
            <button
              type="button"
              onClick={() => setDateFilter('customRange')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 flex items-center gap-1 ${
                dateFilter === 'customRange' ? 'bg-white text-sky-700 shadow-2xs font-bold' : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Filtrar por intervalo de datas"
            >
              <CalendarDays className="w-3.5 h-3.5 text-sky-600" />
              <span>Período</span>
            </button>
          </div>
        </div>

      </div>

      {cloudFeedbackMsg && (
        <div className="bg-sky-50 border border-sky-200 text-sky-800 px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center justify-between shadow-2xs animate-fadeIn">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-600 shrink-0" />
            <span>{cloudFeedbackMsg}</span>
          </div>
          <button type="button" onClick={() => setCloudFeedbackMsg(null)} className="text-sky-600 hover:text-sky-900 p-1 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Se dateFilter === 'specificDate', mostra o campo para escolher o dia */}
      {dateFilter === 'specificDate' && (
        <div className="bg-sky-50/60 border border-sky-200/80 p-3 rounded-2xl flex flex-wrap items-center justify-end gap-3 text-xs animate-fadeIn ml-auto w-fit">
          <div className="flex items-center gap-1.5 font-semibold text-sky-900">
            <Calendar className="w-3.5 h-3.5 text-sky-600" />
            <span>Selecionar Dia:</span>
          </div>
          <input
            type="date"
            value={specificDate}
            onChange={(e) => setSpecificDate(e.target.value)}
            className="bg-white border border-slate-200 px-2.5 py-1 rounded-lg text-slate-800 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 text-xs font-mono"
          />
          {specificDate && (
            <button
              type="button"
              onClick={() => setDateFilter('today')}
              className="text-xs font-bold text-sky-700 hover:text-sky-900 underline cursor-pointer"
            >
              Voltar para Hoje
            </button>
          )}
        </div>
      )}

      {/* Se dateFilter === 'customRange', mostra os campos De / Até */}
      {dateFilter === 'customRange' && (
        <div className="bg-sky-50/60 border border-sky-200/80 p-3 rounded-2xl flex flex-wrap items-center justify-end gap-3 text-xs animate-fadeIn ml-auto w-fit">
          <div className="flex items-center gap-1.5 font-semibold text-sky-900">
            <Filter className="w-3.5 h-3.5 text-sky-600" />
            <span>Período Personalizado:</span>
          </div>
          <div className="flex items-center gap-2">
            <label className="text-slate-600 font-medium">De:</label>
            <input
              type="date"
              value={customStartDate}
              onChange={(e) => setCustomStartDate(e.target.value)}
              className="bg-white border border-slate-200 px-2.5 py-1 rounded-lg text-slate-800 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 text-xs font-mono"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-slate-600 font-medium">Até:</label>
            <input
              type="date"
              value={customEndDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className="bg-white border border-slate-200 px-2.5 py-1 rounded-lg text-slate-800 focus:border-sky-500 focus:ring-1 focus:ring-sky-500 text-xs font-mono"
            />
          </div>
          {(customStartDate || customEndDate) && (
            <button
              type="button"
              onClick={() => { setCustomStartDate(''); setCustomEndDate(''); }}
              className="text-xs font-bold text-sky-700 hover:text-sky-900 underline cursor-pointer"
            >
              Limpar datas
            </button>
          )}
        </div>
      )}

      {/* Barra de Busca e Ordenação */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-8 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-sky-500 transition"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={() => {
              setRecoveryInitialSearch('');
              setIsRecoveryModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/90 rounded-xl text-xs font-bold transition shadow-2xs cursor-pointer shrink-0"
            title="Recuperar orçamentos e rascunhos apagados acidentalmente da lixeira de segurança"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
            <span>Recuperar Apagados</span>
          </button>

          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />
            <span>Ordenar:</span>
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-xl px-2.5 py-1.5 focus:outline-none focus:border-sky-500"
          >
            <option value="recent">Horário de Envio (Mais Recentes)</option>
            <option value="amount_desc">Maior Valor (R$)</option>
            <option value="amount_asc">Menor Valor (R$)</option>
          </select>
        </div>
      </div>

      {/* Lembrete de Rascunhos Pendentes (Semáforo Vermelho - Destaque claro de pendência) */}
      {selectedStageFilter === 'all' && stageStats.draft.count > 0 && (
        <div className="bg-red-50/80 border border-red-200 rounded-2xl p-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white border border-red-300 text-red-600 flex items-center justify-center shrink-0">
              <FileEdit className="w-4 h-4 text-red-600" />
            </div>
            <div>
              <p className="text-xs font-bold text-red-950">
                Você possui {stageStats.draft.count} cotação(ões) em rascunho pendente
              </p>
              <p className="text-xs text-red-800">
                Total estimado em elaboração interna: {formatBRL(stageStats.draft.totalAmount)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleSelectStage('draft')}
            className="px-3.5 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer shrink-0 flex items-center gap-1.5 justify-center active:scale-95"
          >
            <span>Ver Rascunhos ({stageStats.draft.count})</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Lista de Propostas em Estilo Pipeline Row */}
      {filteredQuotes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center max-w-lg mx-auto shadow-xs space-y-3">
          <div className="w-12 h-12 bg-sky-50 text-sky-600 rounded-2xl flex items-center justify-center mx-auto border border-sky-100">
            <FileText className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-800">
            {selectedStageFilter === 'draft'
              ? 'Nenhum rascunho encontrado'
              : selectedStageFilter === 'all'
                ? 'Nenhuma proposta comercial emitida no período'
                : 'Nenhuma proposta encontrada'}
          </h3>
          <p className="text-xs text-slate-500 leading-relaxed">
            {selectedStageFilter === 'all' && stageStats.draft.count > 0
              ? `Você ainda não emitiu propostas comerciais no período selecionado, mas possui ${stageStats.draft.count} cotação(ões) em rascunho em aberto.`
              : searchTerm || selectedStageFilter !== 'all' || onlyFollowUpDue
                ? `Nenhum orçamento local corresponde à busca "${searchTerm || ''}".`
                : dateFilter === 'today'
                  ? 'Nenhuma proposta comercial emitida no dia de hoje até o momento.'
                  : `Nenhuma proposta comercial encontrada para o filtro (${getDateFilterLabel(dateFilter)}).`}
          </p>

          {/* Botão de Busca Direta na Nuvem (Supabase) quando a pesquisa local não encontrar */}
          {searchTerm.trim() && (
            <div className="pt-3 border-t border-slate-100 flex flex-col items-center gap-2">
              <button
                type="button"
                disabled={isSearchingCloud}
                onClick={handleCloudSearch}
                className="inline-flex items-center gap-2 px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer"
              >
                {isSearchingCloud ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Cloud className="w-4 h-4" />
                )}
                <span>
                  {isSearchingCloud ? 'Consultando Supabase...' : `Pesquisar "${searchTerm}" na Nuvem (Supabase)`}
                </span>
              </button>
              <p className="text-xs text-slate-400">
                Se a cotação foi criada em outro dispositivo ou ainda não baixou no navegador, a busca na nuvem localiza e inclui ela imediatamente.
              </p>
            </div>
          )}

          <div className="pt-2">
            <button
              type="button"
              onClick={() => {
                setRecoveryInitialSearch('');
                setIsRecoveryModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200/90 rounded-xl transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-600" />
              <span>Buscar em Backups e Rascunhos Apagados (Lixeira)</span>
            </button>
          </div>

          {selectedStageFilter === 'all' && stageStats.draft.count > 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => handleSelectStage('draft')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-red-900 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition cursor-pointer"
              >
                <FileEdit className="w-3.5 h-3.5 text-red-600" />
                Visualizar {stageStats.draft.count} Rascunho(s)
              </button>
            </div>
          )}
          {dateFilter !== 'all' && (!stageStats.draft.count || selectedStageFilter !== 'all') && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setDateFilter('all')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-xl transition cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5 text-sky-600" />
                Ver Todo o Histórico
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredQuotes.map((q) => {
            const currentStage = normalizeStatus(q);
            const isDue = isFollowUpDue(q);
            const stageConfig = getStageVisualConfig(currentStage);
            const StageIcon = stageConfig.icon;

            return (
              <div
                key={q.id}
                className={`bg-white border border-slate-200 ${stageConfig.cardBorder} rounded-2xl p-4 shadow-2xs transition-all duration-200 hover:shadow-md flex flex-col gap-3 group`}
              >
                {/* 1. Nível Superior: Identificação da Proposta & Cliente à esquerda, Financeiro à direita */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  {/* Esquerda: Código, Data/Hora e Dados do Cliente */}
                  <div className="space-y-1.5 flex-1 min-w-0">
                    {(() => {
                      const { displayDate, displayTime } = formatQuoteDateTime(q);
                      return (
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`font-mono text-xs font-bold ${stageConfig.badge} px-2.5 py-0.5 rounded-lg border shadow-2xs flex items-center gap-1`}>
                            <StageIcon className="w-3 h-3 shrink-0" />
                            <span>{q.code || 'PROPOSTA'}</span>
                          </span>
                          {q.clientOrderNumber && (
                            <span 
                              className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-lg border border-slate-300 flex items-center gap-1 shadow-2xs"
                              title="Ordem de Compra / Pedido do Cliente"
                            >
                              <Tag className="w-3 h-3 text-slate-500" />
                              <span>OC: {q.clientOrderNumber}</span>
                            </span>
                          )}
                          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{displayDate}</span>
                            </span>
                            {displayTime && (
                              <span 
                                className="flex items-center gap-1 bg-slate-100 text-slate-700 border border-slate-200/80 px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold"
                                title={q.sentAt ? `Horário do envio: ${displayTime}` : `Horário de criação: ${displayTime}`}
                              >
                                <Clock className="w-2.5 h-2.5 text-slate-500 shrink-0" />
                                <span>{displayTime}</span>
                              </span>
                            )}
                          </div>
                          {currentStage === 'draft' && (
                            <span 
                              className="px-2 py-0.5 bg-red-50 text-red-900 border border-red-200 rounded-full text-[10px] font-bold flex items-center gap-1 shadow-2xs"
                              title="Orçamento em rascunho (pendente de envio)"
                            >
                              <FileEdit className="w-2.5 h-2.5 text-red-600" />
                              Rascunho Pendente
                            </span>
                          )}

                          {/* [A] Alerta de Idade da Cotação / Preço de Fornecedor (Proteção de Margem) */}
                          {(() => {
                            const quoteMs = parseQuoteTimestamp(q);
                            const ageInDays = Math.floor((Date.now() - quoteMs) / (1000 * 60 * 60 * 24));
                            if (currentStage !== 'approved' && currentStage !== 'lost' && ageInDays >= 5) {
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (onEditQuote) {
                                      onEditQuote(q);
                                    }
                                  }}
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 border shadow-2xs cursor-pointer active:scale-95 transition ${
                                    ageInDays >= 10 
                                      ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-300' 
                                      : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                                  }`}
                                  title={`Custos cotados há ${ageInDays} dias. Clique para abrir e revalidar os preços dos fornecedores agora.`}
                                >
                                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                  <span>Custos de {ageInDays}d atrás</span>
                                  <span className="text-[10px] underline font-semibold ml-0.5">Rechecar</span>
                                </button>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      );
                    })()}

                    <div>
                      <h3 className="text-sm font-bold text-slate-900 group-hover:text-sky-700 transition flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{q.clientCompany || 'Cliente sem nome'}</span>
                      </h3>
                      <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5 flex-wrap">
                        <span className="flex items-center gap-1">
                          <User className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{q.contactPerson || 'Comprador não especificado'}</span>
                        </span>
                        {q.clientEmail && (
                          <span className="text-slate-400 truncate max-w-[220px]">
                            • {q.clientEmail}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Direita: Valores Financeiros & Margem com destaque executivo */}
                  <div className="sm:text-right shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 flex sm:flex-col justify-between sm:justify-start items-baseline sm:items-end">
                    <span className="text-base sm:text-lg font-mono font-bold text-emerald-700 block">
                      {formatBRL(q.totalAmount)}
                    </span>
                    <div className="flex items-center sm:justify-end gap-2 text-xs text-slate-500 mt-0.5">
                      <span>{q.items?.length || 0} produto(s)</span>
                      <span>•</span>
                      <span className="font-semibold text-sky-700 font-mono">
                        {q.averageMargin?.toFixed(0) || 25}% margem
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. Nível Inferior: Barra de Controle (Stepper do Pipeline à esquerda + Ações à direita) */}
                <div className="border-t border-slate-100 pt-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                  {/* Stepper de Estágio Comercial Interativo */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center bg-slate-50 p-1 rounded-xl border border-slate-200 overflow-x-auto max-w-full">
                      {PIPELINE_STAGES.map((stage, idx) => {
                        const isCurrent = currentStage === stage.id;
                        const Icon = stage.icon;

                        return (
                          <React.Fragment key={stage.id}>
                            <button
                              type="button"
                              onClick={() => {
                                if (stage.id === 'approved') {
                                  handleOpenApprovalModal(q);
                                } else if (onUpdateQuoteStatus) {
                                  onUpdateQuoteStatus(q.id, stage.id, q.code);
                                }
                              }}
                              className={`py-1 px-2.5 sm:px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                                isCurrent
                                  ? `${stage.activeBg} ${stage.activeText} border ${stage.activeBorder} shadow-2xs`
                                  : 'text-slate-500 hover:text-slate-800 hover:bg-white/80'
                              }`}
                              title={`Mover para estágio: ${stage.label}`}
                            >
                              <Icon className={`w-3.5 h-3.5 ${isCurrent ? stage.activeText : 'text-slate-400'}`} />
                              <span className="text-xs sm:text-xs">{stage.shortLabel}</span>
                            </button>
                            {idx < PIPELINE_STAGES.length - 1 && (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0 mx-0.5" />
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>

                    {/* Botão de Gestão de Itens Aprovados quando a proposta está Ganha */}
                    {currentStage === 'approved' && (
                      <button
                        type="button"
                        onClick={() => handleOpenApprovalModal(q)}
                        className="text-xs text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 font-bold px-2.5 py-1 rounded-lg transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                        title="Ver e ajustar itens aprovados desta proposta"
                      >
                        <PackageCheck className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Itens Aprovados</span>
                      </button>
                    )}

                    {/* Opção discreta de marcar como Perdida */}
                    {currentStage === 'lost' ? (
                      <span className="text-[10px] text-rose-700 bg-rose-50 px-2 py-1 rounded-lg border border-rose-200 font-bold flex items-center gap-1">
                        <X className="w-3 h-3 text-rose-600" />
                        <span>Perdida {q.lossReason ? `(${q.lossReason})` : '/ Declinada'}</span>
                      </span>
                    ) : (
                      onUpdateQuoteStatus && (
                        <button
                          type="button"
                          onClick={() => setQuoteForLoss(q)}
                          className="text-xs text-slate-400 hover:text-rose-600 transition flex items-center gap-1 px-2 py-1 hover:bg-rose-50 rounded-lg cursor-pointer"
                          title="Marcar como proposta perdida e registrar motivo"
                        >
                          <X className="w-3 h-3" />
                          <span>Perdida</span>
                        </button>
                      )
                    )}
                  </div>

                  {/* Botões de Ação Padronizados */}
                  <div className="flex items-center md:justify-end gap-1.5 shrink-0 flex-wrap">
                    {onEditQuote && (
                      <button
                        type="button"
                        onClick={() => {
                          if (currentStage === 'draft') {
                            const todayFormatted = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
                            onEditQuote({ ...q, date: todayFormatted });
                          } else {
                            onEditQuote(q);
                          }
                        }}
                        className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-700 hover:text-sky-900 border border-sky-200 rounded-xl font-bold text-xs transition flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95"
                        title="Editar proposta no QuoteBuilder"
                      >
                        <FileEdit className="w-3.5 h-3.5 text-sky-600" />
                        <span>Editar</span>
                      </button>
                    )}

                    {onDuplicateQuote && (
                      <button
                        type="button"
                        onClick={() => {
                          setUpdateCostsOption(true);
                          setQuoteForDuplicate(q);
                        }}
                        className="px-3 py-1.5 bg-slate-50 hover:bg-sky-50 text-slate-700 hover:text-sky-800 border border-slate-200 hover:border-sky-200 rounded-xl font-bold text-xs transition flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95"
                        title="Duplicar proposta trazendo custos e links mais recentes"
                      >
                        <Copy className="w-3.5 h-3.5 text-sky-600" />
                        <span>Duplicar</span>
                      </button>
                    )}

                    {currentStage === 'approved' && onNavigateToPurchases && (
                      <button
                        type="button"
                        onClick={onNavigateToPurchases}
                        className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl font-bold text-xs transition flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95"
                        title="Abrir Central de Compras / Suprimentos com esta proposta"
                      >
                        <ShoppingCart className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Central de Compras</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (currentStage === 'draft') {
                          const todayFormatted = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
                          onOpenQuote({ ...q, date: todayFormatted });
                        } else {
                          onOpenQuote(q);
                        }
                      }}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 rounded-xl font-bold text-xs transition flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95"
                      title="Visualizar documento pronto para impressão/PDF"
                    >
                      <Eye className="w-3.5 h-3.5 text-slate-600" />
                      <span>Visualizar</span>
                    </button>

                    {isFollowUpDue(q) ? (
                      <button
                        type="button"
                        onClick={() => {
                          setWhatsAppInitialMode('followup');
                          setQuoteForWhatsApp(q);
                        }}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-xs transition flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95 animate-pulse"
                        title="Enviar Follow-up amigável no WhatsApp (> 3 dias sem retorno)"
                      >
                        <Clock className="w-3.5 h-3.5 text-white" />
                        <span>Follow-up</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setWhatsAppInitialMode('full');
                          setQuoteForWhatsApp(q);
                        }}
                        className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300/80 rounded-xl font-bold text-xs transition flex items-center gap-1.5 shadow-2xs cursor-pointer active:scale-95"
                        title="Copiar ou abrir proposta comercial direto no WhatsApp do comprador"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                        <span>WhatsApp</span>
                      </button>
                    )}

                    {onDeleteQuote && (
                      <button
                        type="button"
                        onClick={() => setQuoteToDelete(q)}
                        className="px-2.5 py-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-slate-200/80 hover:border-rose-200 rounded-xl transition flex items-center justify-center shadow-2xs cursor-pointer active:scale-95"
                        title="Excluir proposta"
                      >
                        <Trash2 className="w-4 h-4 text-rose-500" />
                      </button>
                    )}
                  </div>
                </div>

              </div>
            );
          })}
        </div>
      )}

      {/* Modal Moderno de Confirmação de Exclusão */}
      {quoteToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md animate-in fade-in">
          <div 
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in zoom-in-95 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0 border border-rose-100">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Excluir Orçamento?
                </h3>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Tem certeza que deseja excluir o orçamento <strong className="font-mono text-slate-700">{quoteToDelete.code}</strong> da empresa <strong className="text-slate-700">"{quoteToDelete.clientCompany}"</strong>?
                </p>
                <p className="text-xs text-rose-600 font-semibold mt-1">
                  Esta ação não poderá ser desfeita.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuoteToDelete(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1 text-slate-600">
              <div className="flex justify-between">
                <span>Comprador:</span>
                <span className="font-medium text-slate-800">{quoteToDelete.contactPerson || 'Não informado'}</span>
              </div>
              <div className="flex justify-between">
                <span>Total:</span>
                <span className="font-mono font-bold text-emerald-700">
                  {formatBRL(quoteToDelete.totalAmount)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setQuoteToDelete(null)}
                className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl border border-slate-200 transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onDeleteQuote && quoteToDelete) {
                    onDeleteQuote(quoteToDelete);
                  }
                  setQuoteToDelete(null);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sim, Excluir</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Confirmação e Seleção de Itens Aprovados */}
      {quoteForApproval && (
        <QuoteApprovalModal
          quote={quoteForApproval}
          isOpen={Boolean(quoteForApproval)}
          onClose={() => setQuoteForApproval(null)}
          onConfirmApproval={(updatedQuote) => {
            if (onUpdateQuote) {
              onUpdateQuote(updatedQuote);
            } else if (onUpdateQuoteStatus) {
              onUpdateQuoteStatus(updatedQuote.id, 'approved', updatedQuote.code);
            }
            setQuoteForApproval(null);
          }}
        />
      )}

      {/* Modal Inteligente de Duplicação / Re-cotação (Item 1.B) */}
      {quoteForDuplicate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <span className="px-2.5 py-0.5 bg-sky-50 text-sky-700 border border-sky-200 text-xs font-bold font-mono uppercase tracking-wider rounded-lg">
                  {quoteForDuplicate.code || 'PROPOSTA'}
                </span>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 mt-2">
                  <Copy className="w-4 h-4 text-sky-600" />
                  <span>Duplicar / Re-cotar Proposta</span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Cliente: <strong className="text-slate-800">{quoteForDuplicate.clientCompany}</strong> ({quoteForDuplicate.items?.length || 0} itens)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuoteForDuplicate(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Selecione o modo de cálculo para a nova proposta:
              </label>

              {/* Opção 1: Atualizar custos e links com base nos dados mais recentes */}
              <div
                onClick={() => setUpdateCostsOption(true)}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition flex items-start gap-3 ${
                  updateCostsOption
                    ? 'border-sky-500 bg-sky-50/50 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  updateCostsOption ? 'border-sky-600 bg-sky-600' : 'border-slate-300 bg-white'
                }`}>
                  {updateCostsOption && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-900">Atualizar custos e links mais recentes</span>
                    <span className="text-[10px] font-bold text-sky-700 bg-sky-100 px-1.5 py-0.2 rounded">Recomendado</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Recalcula os custos unitários e preços de venda trazendo automaticamente os valores e os links de compra mais recentes do catálogo, compras reais e propostas recentes.
                  </p>
                </div>
              </div>

              {/* Opção 2: Manter custos originais */}
              <div
                onClick={() => setUpdateCostsOption(false)}
                className={`p-3.5 rounded-xl border-2 cursor-pointer transition flex items-start gap-3 ${
                  !updateCostsOption
                    ? 'border-sky-500 bg-sky-50/50 shadow-xs'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  !updateCostsOption ? 'border-sky-600 bg-sky-600' : 'border-slate-300 bg-white'
                }`}>
                  {!updateCostsOption && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <span className="text-xs font-bold text-slate-900">Manter custos, preços e links originais</span>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Preserva exatamente os mesmos valores unitários, totais e links de quando a cotação foi feita originalmente.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setQuoteForDuplicate(null)}
                className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer active:scale-95"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDuplicating}
                onClick={async () => {
                  if (!onDuplicateQuote || !quoteForDuplicate) return;
                  try {
                    setIsDuplicating(true);
                    await onDuplicateQuote(quoteForDuplicate, updateCostsOption);
                  } finally {
                    setIsDuplicating(false);
                    setQuoteForDuplicate(null);
                  }
                }}
                className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-xs cursor-pointer active:scale-95"
              >
                <Copy className="w-4 h-4" />
                <span>{isDuplicating ? 'Duplicando...' : 'Confirmar & Abrir Cotação'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Registro de Motivo de Perda */}
      {quoteForLoss && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden animate-scaleIn">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-rose-50 text-rose-600 rounded-xl border border-rose-100">
                  <X className="w-4 h-4 text-rose-600" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Registrar Motivo de Perda
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    Proposta {quoteForLoss.code || quoteForLoss.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuoteForLoss(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Selecione o motivo pelo qual a proposta não foi fechada:
              </label>

              <div className="space-y-1.5">
                {LOSS_REASONS.map(reason => (
                  <label
                    key={reason}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition text-xs font-medium ${
                      selectedLossReason === reason
                        ? 'bg-rose-50/70 border-rose-300 text-rose-950 font-bold'
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="lossReason"
                      value={reason}
                      checked={selectedLossReason === reason}
                      onChange={() => setSelectedLossReason(reason)}
                      className="text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <span>{reason}</span>
                  </label>
                ))}
              </div>

              {selectedLossReason === 'Outro motivo' && (
                <div className="pt-1">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Descreva o motivo:
                  </label>
                  <input
                    type="text"
                    value={customLossReason}
                    onChange={(e) => setCustomLossReason(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-rose-500"
                  />
                </div>
              )}
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setQuoteForLoss(null)}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmLoss}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-xl shadow-xs transition cursor-pointer"
              >
                Confirmar Perda
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Envio e Copia para WhatsApp */}
      {quoteForWhatsApp && (
        <WhatsAppQuoteModal
          isOpen={Boolean(quoteForWhatsApp)}
          onClose={() => setQuoteForWhatsApp(null)}
          quote={quoteForWhatsApp}
          initialMode={whatsAppInitialMode}
        />
      )}

      {/* Central de Recuperação de Propostas e Rascunhos Excluídos */}
      {isRecoveryModalOpen && (
        <QuoteRecoveryModal
          isOpen={true}
          onClose={() => setIsRecoveryModalOpen(false)}
          initialSearchTerm={recoveryInitialSearch}
          onRestoreQuote={(restoredQuote) => {
            if (onUpdateQuote) {
              onUpdateQuote(restoredQuote);
            }
            if (selectedStageFilter !== 'draft') {
              handleSelectStage('draft');
            }
          }}
        />
      )}

    </div>
  );
};

export const SentHistoryView = React.memo(SentHistoryViewComponent);
