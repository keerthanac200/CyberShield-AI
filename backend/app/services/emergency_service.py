"""Service layer for verified Indian cybercrime emergency guidance."""

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.models.schemas import (
    EmergencyAssistanceResponse,
    EmergencyCategory,
    OfficialResource,
    SeverityLevel,
)

_CONTACTS_PATH = Path(__file__).resolve().parents[1] / "data" / "emergency_contacts.json"

EMERGENCY_DISCLAIMER = (
    "Only verified national official resources (India) are listed here. "
    "Reporting an incident does not guarantee recovery of funds or restoration of an account. "
    "Always contact your bank or service provider through its official app, website, or card number. "
    "Never share passwords, OTPs, PINs, CVVs, or full card details with CyberShield AI."
)


@lru_cache(maxsize=1)
def load_emergency_data() -> dict[str, Any]:
    """Load verified emergency contacts, portals, and category guidance from JSON."""
    with _CONTACTS_PATH.open("r", encoding="utf-8") as handle:
        return json.load(handle)


def get_verified_contacts(contact_keys: list[str]) -> list[OfficialResource]:
    """Resolve verified official helpline contacts by key."""
    contacts = load_emergency_data()["verified_contacts"]
    return [OfficialResource(**contacts[key]) for key in contact_keys if key in contacts]


def get_verified_resources(resource_keys: list[str]) -> list[OfficialResource]:
    """Resolve verified official portal resources by key."""
    resources = load_emergency_data()["verified_resources"]
    return [OfficialResource(**resources[key]) for key in resource_keys if key in resources]


def get_emergency_guidance(category: EmergencyCategory) -> EmergencyAssistanceResponse | None:
    """Return structured, category-specific emergency assistance or None if missing."""
    entry = load_emergency_data()["categories"].get(category.value)
    if entry is None:
        return None

    return EmergencyAssistanceResponse(
        success=True,
        category=category,
        title=entry["title"],
        severity=SeverityLevel(entry["severity"]),
        immediate_actions=list(entry["immediate_actions"]),
        recommended_actions=list(entry["recommended_actions"]),
        official_contacts=get_verified_contacts(entry.get("contact_keys", [])),
        official_resources=get_verified_resources(entry.get("resource_keys", [])),
        disclaimer=EMERGENCY_DISCLAIMER,
    )
