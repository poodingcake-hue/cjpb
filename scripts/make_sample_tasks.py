"""편성(오늘 이후 TV LIVE, 우리 상품 있는 방송)마다 가상 작업수행서를 만들어 db/tasks.json 에 넣는다.

- 이미 작성된 방송(사람이 쓴 것 포함)은 건드리지 않는다. 비어 있는 방송만 채운다.
- 호스트·모델 이름은 가상. 사이즈는 그 상품의 실제 옵션 사이즈 중에서 고른다.
- 같은 방송이면 매번 같은 결과(시드 고정).

사용: python scripts/make_sample_tasks.py
"""
import json
import os
import random

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_JSON = os.path.join(ROOT, "frontend", "public", "data.json")
SEED_JSON = os.path.join(ROOT, "frontend", "public", "seed_stock.json")
TASKS = os.path.join(ROOT, "db", "tasks.json")
SUPPLIES = os.path.join(ROOT, "db", "supplies.json")

HOSTS = ["지민", "서연", "하린", "수아", "예린", "다은", "채원", "윤아"]
MODELS = ["모델1", "모델2"]   # 모델은 항상 2명
NOTES = [
    "오프닝 전 메인 디피 컬러 확인", "구간 시작 시 전 컬러 행거 노출", "호스트 착장 교체 시간 30초 확보",
    "클로즈업 컷 많음 – 보풀·실밥 체크", "핏 비교 컷 진행 (S/M 나란히)", "소재 터치 컷 – 원단 샘플 준비",
    "모델 워킹 2회", "마지막 구간 – 전 상품 다시 보여주기", "", "", "",
]
MEMOS = [
    "앞단추 잠그고 착장", "소매 한 번 롤업", "벨트 같이 연출", "이너 블랙 나시", "핸들링 시 안감 보여주기",
    "뒷핏 강조", "행거 맨 앞 배치", "컬러칩 같이 노출", "스카프 매치", "", "", "", "",
]


def load(path, fallback):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return fallback


def main():
    data = load(DATA_JSON, {"items": []})
    seed = load(SEED_JSON, {"stock": {}}).get("stock", {})
    tasks = load(TASKS, {})
    masters = {str(m["code"]): m for m in data["items"] if m.get("isMaster")}

    slots = {}
    for it in data["items"]:
        if it.get("isMaster") or str(it["code"]) not in masters:
            continue
        codes = slots.setdefault(it["date"], [])
        if str(it["code"]) not in codes:
            codes.append(str(it["code"]))

    def sizes_of(code):
        s = [r["size"] for r in seed.get(code, []) if r.get("size")]
        s += [x.strip() for x in (masters[code].get("sizes") or "").split(",") if x.strip()]
        out = list(dict.fromkeys(s))
        return out or ["FREE"]

    added = 0
    for slot, codes in sorted(slots.items()):
        if slot in tasks and not tasks[slot].get("sample"):
            continue   # 사람이 쓴 작업수행서는 그대로
        rnd = random.Random(slot)
        hosts = rnd.sample(HOSTS, 2 if rnd.random() < 0.8 else 1)
        models = list(MODELS)
        rnd.shuffle(codes)
        n_sec = 1 if len(codes) <= 2 else min(4, max(2, round(len(codes) / 2.5)))
        sections = [{"id": i + 1, "note": rnd.choice(NOTES), "rows": []} for i in range(n_sec)]
        for i, code in enumerate(codes):
            sz = sizes_of(code)
            pick = lambda: rnd.choice(sz)
            row = {
                "code": code,
                "main": pick(),
                "hanger": "전사이즈" if len(sz) > 2 and rnd.random() < 0.5 else pick(),
                "hand": {h: pick() for h in hosts if rnd.random() < 0.6},
                "wear": {h: pick() for h in hosts if rnd.random() < 0.5},
                "model": {m: pick() for m in models if rnd.random() < 0.7},
                "memo": rnd.choice(MEMOS),
            }
            sections[i % n_sec]["rows"].append(row)
        tasks[slot] = {"slot": slot, "hosts": hosts, "models": models, "sections": sections,
                       "updatedAt": "sample", "sample": True}
        added += 1

    os.makedirs(os.path.dirname(TASKS), exist_ok=True)
    with open(TASKS, "w", encoding="utf-8") as f:
        json.dump(tasks, f, ensure_ascii=False, indent=1)
    print(f"✅ 작업수행서 {len(tasks)}개 (새로 만든 가상 {added}개, 우리 상품 방송 {len(slots)}개) → {TASKS}")


if __name__ == "__main__":
    main()
