"""마라톤GO 공개 일정 데이터에서 MRC 대회 일정을 생성한다."""

from __future__ import annotations

import json
import re
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen


SOURCE_URL = "https://marathongo.co.kr/raceSchedule/domestic"
DETAIL_BASE = "https://marathongo.co.kr/raceDetail/domestic/"
# The source's public calendar data is published here for its app.
DATA_BASE = "https://marathongo-image.s3.ap-northeast-2.amazonaws.com/data/"
ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "races.json"
KST = timezone(timedelta(hours=9))
SUPPORTED_COURSES = {"full", "half", "10km"}
REQUIRED_FIELDS = {"raceName", "raceDetailUrl", "raceDate", "raceTypeList"}


def fetch_text(url: str) -> str:
    request = Request(url, headers={
        "User-Agent": "MRC-Race-Calendar/2.0 (+https://kimyoungjin06.github.io/modu_running/)",
    })
    for attempt in range(3):
        try:
            with urlopen(request, timeout=20) as response:
                return response.read().decode("utf-8-sig")
        except (URLError, TimeoutError) as error:
            if isinstance(error, HTTPError) and not (error.code == 429 or 500 <= error.code < 600):
                raise
            if attempt == 2:
                raise
            print(f"마라톤GO 요청 실패, 재시도합니다 ({attempt + 1}/2): {error}", flush=True)
            time.sleep(2 ** (attempt + 1))


def parse_feed(text: str) -> list[dict]:
    # The source wraps a JSON array in a TypeScript export. Only parse the data.
    data = re.sub(r"^\s*export\s+const\s+\w+\s*=\s*", "", text, count=1).strip()
    data = re.sub(r"\s*(?:as\s+const\s*)?;?\s*$", "", data, count=1)
    entries = json.loads(data)
    if not isinstance(entries, list) or not entries or any(
        not isinstance(entry, dict) or not REQUIRED_FIELDS.issubset(entry) for entry in entries
    ):
        raise ValueError("마라톤GO 일정 데이터의 목록 또는 필수 항목 형식이 바뀌었습니다.")
    return entries


def fetch_feed() -> tuple[str, list[dict]]:
    versions = json.loads(fetch_text(f"{DATA_BASE}version.json"))
    version = versions.get("marathonInfoRaw") if isinstance(versions, dict) else None
    if not isinstance(version, str) or not version:
        raise ValueError("마라톤GO 일정 데이터의 버전을 확인할 수 없습니다.")
    query = urlencode({"v": version})
    return version, parse_feed(fetch_text(f"{DATA_BASE}marathonInfoRaw.ts?{query}"))


def text_field(value: object) -> str:
    return " ".join(value.split()) if isinstance(value, str) else ""


def iso_date(value: object) -> str:
    try:
        return date.fromisoformat(text_field(value)).isoformat()
    except ValueError:
        return ""


def normalize_course(course: str) -> str:
    compact = re.sub(r"\s+", "", course).lower()
    if "풀" in compact or compact in {"full", "fullcourse", "42.195km"}:
        return "full"
    if "하프" in compact or compact in {"half", "halfcourse", "21.0975km"}:
        return "half"
    if re.fullmatch(r"10(?:km|k)(?:코스)?", compact):
        return "10km"
    return compact


def parse_race(entry: dict, today: str) -> dict | None:
    name = text_field(entry["raceName"])
    if entry.get("isPaused") == 1 or entry.get("isCancelled") == 1 or re.fullmatch(r"대회\s*취소", name):
        return None

    slug = text_field(entry["raceDetailUrl"])
    race_date = iso_date(entry["raceDate"])
    if not name or not slug or not race_date or race_date < today:
        return None

    courses = list(dict.fromkeys(
        normalize_course(course)
        for course in text_field(entry["raceTypeList"]).split(",")
        if course.strip()
    ))
    if not SUPPORTED_COURSES.intersection(courses):
        return None

    opens = iso_date(entry.get("applicationStartDate"))
    closes = iso_date(entry.get("applicationEndDate"))
    if opens > race_date:
        opens = ""
    if closes > race_date or (opens and closes < opens):
        closes = ""

    sold_out = entry.get("isSoldOut") == 1
    if sold_out or (closes and closes < today):
        status = "접수마감"
    elif opens > today:
        status = "접수전"
    elif opens and closes:
        status = "접수중"
    else:
        status = "접수 일정 확인"

    return {
        "id": slug,
        "name": name,
        "raceDate": race_date,
        "registrationOpen": opens,
        "registrationClose": closes,
        "registrationStatus": status,
        "soldOut": sold_out,
        "courses": courses,
        "region": text_field(entry.get("region")),
        "place": text_field(entry.get("place")),
        "start": text_field(entry.get("raceStart")),
        "host": text_field(entry.get("host")),
        "sourceUrl": f"{DETAIL_BASE}{quote(slug, safe='')}",
    }


def write_snapshot(payload: dict) -> None:
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=OUTPUT.parent, delete=False) as file:
        temporary = Path(file.name)
    try:
        temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        temporary.replace(OUTPUT)
    finally:
        temporary.unlink(missing_ok=True)


def main() -> None:
    version, entries = fetch_feed()
    now = datetime.now(KST)
    today = now.date().isoformat()
    races_by_id = {}
    for entry in entries:
        race = parse_race(entry, today)
        if race:
            races_by_id[race["id"]] = race

    races = sorted(races_by_id.values(), key=lambda race: (race["raceDate"], race["name"]))
    if len(races) < 20:
        raise RuntimeError(
            f"마라톤GO 원본 {len(entries)}건에서 예정 대회 {len(races)}건을 찾았습니다. "
            "수집 결과가 너무 적어 기존 일정을 유지합니다."
        )

    payload = {
        "source": {
            "name": "마라톤GO",
            "url": SOURCE_URL,
            "retrievedAt": now.isoformat(timespec="seconds"),
            "notice": "일정은 변경될 수 있으므로 참가 전 공식 대회 안내를 확인해 주세요.",
        },
        "races": races,
    }
    write_snapshot(payload)
    print(f"마라톤GO {version} 원본 {len(entries)}건에서 예정 대회 {len(races)}건을 저장했습니다.")


if __name__ == "__main__":
    main()
