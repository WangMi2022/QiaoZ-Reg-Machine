from __future__ import annotations

from platforms.chatgpt.constants import OPENAI_PAGE_TYPES
from platforms.chatgpt.register import RegistrationEngine, SignupFormResult


class _JsonResponse:
    status_code = 200
    text = '{"page":{"type":"email_otp_verification"}}'

    def json(self):
        return {"page": {"type": OPENAI_PAGE_TYPES["EMAIL_OTP_VERIFICATION"]}}


class _FakeSession:
    def __init__(self):
        self.posts = []

    def post(self, url, headers=None, data=None, timeout=None):
        self.posts.append((url, headers or {}, data))
        return _JsonResponse()


class _SendOtpResponse:
    status_code = 200
    text = '{"ok":true}'


class _EmailVerificationPageResponse:
    status_code = 200
    text = "<html>Email verification</html>"


def _bare_engine() -> RegistrationEngine:
    engine = object.__new__(RegistrationEngine)
    engine.email = "new@example.com"
    engine.password = "Secret123!"
    engine.email_info = {"service_id": "mailbox-1"}
    engine.session = _FakeSession()
    engine.logs = []
    engine.callback_logger = None
    engine.task_uuid = None
    engine.proxy_url = None
    engine._otp_sent_at = None
    engine._is_existing_account = False
    engine._device_id = None
    engine._sentinel_token = None
    engine._signup_sentinel = None
    engine._password_sentinel = None
    engine._create_account_continue_url = None
    engine._email_otp_continue_url = ""
    engine._email_otp_page_loaded = False
    engine._email_otp_auto_sent_at = None
    engine._otp_continue_url = None
    engine._otp_page_type = None
    engine._latest_client_auth_session = {}
    engine._last_otp_validate_status = 0
    engine._last_otp_validate_error_code = ""
    engine._last_otp_validate_error_message = ""
    engine.extra = {}
    engine.email_service = None
    engine.cancel_check = lambda: False
    return engine


def test_signup_email_otp_page_is_not_treated_as_existing_account():
    engine = _bare_engine()

    result = engine._submit_signup_form("device-id", None)

    assert result.success is True
    assert result.page_type == "email_otp_verification"
    assert result.is_existing_account is False
    assert engine._is_existing_account is False


def test_protocol_email_otp_signup_waits_auto_otp_before_explicit_send():
    engine = _bare_engine()
    calls = {"password": 0, "send": 0}

    def create_email():
        engine.email = "new@example.com"
        engine.email_info = {"service_id": "mailbox-1"}
        return True

    def register_password():
        calls["password"] += 1
        return False, None

    def send_otp():
        calls["send"] += 1
        return True

    engine._check_ip_location = lambda: (True, "JP")
    engine._create_email = create_email
    engine._init_session = lambda: True
    engine._start_oauth = lambda: True
    engine._get_device_id = lambda: "device-id"
    engine._check_sentinel = lambda did: None
    def submit_signup_form(did, sen):
        engine._email_otp_continue_url = "https://auth.openai.com/email-verification"
        engine._email_otp_auto_sent_at = 1783323360.0
        return SignupFormResult(
            success=True,
            page_type=OPENAI_PAGE_TYPES["EMAIL_OTP_VERIFICATION"],
            response_data={"page": {"type": OPENAI_PAGE_TYPES["EMAIL_OTP_VERIFICATION"]}},
        )

    engine._submit_signup_form = submit_signup_form
    engine._register_password = register_password
    engine._send_verification_code = send_otp
    waits = {"count": 0}

    def get_code(timeout_override=None):
        waits["count"] += 1
        if waits["count"] == 1:
            assert timeout_override == 60
        else:
            assert timeout_override is None
        return None

    engine._get_verification_code = get_code

    result = engine.run()

    assert result.success is False
    assert result.error_message == "获取验证码失败"
    assert calls == {"password": 0, "send": 1}
    assert waits["count"] == 2


def test_protocol_email_otp_signup_auto_otp_can_validate_without_send():
    engine = _bare_engine()
    calls = {"password": 0, "send": 0, "validate": 0}

    engine._check_ip_location = lambda: (True, "JP")
    engine._create_email = lambda: True
    engine._init_session = lambda: True
    engine._start_oauth = lambda: True
    engine._get_device_id = lambda: "device-id"
    engine._check_sentinel = lambda did: None
    engine._submit_signup_form = lambda did, sen: SignupFormResult(
        success=True,
        page_type=OPENAI_PAGE_TYPES["EMAIL_OTP_VERIFICATION"],
        response_data={"page": {"type": OPENAI_PAGE_TYPES["EMAIL_OTP_VERIFICATION"]}},
    )
    engine._email_otp_continue_url = "https://auth.openai.com/email-verification"
    engine._email_otp_auto_sent_at = 1783323360.0
    engine._register_password = lambda: (False, None)
    engine._send_verification_code = lambda: calls.__setitem__("send", calls["send"] + 1) or True
    engine._get_verification_code = lambda timeout_override=None: "123456"

    def validate(code):
        calls["validate"] += 1
        engine._otp_page_type = "about_you"
        return True

    engine._validate_verification_code = validate
    engine._create_user_account = lambda: False

    result = engine.run()

    assert result.success is False
    assert result.error_message == "创建用户账户失败"
    assert calls["send"] == 0
    assert calls["validate"] == 1


def test_send_verification_code_uses_email_verification_referer():
    engine = _bare_engine()
    calls = []

    class SendSession:
        def get(self, url, headers=None, timeout=None):
            calls.append((url, headers or {}))
            return _SendOtpResponse()

    engine.session = SendSession()

    assert engine._send_verification_code() is True
    assert calls[-1][0].endswith("/api/accounts/email-otp/send")
    assert calls[-1][1]["referer"] == "https://auth.openai.com/email-verification"


def test_send_verification_code_visits_email_verification_page_before_send():
    engine = _bare_engine()
    engine._email_otp_continue_url = "https://auth.openai.com/email-verification"
    calls = []

    class SendSession:
        def get(self, url, headers=None, timeout=None):
            calls.append((url, headers or {}))
            if len(calls) == 1:
                return _EmailVerificationPageResponse()
            return _SendOtpResponse()

    engine.session = SendSession()

    assert engine._send_verification_code() is True
    assert calls[0][0] == "https://auth.openai.com/email-verification"
    assert calls[1][0].endswith("/api/accounts/email-otp/send")
    assert engine._email_otp_page_loaded is True
