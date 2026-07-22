from __future__ import annotations

from core.http_client import HTTPClient
from core.proxy_utils import build_proxy_dict, normalize_proxy_url, normalize_proxy_url_for_http


def test_normalize_proxy_url_adds_http_scheme_for_bare_host_port():
    assert normalize_proxy_url("127.0.0.1:7890") == "http://127.0.0.1:7890"


def test_normalize_proxy_url_accepts_sock_alias_as_socks5():
    assert normalize_proxy_url("SOCK://127.0.0.1:1080") == "socks5://127.0.0.1:1080"
    assert normalize_proxy_url("socks://user:pass@proxy.example:1080") == "socks5://user:pass@proxy.example:1080"


def test_http_proxy_normalization_uses_remote_dns_for_socks5():
    assert normalize_proxy_url_for_http("socks5://proxy.example:1080") == "socks5h://proxy.example:1080"
    assert normalize_proxy_url_for_http("SOCK://proxy.example:1080") == "socks5h://proxy.example:1080"


def test_build_proxy_dict_normalizes_socks_aliases_for_curl_cffi():
    assert build_proxy_dict("socks://proxy.example:1080") == {
        "http": "socks5h://proxy.example:1080",
        "https": "socks5h://proxy.example:1080",
    }


def test_http_client_stores_normalized_proxy_url():
    client = HTTPClient(proxy_url="SOCKS://proxy.example:1080")
    assert client.proxy_url == "socks5h://proxy.example:1080"
    assert client.proxies == {
        "http": "socks5h://proxy.example:1080",
        "https": "socks5h://proxy.example:1080",
    }
