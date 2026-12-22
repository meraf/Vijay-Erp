"""One ASGI gate: CORS for direct browser access, bearer token, body size limit.

The token and size are checked before the multipart body is parsed.
"""
from __future__ import annotations

import hmac
import json

from .config import Settings

READ_PATHS = ("/v1/read", "/read")


class Gate:
    def __init__(self, app, settings: Settings) -> None:
        self.app, self.settings = app, settings

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = {k.decode("latin-1").lower(): v for k, v in scope["headers"]}
        cors = self._cors(headers)

        async def reply(message):
            if message["type"] == "http.response.start":
                message = {**message, "headers": [*message.get("headers", []), *cors]}
            await send(message)

        if scope["method"] == "OPTIONS":
            await reply({"type": "http.response.start", "status": 204, "headers": []})
            return await reply({"type": "http.response.body", "body": b""})
        if scope["path"].rstrip("/") not in READ_PATHS:
            return await self.app(scope, receive, reply)

        expected = b"Bearer " + self.settings.token.encode()
        if not hmac.compare_digest(headers.get("authorization", b""), expected):
            return await self._error(reply, 401, "unauthorized")

        limit = self.settings.max_upload_bytes
        declared = headers.get("content-length", b"")
        if declared.isdigit() and int(declared) > limit:
            return await self._error(reply, 413, "too_large")
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return None
            body += message.get("body", b"")
            if len(body) > limit:
                return await self._error(reply, 413, "too_large")
            if not message.get("more_body"):
                break
        sent = False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": bytes(body), "more_body": False}

        return await self.app(scope, replay, reply)

    def _cors(self, headers: dict[str, bytes]) -> list[tuple[bytes, bytes]]:
        origin = headers.get("origin", b"")
        if origin.decode("latin-1").rstrip("/") not in self.settings.cors_origins:
            return []
        out = [
            (b"access-control-allow-origin", origin),
            (b"vary", b"Origin"),
            (b"access-control-allow-methods", b"GET, POST, OPTIONS"),
            (b"access-control-allow-headers", b"authorization, content-type, x-client-mutation-id"),
        ]
        if headers.get("access-control-request-private-network") == b"true":
            out.append((b"access-control-allow-private-network", b"true"))
        return out

    @staticmethod
    async def _error(send, status: int, code: str) -> None:
        body = json.dumps({"ok": False, "error": {"code": code, "params": {}}}).encode()
        headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
        await send({"type": "http.response.start", "status": status, "headers": headers})
        await send({"type": "http.response.body", "body": body})
