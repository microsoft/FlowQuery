"""Security policy applied to ``LOAD ... FROM <url | file://path>``.

FlowQuery queries can fetch arbitrary URLs and read local files by design.
Hosts that run queries from untrusted authors should install a policy that
restricts what ``LOAD`` may reach, for example::

    FlowQuery.set_load_policy(LoadPolicy(
        allow_files=False,
        validate_url=lambda url, method: url.host == "api.example.com",
    ))
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional

import aiohttp
from yarl import URL

MAX_REDIRECTS = 5


class LoadPolicyError(Exception):
    """Raised when a LOAD source is rejected by the active load policy."""


@dataclass
class LoadPolicy:
    """Restrictions for ``LOAD`` sources.

    Attributes:
        allowed_schemes: URL schemes allowed for network loads.
        allow_files: Whether ``file://`` sources may be read at all.
        file_root: When set, ``file://`` sources must resolve (after
            following symlinks) to a path inside this directory.
        validate_url: Called for every network request, including each
            redirect hop. Return ``False`` (or raise) to reject it.
            Credentials are never forwarded across origins on redirect.
    """

    allowed_schemes: List[str] = field(default_factory=lambda: ["http", "https"])
    allow_files: bool = True
    file_root: Optional[str] = None
    validate_url: Optional[Callable[[URL, str], Optional[bool]]] = None


_current = LoadPolicy()


def set_load_policy(policy: LoadPolicy) -> None:
    global _current
    _current = LoadPolicy(
        allowed_schemes=list(policy.allowed_schemes or LoadPolicy().allowed_schemes),
        allow_files=policy.allow_files is not False,
        file_root=policy.file_root,
        validate_url=policy.validate_url,
    )


def get_load_policy() -> LoadPolicy:
    return _current


def reset_load_policy() -> None:
    global _current
    _current = LoadPolicy()


def check_url(source: str, method: str) -> URL:
    """Parses and validates a network URL against the active policy."""
    try:
        url = URL(source)
    except ValueError as e:
        raise LoadPolicyError(f"Invalid URL: {source}") from e
    schemes = [s.rstrip(":").lower() for s in _current.allowed_schemes]
    if url.scheme.lower() not in schemes:
        raise LoadPolicyError(f"URL scheme '{url.scheme}:' is not allowed by the load policy")
    if _current.validate_url is not None and _current.validate_url(url, method) is False:
        raise LoadPolicyError(f"URL {url} is not allowed by the load policy")
    return url


def _is_restricted() -> bool:
    schemes = {s.rstrip(":").lower() for s in _current.allowed_schemes}
    return _current.validate_url is not None or not {"http", "https"} <= schemes


_CREDENTIAL_HEADERS = {"authorization", "cookie", "proxy-authorization"}


async def policy_request(
    session: aiohttp.ClientSession,
    method: str,
    source: str,
    headers: Dict[str, str],
    data: Any,
) -> aiohttp.ClientResponse:
    """Issues a request. Under a restricted policy every redirect hop is
    re-validated so a permitted host cannot bounce the request elsewhere.
    The caller owns (and must release) the response."""
    method = method.upper()
    url = check_url(source, method)
    if not _is_restricted():
        return await session.request(method, url, headers=headers, data=data)
    for _ in range(MAX_REDIRECTS + 1):
        response = await session.request(
            method, url, headers=headers, data=data, allow_redirects=False
        )
        location = response.headers.get("Location")
        if not (300 <= response.status < 400) or location is None:
            return response
        response.release()
        next_method = method
        if response.status == 303 or (response.status in (301, 302) and method == "POST"):
            next_method = "GET"
        next_url = check_url(str(url.join(URL(location))), next_method)
        # Mirror native redirect handling: never forward credentials to
        # another origin, and drop the body when switching to GET.
        dropped = set(_CREDENTIAL_HEADERS) if next_url.origin() != url.origin() else set()
        if next_method != method:
            dropped |= {"content-type", "content-length"}
            data = None
        headers = {k: v for k, v in headers.items() if k.lower() not in dropped}
        url, method = next_url, next_method
    raise LoadPolicyError(f"Too many redirects while loading {source}")


def resolve_file_path(source: str) -> str:
    """Resolves a ``file://`` source to a local path permitted by the policy."""
    if not _current.allow_files:
        raise LoadPolicyError("Loading local files is disabled by the load policy")
    file_path = source.removeprefix("file://")
    if _current.file_root is None:
        return file_path
    root = os.path.realpath(_current.file_root)
    resolved = os.path.realpath(os.path.join(root, file_path))
    try:
        inside = os.path.commonpath([root, resolved]) == root
    except ValueError:
        inside = False
    if not inside:
        raise LoadPolicyError(f"File {source} is outside the allowed file root")
    return resolved
