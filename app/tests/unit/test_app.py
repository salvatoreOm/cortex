import pytest
from httpx import ASGITransport, AsyncClient


@pytest.fixture
async def client(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://localhost/cortex_test")
    from app.main import app

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client


async def test_frontend_assets(client):
    page = await client.get("/")
    assert page.status_code == 200
    for path in ("/static/app.js", "/static/style.css"):
        assert path in page.text
        assert (await client.get(path)).status_code == 200


async def test_documents_require_api_key(client):
    response = await client.get("/documents")
    assert response.status_code == 401
