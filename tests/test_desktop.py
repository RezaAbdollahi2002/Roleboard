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

