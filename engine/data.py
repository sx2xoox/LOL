"""데이터 로딩: 패치 스냅샷, 아이템 효과표, 빌드/상대 정의 파일."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
SNAPSHOTS = DATA / "snapshot"


def _version_key(name: str):
    return tuple(int(p) if p.isdigit() else 0 for p in name.split("."))


def latest_patch() -> str:
    versions = [p.name for p in SNAPSHOTS.iterdir() if p.is_dir()]
    if not versions:
        raise SystemExit("data/snapshot 에 패치 데이터가 없습니다. scripts/fetch_ddragon.py 를 먼저 실행하세요.")
    return max(versions, key=_version_key)


class GameData:
    def __init__(self, patch: str | None = None):
        self.patch = patch or latest_patch()
        base = SNAPSHOTS / self.patch
        self.items: dict[str, dict] = json.loads((base / "items.json").read_text("utf-8"))["items"]
        self.champions: dict[str, dict] = json.loads((base / "champions.json").read_text("utf-8"))["champions"]
        ov_path = DATA / "champion_overrides.json"
        if ov_path.exists():
            overrides = json.loads(ov_path.read_text("utf-8"))
            overrides.pop("_meta", None)
            for key, ov in overrides.items():
                if key not in self.champions:
                    continue
                ch = self.champions[key]
                for k, v in ov.items():
                    if k == "stats":
                        ch["stats"].update(v)
                    elif k != "source":
                        ch[k] = v
        effects = json.loads((DATA / "item_effects.json").read_text("utf-8"))
        effects.pop("_meta", None)
        self.runes: dict[str, dict] = effects.pop("_runes", {})
        self.effects: dict[str, dict] = effects
        self._by_name = {v["name"].replace(" ", ""): k for k, v in self.items.items()}

    def item_id(self, ref: str | int) -> str:
        """아이템 id 또는 한글 이름(띄어쓰기 무시)으로 id를 찾습니다."""
        ref = str(ref)
        if ref in self.items:
            return ref
        key = ref.replace(" ", "")
        if key in self._by_name:
            return self._by_name[key]
        raise KeyError(f"아이템을 찾을 수 없습니다: {ref} (스냅샷 {self.patch})")

    def item(self, ref) -> dict:
        return self.items[self.item_id(ref)]

    def effect(self, item_id: str) -> dict | None:
        return self.effects.get(item_id)

    def champion(self, key: str) -> dict:
        if key in self.champions:
            return self.champions[key]
        for k, v in self.champions.items():
            if v["name"] == key or k.lower() == key.lower():
                return v
        raise KeyError(f"챔피언을 찾을 수 없습니다: {key}")

    def champion_key(self, key: str) -> str:
        if key in self.champions:
            return key
        for k, v in self.champions.items():
            if v["name"] == key or k.lower() == key.lower():
                return k
        raise KeyError(f"챔피언을 찾을 수 없습니다: {key}")


def load_json(path: str | Path) -> dict:
    p = Path(path)
    if not p.is_absolute() and not p.exists():
        p = ROOT / p
    return json.loads(p.read_text("utf-8"))


def load_target(ref: str) -> dict:
    """targets/<id>.json 또는 경로."""
    p = Path(ref)
    if not p.suffix:
        p = ROOT / "targets" / f"{ref}.json"
    return load_json(p)
