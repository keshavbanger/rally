import uuid
from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator, model_validator

from app.models.enums import SuggestionStatus


class DestinationSuggestionCreate(BaseModel):
    """Payload for creating a new destination suggestion."""
    name: str = Field(..., min_length=1, max_length=255)

    @model_validator(mode="before")
    @classmethod
    def normalize_destination_name(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if not data.get("name") and data.get("destination_name"):
                data = {**data, "name": data["destination_name"]}
        return data

    @field_validator("name")
    @classmethod
    def name_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("name cannot be empty or whitespace")
        return v
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)

    model_config = ConfigDict(from_attributes=True)


class DestinationSuggestionResponse(BaseModel):
    """Response model for a destination suggestion, mirroring ORM fields."""
    id: uuid.UUID
    group_id: uuid.UUID
    suggested_by: uuid.UUID
    user_id: Optional[uuid.UUID] = None
    name: str
    destination_name: str = ""
    latitude: float
    longitude: float
    status: SuggestionStatus
    reviewed_by: Optional[uuid.UUID] = None
    reviewed_at: Optional[datetime] = None
    rejection_reason: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @model_validator(mode="after")
    def populate_frontend_aliases(self) -> "DestinationSuggestionResponse":
        if not self.destination_name:
            self.destination_name = self.name
        if self.user_id is None:
            self.user_id = self.suggested_by
        return self


class DestinationSuggestionReview(BaseModel):
    """Payload for approving or rejecting a suggestion."""
    status: SuggestionStatus = Field(...)
    rejection_reason: Optional[str] = None

    @field_validator("status")
    @classmethod
    def check_status_allowed(cls, v: SuggestionStatus) -> SuggestionStatus:
        if v not in (SuggestionStatus.APPROVED, SuggestionStatus.REJECTED):
            raise ValueError("status must be APPROVED or REJECTED")
        return v

    @field_validator("rejection_reason")
    @classmethod
    def require_reason_if_rejected(cls, v: Optional[str], info: ValidationInfo) -> Optional[str]:
        status = info.data.get("status") if info.data else None
        if status == SuggestionStatus.REJECTED:
            if not v or not v.strip():
                raise ValueError("rejection_reason required when status is REJECTED")
        return v

    model_config = ConfigDict(from_attributes=True)
