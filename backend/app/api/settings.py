import uuid
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import rate_limit_by_user
from app.dependencies.auth import get_current_profile, get_current_user, get_current_user_id
from app.models.profile import Profile
from app.schemas.auth import AuthenticatedUser, MeResponse, ProfileOut, ProfileUpdate
from app.schemas.user_setting import UserSettingResponse, UserSettingUpdate
from app.services import settings_service

router = APIRouter(prefix="/settings", tags=["Settings"])


@router.get("", response_model=UserSettingResponse, status_code=status.HTTP_200_OK)
def get_settings_endpoint(
    user_id: str = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    """Retrieve the authenticated user's persisted safety thresholds and preferences."""
    return settings_service.get_or_create_user_settings(db, uuid.UUID(user_id))


@router.patch("", response_model=UserSettingResponse, status_code=status.HTTP_200_OK)
def update_settings_endpoint(
    data: UserSettingUpdate,
    user_id: str = Depends(get_current_user_id),
    db: Session = Depends(get_db),
):
    """Update safety thresholds, notification preferences, or UI preferences."""
    return settings_service.update_user_settings(db, uuid.UUID(user_id), data)


@router.patch(
    "/profile",
    response_model=MeResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(rate_limit_by_user("auth", lambda: settings.AUTH_RATE_LIMIT_PER_MINUTE))],
)
def update_settings_profile_endpoint(
    data: ProfileUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    profile: Profile = Depends(get_current_profile),
    db: Session = Depends(get_db),
) -> MeResponse:
    """Update profile fields (full_name, avatar_url) from Settings."""
    if data.full_name is not None:
        profile.full_name = data.full_name
    if data.avatar_url is not None:
        profile.avatar_url = data.avatar_url
    db.commit()
    db.refresh(profile)
    return MeResponse(
        id=user.id,
        email=user.email,
        profile=ProfileOut.model_validate(profile),
    )
