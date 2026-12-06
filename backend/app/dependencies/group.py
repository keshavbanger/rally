import uuid
from typing import Optional

from fastapi import Depends, HTTPException, Path, status
from redis.exceptions import RedisError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.errors import AppHTTPException
from app.core.redis import get_redis
from app.core.redis_keys import group_roles_key
from app.dependencies.auth import get_current_user_id
from app.models.enums import MemberRole, MemberStatus
from app.models.group_member import GroupMember

_ROLE_CACHE_TTL_SECONDS = 120


async def invalidate_group_role_cache(group_id: uuid.UUID, *user_ids: uuid.UUID) -> None:
    """Best-effort removal of cached membership roles when members join/leave/change roles."""
    if not user_ids:
        return
    try:
        redis = get_redis()
        await redis.hdel(group_roles_key(group_id), *(str(uid) for uid in user_ids))
    except (RuntimeError, RedisError, Exception):
        pass


async def get_current_group_member(
    group_id: uuid.UUID = Path(...),
    user_id: str = Depends(get_current_user_id),
    db: Session = Depends(get_db),
) -> GroupMember:
    """Retrieve the current user's membership for the specified group.

    Uses Redis hash caching (`HGET group:{group_id}:roles {user_id}`, 120s TTL)
    to eliminate repeated PostgreSQL membership lookups on high-frequency requests.
    """
    cache_key = group_roles_key(group_id)
    uid_str = str(user_id)

    try:
        redis = get_redis()
        cached_val: Optional[str] = await redis.hget(cache_key, uid_str)
        if cached_val and ":" in cached_val:
            status_str, role_str = cached_val.split(":", 1)
            return GroupMember(
                group_id=group_id,
                user_id=uuid.UUID(uid_str),
                status=MemberStatus(status_str),
                role=MemberRole(role_str),
            )
    except (RuntimeError, RedisError, ValueError, Exception):
        pass

    member = db.scalars(
        select(GroupMember).where(
            GroupMember.group_id == group_id, GroupMember.user_id == user_id
        )
    ).first()

    if not member:
        # Deliberately the same 404 whether the group doesn't exist or the
        # user just isn't a member — avoids leaking group existence.
        raise AppHTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            code="GROUP_NOT_FOUND",
            detail="Group not found or not a member.",
        )

    try:
        redis = get_redis()
        await redis.hset(cache_key, uid_str, f"{member.status.value}:{member.role.value}")
        await redis.expire(cache_key, _ROLE_CACHE_TTL_SECONDS)
    except (RuntimeError, RedisError, Exception):
        pass

    return member


def require_group_member(member: GroupMember = Depends(get_current_group_member)) -> GroupMember:
    """Ensure the current user is an active member of the group."""
    if member.status != MemberStatus.ACTIVE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Not an active member of this group."
        )
    return member


def require_group_leader(member: GroupMember = Depends(require_group_member)) -> GroupMember:
    """Ensure the current user is the leader of the group."""
    if member.role != MemberRole.LEADER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Only the group leader can perform this action."
        )
    return member
