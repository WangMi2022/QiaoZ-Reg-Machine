from datetime import date

from platforms.chatgpt import browser_register


def test_parse_profile_birthdate_calculates_exact_age():
    birthdate, age = browser_register._parse_profile_birthdate(
        "3/20/1985",
        today=date(2026, 7, 6),
    )

    assert birthdate == "1985-03-20"
    assert age == 41


def test_fetch_meiguodizhi_jp_user_info_parses_name_birthdate_and_age(monkeypatch):
    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "status": "ok",
                "address": {
                    "Full_Name": "大蛇 松岡",
                    "Birthday": "3/20/1985",
                },
            }

    captured = {}

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured["json"] = kwargs.get("json")
        captured["headers"] = kwargs.get("headers") or {}
        return FakeResponse()

    class FixedDate(date):
        @classmethod
        def today(cls):
            return cls(2026, 7, 6)

    monkeypatch.setattr(browser_register, "date", FixedDate)
    import requests

    monkeypatch.setattr(requests, "post", fake_post)

    user_info = browser_register._fetch_meiguodizhi_jp_user_info(timeout=1)

    assert captured["url"] == browser_register.MEIGUODIZHI_JP_ADDRESS_API
    assert captured["json"] == {"city": "", "path": "/jp-address", "method": "refresh"}
    assert captured["headers"]["referer"] == browser_register.MEIGUODIZHI_JP_ADDRESS_PAGE
    assert user_info == {
        "name": "大蛇 松岡",
        "birthdate": "1985-03-20",
        "age": 41,
        "source": "meiguodizhi_jp",
    }


def test_about_you_input_picker_recognises_traditional_chinese_age_label():
    entries = [
        {"visibleIndex": 0, "labels": ["全名"], "placeholder": "", "name": "", "id": ""},
        {"visibleIndex": 1, "labels": ["歲數"], "placeholder": "", "name": "", "id": ""},
    ]

    name_entry = browser_register._pick_best_about_you_input(entries, "name")
    age_entry = browser_register._pick_best_about_you_input(
        entries,
        "age",
        exclude_visible_indices={int(name_entry["visibleIndex"])},
    )

    assert name_entry["visibleIndex"] == 0
    assert age_entry["visibleIndex"] == 1
