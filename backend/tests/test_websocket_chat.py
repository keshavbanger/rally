import json
import uuid
from unittest.mock import AsyncMock, patch

import pytest

from app.websocket.auth import TripConnectionContext
from app.websocket.handlers import (
    RateLimiter,
    TripActiveFlag,
    handle_client_message,
    handle_group_client_message,
)


@pytest.mark.asyncio
async def test_trip_chat_broadcasts_to_trip_and_group_scopes():
    trip_id = uuid.uuid4()
    group_id = uuid.uuid4()
    sender_id = uuid.uuid4()
    ctx = TripConnectionContext(user_id=sender_id, trip_id=trip_id, group_id=group_id, role="MEMBER")

    with patch("app.websocket.handlers.publish_event", new_callable=AsyncMock) as mock_publish:
        resp = await handle_client_message(
            raw=json.dumps({"type": "chat_message", "data": {"text": "Wait up 200m back"}}),
            db=None,
            redis=None,
            ctx=ctx,
            rate_limiter=RateLimiter(max_per_second=10),
            trip_active=TripActiveFlag(active=True),
        )

    assert resp["type"] == "chat_message_ack"
    assert resp["data"]["accepted"] is True
    scopes = [call.args[1] for call in mock_publish.await_args_list]
    assert str(trip_id) in scopes
    assert f"group:{group_id}" in scopes
    for call in mock_publish.await_args_list:
        assert call.kwargs["exclude_user_id"] == str(sender_id)
        assert call.args[2]["type"] == "chat_message"
        assert call.args[2]["data"]["text"] == "Wait up 200m back"


@pytest.mark.asyncio
async def test_group_chat_empty_text_returns_error():
    group_id = uuid.uuid4()
    sender_id = uuid.uuid4()
    ctx = TripConnectionContext(user_id=sender_id, trip_id=group_id, group_id=group_id, role="LEADER")

    resp = await handle_group_client_message(
        raw=json.dumps({"type": "chat_message", "data": {"text": "   "}}),
        redis=None,
        ctx=ctx,
        scope_id=f"group:{group_id}",
        rate_limiter=RateLimiter(max_per_second=10),
    )

    assert resp["type"] == "error"
