"""web/template.html + engine.js + data.json → web/dist/index.html (한 파일 페이지)."""
import json, subprocess, sys
from pathlib import Path
W = Path(__file__).resolve().parent
subprocess.run([sys.executable, str(W / "build_data.py")], check=True)
data = (W / "data.json").read_text("utf-8").replace("</", "<\\/")
eng = (W / "engine.js").read_text("utf-8")
app = (W / "app.js").read_text("utf-8")
html = (W / "template.html").read_text("utf-8").replace("/*ENGINE*/", eng).replace("/*DATA*/", data).replace("/*APP*/", app)
(W / "dist").mkdir(exist_ok=True)
(W / "dist/index.html").write_text(html, "utf-8")
print("web/dist/index.html", len(html) // 1024, "KB")
