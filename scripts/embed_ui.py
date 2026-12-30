#!/usr/bin/env python3
"""Bundle modular web/ assets (CSS, HTML views, JS) and scripts/pdf_extract_v2.py into a C++ header."""
import pathlib
import re
import sys


LINK_RE = re.compile(r'^[ \t]*<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>[ \t]*\r?\n?', re.M)
INCLUDE_RE = re.compile(r'^[ \t]*<!--\s*@include\s+([^\s]+)\s*-->[ \t]*\r?\n?', re.M)
SCRIPT_RE = re.compile(r'^[ \t]*<script\s+src="([^"]+)"></script>[ \t]*\r?\n?', re.M)


def emit_byte_func(lines, func_name, data):
    lines.append(f"inline std::string {func_name}() {{")
    lines.append("    static const unsigned char kBytes[] = {")
    for i in range(0, len(data), 16):
        chunk = data[i:i + 16]
        lines.append("        " + ", ".join(f"0x{b:02x}" for b in chunk) + ",")
    lines.extend([
        "    };",
        f"    return std::string(reinterpret_cast<const char*>(kBytes), {len(data)});",
        "}",
        "",
    ])


def read_local_asset(base_dir: pathlib.Path, rel_path: str) -> str:
    target = (base_dir / rel_path).resolve()
    if not str(target).startswith(str(base_dir.resolve())):
        raise ValueError(f"Refusing path outside web directory: {rel_path}")
    if not target.exists():
        raise FileNotFoundError(f"Missing web asset: {target}")
    return target.read_text(encoding="utf-8")


def bundle_html(src: pathlib.Path) -> str:
    base_dir = src.resolve().parent
    html = src.read_text(encoding="utf-8")

    # 1. Inline consecutive <link rel="stylesheet"> tags into a single <style> block
    css_parts = []
    first_css_span = None
    def _collect_css(m):
        nonlocal first_css_span
        css_parts.append(read_local_asset(base_dir, m.group(1)))
        if first_css_span is None:
            first_css_span = m.start()
            return "@@OMNI_BUNDLED_CSS@@\n"
        return ""
    html = LINK_RE.sub(_collect_css, html)
    if css_parts:
        html = html.replace("@@OMNI_BUNDLED_CSS@@", "  <style>\n" + "".join(css_parts) + "  </style>", 1)

    # 2. Inline <!-- @include views/... -->
    def _inline_view(m):
        return read_local_asset(base_dir, m.group(1))
    html = INCLUDE_RE.sub(_inline_view, html)

    # 3. Inline all <script src="js/..."></script> into a SINGLE <script> block
    #    so top-level let/const declarations share exact global lexical scope.
    js_parts = []
    first_js = True
    def _collect_js(m):
        nonlocal first_js
        js_parts.append(read_local_asset(base_dir, m.group(1)))
        if first_js:
            first_js = False
            return "@@OMNI_BUNDLED_JS@@\n"
        return ""
    html = SCRIPT_RE.sub(_collect_js, html)
    if js_parts:
        html = html.replace("@@OMNI_BUNDLED_JS@@", "<script>\n" + "".join(js_parts) + "</script>", 1)

    return html


def main():
    if len(sys.argv) != 3:
        print("Usage: embed_ui.py <input.html> <output.hpp>", file=sys.stderr)
        sys.exit(1)
    src = pathlib.Path(sys.argv[1])
    dst = pathlib.Path(sys.argv[2])
    dst.parent.mkdir(parents=True, exist_ok=True)

    bundled_html = bundle_html(src)
    html_data = bundled_html.encode("utf-8")

    root_dir = src.resolve().parent.parent
    icon_path = root_dir / "assets" / "app_icon.png"
    icon_data = icon_path.read_bytes() if icon_path.exists() else b""

    pdf_py_path = root_dir / "scripts" / "pdf_extract_v2.py"
    pdf_py_data = pdf_py_path.read_bytes() if pdf_py_path.exists() else b""

    lines = [
        "#pragma once",
        "#include <string>",
        "",
        "namespace omni {",
    ]
    emit_byte_func(lines, "get_embedded_ui_html", html_data)
    emit_byte_func(lines, "get_embedded_icon_png", icon_data)
    emit_byte_func(lines, "get_embedded_pdf_extractor_py", pdf_py_data)
    lines.append("} // namespace omni")
    lines.append("")
    dst.write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main()
