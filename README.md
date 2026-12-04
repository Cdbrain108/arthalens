# ArthaLens (Artha AI)

**ArthaLens** is an evidence-first AI equity research platform that turns natural-language stock questions into structured, source-grounded investment dossiers and downloadable PDF reports.

- **Live Web App (Firebase Hosting):** [https://arthalens.web.app](https://arthalens.web.app)
- **Backend API (Google Cloud Run):** `https://bullseye-backend-rhl4mlewsa-uc.a.run.app`

---

## 1. System Architecture & 10-Stage LangGraph Pipeline

Every research job executes a 10-stage `StateGraph` (`STAGES` in [artha-ai/backend/app/graph/workflow.py](artha-ai/backend/app/graph/workflow.py)) over a shared `ResearchState`:

```mermaid
flowchart TD
    START([User Equity Query]) --> N1[1. analyze_query]
    N1 -->|Intent, entities, compare_mode| N2[2. create_plan]
    N2 --> N3[3. apply_routing_policy]
    N3 -->|Cap & select relevant specialists| N4[4. run_specialists]

    subgraph Specialists["Concurrent Specialist Execution"]
        S1[Financial]
        S2[Valuation]
        S3[Market]
        S4[News]
        S5[Growth]
        S6[Risk]
        S7[Workforce]
        S8[Social]
        S9[Document RAG]
        S10[Industry]
        S11[Management]
    end

    N4 --> Specialists --> N5[5. collect_results]
    N5 --> N6[6. validate_evidence]
    N6 --> N7[7. challenge_thesis - Bull vs Bear]
    N7 --> N8[8. synthesize_report]
    N8 --> N9[9. build_report]
    N9 --> N10[10. generate_pdf]
    N10 --> END([Interactive Dossier + PDF])
```

### Key Architectural Principles
- **Deterministic Math Separation:** Language models are strictly forbidden from performing arithmetic. Valuation multiples, growth rates, and margins are computed deterministically by Python tools (`calculate_ratio`, `compute_growth`).
- **Evidence-First Grounding:** Every specialist attaches cited evidence items and explicitly logs `evidence_gaps` when inputs are missing rather than fabricating numbers.
- **Adversarial Thesis Stress-Testing (`challenge_thesis`):** Balances bullish growth drivers against thesis-breaking risks before compiling the final report.

---

## 2. How the 11 Specialist Agents Are Initialized & Executed

All 11 specialists inherit from `BaseSpecialistAgent` and are registered in `AGENT_REGISTRY` ([artha-ai/backend/app/agents/specialists.py](artha-ai/backend/app/agents/specialists.py)). Each agent binds a strict `system_prompt` and a scoped list of deterministic/retrieval tools:

| Agent (`name`) | Bound Tools | Core Responsibility |
| :--- | :--- | :--- |
| `financial` (`FinancialAgent`) | `get_financials`, `get_company_metrics`, `calculate_ratio`, `compute_growth` | Revenue, margins, EPS, FCF, debt, ROE/ROCE, and multi-year trends |
| `valuation` (`ValuationAgent`) | `get_quote`, `get_company_metrics`, `calculate_ratio`, `get_peer_multiples`, `get_historical_multiples` | P/E, EV/EBITDA, peer & historical multiple context |
| `market` (`MarketAgent`) | `get_quote`, `get_price_history`, `get_volume`, `get_benchmark_history`, `get_technicals` | Price/volume history, benchmark comparison, computed technicals |
| `news` (`NewsAgent`) | `search_news`, `fetch_news` | Chronological earnings, M&A, regulatory, and management events |
| `growth` (`GrowthAgent`) | `search_web` | Capex, expansion, partnerships (tagged *announced / started / executing / completed*) |
| `risk` (`RiskAgent`) | `search_web` | Regulatory, competitive, financial, and thesis-breaking risk hunting |
| `workforce` (`WorkforceAgent`) | `search_web`, `search_jobs` | Public career/disclosure hiring signals (no LinkedIn scraping) |
| `social` (`SocialAgent`) | `search_web` | Qualitative discussion themes with evidence strength |
| `document` (`DocumentAgent`) | `search_documents` | Page-and-section cited RAG over filings, transcripts, and uploaded PDFs |
| `industry` (`IndustryAgent`) | `search_web` | Sector demand, competition, and industry structure |
| `management` (`ManagementAgent`) | `search_web` | Governance, board changes, and capital allocation |

---

## 3. Tech Stack & Repository Layout

- **Orchestration & Backend:** Python, FastAPI, LangGraph (`StateGraph`), Pydantic, async specialist runner
- **Document Publishing:** WeasyPrint / Cairo PDF generation
- **Frontend:** React, Vite, Firebase Hosting & Auth ([firebase.json](firebase.json))

```text
.
├── artha-ai/
│   ├── backend/app/
│   │   ├── agents/          # BaseSpecialistAgent & 11-agent AGENT_REGISTRY
│   │   ├── graph/           # 10-stage LangGraph workflow, state, routing, runner
│   │   ├── api/             # FastAPI routes & SSE job streaming
│   │   └── tools/           # Deterministic math, market, news, and document RAG tools
│   ├── frontend/            # React + Vite SPA deployed to Firebase Hosting
│   └── tests/               # Graph & agent execution tests
├── firebase.json            # Firebase Hosting config (site: arthalens)
└── README.md
```
