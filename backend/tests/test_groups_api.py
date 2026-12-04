import uuid
from types import SimpleNamespace
from unittest.mock import patch, MagicMock

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.models.enums import GroupStatus, MemberRole, MemberStatus
from app.dependencies.auth import get_current_profile
from tests.conftest import DEFAULT_TEST_USER_ID, make_token

from app.core.database import get_db

client = TestClient(app)
GROUPS_URL = f"{settings.API_V1_STR}/groups"


@pytest.fixture
def fake_profile_override():
    fake_profile = SimpleNamespace(id=uuid.UUID(DEFAULT_TEST_USER_ID), full_name="Test User", avatar_url=None)
    app.dependency_overrides[get_current_profile] = lambda: fake_profile
    app.dependency_overrides[get_db] = lambda: MagicMock()
    yield fake_profile
    app.dependency_overrides.pop(get_current_profile, None)
    app.dependency_overrides.pop(get_db, None)


def test_unauthenticated_user_cannot_create_group():
    response = client.post(GROUPS_URL, json={"name": "Test Group"})
    assert response.status_code == 401


@patch("app.api.groups.group_service.create_group")
def test_authenticated_user_can_create_group(mock_create, fake_profile_override):
    token = make_token(sub=DEFAULT_TEST_USER_ID)
    
    mock_group = MagicMock()
    mock_group.id = uuid.uuid4()
    mock_group.name = "Test Group"
    mock_group.join_code = "RALLY-12345"
    mock_group.leader_id = uuid.UUID(DEFAULT_TEST_USER_ID)
    mock_group.destination_name = None
    mock_group.status = GroupStatus.ACTIVE
    mock_group.created_at = "2026-08-25T00:00:00Z"
    mock_group.updated_at = "2026-08-25T00:00:00Z"
    
    mock_create.return_value = mock_group

    response = client.post(
        GROUPS_URL,
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Test Group"}
    )
    
    assert response.status_code == 201
    assert response.json()["name"] == "Test Group"
    assert response.json()["join_code"] == "RALLY-12345"


@patch("app.api.groups.group_service.join_group")
def test_user_can_join_group(mock_join, fake_profile_override):
    token = make_token(sub=DEFAULT_TEST_USER_ID)
    
    mock_group = MagicMock()
    mock_group.id = uuid.uuid4()
    mock_group.name = "Test Group"
    mock_group.join_code = "RALLY-12345"
    mock_group.leader_id = uuid.uuid4()
    mock_group.destination_name = None
    mock_group.status = GroupStatus.ACTIVE
    mock_group.created_at = "2026-08-25T00:00:00Z"
    mock_group.updated_at = "2026-08-25T00:00:00Z"
    
    mock_join.return_value = mock_group

    response = client.post(
        f"{GROUPS_URL}/join",
        headers={"Authorization": f"Bearer {token}"},
        json={"join_code": "RALLY-12345"}
    )
    
    assert response.status_code == 200
    assert response.json()["join_code"] == "RALLY-12345"
    
    
@patch("app.api.groups.group_service.get_group_members_with_profiles")
def test_member_can_view_group_members(mock_get_members, fake_profile_override):
    token = make_token(sub=DEFAULT_TEST_USER_ID)
    group_id = uuid.uuid4()
    
    from app.dependencies.group import require_group_member
    
    mock_member = MagicMock(user_id=uuid.UUID(DEFAULT_TEST_USER_ID), role=MemberRole.MEMBER)
    app.dependency_overrides[require_group_member] = lambda: mock_member
    
    mock_get_members.return_value = [
        {
            "user_id": uuid.UUID(DEFAULT_TEST_USER_ID),
            "name": "Test User",
            "avatar_url": None,
            "role": MemberRole.MEMBER,
            "status": MemberStatus.ACTIVE,
            "joined_at": "2026-08-25T00:00:00Z"
        }
    ]

    response = client.get(
        f"{GROUPS_URL}/{group_id}/members",
        headers={"Authorization": f"Bearer {token}"}
    )
    
    app.dependency_overrides.pop(require_group_member, None)
    
    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["name"] == "Test User"


