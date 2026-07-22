from __future__ import annotations

import json

from scripts import chatgpt_login


def test_parser_uses_private_data_output_by_default():
    args = chatgpt_login.build_parser().parse_args([])

    assert args.timeout == 300
    assert args.session_timeout == 30
    assert args.totp_secret_env == ""
    assert args.accounts_file == ""
    assert args.concurrency == 1
    assert args.new_password_env == "CHATGPT_NEW_PASSWORD"
    assert args.output == "chatgpt_login_result.json"


def test_local_totp_generation_matches_rfc_vector():
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"

    assert chatgpt_login.pyotp.TOTP(secret, digits=8).at(59) == "94287082"


def test_verification_result_excludes_credentials():
    result = chatgpt_login._verification_result({
        "session_extracted": True,
        "session_source": "chatgpt_session",
        "email": "user@example.com",
        "account_id": "acct_test",
        "expires_at": "2026-08-01T00:00:00Z",
        "access_token": "secret-access",
        "session_token": "secret-session",
        "cookies": "secret-cookie",
    })

    assert result["session_valid"] is True
    assert result["email"] == "user@example.com"
    assert "access_token" not in result
    assert "session_token" not in result
    assert "cookies" not in result


def test_build_result_prefers_session_access_token(monkeypatch):
    args = chatgpt_login.build_parser().parse_args(["--email", "user@example.com"])
    cookies = [{
        "name": "__Secure-next-auth.session-token",
        "value": "session-cookie",
        "domain": ".chatgpt.com",
    }]
    monkeypatch.setattr(chatgpt_login, "_fetch_profile", lambda *_args: {})

    result = chatgpt_login._build_result(
        args=args,
        token_info={"access_token": "oauth-access"},
        session_info={
            "accessToken": "session-access",
            "expires": "2026-08-01T00:00:00Z",
            "user": {"email": "user@example.com"},
        },
        cookies=cookies,
    )

    assert result["access_token"] == "session-access"
    assert result["session_token"] == "session-cookie"
    assert result["session"]["access_token"] == "session-access"
    assert result["session_extracted"] is True
    assert result["session_source"] == "chatgpt_session"
    assert result["expires_at"] == "2026-08-01T00:00:00Z"


def test_main_passes_login_options_and_writes_result(monkeypatch, tmp_path):
    captured = {}
    output = tmp_path / "login.json"

    def fake_login(args):
        captured.update(vars(args))
        return {
            "email": "user@example.com",
            "account_id": "acct_test",
            "access_token": "access-test",
            "refresh_token": "refresh-test",
        }

    monkeypatch.setattr(chatgpt_login, "perform_login", fake_login)

    exit_code = chatgpt_login.main([
        "--email", "user@example.com",
        "--provider", "google",
        "--proxy", "http://127.0.0.1:7890",
        "--timeout", "60",
        "--output", str(output),
    ])

    assert exit_code == 0
    assert captured["email"] == "user@example.com"
    assert captured["provider"] == "google"
    assert captured["proxy"] == "http://127.0.0.1:7890"
    assert captured["timeout"] == 60
    assert json.loads(output.read_text(encoding="utf-8"))["account_id"] == "acct_test"


def test_main_rejects_non_positive_timeout(capsys):
    exit_code = chatgpt_login.main(["--timeout", "0"])

    assert exit_code == 2
    assert "--timeout 和 --session-timeout 必须大于 0" in capsys.readouterr().err


def test_load_account_records_skips_comments_and_preserves_order(tmp_path):
    accounts_file = tmp_path / "accounts.txt"
    accounts_file.write_text(
        "# local fixture\n"
        "alpha@example.com|old-password-a|JBSWY3DPEHPK3PXP\n"
        "\n"
        "beta@example.com|old-password-b|JBSWY3DPEHPK3PXP\n",
        encoding="utf-8",
    )

    records = chatgpt_login.load_account_records(str(accounts_file), concurrency=2)

    assert [record.line_number for record in records] == [2, 4]
    assert [record.email for record in records] == [
        "alpha@example.com",
        "beta@example.com",
    ]


def test_load_account_records_rejects_duplicates_without_echoing_secrets(tmp_path):
    accounts_file = tmp_path / "accounts.txt"
    accounts_file.write_text(
        "alpha@example.com|first-private-value|JBSWY3DPEHPK3PXP\n"
        "ALPHA@example.com|second-private-value|JBSWY3DPEHPK3PXP\n",
        encoding="utf-8",
    )

    try:
        chatgpt_login.load_account_records(str(accounts_file), concurrency=2)
    except ValueError as exc:
        message = str(exc)
    else:
        raise AssertionError("expected duplicate account validation error")

    assert "账号重复" in message
    assert "first-private-value" not in message
    assert "JBSWY3DPEHPK3PXP" not in message


def test_batch_preflight_output_is_redacted(monkeypatch, tmp_path):
    accounts_file = tmp_path / "accounts.txt"
    output = tmp_path / "plan.json"
    accounts_file.write_text(
        "alpha@example.com|current-private-value|JBSWY3DPEHPK3PXP\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("TEST_NEW_PASSWORD", "new-private-value")

    exit_code = chatgpt_login.main([
        "--accounts-file", str(accounts_file),
        "--concurrency", "3",
        "--new-password-env", "TEST_NEW_PASSWORD",
        "--output", str(output),
    ])

    payload_text = output.read_text(encoding="utf-8")
    payload = json.loads(payload_text)
    assert exit_code == 0
    assert payload["record_count"] == 1
    assert payload["concurrency"] == 3
    assert payload["accounts"][0]["email"] == "al***@example.com"
    assert "current-private-value" not in payload_text
    assert "new-private-value" not in payload_text
    assert "JBSWY3DPEHPK3PXP" not in payload_text


def test_main_rejects_out_of_range_concurrency(capsys):
    exit_code = chatgpt_login.main(["--concurrency", "33"])

    assert exit_code == 2
    assert "--concurrency 必须在 1 到 32 之间" in capsys.readouterr().err
