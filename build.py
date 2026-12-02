#!/usr/bin/env python3
"""Build store-ready zips for Better Instagram Website.

    python3 build.py            -> dist/instaposter-firefox-<ver>.zip
                                   dist/instaposter-edge-<ver>.zip   (also for Chrome)

Firefox gets manifest.json as-is. The Chromium build drops the Firefox-only
keys (background.scripts, browser_specific_settings) so Edge/Chrome reviewers
see no unknown-key warnings.
"""
import json
import pathlib
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent
DIST = ROOT / "dist"
FILES = ["background.js", "bridge.js", "launcher.js", "page.js", "mobile-shim.js",
         "editor.html", "editor.css", "editor.js", "LICENSE"]
ICONS = sorted((ROOT / "icons").glob("icon-*.png"))


def chromium_manifest(m):
    m = json.loads(json.dumps(m))
    m["background"] = {"service_worker": m["background"]["service_worker"]}
    m.pop("browser_specific_settings", None)
    return m


def build(name, manifest):
    out = DIST / f"instaposter-{name}-{manifest['version']}.zip"
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("manifest.json", json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
        for f in FILES:
            z.write(ROOT / f, f)
        for p in ICONS:
            z.write(p, f"icons/{p.name}")
    print(out.relative_to(ROOT))


def main():
    manifest = json.loads((ROOT / "manifest.json").read_text())
    page_js = (ROOT / "page.js").read_text()
    if f"const VERSION = '{manifest['version']}'" not in page_js:
        raise SystemExit(f"page.js VERSION does not match manifest version {manifest['version']}")
    DIST.mkdir(exist_ok=True)
    build("firefox", manifest)
    build("edge", chromium_manifest(manifest))


if __name__ == "__main__":
    main()
