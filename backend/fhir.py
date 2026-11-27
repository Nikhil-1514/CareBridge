"""CareBridge backend – FHIR R4 Synthetic Interoperability Module.

Constructs a structurally valid HL7 FHIR R4 Bundle (collection) representing a patient's
referral journey, including:
- Patient (demographics, synthetic identifier)
- Organization (source and destination facilities)
- ServiceRequest (clinical referral)
- Encounter (ONLY when patient attendance was recorded)
- ServiceRequest (diagnostic investigations)
- Observation & DiagnosticReport (ONLY when diagnostic results exist)
- Task (follow-up coordination tasks)
- DocumentReference (specialist consultation responses)

All data is synthetic; strictly non-PHI demonstration data.
"""

from datetime import datetime, timezone
from typing import Any, Optional

from models import Referral, ReferralEvent


def _iso(dt: Optional[datetime]) -> Optional[str]:
    if not dt:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def _utcnow_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _map_service_request_status(ref_status: str) -> str:
    """Map operational referral status to FHIR R4 ServiceRequest.status.

    FHIR R4 allowed values: draft | active | on-hold | revoked | completed | entered-in-error | unknown
    """
    if ref_status == "cancelled":
        return "revoked"
    if ref_status == "completed":
        return "completed"
    if ref_status in ("created", "awaiting_ack", "acknowledged", "attended", "did_not_attend",
                      "redirected", "awaiting_feedback", "feedback_received", "clarification_needed", "follow_up"):
        return "active"
    return "active"


def _map_priority(pri: str) -> str:
    """Map priority to FHIR R4 priority: routine | urgent | asap | stat."""
    pri_lower = (pri or "routine").lower()
    if pri_lower == "emergency":
        return "stat"
    if pri_lower == "urgent":
        return "urgent"
    return "routine"


def _map_task_status(task_status: str) -> str:
    """Map task status to FHIR R4 Task.status: draft | requested | received | accepted | rejected | ready | cancelled | in-progress | on-hold | failed | completed | entered-in-error."""
    if task_status == "open":
        return "requested"
    if task_status == "in_progress":
        return "in-progress"
    if task_status == "completed":
        return "completed"
    if task_status == "cancelled":
        return "cancelled"
    return "requested"


