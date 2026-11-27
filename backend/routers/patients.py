"""Patient API router."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from models import Patient
from schemas import PatientOut

router = APIRouter(prefix="/api/patients", tags=["patients"])


@router.get("", response_model=list[PatientOut])
def list_patients(db: Session = Depends(get_db)):
    """List all synthetic patient records ordered by synthetic identifier."""
    return db.query(Patient).order_by(Patient.synthetic_id).all()


@router.get("/{id}", response_model=PatientOut)
def get_patient(id: str, db: Session = Depends(get_db)):
    """Retrieve a single synthetic patient by internal ID or synthetic identifier."""
    patient = (
        db.query(Patient)
        .filter((Patient.id == id) | (Patient.synthetic_id == id))
        .first()
    )
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    return patient
