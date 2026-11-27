"""CareBridge backend – FHIR R4 Interoperability Router (Stage 9).

Endpoints to export referral journeys as HL7 FHIR R4 Bundles.
All records are synthetic.
"""

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session, joinedload

from database import get_db
from fhir import build_fhir_bundle
from models import Referral

router = APIRouter(tags=["FHIR R4 Interoperability"])


def _load_referral_with_all_relations(db: Session, referral_id: str) -> Referral:
    referral = (
        db.query(Referral)
        .options(
            joinedload(Referral.patient),
            joinedload(Referral.source_facility),
            joinedload(Referral.destination_facility),
            joinedload(Referral.specialist_responses),
            joinedload(Referral.diagnostic_requests),
            joinedload(Referral.tasks),
        )
        .filter(Referral.id == referral_id)
        .first()
    )
    if not referral:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Referral '{referral_id}' not found.",
        )
    return referral


@router.get("/api/referrals/{id}/fhir")
def export_referral_fhir_get(id: str, db: Session = Depends(get_db)):
    """Export a synthetic referral journey as a valid HL7 FHIR R4 Bundle (collection)."""
    referral = _load_referral_with_all_relations(db, id)
    bundle = build_fhir_bundle(referral)
    return bundle


@router.post("/api/fhir/export/{id}")
def export_referral_fhir_post(id: str, db: Session = Depends(get_db)):
    """Idempotently export a synthetic referral journey as a valid FHIR R4 Bundle."""
    referral = _load_referral_with_all_relations(db, id)
    bundle = build_fhir_bundle(referral)
    return bundle


@router.get("/api/fhir/export/{id}")
def export_referral_fhir_alias(id: str, db: Session = Depends(get_db)):
    """Convenience GET endpoint to export synthetic FHIR R4 Bundle."""
    referral = _load_referral_with_all_relations(db, id)
    bundle = build_fhir_bundle(referral)
    return bundle
