"""web/template.html + app.js + suggestions.json → web/dist/index.html (한 파일 페이지).

suggestions.json 은 `python3 -m engine.suggest` 로 만든다.
"""
import json
from pathlib import Path
W = Path(__file__).resolve().parent
d = json.loads((W / "suggestions.json").read_text("utf-8"))
d.setdefault("min_gain", 8)
d["targets"] = [t if isinstance(t, str) else t.get("label", str(t)) for t in d.get("targets", [])]
data = json.dumps(d, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
app = (W / "app.js").read_text("utf-8")
html = (W / "template.html").read_text("utf-8").replace("/*DATA*/", data).replace("/*APP*/", app)
(W / "dist").mkdir(exist_ok=True)
(W / "dist/index.html").write_text(html, "utf-8")
print("web/dist/index.html", len(html) // 1024, "KB")
