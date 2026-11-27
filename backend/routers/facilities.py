"""Facility API router."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from database import get_db
from models import Facility
from schemas import FacilityOut

router = APIRouter(prefix="/api/facilities", tags=["facilities"])


@router.get("", response_model=list[FacilityOut])
def list_facilities(db: Session = Depends(get_db)):
    """List all participating facilities."""
    return db.query(Facility).order_by(Facility.name).all()


@router.get("/{id}", response_model=FacilityOut)
def get_facility(id: str, db: Session = Depends(get_db)):
    """Retrieve a single facility by ID."""
    facility = db.query(Facility).filter(Facility.id == id).first()
    if not facility:
        raise HTTPException(status_code=404, detail="Facility not found")
    return facility
