"""The npm audit skips the optional dependencies of the browser libraries.

.npmrc sets omit=optional, so `npm ci` does not install them and `npm audit`
does not check them. That is correct only while the site does not ship or load
them. jsPDF loads its optional packages (DOMPurify, html2canvas, canvg, and
core-js) only for doc.html() and SVG images, which the planner does not use.
These tests fail when that changes, so the audit cannot silently miss code that
the site serves.
"""

from __future__ import annotations

import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import vendor_dependencies  # noqa: E402

PACKAGES = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))["packages"]
# A text that each optional package of jsPDF contains, and that jsPDF itself does not.
BUNDLE_MARKERS = {
    "dompurify": "isSupported",
    "html2canvas": "html2canvas.hertzen.com",
    "canvg": "Canvg",
    "core-js": "__core-js_shared__",
}


def test_npm_omits_optional_dependencies():
    settings = (ROOT / ".npmrc").read_text(encoding="utf-8").split()
    assert "omit=optional" in settings


def test_each_optional_dependency_of_jspdf_has_a_marker():
    optional = set(PACKAGES["node_modules/jspdf"].get("optionalDependencies", {}))
    assert optional <= set(BUNDLE_MARKERS), f"add a marker for {sorted(optional - set(BUNDLE_MARKERS))}"


def test_vendored_packages_are_not_optional():
    for package in vendor_dependencies.FILES:
        assert not PACKAGES[f"node_modules/{package}"].get("optional"), package


def test_vendored_files_do_not_bundle_optional_packages():
    for path in (ROOT / "public" / "vendor").glob("*.js"):
        text = path.read_text(encoding="utf-8")
        for package, marker in BUNDLE_MARKERS.items():
            assert marker not in text, f"{path.name} seems to bundle {package}"


def test_planner_does_not_use_jspdf_features_that_load_optional_packages():
    for path in (ROOT / "public").glob("*.js"):
        text = path.read_text(encoding="utf-8")
        assert not re.search(r"\.html\(|addSvgAsImage", text), f"{path.name} uses doc.html() or SVG images"
