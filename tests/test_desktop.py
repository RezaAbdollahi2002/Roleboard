from contextlib import asynccontextmanager
import asyncio
import os
import unittest
from unittest.mock import patch

import httpx
from desktop.main import Feeds, app, endpoint


class DesktopTests(unittest.IsolatedAsyncioTestCase):
    async def test_in_flight_sharing(self):
        hits = []

        async def handler(request):
            hits.append(request.url.path)
            await asyncio.sleep(0.01)
            return httpx.Response(200, json={"jobs": []})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            feeds = Feeds(client)
            url = endpoint("Greenhouse", "test")
            await asyncio.gather(*(feeds.read(url, False) for _ in range(5)))
            await feeds.read(url, False)
            self.assertEqual(len(hits), 1)

    async def test_unsafe_urls_are_rejected(self):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            for query in ("source=Other&board=a", "source=Lever&board=../bad"):
                self.assertEqual((await client.get("/api/board?" + query)).status_code, 422)
            self.assertEqual((await client.get("/")).status_code, 200)
            self.assertEqual((await client.post("/api/submit")).status_code, 405)

    async def test_interview_requires_local_opt_in(self):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            body = {"prompt": "Practice"}
            with patch.dict(os.environ, {"ROLEBOARD_MODEL": ""}):
                self.assertEqual((await client.post("/api/interview", json=body)).status_code, 503)
                result = await client.post("/api/interview", json=body, headers={"Origin": "https://elsewhere.example"})
                self.assertEqual(result.status_code, 403)

    async def test_local_model_response(self):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            original = httpx.AsyncClient.post

            async def local(model_client, url, **kw):
                if model_client is client:
                    return await original(model_client, url, **kw)
                self.assertEqual(url, "http://127.0.0.1:11434/api/chat")
                return httpx.Response(200, request=httpx.Request("POST", url),
                                      json={"message": {"content": "Feedback\nQuestion?"}})

            with patch.dict(os.environ, {"ROLEBOARD_MODEL": "local-test"}), \
                    patch.object(httpx.AsyncClient, "post", local):
                response = await client.post("/api/interview", json={"prompt": "Test"}, headers={"Origin": "http://testserver"})
            self.assertEqual(response.json()["reply"], "Feedback\nQuestion?")

    async def test_model_list_and_request_are_confined_to_installed_weights(self):
        import json

        seen = []

        def reply(req):
            self.assertEqual(req.url.host, "127.0.0.1")
            self.assertEqual(req.url.port, 11434)
            seen.append(req.url.path)
            if req.url.path == "/api/tags":
                return httpx.Response(200, json={"models": [
                    {"name": "tiny:1b"}, {"name": "big:cloud"},
                    {"name": "bad-cloud:latest"}, {"name": "remote", "remote_host": "elsewhere"},
                ]})
            self.assertEqual(req.url.path, "/api/chat")
            self.assertEqual(json.loads(req.content)["model"], "tiny:1b")
            return httpx.Response(200, json={"message": {"content": "Local response"}})

        original = httpx.AsyncClient
        async with original(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client, self.local_transport(original, reply):
            models = await client.get("/api/local-models")
            self.assertEqual(models.json()["models"], ["tiny:1b"])
            headers = {"Origin": "http://testserver"}
            request = {"prompt": "Question", "model": "tiny:1b"}
            for name in ["big:cloud", "bad-cloud:latest", "remote", "unlisted"]:
                result = await client.post("/api/assist", headers=headers, json={**request, "model": name})
                self.assertEqual(result.status_code, 400)
            valid = await client.post("/api/assist", headers=headers, json=request)
            self.assertEqual(valid.json(), {"reply": "Local response"})
            self.assertEqual(seen.count("/api/chat"), 1)

    @asynccontextmanager
    async def local_transport(self, factory, reply):
        def fake(**kwargs):
            self.assertFalse(kwargs["trust_env"])
            return factory(transport=httpx.MockTransport(reply), **kwargs)
        with patch.object(httpx, "AsyncClient", fake):
            yield

    async def test_assist_requires_same_origin_and_rejects_extra_fields(self):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        ) as client:
            body = {"prompt": "Guide", "model": "tiny:1b"}
            for headers in [{}, {"Origin": "https://another.example"}]:
                result = await client.post("/api/assist", headers=headers, json=body)
                self.assertEqual(result.status_code, 403)
            headers = {"Origin": "http://testserver"}
            for extra in [{"url": "http://elsewhere"}, {"prompt": "a"*50001}]:
                result = await client.post("/api/assist", headers=headers, json={**body, **extra})
                self.assertEqual(result.status_code, 422)

