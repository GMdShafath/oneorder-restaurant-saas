"""Builds upload-ready zips in release/. Run after `npm run build` in frontend/."""
import shutil
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
out = root / "release"
out.mkdir(exist_ok=True)


def pack(name, base, entries):
    with zipfile.ZipFile(out / name, "w", zipfile.ZIP_DEFLATED) as z:
        for entry in entries:
            path = base / entry
            files = [path] if path.is_file() else sorted(p for p in path.rglob("*") if p.is_file())
            for f in files:
                z.write(f, f.relative_to(base).as_posix())


dist = root / "frontend" / "dist"
pack("oneorder-frontend.zip", dist, [p.name for p in dist.iterdir()])
pack("oneorder-backend.zip", root / "backend",
     ["app.js", "package.json", "package-lock.json", ".env.example", "src", "cron", "scripts"])
shutil.copy(root / "database" / "database-schema.sql", out)
shutil.copy(root / "database" / "migrations" / "002_other_apps.sql", out)
for f in sorted(out.iterdir()):
    print(f.name, f.stat().st_size)
