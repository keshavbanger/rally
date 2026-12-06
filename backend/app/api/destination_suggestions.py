import uuid
from typing import List

from fastapi import APIRouter, Depends, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.group import require_group_leader, require_group_member
from app.models.enums import MemberRole, MemberStatus, SuggestionStatus, TripStatus
from app.models.group_member import GroupMember
from app.models.profile import Profile
from app.models.trip import Trip
from app.notifications import service as notification_service
from app.schemas.destination_suggestion import (
    DestinationSuggestionCreate,
    DestinationSuggestionResponse,
    DestinationSuggestionReview,
)
from app.services import destination_suggestion_service

router = APIRouter(tags=["Destination Suggestions"])


class RejectionPayload(BaseModel):
    reason: str = Field(..., min_length=1)


@router.post(
    "/{group_id}/suggestions",
    response_model=DestinationSuggestionResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_suggestion_endpoint(
    group_id: uuid.UUID,
    data: DestinationSuggestionCreate,
    member: GroupMember = Depends(require_group_member),
    db: Session = Depends(get_db),
):
    """Propose an alternative destination/stop for the group. Any active member can suggest.

    Persists a leader notification and broadcasts `suggestion_created` over WebSocket.
    """
    suggestion = await run_in_threadpool(
        destination_suggestion_service.create_suggestion,
        db,
        group_id,
        member.user_id,
        data.name,
        data.latitude,
        data.longitude,
    )

    suggester_name = "Convoy Member"
    try:
        profile = db.scalar(select(Profile).where(Profile.id == member.user_id))
        if profile and profile.full_name:
            suggester_name = profile.full_name
    except Exception:
        pass

    # Persist notification targeting group leader(s)
    try:
        leader_ids = list(
            db.scalars(
                select(GroupMember.user_id).where(
                    GroupMember.group_id == group_id,
                    GroupMember.status == MemberStatus.ACTIVE,
                    GroupMember.role == MemberRole.LEADER,
                )
            ).all()
        )
        for lid in leader_ids:
            if lid == member.user_id:
                continue
            notification_service.notify(
                db,
                user_id=lid,
                type="SUGGESTION_CREATED",
                title="Route Suggestion",
                message=f"{suggester_name} suggested a stop: {suggestion.name}",
                severity="INFO",
                dedup_key=f"suggestion:{suggestion.id}",
                metadata={"group_id": str(group_id), "suggestion_id": str(suggestion.id)},
            )
    except Exception:
        pass

    # Broadcast WebSocket frame to group room & active trips
    try:
        from app.core.redis import get_redis
        from app.websocket.manager import publish_event
        from app.websocket.schemas import build_suggestion_created

        try:
            redis = get_redis()
        except RuntimeError:
            redis = None

        event = build_suggestion_created(
            suggestion_id=suggestion.id,
            group_id=group_id,
            user_id=member.user_id,
            suggested_by=suggester_name,
            name=suggestion.name,
            latitude=suggestion.latitude,
            longitude=suggestion.longitude,
        )
        await publish_event(redis, f"group:{group_id}", event)
        active_trips = db.scalars(
            select(Trip).where(
                Trip.group_id == group_id,
                Trip.status.in_([TripStatus.ACTIVE, TripStatus.CREATED]),
            )
        ).all()
        for t in active_trips:
            await publish_event(redis, str(t.id), event)
    except Exception:
        pass

    return suggestion


@router.get(
    "/{group_id}/suggestions",
    response_model=List[DestinationSuggestionResponse],
)
def list_suggestions_endpoint(
    group_id: uuid.UUID,
    member: GroupMember = Depends(require_group_member),
    db: Session = Depends(get_db),
):
    """List all destination suggestions for the group."""
    return destination_suggestion_service.list_suggestions(db, group_id, member.user_id)


@router.post(
    "/{group_id}/suggestions/{suggestion_id}/approve",
    response_model=DestinationSuggestionResponse,
)
def approve_suggestion_endpoint(
    group_id: uuid.UUID,
    suggestion_id: uuid.UUID,
    leader: GroupMember = Depends(require_group_leader),
    db: Session = Depends(get_db),
):
    """Leader approves a destination suggestion. Updates the official group destination."""
    return destination_suggestion_service.review_suggestion(
        db, group_id, suggestion_id, leader.user_id, SuggestionStatus.APPROVED
    )


@router.post(
    "/{group_id}/suggestions/{suggestion_id}/reject",
    response_model=DestinationSuggestionResponse,
)
def reject_suggestion_endpoint(
    group_id: uuid.UUID,
    suggestion_id: uuid.UUID,
    payload: RejectionPayload,
    leader: GroupMember = Depends(require_group_leader),
    db: Session = Depends(get_db),
):
    """Leader rejects a destination suggestion with an explicit reason."""
    return destination_suggestion_service.review_suggestion(
        db, group_id, suggestion_id, leader.user_id, SuggestionStatus.REJECTED, payload.reason
    )


@router.post(
    "/{group_id}/suggestions/{suggestion_id}/review",
    response_model=DestinationSuggestionResponse,
)
def review_suggestion_endpoint(
    group_id: uuid.UUID,
    suggestion_id: uuid.UUID,
    review: DestinationSuggestionReview,
    leader: GroupMember = Depends(require_group_leader),
    db: Session = Depends(get_db),
):
    """Generic review endpoint supporting either APPROVED or REJECTED."""
    return destination_suggestion_service.review_suggestion(
        db, group_id, suggestion_id, leader.user_id, review.status, review.rejection_reason
    )
