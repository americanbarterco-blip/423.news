"""Deterministic Apex publication gates for high-impact local reporting."""
from __future__ import annotations

from urllib.parse import urlsplit


def publisher_domain(url: str) -> str:
    """Normalize a public publisher hostname; this is not proof of ownership independence."""
    try:
        host=(urlsplit(str(url or "").strip()).hostname or "").lower().rstrip(".")
    except ValueError:
        return ""
    return host[4:] if host.startswith("www.") else host


def evaluate_publication_gate(high_impact: bool, evidence: list[dict], verification: dict | None) -> dict:
    """Require two publisher domains and a passing factual check for high-impact auto-publication.

    Domain diversity is only a minimum screening signal. Editors must still assess
    common ownership, syndication, copied wire material, and actual corroboration.
    Low-risk material may continue as explicitly source-attributed developing coverage.
    """
    domains=sorted({publisher_domain(item.get("url","")) for item in evidence if publisher_domain(item.get("url",""))})
    if not high_impact:
        return {"passed":True,"gate":"standard_attributed","domains":domains,"reason":"Low-impact item may proceed under standard source-attribution rules."}
    if len(domains)<2:
        return {"passed":False,"gate":"high_impact_review","domains":domains,
                "reason":"High-impact coverage requires at least two distinct publisher domains before automatic publication."}
    if not isinstance(verification,dict) or verification.get("passed") is not True:
        return {"passed":False,"gate":"high_impact_review","domains":domains,
                "reason":"High-impact coverage requires a passing factual verification check; otherwise editor review is required."}
    return {"passed":True,"gate":"high_impact_verified","domains":domains,
            "reason":"Minimum source-domain and factual-check gates passed; editorial independence and context still require review."}
