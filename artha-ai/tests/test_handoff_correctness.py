"""Trust regressions discovered in the handoff, with no live provider calls."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.report.schema import assemble_report, grounding_coverage
from app.tools.financial_tools import compute_growth
from app.validation.pipeline import run_validation


def item(**changes):
    return {"claim": "Reported P/E", "value": 15.08, "unit": "x", "metric": "pe_ratio",
            "entity": "TCS", "period": "2026-10-03", "basis": "trailing",
            "source_title": "Quote provider", "source_url": "https://example.com/quote",
            "retrieved_at": "2026-10-03T00:00:00Z", "excerpt": "Reported P/E 15.08",
            "agent": "valuation", "evidence_id": "ev_one", **changes}


def test_growth_matches_handoff_hand_calculation_and_retains_inputs():
    out = compute_growth.invoke({"current": 72275, "previous": 63437,
                                 "current_period": "2026-06-30", "previous_period": "2025-06-30"})
    assert out["data"]["value"] == pytest.approx(13.931934360074)
    assert out["data"]["inputs"] == {"current": 72275, "previous": 63437}
    assert not compute_growth.invoke({"current": 100, "previous": 0,
                                      "current_period": "now", "previous_period": "before"})["ok"]


def test_conflicts_use_metric_entity_period_not_sentence():
    _, conflicts, _ = run_validation([item(), item(claim="Another P/E description", value=14,
                                                   source_title="Other provider", evidence_id="ev_two")])
    assert len(conflicts) == 1
    assert conflicts[0].evidence_ids == ["ev_one", "ev_two"]
    _, conflicts, _ = run_validation([item(), item(value=14, period="2025-10-03", source_title="Other")])
    assert conflicts == []


def test_report_never_trusts_model_defaults_or_keyword_recommendations():
    state = {"query": "Should I hold TCS?", "entities": [{"name": "TCS", "ticker": "TCS"}],
             "intent": "long_term", "evidence": [], "agent_results": {}}
    report = assemble_report({"query": state["query"], "executive_summary": "Cash conversion >90%",
                              "overall_assessment": {"classification": "BUY"},
                              "financial": {"metrics": {"roe_pct": "47.7%"}}}, state)
    assert report.overall_assessment["classification"] == "INSUFFICIENT EVIDENCE"
    assert report.financial["metrics"] == {}
    assert "90%" not in report.model_dump_json()
    assert not report.reasoned_deductions and not report.valuation_scenarios


def test_grounding_counts_original_claims_without_floor():
    state = {"evidence": [item()], "agent_results": {"valuation": {
        "findings": [{"claim": "Reported P/E", "evidence_ids": ["ev_one"]},
                     {"claim": "Unsupported growth", "evidence_ids": ["ev_missing"]}]}}}
    assert grounding_coverage(state)["percentage"] == 50


def test_complete_citations_and_typed_metric_provenance():
    evidence = [item(evidence_id=f"ev_{n}", source_title=f"Provider {n}") for n in range(40)]
    report = assemble_report({"query": "TCS"}, {"entities": [{"name": "TCS", "ticker": "TCS"}],
                              "evidence": evidence, "agent_results": {}, "intent": "general"})
    assert len(report.sources) == 40
    assert report.financial["ratios_table"][0]["evidence_id"] == "ev_0"
    assert report.financial["ratios_table"][0]["sector"] == "Not established"


def test_live_market_snapshot_overrides_stale_peer_profile():
    evidence = [
        item(agent="market", metric="price", value=2500.0, unit="INR", evidence_id="ev_p", claim="Live quote 2500"),
        item(agent="market", metric="high_52w", value=3200.0, unit="INR", evidence_id="ev_hi", claim="52w high 3200"),
        item(agent="market", metric="low_52w", value=2300.0, unit="INR", evidence_id="ev_lo", claim="52w low 2300"),
        item(agent="market", metric="total_return", value=-0.125, unit="decimal", evidence_id="ev_tr", claim="1y return -12.5%"),
        item(agent="financial", metric="opm_pct", value=25.1, unit="%", evidence_id="ev_opm", claim="OPM 25.1%"),
    ]
    report = assemble_report(
        {"query": "Evaluate TCS"},
        {"entities": [{"name": "Tata Consultancy Services", "ticker": "TCS"}],
         "evidence": evidence, "agent_results": {}, "intent": "general"},
    )
    comp = report.company
    assert comp["current_price"] == "₹2,500.00"
    assert comp["range_52w"] == "₹2,300.00 – ₹3,200.00"
    assert comp["trend_1y"] == "-12.5%"
    assert comp["opm"] == "25.10%"
    assert "₹2,500.00" in comp["market_situation_story"]
    assert "3,850" not in comp["market_situation_story"]
    assert "3,400" not in (comp["range_52w"] or "")