@patch("app.api.groups.group_service.get_group_members_with_profiles")
def test_member_can_view_group_members_with_pydantic_objects(mock_get_members, fake_profile_override):
    """Verify endpoint works when get_group_members_with_profiles returns GroupMemberResponse objects directly."""
    token = make_token(sub=DEFAULT_TEST_USER_ID)
    group_id = uuid.uuid4()
    
    from app.dependencies.group import require_group_member
    from app.schemas.group import GroupMemberResponse
    
    mock_member = MagicMock(user_id=uuid.UUID(DEFAULT_TEST_USER_ID), role=MemberRole.MEMBER)
    app.dependency_overrides[require_group_member] = lambda: mock_member
    
    mock_get_members.return_value = [
        GroupMemberResponse(
            user_id=uuid.UUID(DEFAULT_TEST_USER_ID),
            name="Leader User",
            avatar_url=None,
            role=MemberRole.LEADER,
            status=MemberStatus.ACTIVE,
        )
    ]

    response = client.get(
        f"{GROUPS_URL}/{group_id}/members",
        headers={"Authorization": f"Bearer {token}"}
    )
    
    app.dependency_overrides.pop(require_group_member, None)
    
    assert response.status_code == 200
    assert len(response.json()) == 1
    assert response.json()[0]["role"] == "LEADER"
    assert response.json()[0]["name"] == "Leader User"


def test_group_response_destination_coordinates_serialization():
    """Verify GroupResponse extracts destination latitude and longitude from destination geometry."""
    from app.schemas.group import GroupResponse
    
    group_dict = {
        "id": uuid.uuid4(),
        "name": "Manali Expedition",
        "join_code": "RALLY-MNL01",
        "leader_id": uuid.uuid4(),
        "destination_name": "Solang Valley",
        "destination": "POINT(77.1578 32.3166)",
        "status": "ACTIVE",
        "created_at": "2026-08-25T00:00:00Z",
        "updated_at": "2026-08-25T00:00:00Z",
    }
    
    resp = GroupResponse.model_validate(group_dict)
    assert resp.destination_name == "Solang Valley"
    assert resp.destination_latitude == 32.3166
    assert resp.destination_longitude == 77.1578
    assert resp.latitude == 32.3166
    assert resp.longitude == 77.1578


def test_save_group_route_persists_and_broadcasts(fake_profile_override):
    """Leader saves planned group route polyline via POST /groups/{group_id}/route and broadcasts route_updated."""
    from unittest.mock import AsyncMock
    from app.dependencies.group import require_group_leader

    token = make_token(sub=DEFAULT_TEST_USER_ID)
    group_id = uuid.uuid4()
    leader_id = uuid.UUID(DEFAULT_TEST_USER_ID)

    mock_leader = MagicMock(user_id=leader_id, role=MemberRole.LEADER, status=MemberStatus.ACTIVE)
    app.dependency_overrides[require_group_leader] = lambda: mock_leader

    saved_group = MagicMock()
    saved_group.id = group_id
    saved_group.name = "Sunday Morning Convoy"
    saved_group.join_code = "CONVOY"
    saved_group.leader_id = leader_id
    saved_group.destination_name = "Lonavala"
    saved_group.destination = "POINT(73.4072 18.7557)"
    saved_group.status = GroupStatus.ACTIVE
    saved_group.created_at = "2026-12-05T00:00:00Z"
    saved_group.updated_at = "2026-12-05T00:00:00Z"
    saved_group.route_data = {
        "destination_name": "Lonavala",
        "latitude": 18.7557,
        "longitude": 73.4072,
        "polyline": [{"lat": 19.076, "lng": 72.8777}, {"lat": 18.7557, "lng": 73.4072}],
        "waypoints": [],
    }

    try:
        with (
            patch("app.api.groups.group_service.save_group_route", return_value=saved_group) as mock_save,
            patch("app.websocket.manager.publish_event", new=AsyncMock()) as mock_pub,
        ):
            res = client.post(
                f"{GROUPS_URL}/{group_id}/route",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "destination_name": "Lonavala",
                    "latitude": 18.7557,
                    "longitude": 73.4072,
                    "polyline": [
                        {"lat": 19.076, "lng": 72.8777},
                        {"lat": 18.7557, "lng": 73.4072},
                    ],
                    "waypoints": [],
                    "distance_meters": 83000,
                    "duration_seconds": 5400,
                },
            )
        assert res.status_code == 200
        body = res.json()
        assert body["destination_name"] == "Lonavala"
        assert len(body["route_data"]["polyline"]) == 2
        mock_save.assert_called_once()
        mock_pub.assert_awaited()
        published_payload = mock_pub.await_args_list[0].args[2]
        assert published_payload["type"] == "route_updated"
        assert published_payload["data"]["destination_name"] == "Lonavala"
    finally:
        app.dependency_overrides.pop(require_group_leader, None)