def build_fhir_bundle(referral: Referral) -> dict[str, Any]:
    """Build a complete FHIR R4 Bundle (collection) for a referral."""
    entries: list[dict[str, Any]] = []

    patient = referral.patient
    source_fac = referral.source_facility
    dest_fac = referral.destination_facility

    # Synthetic meta tag common across bundle and resources
    synthetic_tag = {
        "system": "http://terminology.hl7.org/CodeSystem/v3-ObservationValue",
        "code": "SUBSETTED",
        "display": "Synthetic Demonstration Data - Strictly Non-PHI",
    }
    synthetic_extension = {
        "url": "http://carebridge.local/fhir/StructureDefinition/synthetic-record",
        "valueBoolean": True,
    }

    # -----------------------------------------------------------------------
    # 1. Patient Resource
    # -----------------------------------------------------------------------
    if patient:
        gender = "male" if patient.sex == "M" else "female" if patient.sex == "F" else "other"
        patient_resource: dict[str, Any] = {
            "resourceType": "Patient",
            "id": patient.id,
            "meta": {
                "tag": [synthetic_tag],
            },
            "extension": [synthetic_extension],
            "identifier": [
                {
                    "system": "http://carebridge.local/fhir/patients",
                    "value": patient.synthetic_id,
                }
            ],
            "active": True,
            "name": [
                {
                    "use": "official",
                    "text": patient.name,
                }
            ],
            "gender": gender,
        }
        if patient.phone:
            patient_resource["telecom"] = [
                {
                    "system": "phone",
                    "value": patient.phone,
                    "use": "mobile",
                }
            ]
        if patient.village:
            patient_resource["address"] = [
                {
                    "use": "home",
                    "city": patient.village,
                    "country": "IND",
                }
            ]

        entries.append({
            "fullUrl": f"urn:uuid:{patient.id}",
            "resource": patient_resource,
        })

    # -----------------------------------------------------------------------
    # 2. Organization Resources (Source & Destination Facilities)
    # -----------------------------------------------------------------------
    facilities_to_add = []
    if source_fac:
        facilities_to_add.append(source_fac)
    if dest_fac and (not source_fac or dest_fac.id != source_fac.id):
        facilities_to_add.append(dest_fac)

    for fac in facilities_to_add:
        org_resource: dict[str, Any] = {
            "resourceType": "Organization",
            "id": fac.id,
            "meta": {
                "tag": [synthetic_tag],
            },
            "extension": [synthetic_extension],
            "identifier": [
                {
                    "system": "http://carebridge.local/fhir/facilities",
                    "value": fac.name,
                }
            ],
            "active": True,
            "type": [
                {
                    "coding": [
                        {
                            "system": "http://terminology.hl7.org/CodeSystem/organization-type",
                            "code": "prov",
                            "display": "Healthcare Provider",
                        }
                    ],
                    "text": fac.facility_type,
                }
            ],
            "name": fac.name,
        }
        if fac.contact:
            org_resource["telecom"] = [
                {
                    "system": "phone",
                    "value": fac.contact,
                }
            ]
        if fac.district:
            org_resource["address"] = [
                {
                    "district": fac.district,
                    "country": "IND",
                }
            ]

        entries.append({
            "fullUrl": f"urn:uuid:{fac.id}",
            "resource": org_resource,
        })

    # -----------------------------------------------------------------------
    # 3. Encounter Resource (ONLY if physical attendance was recorded)
    # -----------------------------------------------------------------------
    encounter_id: Optional[str] = None
    if referral.attendance_status == "attended" and referral.attended_at:
        encounter_id = f"enc-{referral.id}"
        enc_status = "finished" if referral.disposition in ("assessed", "redirected") or referral.status == "completed" else "in-progress"

        enc_resource: dict[str, Any] = {
            "resourceType": "Encounter",
            "id": encounter_id,
            "meta": {
                "tag": [synthetic_tag],
            },
            "extension": [synthetic_extension],
            "status": enc_status,
            "class": {
                "system": "http://terminology.hl7.org/CodeSystem/v3-ActCode",
                "code": "AMB",
                "display": "Ambulatory",
            },
            "subject": {
                "reference": f"urn:uuid:{patient.id}",
                "display": patient.name if patient else "Patient",
            },
            "serviceProvider": {
                "reference": f"urn:uuid:{dest_fac.id}",
                "display": dest_fac.name if dest_fac else "Destination Facility",
            },
            "period": {
                "start": _iso(referral.attended_at),
            },
            "reasonCode": [
                {
                    "text": referral.reason,
                }
            ],
        }

        # Include operational disposition if present
        if referral.disposition:
            enc_resource["hospitalization"] = {
                "dischargeDisposition": {
                    "coding": [
                        {
                            "system": "http://carebridge.local/fhir/dispositions",
                            "code": referral.disposition,
                            "display": referral.disposition.replace("_", " ").capitalize(),
                        }
                    ],
                    "text": referral.disposition_notes or referral.disposition,
                }
            }

        entries.append({
            "fullUrl": f"urn:uuid:{encounter_id}",
            "resource": enc_resource,
        })

    # -----------------------------------------------------------------------
    # 4. ServiceRequest Resource (Primary Clinical Referral)
    # -----------------------------------------------------------------------
    sr_resource: dict[str, Any] = {
        "resourceType": "ServiceRequest",
        "id": referral.id,
        "meta": {
            "tag": [synthetic_tag],
        },
        "extension": [synthetic_extension],
        "identifier": [
            {
                "system": "http://carebridge.local/fhir/referrals",
                "value": f"REF-{referral.id[:8].upper()}",
            }
        ],
        "status": _map_service_request_status(referral.status),
        "intent": "order",
        "category": [
            {
                "coding": [
                    {
                        "system": "http://snomed.info/sct",
                        "code": "3457005",
                        "display": "Patient referral",
                    }
                ],
                "text": "Rural Inter-Facility Clinical Referral",
            }
        ],
        "priority": _map_priority(referral.priority),
        "subject": {
            "reference": f"urn:uuid:{patient.id}",
            "display": patient.name if patient else "Patient",
        },
        "authoredOn": _iso(referral.created_at),
        "reasonCode": [
            {
                "text": referral.reason,
            }
        ],
    }

    if source_fac:
        sr_resource["requester"] = {
            "reference": f"urn:uuid:{source_fac.id}",
            "display": source_fac.name,
        }
    if dest_fac:
        sr_resource["performer"] = [
            {
                "reference": f"urn:uuid:{dest_fac.id}",
                "display": dest_fac.name,
            }
        ]
    if encounter_id:
        sr_resource["encounter"] = {
            "reference": f"urn:uuid:{encounter_id}",
            "display": f"Attendance encounter at {dest_fac.name if dest_fac else 'facility'}",
        }

    entries.append({
        "fullUrl": f"urn:uuid:{referral.id}",
        "resource": sr_resource,
    })

    # -----------------------------------------------------------------------
    # 5. Diagnostic ServiceRequest, Observation & DiagnosticReport Resources
    # -----------------------------------------------------------------------
    if hasattr(referral, "diagnostic_requests") and referral.diagnostic_requests:
        for diag in referral.diagnostic_requests:
            diag_sr_id = diag.id
            diag_sr_status = "completed" if diag.status == "completed" else "revoked" if diag.status == "cancelled" else "active"

            diag_sr: dict[str, Any] = {
                "resourceType": "ServiceRequest",
                "id": diag_sr_id,
                "meta": {
                    "tag": [synthetic_tag],
                },
                "extension": [synthetic_extension],
                "status": diag_sr_status,
                "intent": "order",
                "category": [
                    {
                        "coding": [
                            {
                                "system": "http://carebridge.local/fhir/diagnostic-categories",
                                "code": diag.category,
                                "display": diag.category.capitalize(),
                            }
                        ],
                        "text": f"Diagnostic Modality: {diag.category.capitalize()}",
                    }
                ],
                "code": {
                    "coding": [
                        {
                            "system": "http://carebridge.local/fhir/diagnostic-services",
                            "code": diag.service_code,
                            "display": diag.service_name,
                        }
                    ],
                    "text": diag.service_name,
                },
                "priority": _map_priority(diag.priority),
                "subject": {
                    "reference": f"urn:uuid:{patient.id}",
                    "display": patient.name if patient else "Patient",
                },
                "authoredOn": _iso(diag.created_at),
                "reasonCode": [
                    {
                        "text": diag.clinical_indication,
                    }
                ],
            }

            if diag.facility_id:
                diag_sr["performer"] = [
                    {
                        "reference": f"urn:uuid:{diag.facility_id}",
                        "display": diag.facility.name if diag.facility else "Diagnostic Performing Facility",
                    }
                ]

            entries.append({
                "fullUrl": f"urn:uuid:{diag_sr_id}",
                "resource": diag_sr,
            })

            # If completed with observational results, add Observation and DiagnosticReport
            if diag.status == "completed" and diag.result_summary:
                obs_id = f"obs-{diag.id}"
                completed_iso = _iso(diag.completed_at) or _iso(diag.updated_at)

                obs_resource: dict[str, Any] = {
                    "resourceType": "Observation",
                    "id": obs_id,
                    "meta": {
                        "tag": [synthetic_tag],
                    },
                    "extension": [synthetic_extension],
                    "status": "final",
                    "code": {
                        "coding": [
                            {
                                "system": "http://carebridge.local/fhir/diagnostic-services",
                                "code": diag.service_code,
                                "display": diag.service_name,
                            }
                        ],
                        "text": diag.service_name,
                    },
                    "subject": {
                        "reference": f"urn:uuid:{patient.id}",
                        "display": patient.name if patient else "Patient",
                    },
                    "effectiveDateTime": completed_iso,
                    "valueString": diag.result_summary,
                }
                if diag.performing_technician_or_lab:
                    obs_resource["performer"] = [
                        {
                            "display": diag.performing_technician_or_lab,
                        }
                    ]

                entries.append({
                    "fullUrl": f"urn:uuid:{obs_id}",
                    "resource": obs_resource,
                })

                report_id = f"diagrep-{diag.id}"
                report_resource: dict[str, Any] = {
                    "resourceType": "DiagnosticReport",
                    "id": report_id,
                    "meta": {
                        "tag": [synthetic_tag],
                    },
                    "extension": [synthetic_extension],
                    "identifier": [
                        {
                            "system": "http://carebridge.local/fhir/reports",
                            "value": diag.document_reference_id or f"SYN-REP-{diag.id[:8].upper()}",
                        }
                    ],
                    "status": "final",
                    "code": {
                        "coding": [
                            {
                                "system": "http://carebridge.local/fhir/diagnostic-services",
                                "code": diag.service_code,
                                "display": diag.service_name,
                            }
                        ],
                        "text": diag.service_name,
                    },
                    "subject": {
                        "reference": f"urn:uuid:{patient.id}",
                        "display": patient.name if patient else "Patient",
                    },
                    "basedOn": [
                        {
                            "reference": f"urn:uuid:{diag_sr_id}",
                            "display": f"Order for {diag.service_name}",
                        }
                    ],
                    "effectiveDateTime": completed_iso,
                    "result": [
                        {
                            "reference": f"urn:uuid:{obs_id}",
                            "display": f"Observational Findings ({diag.service_name})",
                        }
                    ],
                    "conclusion": diag.result_summary,
                }

                entries.append({
                    "fullUrl": f"urn:uuid:{report_id}",
                    "resource": report_resource,
                })

    # -----------------------------------------------------------------------
    # 6. Task Resources (Follow-Up & Care Coordination Tasks)
    # -----------------------------------------------------------------------
    if hasattr(referral, "tasks") and referral.tasks:
        for t in referral.tasks:
            task_resource: dict[str, Any] = {
                "resourceType": "Task",
                "id": t.id,
                "meta": {
                    "tag": [synthetic_tag],
                },
                "extension": [synthetic_extension],
                "identifier": [
                    {
                        "system": "http://carebridge.local/fhir/tasks",
                        "value": f"TASK-{t.id[:8].upper()}",
                    }
                ],
                "status": _map_task_status(t.status),
                "intent": "order",
                "priority": _map_priority(t.priority),
                "code": {
                    "text": t.title,
                },
                "focus": {
                    "reference": f"urn:uuid:{referral.id}",
                    "display": f"Clinical Referral: {referral.reason[:40]}",
                },
                "for": {
                    "reference": f"urn:uuid:{patient.id}",
                    "display": patient.name if patient else "Patient",
                },
                "authoredOn": _iso(t.created_at),
                "lastModified": _iso(t.updated_at),
            }
            if t.description:
                task_resource["description"] = t.description
            if t.assigned_actor_name or t.assigned_actor_role:
                task_resource["owner"] = {
                    "display": t.assigned_actor_name or t.assigned_actor_role,
                }
            if t.due_date:
                task_resource["executionPeriod"] = {
                    "end": t.due_date,
                }
            if t.completion_notes:
                task_resource["output"] = [
                    {
                        "type": {"text": "Outcome Notes"},
                        "valueString": t.completion_notes,
                    }
                ]

            entries.append({
                "fullUrl": f"urn:uuid:{t.id}",
                "resource": task_resource,
            })

    # -----------------------------------------------------------------------
    # 7. DocumentReference Resources (Specialist Clinical Consultation Feedback)
    # -----------------------------------------------------------------------
    if hasattr(referral, "specialist_responses") and referral.specialist_responses:
        for resp in referral.specialist_responses:
            doc_id = f"docref-{resp.id}"
            doc_resource: dict[str, Any] = {
                "resourceType": "DocumentReference",
                "id": doc_id,
                "meta": {
                    "tag": [synthetic_tag],
                },
                "extension": [synthetic_extension],
                "status": "current",
                "type": {
                    "coding": [
                        {
                            "system": "http://snomed.info/sct",
                            "code": "371530004",
                            "display": "Clinical consultation report",
                        }
                    ],
                    "text": f"Specialist Consultation: {resp.specialty or 'General Medicine'}",
                },
                "category": [
                    {
                        "coding": [
                            {
                                "system": "http://carebridge.local/fhir/response-types",
                                "code": resp.response_type,
                                "display": resp.response_type.replace("_", " ").capitalize(),
                            }
                        ]
                    }
                ],
                "subject": {
                    "reference": f"urn:uuid:{patient.id}",
                    "display": patient.name if patient else "Patient",
                },
                "date": _iso(resp.created_at),
                "author": [
                    {
                        "display": resp.specialist_name,
                    }
                ],
                "description": f"Specialist recommendation: {resp.content}",
                "content": [
                    {
                        "attachment": {
                            "contentType": "text/plain",
                            "title": f"Specialist Review Response ({resp.response_type})",
                            "data": "",  # Structured narrative summary
                        }
                    }
                ],
            }

            entries.append({
                "fullUrl": f"urn:uuid:{doc_id}",
                "resource": doc_resource,
            })

    # -----------------------------------------------------------------------
    # Construct Bundle
    # -----------------------------------------------------------------------
    bundle_id = f"bundle-{referral.id}"
    now_iso = _utcnow_iso()

    bundle: dict[str, Any] = {
        "resourceType": "Bundle",
        "id": bundle_id,
        "meta": {
            "lastUpdated": now_iso,
            "tag": [synthetic_tag],
        },
        "identifier": {
            "system": "http://carebridge.local/fhir/bundles",
            "value": f"BUNDLE-REF-{referral.id[:8].upper()}",
        },
        "type": "collection",
        "timestamp": now_iso,
        "total": len(entries),
        "entry": entries,
    }

    return bundle
