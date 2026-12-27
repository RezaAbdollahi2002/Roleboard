"""Optional FastAPI runtime for the Roleboard client. No employer write routes."""

import asyncio
import json
import os
import time
from collections import OrderedDict
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

ROOT = Path(__file__).resolve().parent.parent
Provider = Literal["Greenhouse", "Ashby", "Lever", "Jobicy"]
Board = Annotated[str, Query(pattern=r"^[a-zA-Z0-9_-]{1,65}$")]
JobID = Annotated[str | None, Query(pattern=r"^[a-zA-Z0-9_-]{1,100}$")]
MAX_BYTES = 10_000_000


def endpoint(source: Provider, board: str, job: str | None = None) -> str:
    """Only this list of HTTPS hosts can receive a job lookup."""
    if source == "Jobicy":
        if board != "remote" or job:
            raise HTTPException(400, "Invalid Jobicy feed.")
        return "https://jobicy.com/api/jobs?count=100&industry=engineering,data-science"
    if source == "Greenhouse":
        path = f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs"
        return path + (f"/{job}?pay_transparency=true&questions=true" if job else "?content=true")
    if source == "Lever":
        path = f"https://api.lever.co/v0/postings/{board}"
        return path + (f"/{job}" if job else "") + "?mode=json"
    return f"https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true"


class Feeds:
    """Bound concurrent work and share simultaneous reads of the same public feed."""

    def __init__(self, client: httpx.AsyncClient):
        self.client = client
        self.cache: OrderedDict[str, tuple[float, bytes]] = OrderedDict()
        self.limit = asyncio.Semaphore(4)
        self.active: dict[str, asyncio.Task] = {}

    async def read(self, url: str, single: bool) -> bytes:
        cached = self.cache.get(url)
        if cached and cached[0] > time.monotonic():
            self.cache.move_to_end(url)
            return cached[1]
        if url not in self.active:
            task = asyncio.create_task(self._read(url, single))
            self.active[url] = task
            task.add_done_callback(lambda _: self.active.pop(url, None))
        return await asyncio.shield(self.active[url])

    async def _read(self, url: str, single: bool) -> bytes:
        async with self.limit, asyncio.timeout(14):
            async with self.client.stream("GET", url) as result:
                result.raise_for_status()
                chunks = bytearray()
                async for chunk in result.aiter_bytes():
                    if len(chunks) + len(chunk) > MAX_BYTES:
                        raise ValueError("This feed exceeds 10 MB. Import an individual job.")
                    chunks.extend(chunk)
            feed = json.loads(chunks)
            if single and isinstance(feed, dict) and feed.get("id") is not None:
                chunks = b"[" + chunks + b"]"
            elif not isinstance(feed, list) and not (
                isinstance(feed, dict) and isinstance(feed.get("jobs"), list)
            ):
                raise ValueError("Invalid feed.")
            data = bytes(chunks)
            self.cache[url] = (time.monotonic() + 180, data)
            while len(self.cache) > 8:
                self.cache.popitem(last=False)
            return data


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with httpx.AsyncClient(timeout=10, follow_redirects=False) as client:
        app.state.feeds = Feeds(client)
        yield


app = FastAPI(title="Roleboard desktop", version="0.1.0", lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])


@app.middleware("http")
async def privacy(request: Request, call_next):
    # Prevent cross-origin requests from spending local inference resources.
    origin = request.headers.get("origin")
    if origin and origin != str(request.base_url).rstrip("/"):
        return JSONResponse({"error": "Origin denied."}, status_code=403)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(self)"
    response.headers["Cache-Control"] = "no-store"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; worker-src 'self' blob:; connect-src 'self' https://openrouter.ai https://gmail.googleapis.com https://openlibrary.org https://hn.algolia.com; media-src 'self' blob:; "
        "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'"
    )
    return response


@app.get("/api/runtime")
async def runtime():
    return {"mode": "desktop", "sync": False, "interview": bool(os.getenv("ROLEBOARD_MODEL"))}


