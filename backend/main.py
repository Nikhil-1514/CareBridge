"""CareBridge API – main application entry point."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from database import Base, engine, get_db, migrate_db
from routers import patients, facilities, referrals, specialist, diagnostics, tasks, fhir
from seed import (
    seed_if_empty,
    seed_diagnostics_if_empty,
    seed_tasks_if_empty,
    migrate_regional_seed_data,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create tables (safe if they already exist)
    Base.metadata.create_all(bind=engine)
    # Ensure any new columns exist (non-destructive migration)
    migrate_db()
    # Seed synthetic data once & migrate existing records to regional dataset
    db = Session(engine)
    try:
        seed_if_empty(db)
        seed_diagnostics_if_empty(db)
        seed_tasks_if_empty(db)
        migrate_regional_seed_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="CareBridge API",
    description="Rural healthcare referral coordination backend. All data is synthetic.",
    version="0.3.0",
    lifespan=lifespan,
)

# CORS – allow local Vite dev server and browser loopback origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount routers
app.include_router(patients.router)
app.include_router(facilities.router)
app.include_router(referrals.router)
app.include_router(specialist.router)
app.include_router(diagnostics.router)
app.include_router(tasks.router)
app.include_router(fhir.router)


@app.get("/")
def root():
    return {
        "name": "CareBridge API",
        "version": "0.3.0",
        "status": "running",
    }


@app.get("/health")
def health():
    return {"status": "healthy"}
