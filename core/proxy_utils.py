"""代理 URL 规范化工具。

项目里代理来源较多（手工输入、静态代理池、动态代理 API、任务参数），
不同调用端又分别使用 ``curl_cffi`` / ``requests`` / 浏览器。这里集中处理
常见输入差异：

* 裸 ``host:port`` 自动补 ``http://``；
* ``SOCK://`` / ``SOCKS://`` 统一转成 ``socks5://``；
* 给 HTTP 客户端使用时，把 ``socks5://`` 提升为 ``socks5h://``，让 DNS
  解析交给代理端，降低本地/WSL DNS 导致的 NextAuth 超时概率。
"""

from __future__ import annotations

import re
from typing import Optional


_SCHEME_RE = re.compile(r"^([a-zA-Z][a-zA-Z0-9+.-]*)://")
_SOCKS_ALIASES = {"sock", "socks", "sock5"}
_SUPPORTED_SCHEMES = {"http", "https", "socks4", "socks4a", "socks5", "socks5h"}


def _split_scheme(value: str) -> tuple[str, str] | None:
    match = _SCHEME_RE.match(value)
    if not match:
        return None
    scheme = match.group(1)
    rest = value[match.end():]
    return scheme, rest


def normalize_proxy_scheme(scheme: str, *, prefer_remote_dns: bool = False) -> str:
    """规范化代理协议名。

    ``prefer_remote_dns=True`` 时，``socks5`` 会转为 ``socks5h``，适合
    ``curl_cffi``/``requests`` 这类 HTTP 客户端；浏览器代理配置可保持
    ``False``，避免把 Playwright/Camoufox 不一定识别的 ``socks5h`` 传入。
    """

    normalized = str(scheme or "").strip().lower()
    if not normalized:
        return "http"
    if normalized in _SOCKS_ALIASES:
        normalized = "socks5"
    if normalized == "socks5" and prefer_remote_dns:
        return "socks5h"
    return normalized


def normalize_proxy_url(
    proxy: str | None,
    *,
    default_scheme: str = "http",
    prefer_remote_dns: bool = False,
) -> str:
    """返回可传给下游客户端的代理 URL。

    未识别的 scheme 会保留原值，只做小写，避免误伤供应商自定义格式。
    """

    value = str(proxy or "").strip().strip("\"'")
    if not value:
        return ""

    split = _split_scheme(value)
    if split is None:
        scheme = normalize_proxy_scheme(default_scheme, prefer_remote_dns=prefer_remote_dns)
        return f"{scheme}://{value}"

    raw_scheme, rest = split
    scheme = normalize_proxy_scheme(raw_scheme, prefer_remote_dns=prefer_remote_dns)
    if scheme not in _SUPPORTED_SCHEMES:
        scheme = str(raw_scheme or "").strip().lower()
    return f"{scheme}://{rest}"


def normalize_proxy_url_for_http(proxy: str | None) -> str:
    """规范化给 ``curl_cffi``/``requests`` 使用的代理 URL。"""

    return normalize_proxy_url(proxy, prefer_remote_dns=True)


def build_proxy_dict(proxy: str | None, *, prefer_remote_dns: bool = True) -> Optional[dict[str, str]]:
    """构建 ``{"http": url, "https": url}`` 代理配置。"""

    normalized = normalize_proxy_url(proxy, prefer_remote_dns=prefer_remote_dns)
    if not normalized:
        return None
    return {"http": normalized, "https": normalized}


def mask_proxy_url(proxy: str | None) -> str:
    """脱敏代理 URL，保留 scheme/host/port，隐藏账号密码。"""

    value = str(proxy or "").strip()
    if not value or "@" not in value:
        return value
    scheme, sep, rest = value.partition("://")
    credentials, at, host = rest.rpartition("@")
    if not at:
        return value
    if sep:
        return f"{scheme}{sep}***@{host}"
    return f"***@{host}"
