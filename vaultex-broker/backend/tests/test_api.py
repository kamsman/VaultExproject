import fakeredis
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.api.health import get_redis
from app.db.session import get_db
from app.main import app


class BrokenRedis:
    def ping(self):
        raise ConnectionError("redis indisponible")


@pytest.fixture
def client(engine):
    factory = sessionmaker(bind=engine)

    def _db():
        with factory() as s:
            yield s

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_redis] = lambda: fakeredis.FakeRedis()
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_health_ok(client):
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["checks"] == {"database": True, "redis": True}
    assert body["trading_mode"] == "paper"


def test_health_degraded_when_redis_down(client):
    app.dependency_overrides[get_redis] = lambda: BrokenRedis()
    r = client.get("/health")
    assert r.status_code == 503
    assert r.json()["checks"]["redis"] is False


def test_openapi_mentions_risk(client):
    assert "risque de perte en capital" in client.get("/openapi.json").json()["info"]["description"]
