import { useState, useRef, useEffect, useCallback } from 'react'
import {
  ArrowLeft,
  Sparkles,
  FileText,
  Download,
  RotateCcw,
  Share2,
  Settings,
  Maximize2,
  Plus,
  Mic,
  ArrowUp,
  Square,
  Code2,
  Bot,
  Zap,
  TrendingUp,
  BarChart2,
  Search,
  BookOpen,
  Menu,
  AlertTriangle,
  LogIn,
  ChevronRight,
  Layers,
  HelpCircle,
  ArrowRight,
  ExternalLink,
} from 'lucide-react'
import LiveAgentStream from './LiveAgentStream'
import ArthaReasoningBlock from './ArthaReasoningBlock'
import ResearchProcessGraph from './ResearchProcessGraph'
import ReportPreview, { SynthesisNarrativeBlock } from './ReportPreview'
import Sidebar from './Sidebar'
import PdfViewerModal from './PdfViewerModal'
import Logo from './Logo'
import ArthaCopilot from './ArthaCopilot'
import CopilotMarkdown from './CopilotMarkdown'
import { api } from '../api/client'
import {
  persistReportPdfToStorage,
  saveChatQuery,
  canGuestGenerateReport,
  recordGuestReportUsage,
} from '../storage/chatSessions'
import {
  detectQueryType,
  getCopilotResponse,
  getFollowupSuggestions,
  extractTargetOrganization,
  extractStockEntities,
} from '../utils/queryRouter'

// Display names for the backend's routing intents. Mirrors ROUTING_TABLE in
// `backend/app/crew/routing.py` — previously every non-compare intent was
// labelled "Fundamental Health", which mislabelled five of the seven.
const INTENT_LABEL = {
  conversational: 'Conversational',
  price_move: 'Price Move',
  long_term: 'Long-Term Thesis',
  hiring: 'Hiring & Workforce',
  compare: 'Peer Comparison',
  document: 'Document Analysis',
}

function TypewriterMessage({ text = '', shouldAnimate = false, onTypingDone }) {
  const [typedLength, setTypedLength] = useState(() => (shouldAnimate ? 0 : text.length))
  const [isDone, setIsDone] = useState(() => !shouldAnimate)

  useEffect(() => {
    if (!shouldAnimate) {
      setTypedLength(text.length)
      setIsDone(true)
      onTypingDone?.()
      return
    }

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setTypedLength(text.length)
      setIsDone(true)
      onTypingDone?.()
      return
    }

    setTypedLength(0)
    setIsDone(false)
    let index = 0
    const step = 4
    const speed = 10

    const timer = setInterval(() => {
      index += step
      if (index >= text.length) {
        setTypedLength(text.length)
        setIsDone(true)
        clearInterval(timer)
        onTypingDone?.()
      } else {
        setTypedLength(index)
      }
    }, speed)

    return () => clearInterval(timer)
  }, [text, shouldAnimate])

  const visibleText = isDone ? text : text.slice(0, typedLength)

  return (
    <div className="relative">
      <CopilotMarkdown content={visibleText} />
      {!isDone && (
        <span className="inline-block h-3.5 w-1.5 ml-1 bg-[#22c55e] animate-pulse rounded-xs align-middle" />
      )}
    </div>
  )
}