@app.get("/api/board")
async def board_jobs(request: Request, source: Provider, board: Board, job: JobID = None):
    try:
        body = await request.app.state.feeds.read(
            endpoint(source, board, job), bool(job and source != "Ashby")
        )
    except (httpx.HTTPError, TimeoutError, ValueError):
        return JSONResponse(
            {"error": "Board unavailable. Check the employer name or import the posting."},
            status_code=502,
        )
    return Response(body, media_type="application/json")


class InterviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    prompt: str = Field(min_length=1, max_length=6500)


interview_slots = asyncio.Semaphore(2)


@app.post("/api/interview")
async def interview(body: InterviewRequest, request: Request):
    model = os.getenv("ROLEBOARD_MODEL")
    if not model or model.endswith(("-cloud", ":cloud")):
        raise HTTPException(status_code=503, detail="Select an installed local model.")
    if not request.headers.get("origin"):
        raise HTTPException(status_code=403, detail="A browser origin is required.")
    try:
        async with interview_slots, httpx.AsyncClient(trust_env=False, timeout=30) as client:
            result = await client.post(
                "http://127.0.0.1:11434/api/chat",
                json={
                    "model": model,
                    "stream": False,
                    "options": {"num_predict": 220},
                    "messages": [
                        {"role": "system", "content": "You are an interview coach. Never request private data."},
                        {"role": "user", "content": body.prompt},
                    ],
                },
            )
            result.raise_for_status()
            return {"reply": result.json()["message"]["content"][:2000]}
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        raise HTTPException(status_code=503, detail="Local interview model unavailable.") from None


class AssistantRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model: str = Field(min_length=1, max_length=180)
    prompt: str = Field(min_length=1, max_length=50000)


async def installed(client: httpx.AsyncClient) -> list[str]:
    """List explicit, locally installed Ollama weights. Never pull a model."""
    response = await client.get("http://127.0.0.1:11434/api/tags", timeout=4)
    response.raise_for_status()
    result = []
    for item in response.json()["models"]:
        name = item["name"]
        if (isinstance(name, str) and 0 < len(name) <= 180
                and not any(x in name.lower() for x in (":cloud", "-cloud", "ollama.com/"))
                and not item.get("remote_model") and not item.get("remote_host")):
            result.append(name)
    return sorted(result)


@app.get("/api/local-models")
async def local_models():
    try:
        async with httpx.AsyncClient(trust_env=False) as client:
            return {"models": await installed(client)}
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        raise HTTPException(503, "Start Ollama and try again.") from None


@app.post("/api/assist")
async def assist(body: AssistantRequest, request: Request):
    if not request.headers.get("origin"):
        raise HTTPException(403, "A browser origin is required.")
    try:
        async with interview_slots, httpx.AsyncClient(trust_env=False, timeout=35) as client:
            if body.model not in await installed(client):
                raise HTTPException(400, "Select an installed local model.")
            response = await client.post(
                "http://127.0.0.1:11434/api/chat",
                json={
                    "model": body.model,
                    "stream": False,
                    "options": {"num_predict": 650},
                    "messages": [{"role": "user", "content": body.prompt}],
                },
            )
            response.raise_for_status()
            return {"reply": response.json()["message"]["content"][:3900]}
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        raise HTTPException(503, "Local model unavailable.") from None


@app.get("/pdf.{name}.mjs")
async def pdf_module(name: str):
    name = f"pdf.{name}.mjs"
    if name not in {"pdf.min.mjs", "pdf.worker.min.mjs"}:
        raise HTTPException(404)
    source = ROOT / "node_modules" / "pdfjs-dist" / "build" / name
    if not source.is_file():
        raise HTTPException(404, "Install npm dependencies to enable PDF reading.")
    return FileResponse(source, media_type="text/javascript")


app.mount("/", StaticFiles(directory=ROOT / "web", html=True), name="web")
