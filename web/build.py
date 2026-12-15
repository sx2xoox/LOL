"""web/template.html + app.js + suggestions.json → web/dist/index.html (한 파일 페이지).

suggestions.json 은 `python3 -m engine.suggest` 로 만든다.
"""
import json
from pathlib import Path
W = Path(__file__).resolve().parent
d = json.loads((W / "suggestions.json").read_text("utf-8"))
d.setdefault("min_gain", 8)
icons = W / "img" / "icons.json"   # scripts/fetch_icons.py 로 받은 아이콘
if icons.exists():
    # 아티팩트 CSP 때문에 외부 이미지를 못 쓰므로, 종류별 스프라이트 한 장씩 만들어 페이지 옆 파일로 올린다
    from PIL import Image
    ic = json.loads(icons.read_text("utf-8"))
    (W / "dist/img").mkdir(parents=True, exist_ok=True)
    d["icons"] = {"grid": {}}
    for kind, m in ic.items():
        keys = sorted(m)
        n = 16
        rows = (len(keys) + n - 1) // n
        px = {"champ": 64}.get(kind, 48)
        sheet = Image.new("RGBA", (n * px, rows * px))
        pos = {}
        for i, k in enumerate(keys):
            im = Image.open(W / m[k]).convert("RGBA").resize((px, px))
            sheet.paste(im, ((i % n) * px, (i // n) * px))
            pos[k] = [i % n, i // n]
        sheet.save(W / f"dist/img/{kind}.webp", quality=88)
        d["icons"][kind] = pos
        d["icons"]["grid"][kind] = [n, rows]
d["targets"] = [t if isinstance(t, str) else t.get("label", str(t)) for t in d.get("targets", [])]
data = json.dumps(d, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
app = (W / "app.js").read_text("utf-8")
html = (W / "template.html").read_text("utf-8").replace("/*DATA*/", data).replace("/*APP*/", app)
(W / "dist").mkdir(exist_ok=True)
(W / "dist/index.html").write_text(html, "utf-8")
print("web/dist/index.html", len(html) // 1024, "KB")