function ConversationalCopilot({ messages = [], onAction, user, onOpenAuth, running = false, isDone = false }) {
  const isLoggedIn = Boolean(user && !user.guest && user.uid && !String(user.uid).startsWith('guest_'))
  const [completedTypingIds, setCompletedTypingIds] = useState(() => new Set())

  return (
    <div className="flex flex-col gap-4 animate-fade-up">
      {messages.map((msg, idx) => {
        const isUser = msg.role === 'user'
        const isLatestAssistant = !isUser && idx === messages.length - 1
        const hasFinishedTyping = completedTypingIds.has(msg.id || idx) || (!isLatestAssistant && messages.length > 1)

        if (isUser) {
          return (
            <div key={msg.id || idx} className="studio-user-query-card flex justify-end studio-fade-up scroll-mt-6" tabIndex={-1}>
              <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-gradient-to-r from-emerald-500/20 to-teal-500/25 border border-emerald-400/40 px-4 py-2.5 shadow-lg ring-1 ring-emerald-400/30">
                <p className="text-[13.5px] font-medium text-emerald-50 leading-relaxed">{msg.text}</p>
              </div>
            </div>
          )
        }

        return (
          <div key={msg.id || idx} className="rounded-2xl border border-white/10 bg-[#1e2026] p-4 sm:p-5 shadow-lg space-y-4 studio-fade-up">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-600 shadow-sm">
                <Bot size={15} className="text-white drop-shadow-sm" />
              </div>
              <span className="text-[12px] font-bold text-white">Artha AI Copilot</span>
              {!hasFinishedTyping && (
                <span className="flex gap-1 ml-1">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="h-1.5 w-1.5 rounded-full bg-teal-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                </span>
              )}
            </div>

            <TypewriterMessage
              text={msg.text}
              shouldAnimate={!hasFinishedTyping}
              onTypingDone={() => {
                setCompletedTypingIds((prev) => new Set(prev).add(msg.id || idx))
              }}
            />

            {/* Live Web Search Badge */}
            {msg.searchUsed && (
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-medium bg-emerald-500/10 border border-emerald-500/20 rounded-full px-2.5 py-1 w-fit">
                <Search size={12} className="text-emerald-400 shrink-0" />
                <span>Live Web Search Grounded</span>
              </div>
            )}

            {/* Live Web Sources */}
            {hasFinishedTyping && Array.isArray(msg.sources) && msg.sources.length > 0 && (
              <div className="pt-2 border-t border-white/5 text-[11px] text-slate-400">
                <span className="font-semibold text-slate-300">Live Sources:</span>
                <div className="flex flex-wrap gap-2 mt-1.5">
                  {msg.sources.slice(0, 4).map((src, sIdx) => (
                    <a
                      key={sIdx}
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 hover:border-emerald-500/40 hover:text-emerald-300 transition text-[11px] max-w-[280px]"
                    >
                      <ExternalLink size={10} className="shrink-0 text-slate-400" />
                      <span className="truncate">{src.title || src.url}</span>
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Interactive Clarification Card (Options & Custom Response) */}
            {msg.clarification && (
              <div className="mt-3.5 rounded-2xl border border-emerald-500/35 bg-emerald-950/25 p-3.5 sm:p-4 backdrop-blur-md animate-fade-in shadow-inner text-left">
                <div className="flex items-center gap-2 mb-2.5 text-emerald-400 font-semibold text-xs sm:text-[13px]">
                  <HelpCircle size={15} className="text-emerald-400 shrink-0" />
                  <span>{msg.clarification.prompt || 'Clarification needed — tap an option or type a response:'}</span>
                </div>

                {/* Selectable Option Buttons */}
                {Array.isArray(msg.clarification.options) && msg.clarification.options.length > 0 && (
                  <div className="flex flex-col gap-2 mb-3">
                    {msg.clarification.options.map((opt, optIdx) => (
                      <button
                        key={`conv-opt-${optIdx}`}
                        type="button"
                        onClick={() => onAction(opt)}
                        className="flex items-center justify-between text-left rounded-xl border border-white/15 bg-white/[0.06] hover:bg-emerald-500/20 hover:border-emerald-500/40 px-3.5 py-2.5 min-h-[44px] text-xs sm:text-[13px] text-white/95 transition-all group active:scale-[0.98] cursor-pointer"
                      >
                        <span className="font-medium leading-snug">{opt}</span>
                        <ArrowRight size={14} className="text-emerald-400 opacity-70 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Custom Response Write-in Box */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    const formEl = e.currentTarget
                    const input = formEl.elements.convClarificationText
                    const val = (input?.value || '').trim()
                    if (val) {
                      onAction(val)
                      input.value = ''
                    }
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <input
                    name="convClarificationText"
                    type="text"
                    placeholder="Or type a custom response..."
                    className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 min-h-[42px] text-[16px] sm:text-xs text-white placeholder-white/40 focus:border-emerald-500/60 focus:outline-none transition-colors"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 border border-emerald-400/50 px-4 py-2.5 min-h-[42px] text-xs font-extrabold text-slate-950 transition-all shrink-0 active:scale-95 cursor-pointer"
                  >
                    Submit
                  </button>
                </form>
              </div>
            )}

            {/* Suggestions on latest assistant turn (available for all users whenever research is not actively running) */}
            {isLatestAssistant && hasFinishedTyping && !running && Array.isArray(msg.suggestions) && msg.suggestions.length > 0 && (
              <div className="pt-3 border-t border-white/5 space-y-2 animate-fade-in">
                <p className="text-[11px] font-medium text-[#5f6368] uppercase tracking-wide px-0.5">
                  Suggested Research Actions →
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {msg.suggestions.map((sug, sIdx) => {
                    const sugObj = typeof sug === 'string' ? { label: sug, type: 'stock' } : sug
                    const sugLabel = sugObj.label || String(sug)
                    const isCompare = sugObj.isCompareAll || sugLabel.toLowerCase().startsWith('compare all')
                    const isStock = sugObj.type === 'stock' || detectQueryType(sugLabel) === 'stock'
                    const Icon = isCompare ? Layers : (isStock ? TrendingUp : BookOpen)
                    const iconColor = isCompare ? '#38bdf8' : (isStock ? '#34a853' : '#ea4335')
                    return (
                      <button
                        key={sugLabel || sIdx}
                        type="button"
                        onClick={() => onAction(sugLabel)}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 min-h-[42px] text-left text-[12px] sm:text-[12.5px] transition group cursor-pointer active:scale-[0.98] ${
                          isCompare
                            ? 'col-span-full border-sky-500/35 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 hover:border-sky-500/50 hover:text-white shadow-sm'
                            : 'border-white/10 bg-white/5 text-[#bdc1c6] hover:bg-white/10 hover:text-white hover:border-white/20'
                        }`}
                      >
                        <Icon size={14} style={{ color: iconColor }} className="shrink-0 group-hover:scale-110 transition-transform" />
                        <span className="truncate">{sugLabel}</span>
                        {isCompare ? (
                          <span className="ml-auto text-[9.5px] px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/30 font-mono font-semibold">
                            Compare All Agents
                          </span>
                        ) : isStock && (
                          <span className="ml-auto text-[9.5px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono">
                            LangGraph
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )
      })}

      {/* Non-intrusive Cloud Sync & Sign In Hint (shown when guest) */}
      {!isLoggedIn && (
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-white/10 bg-white/5 animate-fade-up">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <Sparkles size={15} />
            </div>
            <div className="min-w-0">
              <p className="text-[12.5px] font-semibold text-white truncate">Sign in to save research history</p>
              <p className="text-[11px] text-slate-400 truncate">Cloud sync across devices & PDF reports</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#22c55e] to-[#16a34a] px-3 py-1.5 text-[11.5px] font-extrabold text-slate-950 shadow hover:brightness-110 transition cursor-pointer shrink-0"
          >
            <LogIn size={13} />
            <span>Sign In</span>
          </button>
        </div>
      )}
    </div>
  )
}

function InlineReportBriefCard({ job, pdfUrl, onViewPdf, onOpenReport, researchMode = 'beginner' }) {
  const report = job?.report
  if (!report) return null

  const oa = report.overall_assessment || {}
  const company = report.company || {}
  const classification = String(oa.classification || 'ASSESSED').toUpperCase()
  const isPositive = classification.includes('BUY') || classification.includes('POSITIVE')
  const isNegative = classification.includes('SELL') || classification.includes('NEGATIVE') || classification.includes('AVOID')

  // Financial health / metrics summary if present
  const metrics = company.metrics || report.metrics || {}
  const pe = oa.pe_ratio ?? metrics.pe_ratio ?? metrics.pe
  const roe = oa.roe_pct ?? metrics.roe_pct ?? metrics.roe
  const opm = oa.opm_pct ?? metrics.opm_pct ?? metrics.opm
  const de = oa.debt_equity ?? metrics.debt_equity ?? metrics.de

  // Bull & Bear points
  const bullPoints = report.bull_thesis?.points || report.thesis_summary?.bull_points || []
  const bearPoints = report.bear_thesis?.points || report.thesis_summary?.bear_points || report.evidence_gaps || []

  const compList = (company.comparison || []).filter(Boolean)
  const isComparison = compList.length >= 2 || Boolean(company.is_comparison)
  const price = report.market?.price
    ? `${report.market?.currency === 'USD' ? '$' : '₹'}${report.market.price}`
    : (company.price || company.entity_card?.current_price || null)

  return (
    <div className="rounded-2xl border border-white/10 bg-[#1e2026] p-4 sm:p-6 shadow-2xl space-y-4 animate-fade-up">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shadow-md">
            <FileText size={22} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-bold text-white truncate">
                {company.name || 'Institutional Research Brief'}
              </h3>
              {company.ticker && (
                <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-300">
                  {company.ticker} {company.exchange ? `· ${company.exchange}` : ''}
                </span>
              )}
              {!isComparison && price && (
                <span className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300 flex items-center gap-1 shadow-sm">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Live: {price}</span>
                </span>
              )}
              {isComparison && compList.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {compList.map((c, idx) => (
                    <span key={idx} className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 font-mono text-[10.5px] font-bold text-emerald-300 flex items-center gap-1 shadow-sm">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="text-slate-300 font-normal">{c.ticker || c.name}:</span>
                      <span>{c.price || 'Live Quote'}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <p className="text-[11.5px] text-slate-400 mt-0.5">
              Multi-Agent Evidence Audit · 100% Citation Grounded
            </p>
          </div>
        </div>

        {/* Verdict Badge */}
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold font-mono tracking-wide ${
              isPositive
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                : isNegative
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-[0_0_12px_rgba(244,63,94,0.25)]'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-[0_0_12px_rgba(245,158,11,0.25)]'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-current" />
            {classification}
          </span>
        </div>
      </div>

      {/* Executive Summary in structured card deck */}
      {report.executive_summary && (
        <div className="pt-1">
          <SynthesisNarrativeBlock text={report.executive_summary} sources={report.sources || []} />
        </div>
      )}

      {/* Rationale */}
      {oa.rationale && (
        <div className="text-xs text-slate-300 leading-relaxed space-y-1">
          <span className="font-semibold text-emerald-400 block font-mono text-[10.5px] uppercase tracking-wider">
            Synthesis Rationale
          </span>
          <p>{oa.rationale}</p>
        </div>
      )}

      {/* Key Metrics Chips (if available) */}
      {(price != null || pe != null || roe != null || opm != null || de != null) && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          {price != null && !isComparison && (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-2.5 text-center">
              <span className="text-[10.5px] font-mono text-emerald-400/80 block">Current Stock Price</span>
              <span className="text-sm font-bold text-emerald-300 font-mono">{price}</span>
            </div>
          )}
          {pe != null && (
            <div className="rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-center">
              <span className="text-[10.5px] font-mono text-slate-400 block">P/E Ratio</span>
              <span className="text-sm font-bold text-white font-mono">{pe}x</span>
            </div>
          )}
          {roe != null && (
            <div className="rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-center">
              <span className="text-[10.5px] font-mono text-slate-400 block">ROE</span>
              <span className="text-sm font-bold text-emerald-400 font-mono">{roe}%</span>
            </div>
          )}
          {opm != null && (
            <div className="rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-center">
              <span className="text-[10.5px] font-mono text-slate-400 block">Operating Margin</span>
              <span className="text-sm font-bold text-teal-300 font-mono">{opm}%</span>
            </div>
          )}
          {de != null && (
            <div className="rounded-xl border border-white/5 bg-white/[0.02] p-2.5 text-center">
              <span className="text-[10.5px] font-mono text-slate-400 block">Debt / Equity</span>
              <span className="text-sm font-bold text-slate-200 font-mono">{de}</span>
            </div>
          )}
        </div>
      )}

      {/* Bull & Bear Dual-Thesis Mini Row */}
      {(bullPoints.length > 0 || bearPoints.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {bullPoints.length > 0 && (
            <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-left">
              <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-semibold mb-1.5">
                <TrendingUp size={13} />
                <span>Bull Catalysts</span>
              </div>
              <ul className="space-y-1 text-[11.5px] text-slate-300 list-disc list-inside">
                {bullPoints.slice(0, 2).map((pt, i) => (
                  <li key={i} className="truncate">{typeof pt === 'string' ? pt : pt.claim || pt.point}</li>
                ))}
              </ul>
            </div>
          )}
          {bearPoints.length > 0 && (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-left">
              <div className="flex items-center gap-1.5 text-amber-400 text-xs font-semibold mb-1.5">
                <AlertTriangle size={13} />
                <span>Downside Risks</span>
              </div>
              <ul className="space-y-1 text-[11.5px] text-slate-300 list-disc list-inside">
                {bearPoints.slice(0, 2).map((pt, i) => (
                  <li key={i} className="truncate">{typeof pt === 'string' ? pt : pt.claim || pt.point}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
        <div className="flex flex-wrap items-center gap-2">
          {onOpenReport && (
            <button
              type="button"
              onClick={onOpenReport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-slate-950 px-3.5 py-2 text-xs font-extrabold transition shadow-md cursor-pointer active:scale-95"
            >
              <FileText size={13} />
              <span>Open In-App Report ({researchMode})</span>
            </button>
          )}
          <button
            type="button"
            onClick={onViewPdf}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white px-3.5 py-2 text-xs font-semibold transition cursor-pointer active:scale-95"
          >
            <Maximize2 size={13} />
            <span>PDF Dossier</span>
          </button>
          {pdfUrl && (
            <a
              href={pdfUrl}
              download={`ArthaLens_${company.ticker || 'Research'}.pdf`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition cursor-pointer"
            >
              <Download size={13} />
              <span className="hidden sm:inline">Download PDF</span>
            </a>
          )}
        </div>
        <span className="text-[11px] font-mono text-slate-400">
          Ask questions about this report below ↓
        </span>
      </div>
    </div>
  )
}

// ─── Stable Top Header (defined outside to preserve input focus) ──────────────
function StudioTopHeader({
  activeQuery,
  isConversational,
  entities,
  isStockQuery,
  researchMode,
  setResearchMode,
  onBackToStart,
  onNewResearch,
  running,
  submitting = false,
  pdfUrl,
  user,
  onToggleSidebar,
  onOpenAuth,
  onLogout,
  onViewPdf,
  onShare,
  isDone,
  activeView = 'chat',
  setActiveView,
  hasReport = false,
}) {
  const resolved = (entities || []).map((e) => e.name || e.ticker).filter(Boolean)
  const workspaceTitle = isConversational
    ? 'Artha AI Copilot'
    : resolved.length === 1
    ? `${resolved[0]} Research`
    : resolved.length > 1
    ? `${resolved.join(' vs ')}`
    : 'Artha AI Workspace'

  const [profileOpen, setProfileOpen] = useState(false)
  const isLoggedIn = Boolean(user && !user.guest && user.uid && !String(user.uid).startsWith('guest_'))
  const userInitials = (user?.displayName || user?.name || user?.email || 'A').trim().charAt(0).toUpperCase()

  return (
    <header className="studio-top-header flex shrink-0 items-center justify-between border-b border-white/10 bg-[#16181e] px-1.5 sm:px-6 z-20 min-h-[48px] sm:min-h-[52px]">
      {/* Left: Clean Home button (compact on mobile) */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
        <button
          type="button"
          onClick={onBackToStart}
          className="flex h-8 w-8 sm:h-9 sm:w-auto shrink-0 items-center justify-center sm:gap-1.5 rounded-lg sm:rounded-xl border border-white/15 bg-white/5 sm:px-3 text-[12px] font-semibold text-[#f1f3f4] transition hover:bg-white/10 hover:text-white cursor-pointer active:scale-95"
          aria-label="Back to home"
          title="Back to home"
        >
          <ArrowLeft size={15} />
          <span className="hidden sm:inline text-xs">Home</span>
        </button>

        <div className="studio-query hidden md:flex min-w-0 items-center gap-2 text-[12.5px] font-mono text-[#9aa0a6]">
          <span>/</span>
          <span className="text-[#22c55e] font-medium truncate max-w-[200px]">
            {activeQuery || 'Artha AI Copilot'}
          </span>
        </div>
      </div>

      {/* Center: Sleek View Mode Switcher styled with anti-collision ergonomics */}
      <div className="flex items-center justify-center shrink-0 sm:flex-1 px-1 sm:px-2 text-center">
        <div className="inline-flex items-center rounded-xl sm:rounded-2xl bg-gradient-to-tr from-[#161f1a]/95 via-[#131720]/95 to-[#11141b]/95 border border-emerald-500/35 p-0.5 sm:p-1 shadow-[0_4px_24px_rgba(0,0,0,0.65)] backdrop-blur-md transition-all duration-300">
          {/* ── Chat Button ── */}
          <button
            type="button"
            onClick={() => {
              if (running || submitting) return
              setActiveView?.('chat')
            }}
            disabled={running || submitting}
            className={`flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3.5 py-1 sm:py-1.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-semibold transition-all duration-200 cursor-pointer min-h-[30px] sm:min-h-[38px] active:scale-95 ${
              running || submitting
                ? 'opacity-40 cursor-not-allowed text-slate-400'
                : activeView === 'chat'
                ? 'bg-gradient-to-r from-emerald-400 via-teal-400 to-emerald-500 text-slate-950 font-extrabold shadow-[0_0_16px_rgba(52,211,153,0.45)]'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
            title={
              running || submitting
                ? 'Multi-agent research synthesis in progress...'
                : 'Switch to Copilot Chat'
            }
          >
            <Sparkles
              size={12}
              className={
                activeView === 'chat' && !running && !submitting
                  ? 'text-slate-950'
                  : 'text-emerald-400'
              }
            />
            <span>Chat</span>
          </button>

          {/* ── Report Button ── */}
          <button
            type="button"
            onClick={() => setActiveView?.('report')}
            className={`flex items-center gap-1 sm:gap-2 px-2 sm:px-3.5 py-1 sm:py-1.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-semibold transition-all duration-300 cursor-pointer relative min-h-[30px] sm:min-h-[38px] active:scale-95 ${
              running || submitting
                ? 'bg-gradient-to-r from-emerald-500/25 via-teal-500/20 to-emerald-500/25 border border-emerald-400/80 text-emerald-300 ring-1 ring-emerald-400/50 shadow-[0_0_22px_rgba(16,185,129,0.5)] animate-pulse'
                : activeView === 'report'
                ? 'bg-gradient-to-r from-emerald-400 via-teal-400 to-emerald-500 text-slate-950 font-extrabold shadow-[0_0_16px_rgba(52,211,153,0.45)]'
                : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
            title={
              running || submitting
                ? 'Multi-agent report compilation underway · Live Auditing'
                : 'View In-Depth Equity Research Report'
            }
          >
            {running || submitting ? (
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-80" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              </span>
            ) : (
              <FileText
                size={12}
                className={
                  activeView === 'report'
                    ? 'text-slate-950'
                    : 'text-emerald-400'
                }
              />
            )}

            <span>Report</span>

            {/* Mode / Compilation Badge */}
            {running || submitting ? (
              <span className="inline-flex items-center gap-1 text-[8.5px] sm:text-[9px] font-mono px-1 sm:px-1.5 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-400/40 text-emerald-200 font-bold uppercase tracking-wider animate-pulse">
                <Sparkles size={8} className="animate-spin text-emerald-300" style={{ animationDuration: '3s' }} />
                <span className="hidden sm:inline">Generating...</span>
                <span className="sm:hidden">...</span>
              </span>
            ) : (
              <span
                className={`hidden sm:inline-block text-[9.5px] px-1.5 py-0.5 rounded-md font-mono uppercase font-bold tracking-wider transition-colors ${
                  activeView === 'report'
                    ? 'bg-black/35 text-white font-bold'
                    : 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
                }`}
              >
                {researchMode}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Right: Actions (compact, non-colliding spacing on mobile) */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        <button
          type="button"
          onClick={onNewResearch}
          disabled={running}
          className="flex h-8 w-8 sm:h-9 sm:w-auto shrink-0 items-center justify-center sm:gap-1.5 rounded-lg sm:rounded-xl border border-white/15 bg-white/5 sm:px-2.5 text-[11.5px] font-medium text-[#f1f3f4] transition hover:bg-white/10 disabled:opacity-40 cursor-pointer active:scale-95"
          title="Start new research"
          aria-label="Start new research"
        >
          <Sparkles size={13} className="text-emerald-400" />
          <span className="hidden sm:inline">New</span>
        </button>

        <button
          type="button"
          onClick={onToggleSidebar}
          className="flex h-8 w-8 sm:h-9 sm:w-auto shrink-0 items-center justify-center sm:gap-1.5 rounded-lg sm:rounded-xl border border-white/15 bg-white/5 text-slate-300 hover:text-white sm:px-2.5 cursor-pointer active:scale-95"
          title="Past research history"
          aria-label="Past research history"
        >
          <Menu size={15} />
          <span className="hidden lg:inline text-xs">History</span>
        </button>

        {isStockQuery && (
          <button
            type="button"
            onClick={onViewPdf}
            disabled={!isDone || running}
            className={`hidden sm:flex h-8 w-8 sm:h-9 sm:w-auto shrink-0 items-center justify-center sm:gap-1.5 rounded-lg sm:rounded-xl border sm:px-2.5 py-1 text-[11px] sm:text-[11.5px] font-semibold transition cursor-pointer active:scale-95 ${
              isDone
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25'
                : 'bg-white/5 border-white/10 text-slate-500 cursor-not-allowed opacity-50'
            }`}
            title={
              isDone
                ? 'View Institutional PDF Dossier In-App'
                : 'PDF dossier compiles upon research completion'
            }
          >
            <FileText size={13} />
            <span className="hidden sm:inline">PDF</span>
          </button>
        )}

        {!isLoggedIn ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="flex h-8 sm:h-9 items-center gap-1 sm:gap-1.5 rounded-lg sm:rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2 sm:px-2.5 text-[11px] sm:text-[11.5px] font-semibold text-emerald-300 hover:bg-emerald-500/25 transition cursor-pointer active:scale-95 shadow-sm"
            title="Sign in to your account"
          >
            <LogIn size={13} />
            <span className="hidden sm:inline text-xs">Sign In</span>
          </button>
        ) : (
          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileOpen((prev) => !prev)}
              title={`Signed in as ${user?.displayName || user?.name || user?.email || 'Researcher'}`}
              className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-[#22c55e] to-[#16a34a] text-[10.5px] sm:text-[11px] font-bold text-white shadow hover:ring-2 hover:ring-white/20 transition cursor-pointer active:scale-95"
            >
              {userInitials}
            </button>
            {profileOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setProfileOpen(false)}
                />
                <div className="absolute right-0 top-10 z-50 w-56 rounded-2xl border border-white/10 bg-[#14171d]/95 p-3.5 shadow-2xl backdrop-blur-xl">
                  <div className="mb-2.5 border-b border-white/10 pb-2">
                    <div className="text-xs font-semibold text-white truncate">
                      {user?.displayName || user?.name || 'Researcher'}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {user?.email || 'researcher@gmail.com'}
                    </div>
                    <div className="mt-1 inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-mono font-medium text-emerald-400">
                      Verified Researcher
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false)
                      onLogout?.()
                    }}
                    className="w-full rounded-lg bg-rose-500/15 border border-rose-500/30 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 transition active:scale-95 cursor-pointer text-center"
                  >
                    Sign Out
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </header>
  )
}

// ─── Stable Chat Input Bar — Aurora Glass, defined outside so typing never remounts ─
function StudioChatInputBar({
  value,
  onValueChange,
  onSubmit,
  running,
  placeholder,
  inputRef,
}) {
  const hasText = value.trim().length > 0
  return (
    <div
      className="studio-chat-input border-t border-white/10 bg-[#181a1f]/95 backdrop-blur-xl px-2.5 pt-2.5 sm:px-4 sm:pt-3"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0.75rem))' }}
    >
      <div className="relative group">
        {/* Emerald-Teal Aurora glow — lights up softly on focus-within */}
        <div className="pointer-events-none absolute -inset-[2px] rounded-[16px] bg-gradient-to-r from-emerald-500/40 via-teal-500/30 to-blue-500/30 opacity-0 blur-lg transition-opacity duration-300 group-focus-within:opacity-100" />
        <div className="pointer-events-none absolute -inset-px rounded-[15px] bg-gradient-to-r from-emerald-500/30 via-transparent to-teal-500/30 opacity-0 transition-opacity duration-300 group-focus-within:opacity-100" />

        <form
          onSubmit={onSubmit}
          className="relative flex items-center gap-1.5 rounded-[14px] border border-white/15 bg-[#1e2026]/95 px-2.5 py-1.5 sm:py-2 shadow-[0_8px_30px_-10px_rgba(0,0,0,0.8)] transition-all duration-200 hover:border-white/25 focus-within:border-emerald-500/60 focus-within:bg-[#16181d] focus-within:shadow-[0_0_0_1px_rgba(16,185,129,0.3),0_10px_40px_-10px_rgba(16,185,129,0.35)]"
        >
          <button
            type="button"
            className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[#9aa0a6] transition hover:bg-white/10 hover:text-white"
            title="Add context"
          >
            <Plus size={16} />
          </button>

          <div className="relative flex-1 flex items-center min-w-0">
            {!hasText && !running && (
              <Sparkles size={14} className="pointer-events-none absolute left-0 text-emerald-400/70" />
            )}
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => onValueChange(e.target.value)}
              placeholder={placeholder}
              disabled={running}
              autoComplete="off"
              spellCheck="false"
              className={`w-full bg-transparent text-[16px] sm:text-[13.5px] text-[#f1f3f4] placeholder-[#5f6368] focus:outline-none disabled:opacity-60 ${!hasText && !running ? 'pl-6' : 'pl-1'}`}
            />
          </div>

          {hasText && !running && (
            <kbd className="hidden sm:flex shrink-0 items-center gap-1 rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-mono text-[#9aa0a6]">
              Enter ↵
            </kbd>
          )}

          <button
            type="button"
            className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[#9aa0a6] transition hover:bg-white/10 hover:text-white cursor-pointer"
            title="Voice input"
          >
            <Mic size={15} />
          </button>

          <button
            type="submit"
            disabled={!hasText || running}
            title={running ? 'Researching…' : 'Start research'}
            className={`flex h-10 w-10 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-xl transition-all duration-200 cursor-pointer ${
              hasText && !running
                ? 'hover:brightness-115 hover:scale-105 active:scale-95'
                : 'opacity-85'
            }`}
            style={{
              background: hasText && !running
                ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
                : 'rgba(16, 185, 129, 0.28)',
              border: hasText && !running ? '2px solid #6ee7b7' : '1.5px solid rgba(16, 185, 129, 0.55)',
              boxShadow: hasText && !running
                ? '0 0 20px rgba(16, 185, 129, 0.75), inset 0 1px 0 rgba(255, 255, 255, 0.4)'
                : '0 0 10px rgba(16, 185, 129, 0.25)',
              color: '#ffffff',
            }}
          >
            {running ? (
              <Square size={13} className="animate-pulse text-white fill-white" />
            ) : (
              <ArrowUp
                size={18}
                strokeWidth={3}
                className="text-white transition-transform group-hover:-translate-y-0.5"
                style={{ stroke: '#ffffff', color: '#ffffff', filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.5))' }}
              />
            )}
          </button>
        </form>
      </div>

      <div className="mt-1.5 flex items-center justify-center gap-1.5 text-[10.5px] font-mono text-[#9aa0a6]">
        <span className="flex h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
        <span className="hidden sm:inline">11 autonomous agents ready · Enter to dispatch</span>
        <span className="sm:hidden">11 agents ready · Tap to send</span>
      </div>
    </div>
  )
}

// ─── Main StudioPage ───────────────────────────────────────────────────────────
export default function StudioPage({
  job,
  query,
  running,
  submitting,
  error,
  onStartResearch,
  onAskReport,
  onNewResearch,
  onBackToStart,
  user,
  sessions = [],
  onSelectSession,
  onDeleteSession,
  onLogout,
  onOpenAuth,
}) {
  const isTouchDevice = () => {
    if (typeof window === 'undefined') return false
    return (
      window.innerWidth < 768 ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0
    )
  }

  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [followupText, setFollowupText] = useState('')
  const [researchMode, setResearchMode] = useState('beginner')
  const [activeView, setActiveView] = useState('chat') // 'chat' | 'report'
  const [completedQaIds, setCompletedQaIds] = useState(() => new Set())
  const [askingReport, setAskingReport] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [generationStep, setGenerationStep] = useState(0)
  const [showPdfModal, setShowPdfModal] = useState(false)
  const [toast, setToast] = useState('')
  const chatScrollRef = useRef(null)
  const inputRef = useRef(null)

  const effectiveJob = job || null
  const activeQuery = job?.query || query || ''
  const currentJobId = job?.job_id || null

  // When active job and query are cleared (e.g. from New Research action), reset local Studio states
  useEffect(() => {
    if (!job && !query) {
      setActiveView('chat')
      setQaMessages([])
      setCompletedQaIds(new Set())
      setFetchedReport(null)
      setFollowupText('')
      try {
        sessionStorage.removeItem('artha_tab_copilot_messages')
      } catch { /* ignore storage errors */ }
      setCopilotMessages([
        {
          id: 'a_welcome',
          role: 'assistant',
          text: getCopilotResponse('', user),
          suggestions: getFollowupSuggestions(''),
        },
      ])
    }
  }, [job, query, user])

  // Fetch full report JSON if not present directly on job status snapshot
  const [fetchedReport, setFetchedReport] = useState(() => job?.report || null)
  useEffect(() => {
    if (!currentJobId) return
    if (job?.report) {
      setFetchedReport(job.report)
      return
    }
    let active = true
    api.getReport(currentJobId)
      .then((rep) => {
        if (active && rep) {
          setFetchedReport(rep)
        }
      })
      .catch(() => {})
    return () => { active = false }
  }, [currentJobId, job?.status, job?.report])

  const isNewResearchActive = typeof sessionStorage !== 'undefined' && sessionStorage.getItem('artha_new_research') === 'true'
  const effectiveReport = !isNewResearchActive ? (job?.report || effectiveJob?.report || fetchedReport || null) : null
  const hydratedJob = (!isNewResearchActive && (job || effectiveJob))
    ? { ...(job || effectiveJob), report: effectiveReport || (job || effectiveJob)?.report || null }
    : null
  const isDone = !isNewResearchActive && ((job?.status === 'succeeded') || (effectiveJob?.status === 'succeeded'))
  const canAskReport = isDone && Boolean(currentJobId) && Boolean(effectiveReport) && !isNewResearchActive && typeof onAskReport === 'function'
  const isLoggedIn = Boolean(user && !user.guest && user.uid && !String(user.uid).startsWith('guest_'))
  const sessionStoragePdfUrl = sessions?.find((s) => s.job_id === currentJobId)?.storagePdfUrl || job?.storagePdfUrl || null
  const pdfUrl = sessionStoragePdfUrl || (currentJobId ? api.pdfUrl(currentJobId) : null)

  // Persistent Q&A messages per research job
  const [qaMessages, setQaMessages] = useState(() => {
    if (typeof localStorage === 'undefined' || !currentJobId || isNewResearchActive) return []
    try {
      const saved = localStorage.getItem(`artha_qa_${currentJobId}`)
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  // Persist QA messages to localStorage
  useEffect(() => {
    if (!currentJobId) return
    try {
      if (qaMessages.length > 0) {
        localStorage.setItem(`artha_qa_${currentJobId}`, JSON.stringify(qaMessages))
      }
    } catch { /* ignore storage errors */ }
  }, [qaMessages, currentJobId])

  // Restore QA messages when currentJobId changes or on reload
  const lastLoadedJobIdRef = useRef(currentJobId)
  useEffect(() => {
    if (lastLoadedJobIdRef.current === currentJobId) return
    lastLoadedJobIdRef.current = currentJobId
    if (!currentJobId) {
      setQaMessages([])
      setCompletedQaIds(new Set())
      return
    }
    try {
      const saved = localStorage.getItem(`artha_qa_${currentJobId}`)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          setQaMessages(parsed)
          setCompletedQaIds(new Set(parsed.map((_, i) => i)))
          return
        }
      }
    } catch { /* ignore storage errors */ }
    setQaMessages([])
    setCompletedQaIds(new Set())
  }, [currentJobId])

  // ─── Conversational Copilot Multi-Turn Messages State ────────────────────
  const [copilotMessages, setCopilotMessages] = useState(() => {
    if (typeof sessionStorage !== 'undefined' && !isNewResearchActive) {
      try {
        const saved = sessionStorage.getItem('artha_tab_copilot_messages')
        if (saved) {
          const parsed = JSON.parse(saved)
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed
          }
        }
      } catch { /* ignore storage errors */ }
    }
    if (activeQuery && !isNewResearchActive) {
      const isStock = detectQueryType(activeQuery) === 'stock'
      const copilotResp = getCopilotResponse(activeQuery, user)
      if (!isStock && copilotResp === 'USE_BACKEND_CHAT') {
        return [
          { id: 'u_init', role: 'user', text: activeQuery },
          {
            id: 'a_init',
            role: 'assistant',
            text: 'Analyzing inquiry with live market intelligence...',
            isStreaming: true,
            suggestions: [],
          },
        ]
      }
      const text = typeof copilotResp === 'object' && copilotResp?.text ? copilotResp.text : String(copilotResp || '')
      const clarification = typeof copilotResp === 'object' ? copilotResp?.clarification : null
      return [
        { id: 'u_init', role: 'user', text: activeQuery },
        {
          id: 'a_init',
          role: 'assistant',
          text: isStock
            ? `### 🚀 Dispatched Autonomous Research: **${activeQuery}**\n\nI have routed your inquiry to our **11 autonomous specialist agents** cross-examining regulatory filings, calculating peer valuation metrics, and stress-testing operational margins.\n\n*Monitor live agent reasoning and filing verification in the live specialist stream below.*`
            : text,
          clarification: isStock ? null : clarification,
          suggestions: isStock ? [] : getFollowupSuggestions(activeQuery),
        },
      ]
    }
    return [
      {
        id: 'a_welcome',
        role: 'assistant',
        text: getCopilotResponse('', user),
        suggestions: getFollowupSuggestions(''),
      },
    ]
  })

  // Synchronize Copilot messages to tab sessionStorage so reload keeps the chat history
  useEffect(() => {
    if (typeof sessionStorage === 'undefined' || isNewResearchActive) return
    try {
      if (copilotMessages && copilotMessages.length > 1) {
        sessionStorage.setItem('artha_tab_copilot_messages', JSON.stringify(copilotMessages))
      }
    } catch { /* ignore storage errors */ }
  }, [copilotMessages, isNewResearchActive])

  // Synchronize external query transitions into Copilot thread
  useEffect(() => {
    if (activeQuery && !isNewResearchActive) {
      const isStock = detectQueryType(activeQuery) === 'stock'
      const copilotResp = getCopilotResponse(activeQuery, user)

      if (!isStock && copilotResp === 'USE_BACKEND_CHAT') {
        const uId = `u_${Date.now()}`
        const aId = `a_${Date.now() + 1}`
        setCopilotMessages((prev) => {
          if (prev.length > 1 && prev.some((m) => m.role === 'user' && m.text === activeQuery)) {
            return prev
          }
          return [
            { id: uId, role: 'user', text: activeQuery },
            {
              id: aId,
              role: 'assistant',
              text: 'Analyzing inquiry with live market intelligence...',
              isStreaming: true,
              suggestions: [],
            },
          ]
        })

        api.copilotChat(activeQuery, [], currentJobId || job?.job_id || null)
          .then((chatResponse) => {
            const validTickers = chatResponse.suggested_tickers || []
            const compareAllChip = validTickers.length >= 2 ? [{
              label: `Compare All: ${validTickers.slice(0, 3).join(' vs ')}`,
              type: 'stock',
              isCompareAll: true,
            }] : []

            const tickerSuggestions = validTickers.map((t) => ({
              label: `Analyze ${t} fundamentals`,
              type: 'stock',
            }))
            const allSuggestions = [...compareAllChip, ...tickerSuggestions, ...getFollowupSuggestions(activeQuery)].slice(0, 5)

            setCopilotMessages([
              { id: uId, role: 'user', text: activeQuery },
              {
                id: aId,
                role: 'assistant',
                text: chatResponse.answer || '*(No response from server)*',
                suggestions: allSuggestions,
                searchUsed: chatResponse.search_used,
                sources: chatResponse.sources || [],
                suggestedTickers: chatResponse.suggested_tickers || [],
                clarification: chatResponse.clarification || null,
              },
            ])
            requestAnimationFrame(() => chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' }))
          })
          .catch((err) => {
            setCopilotMessages([
              { id: uId, role: 'user', text: activeQuery },
              {
                id: aId,
                role: 'assistant',
                text: `### ⚠️ Copilot Temporarily Unavailable\n\nUnable to reach the research server. Please check your connection and try again.\n\n*Error: ${err.message}*`,
              },
            ])
            requestAnimationFrame(() => chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' }))
          })
        return
      }

      const text = typeof copilotResp === 'object' && copilotResp?.text ? copilotResp.text : String(copilotResp || '')
      const clarification = typeof copilotResp === 'object' ? copilotResp?.clarification : null
      setCopilotMessages((prev) => {
        if (prev.length > 1 && prev.some((m) => m.role === 'user' && m.text === activeQuery)) {
          return prev
        }
        return [
          { id: `u_${Date.now()}`, role: 'user', text: activeQuery },
          {
            id: `a_${Date.now() + 1}`,
            role: 'assistant',
            text: isStock
              ? `### 🚀 Dispatched Autonomous Research: **${activeQuery}**\n\nI have routed your inquiry to our **11 autonomous specialist agents** cross-examining regulatory filings, calculating peer valuation metrics, and stress-testing operational margins.\n\n*Monitor live agent reasoning and filing verification in the live specialist stream below.*`
              : text,
            clarification: isStock ? null : clarification,
            suggestions: isStock ? [] : getFollowupSuggestions(activeQuery),
          },
        ]
      })
    }
  }, [activeQuery, isNewResearchActive, user])

  // Automatically announce report completion with tailored inquiry examples directly into Copilot thread
  const hasAnnouncedCompletionRef = useRef(null)
  useEffect(() => {
    if (isDone && (job?.report || effectiveReport) && hasAnnouncedCompletionRef.current !== currentJobId) {
      hasAnnouncedCompletionRef.current = currentJobId
      const targetJob = job || effectiveJob
      const rep = targetJob?.report || effectiveReport
      const queryName = activeQuery || rep?.company?.name || targetJob?.entities?.[0]?.name || 'your research'
      const isComparison = Boolean(
        rep?.company?.is_comparison ||
        rep?.company?.comparison_verdict ||
        (targetJob?.entities && targetJob.entities.length > 1) ||
        / vs | compare /i.test(queryName)
      )

      const suggestions = isComparison
        ? [
            { label: 'Which company has higher operating margins (OPM)?', type: 'action' },
            { label: 'Compare P/E valuation multiples & verdict', type: 'action' },
            { label: 'What are the key downside risk watchpoints?', type: 'action' },
            { label: 'What is the recommended pick for a 3–5 year horizon?', type: 'action' },
          ]
        : [
            { label: 'What is the valuation verdict & P/E multiple?', type: 'action' },
            { label: 'What are the core bull catalysts driving growth?', type: 'action' },
            { label: 'What are the top downside risk triggers?', type: 'action' },
            { label: 'Should I hold, accumulate, or trim at current price?', type: 'action' },
          ]

      const reportGreeting = `### 📊 Research Report Generated: **${queryName}**\n\nYour institutional equity research report is complete and all findings are cross-verified with primary filings.\n\nYou can review the complete dossier anytime in the **Report** tab (with interactive Beginner & Expert modes, live prices, and PDF export).\n\n**Now you can ask me anything related to this report!** Here are a few examples you can explore:`

      setCopilotMessages((prev) => {
        if (prev.some((m) => m.id === `report_ready_${currentJobId}`)) return prev
        return [
          ...prev,
          {
            id: `report_ready_${currentJobId}`,
            role: 'assistant',
            text: reportGreeting,
            suggestions,
          },
        ]
      })
    }
  }, [isDone, job, effectiveJob, effectiveReport, currentJobId, activeQuery])

  // Automatically open the report dossier as soon as research finishes generating
  const autoNavigatedRef = useRef(null)
  useEffect(() => {
    if (isDone && (job?.report || effectiveReport) && autoNavigatedRef.current !== currentJobId) {
      autoNavigatedRef.current = currentJobId
      setActiveView('report')
    }
  }, [isDone, job?.report, effectiveReport, currentJobId])

  // Auto-scroll down to the agents reasoning cockpit when research begins executing for the first time
  const hasAutoScrolledAgentsRef = useRef(null)
  const reasoningAnchorRef = useRef(null)

  useEffect(() => {
    if ((running || submitting) && hasAutoScrolledAgentsRef.current !== (currentJobId || 'started')) {
      hasAutoScrolledAgentsRef.current = currentJobId || 'started'
      const timer = setTimeout(() => {
        reasoningAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 200)
      return () => clearTimeout(timer)
    }
    if (!running && !submitting) {
      hasAutoScrolledAgentsRef.current = null
    }
  }, [running, submitting, currentJobId])

  const handleSwitchToChat = useCallback(() => {
    setActiveView('chat')
    if (!isTouchDevice()) {
      setTimeout(() => inputRef.current?.focus(), 120)
    }
  }, [])

  // Execute QA directly against the completed report
  const executeReportQa = async (qText) => {
    const q = (qText || '').trim()
    if (!q || askingReport) return

    setQaMessages((messages) => [...messages, { role: 'user', text: q }])

    const qLower = q.toLowerCase()
    const targetJob = hydratedJob || job || effectiveJob
    const company = targetJob?.report?.company?.name || targetJob?.entities?.[0]?.name || activeQuery || 'the audited company'

    // 1. Friendly conversational greetings / identity queries
    if (
      /^(hi|hello|hey|good\s*(morning|afternoon|evening)|howdy|greetings|who are you|who r u|what are you|what can you do|help)$/i.test(qLower) ||
      (/^(hi|hello|hey)\b/i.test(qLower) && q.length < 15)
    ) {
      const greetingReply = `Hello! I am **Artha AI Copilot**, your autonomous equity research assistant.\n\nI have the full audited research report for **${company}** loaded and verified with primary filings.\n\n**You can ask me anything about this report, such as:**\n* *"Which company has higher operating margins (OPM)?"*\n* *"Compare P/E valuation multiples & verdict"*\n* *"What are the key downside risk watchpoints?"*\n* *"What is the recommended pick for a 3–5 year horizon?"*\n\nOr feel free to ask about any financial ratio or metric!`
      
      setQaMessages((messages) => [
        ...messages,
        {
          role: 'assistant',
          text: greetingReply,
          sources: [],
          followUp: false,
        },
      ])
      return
    }

    // 2. Financial concept explainer queries (e.g. "what is PE ratio", "explain DCF", "what is EBITDA")
    const isConcept = /^(what is|what are|explain|define|how to calculate|meaning of)/i.test(qLower) &&
      !/(this company|this stock|the report|in the report|these companies|verdict|recommendation|tcs|infosys|reliance)/i.test(qLower)
    if (isConcept) {
      const conceptAnswer = getCopilotResponse(q, user, {
        companyName: targetJob?.entities?.[0]?.name || activeQuery,
        ticker: targetJob?.entities?.[0]?.ticker,
        reportData: targetJob?.report_json || targetJob?.report || effectiveReport,
        job: targetJob,
      })
      setQaMessages((messages) => [
        ...messages,
        {
          role: 'assistant',
          text: conceptAnswer,
          sources: [],
          followUp: false,
        },
      ])
      return
    }

    setAskingReport(true)
    try {
      let answerText = ''
      let sources = []
      let followUp = false
      let clarification = null

      const resolvedJobId = currentJobId || targetJob?.job_id || null
      const priorHistory = qaMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.text,
      }))

      if (resolvedJobId && typeof onAskReport === 'function') {
        try {
          const response = await onAskReport(resolvedJobId, q, priorHistory)
          if (response?.answer && !response.answer.includes('not established by the completed report')) {
            answerText = response.answer
            sources = response.sources || []
            followUp = response.follow_up_research_needed
            if (response.clarification_needed || (response.clarification_options && response.clarification_options.length > 0)) {
              clarification = {
                prompt: response.clarification_prompt || 'Clarification needed — select an option or type a response:',
                options: response.clarification_options || [],
              }
            }
          }
        } catch { /* fallback to local router */ }
      }

      if (!answerText) {
        const copilotResult = getCopilotResponse(q, user, {
          companyName: targetJob?.entities?.[0]?.name || activeQuery,
          ticker: targetJob?.entities?.[0]?.ticker,
          reportData: targetJob?.report_json || targetJob?.report || effectiveReport,
          job: targetJob,
          history: priorHistory,
        })
        if (copilotResult === 'USE_BACKEND_CHAT') {
          try {
            const chatRes = await api.copilotChat(q, priorHistory, resolvedJobId)
            answerText = chatRes.answer || ''
            sources = chatRes.sources || []
          } catch (_) {
            answerText = `### ⚠️ Copilot Temporarily Unavailable\n\nUnable to reach the research server. Please try again.`
          }
        } else if (typeof copilotResult === 'object' && copilotResult?.text) {
          answerText = copilotResult.text
          if (copilotResult.clarification) {
            clarification = copilotResult.clarification
          }
        } else {
          answerText = String(copilotResult || '')
          if (copilotResult?.clarification) {
            clarification = copilotResult.clarification
          }
        }
      }

      setQaMessages((messages) => [
        ...messages,
        {
          role: 'assistant',
          text: answerText || 'The report did not return an answer.',
          sources,
          followUp,
          clarification,
        },
      ])
    } catch (error) {
      setQaMessages((messages) => [
        ...messages,
        {
          role: 'assistant',
          text: `I could not answer from this report: ${error.message}`,
        },
      ])
    } finally {
      setAskingReport(false)
    }
  }

  // Focus input on mount + refocus when research finishes (DESKTOP ONLY — never on mobile/touch screens to avoid popping virtual keyboard)
  useEffect(() => {
    if (!isTouchDevice()) {
      inputRef.current?.focus()
    }
  }, [])

  useEffect(() => {
    if (!running && !askingReport && !isTouchDevice()) {
      inputRef.current?.focus()
    }
  }, [running, askingReport])

  // Auto-dismiss the inline toast
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(timer)
  }, [toast])

  const handleShare = async () => {
    const url = window.location.href
    try {
      // navigator.share is the native affordance on phones; clipboard is the
      // desktop fallback. Both can reject (permission, insecure context), so
      // the failure path reports instead of silently doing nothing.
      if (navigator.share) {
        await navigator.share({ title: 'ArthaLens AI research workspace', url })
        return
      }
      await navigator.clipboard.writeText(url)
      setToast('Workspace link copied')
    } catch {
      setToast('Could not copy the link — copy it from the address bar')
    }
  }

  const [showLeaveWarning, setShowLeaveWarning] = useState(false)
  const [pendingAction, setPendingAction] = useState(null)

  const handleGuardedBack = () => {
    if (running || submitting) {
      setPendingAction('back')
      setShowLeaveWarning(true)
    } else {
      onBackToStart?.()
    }
  }

  const handleGuardedNewResearch = () => {
    if (running || submitting) {
      setPendingAction('new')
      setShowLeaveWarning(true)
    } else {
      setActiveView('chat')
      setQaMessages([])
      setCompletedQaIds(new Set())
      setFetchedReport(null)
      setFollowupText('')
      setCopilotMessages([
        {
          id: 'a_welcome',
          role: 'assistant',
          text: getCopilotResponse('', user),
          suggestions: getFollowupSuggestions(''),
        },
      ])
      try {
        sessionStorage.removeItem('artha_tab_job_id')
        sessionStorage.removeItem('artha_tab_query')
        sessionStorage.removeItem('artha_tab_copilot_messages')
        sessionStorage.setItem('artha_new_research', 'true')
        localStorage.removeItem('artha_last_viewed_job_id')
        localStorage.removeItem('artha_active_job')
      } catch { /* ignore storage errors */ }
      onNewResearch?.()
      if (!isTouchDevice()) {
        setTimeout(() => inputRef.current?.focus(), 80)
      }
    }
  }

  // Sidebar nav targets. The landing page anchors live on the landing route, so
  // anything other than 'chat' has to leave the studio first.
  const handleNavSelect = (section) => {
    setSidebarOpen(false)
    if (section === 'chat') return
    handleGuardedBack()
    if (section && section !== 'landing') {
      // Let the landing route mount before asking it to scroll.
      setTimeout(() => {
        document.getElementById(section)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }, 240)
    }
  }

  // Auto-scroll & focus smoothly whenever user asks any question or new response is generated
  const focusOnLatestQuery = useCallback(() => {
    setTimeout(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' })
      } else {
        const userCards = document.querySelectorAll('.studio-user-query-card')
        const latestCard = userCards[userCards.length - 1]
        if (latestCard) {
          latestCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        }
      }
    }, 60)
  }, [])

  useEffect(() => {
    focusOnLatestQuery()
  }, [qaMessages?.length, copilotMessages?.length, isDone, askingReport, isGenerating, focusOnLatestQuery])

  const handleCopilotAction = async (rawText) => {
    let text = (rawText || '').trim()
      .replace(/^🚀\s*(?:Yes,\s*)?(?:generate|create)\s+(?:in-depth\s+|full\s+)?(?:multi-agent\s+)?(?:research\s+)?report\s+(?:on|for)\s+/i, 'Analyze ')
      .replace(/^⚖️\s*Compare\s+All\s+(?:in\s+a\s+Multi-Stock\s+Audit\s+)?\(?([^)]+)\)?/i, 'Compare $1')
      .replace(/^📰\s*Audit\s+Latest\s+Contract\s+News\s+&\s+Order\s+Book\s+Catalysts/i, 'Indian stocks with huge contracts and order book catalysts 2025')
      .replace(/^🎯\s*Explore\s+Undervalued\s+Small-Caps\s+with\s+High\s+Growth\s+Potential/i, 'Which Indian small cap stocks have huge contracts and high growth potential?')
      .replace(/^📊\s*Check\s+(?:valuation\s+&\s+key\s+financial\s+metrics|valuation\s+&\s+financial\s+(?:health|metrics))\s+for\s+/i, 'What are the valuation metrics and financial health of ')
      .replace(/^🥊\s*Compare\s+/i, 'Compare ')
      .replace(/^⚡\s*(?:Just\s+give\s+me\s+a\s+)?quick\s+(?:high-level\s+)?summary\s+of\s+/i, 'Give me a quick financial overview of ')
      .replace(/^⚠️\s*(?:What\s+are\s+the\s+)?(?:top\s+)?downside\s+risks\s+for\s+/i, 'What are the top downside risks for ')
      .trim()
    if (!text || isGenerating) return

    // If a report is already available and active in this tab, check if the clicked suggestion or prompt is about this report
    if (canAskReport && currentJobId) {
      const qLower = text.toLowerCase()
      const isExplicitReportFollowup = /(?:in this report|between these two|of these two|between them|in the report|from the report|this company)/i.test(qLower)
      const isMarketDiscovery = (
        /(?:which|what|any|recommend|suggest|best|top|good|ideal).*(?:indian|company|companies|stock|stocks|share|shares|equity|equities).*(?:buy|invest|long.?term|short.?term|goal|growth|holding|compound|portfolio|contract|cheap|penny|multibagger|potential|future)/i.test(qLower) ||
        /(?:best|top|which|good|cheap).*(?:stock|stocks|company|companies|share|shares).*(?:for long.?term|for short.?term|for \d+ years|to buy|to invest|to hold|right now|in future)/i.test(qLower) ||
        /(?:stocks? to buy|shares? to buy|where should i invest|what stock should i buy|which stock should i buy|best share to buy|top stocks in india|top compounding stocks|invest it into stocks|recommend stocks?|cheap stocks|hidden gems|small cap)/i.test(qLower)
      ) && !isExplicitReportFollowup

      if (!isMarketDiscovery) {
        const isNewStock = (() => {
          if (/^(hi|hello|hey|who are you|who r u|what are you|help|introduce)/i.test(qLower)) return false
          if (/what is|explain|define|how to|meaning of/i.test(qLower)) return false
          if (/(?:which.*(?:better|winner|pick)|should i (?:hold|buy|sell)|can i hold|hold or sell|what to do|summarize|verdict|risks|downside|opm|margin|p\/e|pe|valuation|horizon|catalyst|findings)/i.test(qLower)) return false

          const currentTickers = (job?.entities || []).map((ent) => (ent.ticker || '').toLowerCase()).filter(Boolean)
          const currentNames = (job?.entities || []).map((ent) => (ent.name || '').toLowerCase()).filter(Boolean)

          const targetOrg = extractTargetOrganization(text)
          const targetEntities = extractStockEntities(text)
          if (targetOrg || targetEntities.length > 0) {
            const isCurrent = (targetOrg && (currentNames.some(n => n.toLowerCase().includes(targetOrg.toLowerCase()) || targetOrg.toLowerCase().includes(n.toLowerCase())) || currentTickers.some(t => t.toLowerCase() === targetOrg.toLowerCase()))) ||
              (targetEntities.length > 0 && targetEntities.every(e => currentTickers.includes(e.toLowerCase()) || currentNames.some(n => n.toLowerCase().includes(e.toLowerCase()))))
            if (!isCurrent || qLower.includes('compare')) {
              return true
            }
          }
          return false
        })()

        // If asking about the active report or clicking any suggestion chip, execute report Q&A directly!
        if (!isNewStock) {
          executeReportQa(text)
          return
        }
      }
    }

    const uId = `u_${Date.now()}`
    setCopilotMessages((prev) => [...prev, { id: uId, role: 'user', text }])
    saveChatQuery(text, user?.uid)
    requestAnimationFrame(() => chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' }))

    const type = detectQueryType(text)
    const effectiveUser = user || { uid: 'local_active', name: 'Researcher', guest: false }

    // 1. Refuse Out-of-Scope non-financial queries immediately
    if (type === 'out_of_scope') {
      setIsGenerating(false)
      const aId = `a_${Date.now()}`
      const reply = getCopilotResponse(text, effectiveUser)
      const suggestions = getFollowupSuggestions(text)
      setCopilotMessages((prev) => [
        ...prev,
        { id: aId, role: 'assistant', text: reply, suggestions },
      ])
      requestAnimationFrame(() => chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' }))
      return
    }

    // 2. Dispatch stock research immediately without delay
    if (type === 'stock') {
      // Enforce 1-time free report limit for non-logged-in users
      if (!canGuestGenerateReport(user)) {
        setIsGenerating(false)
        const aId = `a_${Date.now()}`
        setCopilotMessages((prev) => [
          ...prev,
          {
            id: aId,
            role: 'assistant',
            text: `### 🔒 Sign In Required for Additional Research\n\nYou have completed your **1 free equity research report**! To research **${text}**, unlock deeper valuation models, and export institutional PDFs, please sign in.\n\n*Tap Sign In in the top navigation or use Google to continue.*`,
          },
        ])
        onOpenAuth?.()
        requestAnimationFrame(() => chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' }))
        return
      }

      setIsGenerating(false)
      const aId = `a_${Date.now()}`
      setCopilotMessages((prev) => [
        ...prev,
        {
          id: aId,
          role: 'assistant',
          text: `### 🚀 Dispatching Autonomous Multi-Agent Research: **${text}**\n\nI have routed your inquiry to our **11 autonomous specialist agents** cross-examining balance sheets, valuation multiples, news catalysts, and adversarial Bull vs Bear risk audit in real-time.\n\n*Review live progress in the execution stream below.*`,
        },
      ])

      // Clean query for dispatching research if it came from a template chip/option:
      let dispatchQuery = text
      const reportOptMatch = text.match(/(?:create full research report for|create research report on|analyze\s+([a-zA-Z0-9&.-]+)\s+fundamentals)\s*(.*)/i)
      if (reportOptMatch) {
        dispatchQuery = reportOptMatch[1] || reportOptMatch[2] || text
        dispatchQuery = dispatchQuery.replace(/^(?:🚀|📊|🥊|⚠️|⚡|\s)+/u, '').trim()
      } else if (text.toLowerCase().startsWith('compare all:')) {
        dispatchQuery = text.replace(/^compare all:\s*/i, 'Compare ')
      }
      onStartResearch(dispatchQuery)
      requestAnimationFrame(() => chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' }))
      return
    }

    // 3. Educational / Conceptual Finance queries — or Backend Chat (discovery/recommendation)
    setIsGenerating(true)
    setGenerationStep(0)
    setTimeout(() => setGenerationStep(1), 180)
    setTimeout(() => setGenerationStep(2), 420)

    // Quick check: does getCopilotResponse want us to use the backend?
    const quickReply = getCopilotResponse(text, effectiveUser, {
      companyName: job?.entities?.[0]?.name || (job?.query || activeQuery),
      ticker: job?.entities?.[0]?.ticker,
      job,
    })

    if (quickReply === 'USE_BACKEND_CHAT') {
      // Call the backend /research/chat endpoint with live web search
      const priorHistory = copilotMessages.slice(-6).map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.text,
      }))
      try {
        const chatResponse = await api.copilotChat(
          text,
          priorHistory,
          currentJobId || job?.job_id || null
        )
        setIsGenerating(false)
        const aId = `a_${Date.now()}`
        const suggestions = getFollowupSuggestions(text)

        // If backend found tickers, add individual and comparison chips
        const validTickers = chatResponse.suggested_tickers || []
        const compareAllChip = validTickers.length >= 2 ? [{
          label: `Compare All: ${validTickers.slice(0, 3).join(' vs ')}`,
          type: 'stock',
          isCompareAll: true,
        }] : []

        const tickerSuggestions = validTickers.map((t) => ({
          label: `Analyze ${t} fundamentals`,
          type: 'stock',
        }))
        const allSuggestions = [...compareAllChip, ...tickerSuggestions, ...suggestions].slice(0, 5)

        setCopilotMessages((prev) => [
          ...prev,
          {
            id: aId,
            role: 'assistant',
            text: chatResponse.answer || '*(No response from server)*',
            suggestions: allSuggestions,
            searchUsed: chatResponse.search_used,
            sources: chatResponse.sources || [],
            suggestedTickers: chatResponse.suggested_tickers || [],
            clarification: chatResponse.clarification || null,
          },
        ])
        requestAnimationFrame(() => chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' }))
      } catch (err) {
        setIsGenerating(false)
        const aId = `a_${Date.now()}`
        setCopilotMessages((prev) => [
          ...prev,
          {
            id: aId,
            role: 'assistant',
            text: `### ⚠️ Copilot Temporarily Unavailable\n\nUnable to reach the research server. Please check your connection and try again.\n\n*Error: ${err.message}*`,
          },
        ])
        requestAnimationFrame(() => chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' }))
      }
      return
    }

    setTimeout(() => {
      setIsGenerating(false)
      const aId = `a_${Date.now()}`
      const replyText = typeof quickReply === 'object' && quickReply?.text ? quickReply.text : String(quickReply || '')
      const clarification = typeof quickReply === 'object' ? quickReply?.clarification : null
      const suggestions = getFollowupSuggestions(text)
      setCopilotMessages((prev) => [
        ...prev,
        { id: aId, role: 'assistant', text: replyText, clarification, suggestions },
      ])
      requestAnimationFrame(() => chatScrollRef.current?.scrollIntoView({ behavior: 'smooth' }))
    }, 600)
  }


  const handleSubmit = async (e) => {
    e?.preventDefault()
    const q = followupText.trim()
    if (!q || running || askingReport || isGenerating) return

    setFollowupText('')

    // Check if the user is asking to research a NEW / DIFFERENT stock or comparison
    const qLower = q.toLowerCase()
    const isExplicitReportFollowup = /(?:in this report|between these two|of these two|between them|in the report|from the report|this company)/i.test(qLower)
    const isMarketDiscovery = (
      /(?:which|what|any|recommend|suggest|best|top|good|ideal).*(?:indian|company|companies|stock|stocks|share|shares|equity|equities).*(?:buy|invest|long.?term|short.?term|goal|growth|holding|compound|portfolio|contract|cheap|penny|multibagger|potential|future)/i.test(qLower) ||
      /(?:best|top|which|good|cheap).*(?:stock|stocks|company|companies|share|shares).*(?:for long.?term|for short.?term|for \d+ years|to buy|to invest|to hold|right now|in future)/i.test(qLower) ||
      /(?:stocks? to buy|shares? to buy|where should i invest|what stock should i buy|which stock should i buy|best share to buy|top stocks in india|top compounding stocks|invest it into stocks|recommend stocks?|cheap stocks|hidden gems|small cap)/i.test(qLower)
    ) && !isExplicitReportFollowup

    // Check if the user is asking to research a NEW / DIFFERENT stock or comparison
    const isNewStock = (() => {
      // Skip greetings, identity, concepts, hold/sell/verdict/comparison follow-ups
      if (/^(hi|hello|hey|who are you|who r u|what are you|help|introduce)/i.test(qLower)) return false
      if (/what is|explain|define|how to|meaning of/i.test(qLower)) return false
      if (/(?:which.*(?:better|winner|pick)|should i (?:hold|buy|sell)|can i hold|hold or sell|what to do|summarize|verdict|risks|downside)/i.test(qLower)) return false
      
      const currentTickers = (job?.entities || []).map((ent) => (ent.ticker || '').toLowerCase()).filter(Boolean)
      const currentNames = (job?.entities || []).map((ent) => (ent.name || '').toLowerCase()).filter(Boolean)
      
      const type = detectQueryType(q)
      if (type === 'stock') {
        const targetOrg = extractTargetOrganization(q)
        const targetEntities = extractStockEntities(q)
        const isCurrent = (targetOrg && (currentNames.some(n => n.toLowerCase().includes(targetOrg.toLowerCase())) || currentTickers.some(t => t.toLowerCase() === targetOrg.toLowerCase()))) ||
          (targetEntities.length > 0 && targetEntities.every(e => currentTickers.includes(e.toLowerCase()) || currentNames.some(n => n.toLowerCase().includes(e.toLowerCase()))))
        if (!isCurrent || qLower.includes('compare')) {
          return true
        }
      }
      return false
    })()

    if (isNewStock || isMarketDiscovery) {
      handleCopilotAction(q)
      if (!isTouchDevice()) {
        requestAnimationFrame(() => inputRef.current?.focus())
      }
      return
    }

    if (canAskReport && job && currentJobId) {
      await executeReportQa(q)
    } else {
      handleCopilotAction(q)
    }
    // Keep focus in the box after send on desktop only
    if (!isTouchDevice()) {
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }

  // ── LAYOUT DECISION ────────────────────────────────────────────────────────
  // Use intent from backend if available, else detect on client
  const queryType = job?.intent === 'conversational'
    ? 'conversational'
    : job?.intent
    ? 'stock'
    : detectQueryType(activeQuery)

  const isConversational = queryType === 'conversational'
  const isStockQuery = !isConversational

  // ── Entity badges come from the router's resolved securities ──────────────

  // ═══════════════════════════════════════════════════════════════════════════
  // INSTITUTIONAL RESEARCH WORKSPACE — Split-pane (Left: Agent Stream, Right: In-App Preview)
  // ═══════════════════════════════════════════════════════════════════════════
  return (
    <div className="studio-root flex w-full flex-col overflow-hidden bg-[#131518] text-[#f1f3f4] font-sans antialiased relative">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        sessions={sessions}
        onSelectSession={(sess) => {
          setSidebarOpen(false)
          onSelectSession?.(sess)
        }}
        onDeleteSession={onDeleteSession}
        onNewChat={() => {
          setSidebarOpen(false)
          handleGuardedNewResearch()
        }}
        user={user}
        onLogout={onLogout}
        onOpenAuth={onOpenAuth}
        running={running}
        currentPage="chat"
        onNavSelect={handleNavSelect}
      />

      <StudioTopHeader
        activeQuery={activeQuery}
        isConversational={isConversational}
        entities={job?.entities}
        isStockQuery={isStockQuery}
        researchMode={researchMode}
        setResearchMode={setResearchMode}
        onBackToStart={handleGuardedBack}
        onNewResearch={handleGuardedNewResearch}
        running={running}
        submitting={submitting}
        pdfUrl={pdfUrl}
        user={user}
        onToggleSidebar={() => setSidebarOpen((prev) => !prev)}
        onOpenAuth={onOpenAuth}
        onLogout={onLogout}
        onViewPdf={() => setShowPdfModal(true)}
        onShare={handleShare}
        isDone={isDone}
        activeView={activeView}
        setActiveView={(view) => {
          if (view === 'chat') {
            handleSwitchToChat()
          } else {
            setActiveView(view)
          }
        }}
        hasReport={Boolean(effectiveReport)}
      />

      {/* ══ Full-Width Unified Copilot Chat & Report Workspace ══ */}
      <div
        className="studio-split flex flex-1 overflow-hidden"
        data-running={String(running || submitting)}
        data-active-view={activeView}
      >
        {/* ══ Dedicated Synthesis View: while research is compiling, show combined animation cockpit ══ */}
        {running || submitting ? (
          <section className="studio-synthesis-pane flex flex-1 flex-col bg-[#14161b] overflow-y-auto w-full p-3 sm:p-6 scroll-slim">
            <div className="w-full max-w-4xl mx-auto space-y-5 animate-fade-in my-auto py-4">
              {/* Top Hero: Synthesizing banner animation */}
              <div className="flex flex-col items-center justify-center p-6 sm:p-8 text-center rounded-2xl border border-emerald-500/30 bg-[#1a1d24] shadow-[0_8px_32px_rgba(0,0,0,0.5)] relative overflow-hidden">
                <div className="absolute -inset-10 bg-gradient-to-tr from-emerald-500/10 via-teal-500/5 to-transparent blur-2xl pointer-events-none" />
                <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 mb-3.5 shadow-lg shadow-emerald-500/20">
                  <Sparkles size={28} className="animate-spin text-emerald-400" style={{ animationDuration: '6s' }} />
                </div>
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-mono font-semibold text-emerald-300 uppercase tracking-wider mb-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                  <span>Stage: {job?.current_node ? job.current_node.replace(/_/g, ' ').toUpperCase() : 'MANAGEMENT AGENT'}</span>
                </div>
                <h2 className="text-lg sm:text-2xl font-bold text-white tracking-tight">
                  Synthesizing Equity Research Report
                </h2>
                <p className="mt-2 text-xs sm:text-sm text-slate-300 max-w-lg leading-relaxed">
                  Parallel specialist agents are auditing regulatory filings, calculating financial metrics, and stress-testing evidence.
                </p>
                <div className="mt-4 flex items-center gap-3 text-[11px] font-mono text-slate-400">
                  <span>Real-time multi-agent execution</span>
                  <span>·</span>
                  <span>100% cited evidence</span>
                </div>
              </div>

              {/* Directly below: Artha AI Copilot Reasoning Block animation */}
              <div ref={reasoningAnchorRef} className="scroll-mt-6">
                <ArthaReasoningBlock
                  job={job}
                  query={activeQuery}
                  running={running}
                  submitting={submitting}
                  isDone={isDone}
                  isGenerating={isGenerating}
                  isConversational={isConversational}
                  generationStep={generationStep}
                  askingReport={askingReport}
                  onViewReport={() => setActiveView('report')}
                />
              </div>

              {/* Guard against premature report access & live auditing status indicator */}
              <div className="w-full flex items-center justify-between p-3 rounded-xl border border-white/10 bg-[#16181e] text-xs">
                <div className="flex items-center gap-2 text-emerald-400 font-medium truncate">
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span className="truncate">Auditing... 11 specialists analyzing filings</span>
                </div>
                <button
                  type="button"
                  disabled
                  className="text-[11px] font-mono text-slate-500 shrink-0 cursor-not-allowed opacity-70"
                >
                  Auditing...
                </button>
              </div>
            </div>
          </section>
        ) : activeView === 'chat' ? (
          <section
            className="studio-left-pane flex flex-1 flex-col bg-[#14161b] overflow-hidden w-full"
          >
          <div className="flex-1 flex flex-col overflow-y-auto p-3 sm:p-6 space-y-4 scroll-slim scroll-smooth">
            <div className="w-full max-w-4xl mx-auto flex flex-col flex-1 space-y-4">
              {error && (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-left shadow-lg animate-fade-up">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                      <div>
                        <h4 className="text-[13px] font-semibold text-rose-200">Research pipeline unreachable</h4>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-rose-300/80">
                          {error}
                        </p>
                      </div>
                    </div>
                    {activeQuery && (
                      <button
                        type="button"
                        onClick={() => onStartResearch(activeQuery)}
                        className="rounded-lg bg-rose-500/20 hover:bg-rose-500/30 px-2.5 py-1 text-[11px] font-medium text-rose-200 transition shrink-0"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Fresh Workspace Hero (Greeting + Suggested Inquiries) when no messages and idle */}
              {copilotMessages.length <= 1 && !running && !submitting && !isGenerating && !job && !effectiveJob && !activeQuery && (
                <div className="flex flex-col justify-center items-center py-6 sm:py-10 text-center max-w-lg mx-auto w-full space-y-6 studio-fade-up">
                  <div className="relative inline-flex items-center justify-center">
                    <div className="absolute -inset-4 rounded-full bg-gradient-to-tr from-emerald-500/30 via-teal-500/20 to-blue-500/20 blur-xl animate-pulse" />
                    <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#1e222d] to-[#12151c] shadow-2xl border border-white/15">
                      <Logo size={32} />
                    </div>
                  </div>
                  <div>
                    <h2 className="text-base sm:text-xl font-bold text-white tracking-tight flex items-center justify-center gap-2">
                      Artha AI Copilot
                      <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono text-emerald-400 font-semibold shadow-sm">
                        Live
                      </span>
                    </h2>
                    <p className="text-[12px] sm:text-[13px] text-slate-400 mt-1.5 leading-relaxed px-4 max-w-md mx-auto">
                      Autonomous financial intelligence &amp; valuation reasoning. Ask any financial question, compare industry peers, or audit regulatory filings.
                    </p>
                  </div>

                  {/* Quick Inquiry Suggestions */}
                  <div className="w-full space-y-2 pt-1 text-left px-1">
                    <p className="text-[11px] font-medium text-slate-500 uppercase tracking-wider pl-1">
                      Suggested Financial Inquiries
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {[
                        { q: 'Compare TCS and Infosys on margins', label: 'TCS vs Infosys Margins', badge: 'Compare' },
                        { q: 'Explain P/E ratio and DCF multiples', label: 'Explain P/E & DCF', badge: 'Valuation' },
                        { q: 'Should I hold Reliance for 5 years?', label: 'Reliance 5-Yr Thesis', badge: 'Thesis' },
                        { q: 'What are the risks in NVIDIA NVDA?', label: 'NVIDIA Risk Audit', badge: 'Risk Audit' }
                      ].map((item, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleCopilotAction(item.q)}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 hover:bg-emerald-500/10 hover:border-emerald-500/30 p-2.5 text-[11.5px] text-slate-300 hover:text-white transition group cursor-pointer active:scale-[0.98]"
                        >
                          <span className="truncate">{item.label}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-white/5 text-slate-400 group-hover:bg-emerald-500/20 group-hover:text-emerald-300 transition-colors">
                              {item.badge}
                            </span>
                            <ChevronRight size={13} className="text-slate-500 group-hover:text-emerald-400 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Conversational Copilot Chat Thread */}
              {copilotMessages.length > 1 && (
                <ConversationalCopilot
                  messages={copilotMessages}
                  onAction={handleCopilotAction}
                  user={user}
                  onOpenAuth={onOpenAuth}
                  running={running}
                  isDone={isDone}
                />
              )}

              {/* Live Multi-Agent Reasoning Cockpit / Process Stepper */}
              {/* Always rendered with active animation whenever research is submitting, running, generating, or asking report */}
              {(running || submitting || isGenerating || askingReport || (job && !isDone) || (isDone && !job?.report && !effectiveReport)) && (
                <div ref={reasoningAnchorRef} className="scroll-mt-6">
                  <ArthaReasoningBlock
                    job={job || effectiveJob}
                    query={activeQuery}
                    running={running}
                    submitting={submitting}
                    isDone={isDone}
                    isGenerating={isGenerating}
                    isConversational={isConversational}
                    generationStep={generationStep}
                    askingReport={askingReport}
                    onViewReport={() => setActiveView('report')}
                  />
                </div>
              )}

              {/* Inline Institutional Report Brief Card (appears directly in chat when research finishes) */}
              {isDone && (job?.report || effectiveReport) && (
                <InlineReportBriefCard
                  job={hydratedJob}
                  pdfUrl={pdfUrl}
                  onViewPdf={() => setShowPdfModal(true)}
                  onOpenReport={() => setActiveView('report')}
                  researchMode={researchMode}
                />
              )}

              {/* Report Q&A messages */}
              {qaMessages.length > 0 && (
                <div className="space-y-3 animate-fade-up" aria-live="polite">
                  {qaMessages.map((message, index) => {
                    const isUser = message.role === 'user'
                    const isLatestAssistant = !isUser && index === qaMessages.length - 1
                    const shouldAnimate = isLatestAssistant && !completedQaIds.has(index)

                    return (
                      <div
                        key={`${message.role}-${index}`}
                        tabIndex={isUser ? -1 : undefined}
                        className={isUser
                          ? 'studio-user-query-card ml-8 rounded-2xl rounded-tr-sm border border-emerald-400/40 bg-gradient-to-r from-emerald-500/20 to-teal-500/25 px-4 py-2.5 text-[13px] leading-relaxed text-[#f1f3f4] shadow-lg ring-1 ring-emerald-400/30 scroll-mt-6'
                          : 'mr-3 rounded-2xl rounded-tl-sm border border-white/10 bg-[#1e2026] p-4 text-[13px] leading-relaxed text-[#d2d6dc] shadow-md'}
                      >
                        <div className="flex items-center gap-1.5 mb-1.5">
                          {!isUser && (
                            <div className="flex h-5 w-5 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
                              <Sparkles size={12} />
                            </div>
                          )}
                          <span className="block font-mono text-[10.5px] uppercase tracking-wider text-emerald-400 font-semibold">
                            {isUser ? 'You' : 'Artha Copilot'}
                          </span>
                          {!isUser && shouldAnimate && (
                            <span className="flex gap-1 ml-1.5">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                              <span className="h-1.5 w-1.5 rounded-full bg-teal-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                              <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                            </span>
                          )}
                        </div>
                        <div className="text-[13px] leading-relaxed text-[#d2d6dc]">
                          {isUser ? (
                            <p>{message.text}</p>
                          ) : (
                            <TypewriterMessage
                              text={message.text}
                              shouldAnimate={shouldAnimate}
                              onTypingDone={() => {
                                setCompletedQaIds((prev) => new Set(prev).add(index))
                              }}
                            />
                          )}
                        </div>
                        {message.followUp && (
                          <p className="mt-2 border-t border-white/10 pt-2 text-[11px] text-[#fbbc04]">
                            This asks for information outside the completed report; a fresh research run is needed for a current answer.
                          </p>
                        )}
                        {message.sources?.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-white/10 pt-2">
                            {message.sources.slice(0, 4).map((source, sourceIndex) => (
                              <a
                                key={`${source.title || 'source'}-${sourceIndex}`}
                                href={source.url || undefined}
                                target={source.url ? '_blank' : undefined}
                                rel={source.url ? 'noreferrer' : undefined}
                                className="max-w-full truncate rounded-md bg-white/5 px-2 py-1 font-mono text-[10px] text-emerald-400 hover:text-white"
                              >
                                {source.title || 'Source'}
                              </a>
                            ))}
                          </div>
                        )}

                        {/* Interactive Clarification Card (Options & Custom Response) */}
                        {message.clarification && (
                          <div className="mt-3.5 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3.5 backdrop-blur-sm animate-fade-in shadow-inner">
                            <div className="flex items-center gap-2 mb-2.5 text-emerald-400 font-medium text-xs">
                              <HelpCircle size={14} className="text-emerald-400 shrink-0" />
                              <span>{message.clarification.prompt || 'Clarification needed — select an option or type a response:'}</span>
                            </div>

                            {/* Selectable Option Buttons */}
                            {message.clarification.options?.length > 0 && (
                              <div className="flex flex-col gap-1.5 mb-3">
                                {message.clarification.options.map((opt, optIdx) => (
                                  <button
                                    key={`opt-${optIdx}`}
                                    type="button"
                                    onClick={() => {
                                      executeReportQa(opt)
                                    }}
                                    className="flex items-center justify-between text-left rounded-lg border border-white/10 bg-white/[0.04] hover:bg-emerald-500/15 hover:border-emerald-500/40 px-3 py-2 text-xs text-white/90 transition-all group active:scale-[0.99]"
                                  >
                                    <span>{opt}</span>
                                    <ArrowRight size={13} className="text-emerald-400 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0 ml-2" />
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* Custom Response Write-in Box */}
                            <form
                              onSubmit={(e) => {
                                e.preventDefault()
                                const formEl = e.currentTarget
                                const input = formEl.elements.clarificationText
                                const val = (input?.value || '').trim()
                                if (val) {
                                  executeReportQa(val)
                                  input.value = ''
                                }
                              }}
                              className="flex items-center gap-2"
                            >
                              <input
                                name="clarificationText"
                                type="text"
                                placeholder="Or type a custom response..."
                                className="flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-white/35 focus:border-emerald-500/60 focus:outline-none transition-colors"
                              />
                              <button
                                type="submit"
                                className="rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-400 transition-colors shrink-0"
                              >
                                Submit
                              </button>
                            </form>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Thinking / Auditing card during Report Q&A */}
              {askingReport && (
                <div className="mr-3 rounded-2xl border border-emerald-500/30 bg-[#1e2026] p-4 shadow-lg animate-fade-up">
                  <div className="flex items-center gap-2 mb-2">
                    <div className="flex h-5 w-5 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400">
                      <Sparkles size={13} className="animate-spin" />
                    </div>
                    <span className="text-[12px] font-bold text-white">Artha AI Copilot</span>
                    <span className="flex gap-1 ml-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="h-1.5 w-1.5 rounded-full bg-teal-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </span>
                  </div>
                  <p className="text-[12px] text-slate-300">Auditing report evidence &amp; calculating verified answer...</p>
                  <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="h-full bg-gradient-to-r from-emerald-400 via-teal-400 to-blue-400 animate-pulse" style={{ width: '75%' }} />
                  </div>
                </div>
              )}

              <div ref={chatScrollRef} />
            </div>
          </div>

          {/* Studio Chat Input Bar */}
          {!running && !submitting ? (
            <div className="flex flex-col border-t border-white/10 bg-[#16181e]/95 backdrop-blur-xl shrink-0 z-10">
              <div className="w-full max-w-4xl mx-auto px-2 sm:px-6">
                <StudioChatInputBar
                  value={followupText}
                  onValueChange={setFollowupText}
                  onSubmit={handleSubmit}
                  running={running || askingReport || isGenerating}
                  inputRef={inputRef}
                  placeholder={
                    isDone
                      ? 'Ask about this report (e.g. PE, risks, horizon)...'
                      : 'Ask about any stock or financial concept...'
                  }
                />
              </div>
            </div>
          ) : (
            <div className="studio-running-status-bar flex items-center justify-between px-4 py-2.5 border-t border-white/10 bg-[#14161b]/95 text-xs text-slate-400 shrink-0 z-10">
              <div className="w-full max-w-4xl mx-auto flex items-center justify-between">
                <div className="flex items-center gap-2 text-emerald-400 font-medium truncate">
                  <span className="relative flex h-2 w-2 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span className="truncate">Auditing... 11 specialists analyzing filings</span>
                </div>
                <button
                  type="button"
                  disabled
                  className="text-[11px] font-mono text-slate-500 shrink-0 cursor-not-allowed opacity-70"
                >
                  Auditing...
                </button>
              </div>
            </div>
          )}
        </section>
        ) : (
          <section className="studio-report-pane flex flex-1 flex-col bg-[#14161b] overflow-y-auto w-full px-1.5 py-2 sm:p-6 scroll-slim">
            <div className="w-full max-w-5xl mx-auto space-y-4 pb-28 sm:pb-32">
              <ReportPreview
                jobId={currentJobId}
                job={hydratedJob}
                pdfUrl={pdfUrl}
                initialMode={researchMode}
                onModeChange={setResearchMode}
                onStartResearch={onStartResearch}
                onAskMoreAboutReport={handleSwitchToChat}
              />
            </div>
          </section>
        )}
      </div>

      {/* Quick jump back to chat — rendered as a non-intrusive floating pill on all screens,
          avoiding covering the bottom mobile screen or content. */}
      {activeView === 'report' && (
        <button
          type="button"
          onClick={handleSwitchToChat}
          style={{
            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
            color: '#ffffff',
            boxShadow: '0 8px 24px rgba(16, 185, 129, 0.45)',
          }}
          className="fixed right-3.5 bottom-3.5 sm:right-6 sm:bottom-6 z-40 flex items-center justify-center gap-1.5 sm:gap-2 rounded-full border border-[#6ee7b7]/80 px-3.5 py-2 sm:px-5 sm:py-3 text-xs sm:text-[13px] font-bold hover:scale-105 active:scale-95 transition-all cursor-pointer shadow-2xl backdrop-blur-md"
          title="Chat with Artha Copilot about this report"
          aria-label="Chat with Artha Copilot about this report"
        >
          <Sparkles size={15} className="text-white animate-pulse" />
          <span className="text-white font-bold tracking-wide">Chat with Copilot →</span>
        </button>
      )}

      {toast && (
        <div className="studio-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      {showPdfModal && (
        <PdfViewerModal
          jobId={currentJobId}
          pdfUrl={pdfUrl}
          onClose={() => setShowPdfModal(false)}
          onSwitchToReport={() => {
            setShowPdfModal(false)
            setActiveView('report')
          }}
          hasReport={Boolean(effectiveReport)}
        />
      )}

      {/* Active Research Back Navigation Guard Warning */}
      {showLeaveWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-md rounded-2xl border border-emerald-500/40 bg-[#16181e] p-5 sm:p-6 shadow-[0_8px_32px_rgba(0,0,0,0.7)] space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <Sparkles size={22} className="animate-pulse" />
              </div>
              <div className="min-w-0">
                <h3 className="text-[15px] font-bold text-white tracking-tight">
                  Artha AI is actively working!
                </h3>
                <p className="text-[11.5px] text-emerald-400 font-mono">
                  Autonomous Multi-Agent Diligence
                </p>
              </div>
            </div>

            <p className="text-[13px] leading-relaxed text-slate-300">
              Please stay with us — your institutional report is getting generated! 
              Our 11 autonomous specialist agents are auditing regulatory filings, calculating deterministic valuation metrics, and stress-testing operational risks.
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowLeaveWarning(false)
                  setPendingAction(null)
                }}
                className="flex-1 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 py-2.5 px-4 text-center text-[13px] font-bold text-white shadow-lg shadow-emerald-500/25 hover:brightness-110 active:scale-95 transition cursor-pointer"
              >
                Stay in Workspace
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowLeaveWarning(false)
                  if (pendingAction === 'new') onNewResearch?.()
                  else onBackToStart?.()
                  setPendingAction(null)
                }}
                className="rounded-xl border border-white/10 bg-white/5 py-2.5 px-4 text-center text-[12.5px] font-medium text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              >
                Go to Home anyway
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
