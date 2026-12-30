import sys, os, re, json, hashlib

try:
    import fitz
except ImportError:
    import pymupdf as fitz

try:
    fitz.TOOLS.mupdf_display_errors(False)
except Exception:
    pass

pdf_path = sys.argv[1]
out_path = sys.argv[2]
p_start = int(sys.argv[3]) if len(sys.argv) > 3 else 1
p_end = int(sys.argv[4]) if len(sys.argv) > 4 else 0
assets_root = sys.argv[5] if len(sys.argv) > 5 else ""

doc = fitz.open(pdf_path)
total_pages = len(doc)
if p_start < 1: p_start = 1
if p_end <= 0 or p_end > total_pages: p_end = total_pages
if p_end < p_start: p_end = p_start
if p_end - p_start + 1 > 300:
    p_end = p_start + 299

# Slug for imported assets
base_name = os.path.splitext(os.path.basename(pdf_path))[0]
slug_hash = hashlib.md5(pdf_path.encode("utf-8", errors="ignore")).hexdigest()[:8]
safe_base = re.sub(r"[^0-9A-Za-z_-]+", "_", base_name).strip("_")[:24] or "book"
import_slug = f"{safe_base}_{slug_hash}"

NOISE_LINE_RE = re.compile(
    r"(?:^\s*\d{4}\s*年全国硕士研究生.*|^\s*第\s*\d+\s*页\s*[，,]\s*共\s*\d+\s*页.*|"
    r"配套课程|公众号|微信[:：]?\s*\d{5,}|4550060|小兔网盘|anki-pipeline|"
    r"研芝士|免费分享|无水印\s*PDF|GitHub\s*项目仓库|^\s*\d{1,3}\s*$)"
)
NOISE_INLINE_RE = re.compile(
    r"(?:配套课程[^\n]*|公众号[:：]?\s*【?[^】\n]{1,12}】?[^\n]*|"
    r"小兔网盘免费分享无水印\s*PDF|GitHub\s*项目仓库[^\s]*|"
    r"永久联系微信[:：]?\s*\d+)"
)

CHAP_RE = re.compile(
    r"^\s*(?:第\s*[0-9一二三四五六七八九十百]+\s*[章讲节部分篇]|Chapter\s+\d+|"
    r"[一二三四五]、\s*(?:单项选择|综合应用|填空|简答|编程|解答))"
)
SEC_CHAP_RE = re.compile(r"^\s*\d+\.\d*\s+[\u4e00-\u9fa5A-Za-z]")
ANS_SEC_RE = re.compile(r"^\s*(?:【?\s*(?:参考答案|答案与解析|参考解析|试题解析|答案速查|答案及解析)\s*】?|.*答案与解析\s*$)")
PROB_START_RE = re.compile(
    r"^\s*(?:例题?\s*\d+[\.\d-]*|练习\s*\d+[\.\d-]*|习题\s*\d+[\.\d-]*|"
    r"真题\s*\d+[\.\d-]*|\d{4}\s*真题|题目\s*\d+|Problem\s+\d+|Question\s+\d+|"
    r"综合(?:应用)?题\s*\d+|(\d{1,2})\s*[\.．、]\s*(?!\d+\s*[\.．、])\S+)"
)
PROB_NUM_RE = re.compile(r"^\s*(?:例题?|练习|习题|真题|题目|Problem|Question|综合(?:应用)?题)?\s*(\d{1,3})\s*[\.．、:：\)）]?")
FIG_REF_RE = re.compile(r"如图|下图|上图|如图所示|题\s*\d+\s*图|下表|上表|见图|右图|左图")
CODING_ASK_RE = re.compile(
    r"(?:采用|使用|用)\s*C\s*(?:或\s*C\+\+|/\s*C\+\+|语言)|"
    r"(?:编写|编制|设计|写出|实现).{0,24}(?:算法|函数|程序|代码)|"
    r"请设计(?:一个)?.*?(?:算法|函数)|函数原型\s*[:：]|"
    r"(?:typedef\s+struct|#include\s*<)"
)
ASM_LINE_RE = re.compile(
    r"^\s*(?:[0-9A-Fa-f]{4,8}\s+)?(?:slli|srli|srai|add|addi|sub|mul|div|lw|sw|lh|sh|lb|sb|"
    r"mov|movl|movq|addl|subl|imull|cmpl|cmp|jmp|je|jne|jl|jle|jg|jge|call|ret|push|pop|lea|nop|xor|beq|bne)\b",
    re.I,
)
CODE_START_RE = re.compile(
    r"^\s*(?:typedef\s+struct|#include\s*<|#define\s+[A-Z_]|struct\s+\w+\s*\{?|"
    r"(?:unsigned\s+|signed\s+|const\s+|static\s+)*(?:int|void|bool|char|float|double|short|long|ElemType|BiTree|LinkList|LNode\s*\*|SNode\s*\*|NODE\s*\*|PNODE|Status|BTree|MGraph|ALGraph|SqList|SqBiTree)\s+"
    r"(?:\*\s*)?[A-Za-z_]\w*\s*(?:\([^;]*|\[[^\]]*\]|;|=)|"
    r"for\s*\(|while\s*\(|if\s*\(|else\b|switch\s*\(|return\b|do\s*\{|\{|\})"
)
PROSE_STOP_RE = re.compile(
    r"^(?:请(?:设计|回答|根据|写出|说明|计算|问|画出)|要求\s*[:：]|其中|对于给定|假定|假设|已知|"
    r"例如|本题|注意\s*[:：]|说明\s*[:：]|解法\s*\d|算法思想|基本思想|时间复杂度|空间复杂度|分析\s*[:：]|"
    r"综上所述|答\s*[:：]|【(?:解答|解析|答案|考点)】|\d+\s*[）\)]|（\s*\d+\s*）|!\[|\||>)"
)
PURE_CN_PROSE_RE = re.compile(r"[\u4e00-\u9fff]{8,}")

def is_mono_span(span):
    flags = span.get("flags", 0)
    font = (span.get("font") or "").lower()
    if flags & 8:
        return True
    return any(kw in font for kw in ("mono", "courier", "consolas", "menlo", "code", "sourcecode", "fira"))

def clean_noise_text(txt):
    if not txt:
        return ""
    return NOISE_INLINE_RE.sub("", txt).strip()

def is_detached_comment(line):
    t = line.strip()
    if not t or "http://" in t or "https://" in t or "/api/" in t:
        return ""
    if t.startswith("//"):
        return t[2:].strip()
    m = re.match(r"^(?:[/Il1\|]/+|/I)\s*([^\n]{1,90})$", t)
    if m and re.search(r"[\u4e00-\u9fff]", m.group(1)):
        return m.group(1).strip()
    return ""

def is_code_line(line, mono=False):
    t = line.strip()
    if not t or t.startswith("![") or t.startswith("|") or t.startswith(">") or t.startswith("```"):
        return False
    if PROSE_STOP_RE.search(t):
        return False
    if is_detached_comment(t):
        return True
    if ASM_LINE_RE.match(t):
        return True
    if "//" in t:
        before = t.split("//", 1)[0].strip()
        if before and re.search(r"[;{}()=<>A-Za-z_]", before) and not re.search(r"[\u4e00-\u9fff]{5,}", before):
            return True
    if mono and len(t) >= 2 and not PURE_CN_PROSE_RE.search(t):
        return True
    if CODE_START_RE.match(t):
        if PURE_CN_PROSE_RE.search(t.split("//", 1)[0]) and not t.rstrip().endswith(";"):
            return False
        return True
    no_cmt = t.split("//", 1)[0].strip()
    if no_cmt.endswith((";", "{", "}")) and re.search(r"[A-Za-z_]\w*", no_cmt) and not re.search(r"[\u4e00-\u9fff]{4,}", no_cmt):
        return True
    return False

def clean_code_ocr(line):
    if "//" in line:
        cp, cm = line.split("//", 1)
        cm = cm.strip()
    else:
        cp, cm = line, None
    c = (cp.replace("；", ";").replace("（", "(").replace("）", ")")
           .replace("［", "[").replace("］", "]").replace("｛", "{").replace("｝", "}")
           .replace("，", ", ").replace("：：", "::").replace("\u00a0", " "))
    c = re.sub(r"\bMAxV\b", "MAXV", c)
    c = re.sub(r"\bMAX_SIzE\b", "MAX_SIZE", c)
    c = re.sub(r"\bMGraqh\b", "MGraph", c)
    c = re.sub(r"\bStruct\s+", "struct ", c)
    c = re.sub(r"\s{2,}", " ", c).strip()
    c = re.sub(r"\]\s+\[", "][", c)
    c = re.sub(r"\s+([;,])", r"\1", c)
    if cm is not None:
        return f"{c}  // {cm}" if c else f"// {cm}"
    return c

def format_code_block(raw_lines, lang="c"):
    merged = []
    for ln in raw_lines:
        t = ln.strip()
        if not t:
            continue
        cmt = is_detached_comment(t)
        if cmt:
            if merged and not merged[-1].lstrip().startswith("//"):
                merged[-1] = f"{merged[-1]}  // {cmt}"
            else:
                merged.append(f"// {cmt}")
            continue
        cl = clean_code_ocr(t)
        if merged:
            prev_c = merged[-1].split("//", 1)[0].rstrip()
            if prev_c.endswith(",") and prev_c.count("(") > prev_c.count(")") and "//" not in merged[-1]:
                merged[-1] = f"{prev_c} {cl}"
                continue
        merged.append(cl)
    if not merged:
        return ""
    out = []
    if lang == "c":
        depth = 0
        for ln in merged:
            s_ln = ln.strip()
            co = s_ln.split("//", 1)[0].strip()
            if co.startswith("}"):
                depth = max(0, depth - 1)
            out.append("    " * depth + s_ln)
            op = co.count("{")
            cl_b = co.count("}")
            if co.startswith("}"):
                depth = max(0, depth + op - (cl_b - 1))
            else:
                depth = max(0, depth + op - cl_b)
    else:
        out = merged
    cols = [len(l.split("  // ", 1)[0]) for l in out if "  // " in l]
    if len(cols) >= 2 and max(cols) <= 56:
        tcol = min(48, max(cols) + 2)
        aligned = []
        for l in out:
            if "  // " in l:
                left, right = l.split("  // ", 1)
                aligned.append(f"{left}{' ' * max(2, tcol - len(left))}// {right}")
            else:
                aligned.append(l)
        out = aligned
    return f"```{lang}\n" + "\n".join(out) + "\n```"

def process_markdown_text(md):
    """Wrap unwrapped code blocks, reflow mid-sentence breaks, keep tables & images intact."""
    if not md:
        return "", 0
    parts = re.split(r"(```[\s\S]*?```)", md)
    code_cnt = 0
    rebuilt = []
    for idx, part in enumerate(parts):
        if idx % 2 == 1:
            code_cnt += 1
            rebuilt.append(part)
            continue
        lines = part.splitlines()
        out = []
        i = 0
        while i < len(lines):
            ln = lines[i]
            t = ln.strip()
            if not t:
                out.append("")
                i += 1
                continue
            if t.startswith("![") or t.startswith("|") or t.startswith(">"):
                out.append(t)
                i += 1
                continue
            if is_code_line(ln) and not is_detached_comment(t):
                is_asm = bool(ASM_LINE_RE.match(t))
                buf = [ln]
                j = i + 1
                while j < len(lines):
                    nt = lines[j].strip()
                    if not nt:
                        break
                    if is_code_line(lines[j]) or is_detached_comment(nt):
                        buf.append(lines[j])
                        j += 1
                    else:
                        break
                non_cmt = [x for x in buf if not is_detached_comment(x.strip())]
                has_struct = any(re.search(r"typedef\s+struct|\bstruct\b|\{|\}|#include|\bvoid\b|\bbool\b|\bfor\s*\(|\bwhile\s*\(", x) for x in non_cmt)
                has_asm = is_asm and sum(1 for x in non_cmt if ASM_LINE_RE.match(x.strip())) >= 2
                if has_asm:
                    out.append(format_code_block(buf, "asm"))
                    code_cnt += 1
                    i = j
                    continue
                if len(buf) >= 2 and (has_struct or len(non_cmt) >= 3):
                    out.append(format_code_block(buf, "c"))
                    code_cnt += 1
                    i = j
                    continue
            out.append(t)
            i += 1
        # Smart prose reflow inside non-code/non-table lines
        final_lines = []
        for ln in out:
            if not ln:
                if final_lines and final_lines[-1] != "":
                    final_lines.append("")
                continue
            if ln.startswith(("```", "![", "|", ">")) or (final_lines and final_lines[-1].startswith(("```", "![", "|", ">"))):
                final_lines.append(ln)
                continue
            if not final_lines or final_lines[-1] == "":
                final_lines.append(ln)
                continue
            prev = final_lines[-1]
            if (not prev.endswith(("。", "！", "？", "；", "：", ":", ".", "!", "?", "```"))
                and not re.match(r"^(?:（\s*\d+\s*）|\(\s*\d+\s*\)|\d+\s*[）\)\.．、]|[①②③④⑤]|【|[IVX]+[\.、])", ln)):
                sep = "" if (re.search(r"[\u4e00-\u9fff]$", prev) or re.match(r"^[\u4e00-\u9fff]", ln)) else " "
                final_lines[-1] = prev + sep + ln
            else:
                final_lines.append(ln)
        rebuilt.append("\n".join(final_lines))
    return "\n".join(rebuilt).strip(), code_cnt

def parse_abcd_options(stmt_md):
    imgs = re.findall(r"!\[[^\]]*\]\([^)]*\)", stmt_md or "")
    s_noimg = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", stmt_md or "").strip()
    marker_re = re.compile(
        r"(?:(?<=^)|(?<=[\s\n；;。\)）？?：:、])|(?<=[\u4e00-\u9fff\d\)\]]))([A-D])\s*[\.．、\)）]\s*",
        re.M,
    )
    cands = [(m.group(1), m.start(), m.end()) for m in marker_re.finditer(s_noimg)]
    ds = [c for c in cands if c[0] == "D"]
    cs = [c for c in cands if c[0] == "C"]
    bs = [c for c in cands if c[0] == "B"]
    a_s = [c for c in cands if c[0] == "A"]
    for d in reversed(ds):
        for c in reversed(cs):
            if c[1] >= d[1]: continue
            for b in reversed(bs):
                if b[1] >= c[1]: continue
                for a in reversed(a_s):
                    if a[1] >= b[1]: continue
                    opts_raw = [
                        ("A", s_noimg[a[2]:b[1]].strip()),
                        ("B", s_noimg[b[2]:c[1]].strip()),
                        ("C", s_noimg[c[2]:d[1]].strip()),
                        ("D", s_noimg[d[2]:].strip()),
                    ]
                    if all(1 <= len(t) <= 300 for _, t in opts_raw):
                        stem = s_noimg[:a[1]].strip()
                        if len(stem) >= 4:
                            choices = [{"key": k, "text": re.sub(r"\s*\n\s*", " ", t).strip()} for k, t in opts_raw]
                            new_stem = stem + ("\n\n" + "\n\n".join(imgs) if imgs else "")
                            return new_stem.strip(), choices
    return (stmt_md or "").strip(), []

def table_to_markdown(rows):
    cleaned = []
    for r in rows:
        cleaned.append([re.sub(r"\s+", " ", (c or "")).strip().replace("|", "\\|") for c in r])
    # Filter empty columns/rows
    cleaned = [r for r in cleaned if any(r)]
    if len(cleaned) < 2:
        return ""
    max_c = max(len(r) for r in cleaned)
    if max_c < 2:
        return ""
    norm = [r + [""] * (max_c - len(r)) for r in cleaned]
    md_lines = [
        "| " + " | ".join(norm[0]) + " |",
        "| " + " | ".join([":---:"] * max_c) + " |",
    ]
    for r in norm[1:]:
        md_lines.append("| " + " | ".join(r) + " |")
    return "\n".join(md_lines)

# Optional lazy local OCR detector
_ocr_engine = None
_ocr_kind = None
_ocr_checked = False
def get_ocr():
    global _ocr_engine, _ocr_kind, _ocr_checked
    if _ocr_checked:
        return _ocr_kind, _ocr_engine
    _ocr_checked = True
    try:
        from rapidocr_onnxruntime import RapidOCR
        _ocr_engine = RapidOCR()
        _ocr_kind = "rapidocr"
        return _ocr_kind, _ocr_engine
    except Exception:
        pass
    try:
        import pytesseract
        from PIL import Image
        _ = pytesseract.get_tesseract_version()
        _ocr_engine = (pytesseract, Image)
        _ocr_kind = "tesseract"
        return _ocr_kind, _ocr_engine
    except Exception:
        pass
    _ocr_kind = None
    return None, None

def ocr_page_lines(page):
    kind, eng = get_ocr()
    if not kind:
        return None
    pix = page.get_pixmap(dpi=150, colorspace=fitz.csRGB)
    w, h = pix.width, pix.height
    scale = page.rect.height / max(1, h)
    if kind == "rapidocr":
        import numpy as np
        arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(h, w, 3)
        res, _ = eng(arr)
        raw = []
        for box, txt, _sc in (res or []):
            y0 = min(pt[1] for pt in box) * scale
            x0 = min(pt[0] for pt in box) * scale
            y1 = max(pt[1] for pt in box) * scale
            if txt.strip():
                raw.append((y0, y1, x0, txt.strip(), False))
    else:
        pyt, Image = eng
        img = Image.frombytes("RGB", [w, h], pix.samples)
        txt = pyt.image_to_string(img, lang="chi_sim+eng")
        lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
        step = page.rect.height / max(1, len(lines) + 1)
        raw = [((idx + 1) * step, (idx + 1.8) * step, 0.0, ln, False) for idx, ln in enumerate(lines)]
    raw.sort(key=lambda t: (round(t[0] / 4.0) * 4.0, t[2]))
    groups = []
    for y0, y1, x0, txt, mono in raw:
        if groups and abs(groups[-1][0] - y0) <= 4.0:
            groups[-1][1] = max(groups[-1][1], y1)
            groups[-1][2].append((x0, txt, mono))
        else:
            groups.append([y0, y1, [(x0, txt, mono)]])
    out = []
    for y0, y1, items in groups:
        items.sort(key=lambda z: z[0])
        out.append({"y0": y0, "y1": y1, "text": " ".join(z[1] for z in items), "mono": False, "is_table": False})
    return out

def make_starter_code(stmt_md, code_id, title):
    m_ts = re.search(r"```(?:c|cpp)\n([\s\S]*?)```", stmt_md or "")
    struct_snip = ""
    if m_ts and "typedef struct" in m_ts.group(1):
        struct_snip = m_ts.group(1).strip() + "\n\n"
    short_t = re.sub(r"\s+", " ", (title or "")).strip()[:50]
    return (
        f"// {code_id} {short_t}\n"
        "#include <iostream>\n#include <vector>\n#include <algorithm>\nusing namespace std;\n\n"
        f"{struct_snip}"
        "void solve() {\n    // TODO: 在此实现算法逻辑\n}\n\n"
        "int main() {\n    solve();\n    return 0;\n}\n"
    )

# Extract structured items page by page
toc = doc.get_toc() or []
toc_pages = {}
for item in toc:
    if len(item) >= 3 and item[0] <= 2 and p_start <= item[2] <= p_end:
        toc_pages.setdefault(item[2], item[1].strip())

chapters = []
cur_chap = {"title": "第 1 章｜提取内容", "page_start": p_start, "page_end": p_start, "notes_md": "", "problems": []}
cur_prob = None
answer_map = {}      # qnum -> {"key": "A".."D", "expl": str}
in_answer_mode = False
cur_ans_num = None
table_count = 0
ocr_pages = 0
total_chars = 0
prob_counter = 1

def flush_prob():
    global cur_prob
    if cur_prob is not None:
        raw_stmt = clean_noise_text("\n".join(cur_prob.pop("_lines", [])))
        raw_stmt, ccnt = process_markdown_text(raw_stmt)
        cur_prob["_code_blocks"] = ccnt
        raw_stmt, choices = parse_abcd_options(raw_stmt)
        cur_prob["statement_md"] = raw_stmt
        cur_prob["choices"] = choices
        if choices:
            cur_prob["kind"] = "choice"
        elif cur_prob["solution_code"] or CODING_ASK_RE.search(raw_stmt):
            cur_prob["kind"] = "coding_full"
            if not cur_prob["starter_code"]:
                cur_prob["starter_code"] = make_starter_code(raw_stmt, cur_prob["display_code"], cur_prob["title"])
        else:
            cur_prob["kind"] = "short_answer"
        if cur_prob["statement_md"] or cur_prob["solution_code"]:
            cur_chap["problems"].append(cur_prob)
    cur_prob = None

def flush_chap():
    global cur_chap
    flush_prob()
    cur_chap["notes_md"] = cur_chap["notes_md"].strip()
    if cur_chap["problems"] or cur_chap["notes_md"]:
        chapters.append(cur_chap)

def record_answer_line(txt):
    global cur_ans_num
    t = clean_noise_text(txt)
    if not t:
        return
    # Batch key pairs: "1.B 2.D 3.A" or "1-5 ABCDA"
    m_range = re.findall(r"(\d{1,2})\s*[-~～—]\s*(\d{1,2})\s*[:：]?\s*([A-D]{2,10})", t)
    if m_range:
        for a_s, _b_s, seq in m_range:
            base = int(a_s)
            for k_i, ch in enumerate(seq):
                answer_map.setdefault(base + k_i, {"key": ch, "expl": ""})
        return
    pairs = re.findall(r"(?:^|\s)(\d{1,2})\s*[\.．、:：]\s*([A-D])(?![A-Za-z])", t)
    if len(pairs) >= 2:
        for ns, ch in pairs:
            answer_map.setdefault(int(ns), {"key": ch, "expl": ""})
        return
    m_single = re.match(r"^\s*(\d{1,2})\s*[\.．、:：]\s*(?:([A-D])(?![A-Za-z])\s*)?(.*)$", t)
    if m_single:
        qnum = int(m_single.group(1))
        if 1 <= qnum <= 99:
            cur_ans_num = qnum
            entry = answer_map.setdefault(qnum, {"key": "", "expl": ""})
            if m_single.group(2):
                entry["key"] = m_single.group(2)
            if m_single.group(3):
                entry["expl"] = (entry["expl"] + "\n" + m_single.group(3).strip()).strip()
            return
    if cur_ans_num is not None:
        entry = answer_map.setdefault(cur_ans_num, {"key": "", "expl": ""})
        entry["expl"] = (entry["expl"] + "\n" + t).strip()

for pno in range(p_start, p_end + 1):
    page = doc[pno - 1]
    ph = page.rect.height
    pw = page.rect.width
    if pno in toc_pages:
        t_toc = toc_pages[pno][:60]
        if ANS_SEC_RE.match(t_toc):
            flush_prob()
            in_answer_mode = True
            cur_ans_num = None
        else:
            if cur_chap["problems"] or len(cur_chap["notes_md"]) > 80:
                flush_chap()
                cur_chap = {"title": t_toc, "page_start": pno, "page_end": pno, "notes_md": "", "problems": []}
            else:
                cur_chap["title"] = t_toc
            in_answer_mode = False
    cur_chap["page_end"] = pno

    # 1. Extract tables safely with find_tables()
    tables_info = []
    try:
        tf = page.find_tables()
        for tb in (getattr(tf, "tables", None) or []):
            rows = tb.extract() or []
            md_tb = table_to_markdown(rows)
            if md_tb:
                bx0, by0, bx1, by1 = tb.bbox
                if by0 > ph * 0.04 and by1 < ph * 0.96:
                    tables_info.append((by0, by1, md_tb))
                    table_count += 1
    except Exception:
        tables_info = []

    def in_table_y(y0, y1):
        yc = (y0 + y1) * 0.5
        return any((ty0 - 2.0) <= yc <= (ty1 + 2.0) for ty0, ty1, _ in tables_info)

    # 2. Extract spans with y-coordinate grouping
    d = page.get_text("dict")
    spans = []
    page_chars = 0
    for b in d.get("blocks", []):
        if b.get("type", 0) != 0:
            continue
        for ln in b.get("lines", []):
            for sp in ln.get("spans", []):
                txt = sp.get("text", "")
                if not txt.strip():
                    continue
                x0, y0, x1, y1 = sp["bbox"]
                if y0 < ph * 0.045 or y1 > ph * 0.955:
                    continue
                page_chars += len(txt.strip())
                if in_table_y(y0, y1):
                    continue
                spans.append((y0, y1, x0, txt, is_mono_span(sp)))

    page_lines = []
    if page_chars < 20:
        ocr_lns = ocr_page_lines(page)
        if ocr_lns is not None:
            page_lines = ocr_lns
            ocr_pages += 1
            total_chars += sum(len(x["text"]) for x in page_lines)
        else:
            total_chars += page_chars
    else:
        total_chars += page_chars
        spans.sort(key=lambda s: (s[0], s[2]))
        groups = []
        for y0, y1, x0, txt, mono in spans:
            if groups and abs(groups[-1][0] - y0) <= 3.5:
                groups[-1][1] = max(groups[-1][1], y1)
                groups[-1][2].append((x0, txt, mono))
            else:
                groups.append([y0, y1, [(x0, txt, mono)]])
        for y0, y1, items in groups:
            items.sort(key=lambda z: z[0])
            line_txt = re.sub(r"\s{2,}", " ", " ".join(z[1].strip() for z in items if z[1].strip())).strip()
            mono_chars = sum(len(z[1]) for z in items if z[2])
            all_chars = max(1, sum(len(z[1]) for z in items))
            if line_txt:
                page_lines.append({"y0": y0, "y1": y1, "text": line_txt, "mono": (mono_chars / all_chars >= 0.55), "is_table": False})

    # Merge reconstructed Markdown tables back in reading order
    for ty0, ty1, md_tb in tables_info:
        page_lines.append({"y0": ty0, "y1": ty1, "text": md_tb, "mono": False, "is_table": True})
    page_lines.sort(key=lambda x: x["y0"])

    # Pre-check visual cues (raster image rects & drawings) for automatic figure cropping
    img_rects = []
    try:
        for im in (page.get_images(full=True) or []):
            for rc in (page.get_image_rects(im[0]) or []):
                if rc.width >= 24 and rc.height >= 20 and rc.y0 > ph * 0.04 and rc.y1 < ph * 0.96:
                    img_rects.append((rc.y0, rc.y1))
    except Exception:
        pass
    draw_ys = []
    try:
        for dr in (page.get_drawings() or []):
            rc = dr.get("rect")
            if rc and rc.width >= 8 and rc.height >= 4 and rc.y0 > ph * 0.04 and rc.y1 < ph * 0.96:
                draw_ys.append((rc.y0, rc.y1))
    except Exception:
        pass

    for item in page_lines:
        raw_t = item["text"]
        if item["is_table"]:
            if cur_prob is not None and not in_answer_mode:
                cur_prob["_lines"].append("")
                cur_prob["_lines"].append(raw_t)
                cur_prob["_lines"].append("")
                cur_prob["_bands"].append((pno, item["y0"], item["y1"], True))
            elif in_answer_mode and cur_ans_num is not None:
                entry = answer_map.setdefault(cur_ans_num, {"key": "", "expl": ""})
                entry["expl"] = (entry["expl"] + "\n\n" + raw_t).strip()
            else:
                if len(cur_chap["notes_md"]) < 24000:
                    cur_chap["notes_md"] += "\n" + raw_t + "\n"
            continue

        stripped = clean_noise_text(raw_t)
        if not stripped or NOISE_LINE_RE.search(stripped):
            continue

        if ANS_SEC_RE.match(stripped) and len(stripped) <= 36:
            flush_prob()
            in_answer_mode = True
            cur_ans_num = None
            continue

        if in_answer_mode:
            if CHAP_RE.match(stripped) and len(stripped) <= 45 and not stripped.endswith("。"):
                in_answer_mode = False
                cur_ans_num = None
                if cur_chap["problems"] or len(cur_chap["notes_md"]) > 120:
                    flush_chap()
                    cur_chap = {"title": stripped, "page_start": pno, "page_end": pno, "notes_md": "", "problems": []}
                else:
                    cur_chap["title"] = stripped
                continue
            record_answer_line(stripped)
            continue

        if (not item["mono"] and (CHAP_RE.match(stripped) or (SEC_CHAP_RE.match(stripped) and len(stripped) <= 38))
            and len(stripped) <= 48 and not stripped.endswith(("。", "；", "：", ":"))):
            if cur_chap["problems"] or len(cur_chap["notes_md"]) > 120:
                flush_chap()
                cur_chap = {"title": stripped, "page_start": pno, "page_end": pno, "notes_md": "", "problems": []}
            else:
                cur_chap["title"] = stripped
            continue

        if not item["mono"] and PROB_START_RE.match(stripped) and len(stripped) <= 180 and not is_code_line(stripped):
            # Guard against matching sub-item "1. " inside a question right after "要求："
            if cur_prob is not None and re.match(r"^\d{1,2}\s*[\.、]\s*", stripped):
                prev_tail = cur_prob["_lines"][-1] if cur_prob["_lines"] else ""
                if prev_tail.endswith(("：", ":", "要求")) and len(stripped) < 60:
                    cur_prob["_lines"].append(stripped)
                    cur_prob["_bands"].append((pno, item["y0"], item["y1"], False))
                    continue
            flush_prob()
            m_qn = PROB_NUM_RE.match(stripped)
            qnum = int(m_qn.group(1)) if m_qn else None
            clean_title = re.sub(r"^\s*\d{1,2}\s*[\.．、]\s*", "", stripped).strip()[:58] or stripped[:58]
            has_vis = any(item["y0"] - 8 <= ry0 <= item["y1"] + 60 for ry0, _ in img_rects)
            cur_prob = {
                "display_code": f"PDF-{prob_counter}",
                "title": clean_title,
                "kind": "short_answer",
                "difficulty": 2,
                "source_page": pno,
                "statement_md": "",
                "sample_input": "",
                "sample_output": "",
                "starter_code": "",
                "solution_code": "",
                "analysis_md": "",
                "choices": [],
                "choice_answer": "",
                "tests": [],
                "tags": ["PDF提取"],
                "_qnum": qnum,
                "_lines": [re.sub(r"^\s*\d{1,2}\s*[\.．、]\s*", "", stripped).strip() or stripped],
                "_bands": [(pno, item["y0"], item["y1"], has_vis)],
                "_has_img_overlap": has_vis,
            }
            prob_counter += 1
            continue

        if cur_prob is None:
            if len(cur_chap["notes_md"]) < 24000:
                cur_chap["notes_md"] += stripped + "\n"
        else:
            cur_prob["_lines"].append(stripped)
            has_vis = any(item["y0"] - 10 <= ry1 and item["y1"] + 10 >= ry0 for ry0, ry1 in img_rects)
            cur_prob["_bands"].append((pno, item["y0"], item["y1"], has_vis))
            if has_vis:
                cur_prob["_has_img_overlap"] = True

flush_chap()

# Match answer-section entries & crop figures (up to 120 images per batch)
figure_count = 0
answered_count = 0
code_block_count = 0
choice_count = 0
coding_count = 0
short_count = 0
assets_out_dir = os.path.join(assets_root, "imported", import_slug) if assets_root else ""

# Cache drawings/images per page for fast figure cropping
page_draw_cache = {}
page_img_cache = {}
def page_has_visual_in_band(pno, y0, y1):
    if pno not in page_draw_cache:
        pg = doc[pno - 1]
        ph_l = pg.rect.height
        drs = []
        try:
            for dr in (pg.get_drawings() or []):
                rc = dr.get("rect")
                if rc and rc.width >= 6 and rc.height >= 4 and rc.y0 > ph_l * 0.04 and rc.y1 < ph_l * 0.96:
                    drs.append((rc.y0, rc.y1))
        except Exception:
            pass
        ims = []
        try:
            for im in (pg.get_images(full=True) or []):
                for rc in (pg.get_image_rects(im[0]) or []):
                    if rc.width >= 24 and rc.height >= 20 and rc.y0 > ph_l * 0.04 and rc.y1 < ph_l * 0.96:
                        ims.append((rc.y0, rc.y1))
        except Exception:
            pass
        page_draw_cache[pno] = drs
        page_img_cache[pno] = ims
    pad_y0, pad_y1 = y0 - 8, y1 + 14
    if any(ry0 <= pad_y1 and ry1 >= pad_y0 for ry0, ry1 in page_img_cache[pno]):
        return True
    d_hits = sum(1 for ry0, ry1 in page_draw_cache[pno] if ry0 <= pad_y1 and ry1 >= pad_y0)
    return d_hits >= 6

for ch in chapters:
    if len(ch["problems"]) > 400:
        ch["problems"] = ch["problems"][:400]
    for pr in ch["problems"]:
        qnum = pr.pop("_qnum", None)
        bands = pr.pop("_bands", [])
        has_img_ov = pr.pop("_has_img_overlap", False)
        code_block_count += pr.pop("_code_blocks", 0)

        # Backfill answer key & explanation from parsed answer section
        if qnum is not None and qnum in answer_map:
            ae = answer_map[qnum]
            if pr["kind"] == "choice" and ae["key"] in ("A", "B", "C", "D") and not pr["choice_answer"]:
                pr["choice_answer"] = ae["key"]
                answered_count += 1
            if ae["expl"] and not pr["analysis_md"]:
                clean_expl, c_expl = process_markdown_text(ae["expl"])
                pr["analysis_md"] = (f"答案：{ae['key']}。\n\n{clean_expl}" if (ae["key"] and pr["kind"] == "choice") else clean_expl)
                code_block_count += c_expl
                if pr["kind"] != "choice" and clean_expl:
                    answered_count += 1

        # Auto-crop figure PNG when visual content exists in question band
        if assets_out_dir and figure_count < 120 and bands:
            main_pno = bands[0][0]
            p_bands = [(b[1], b[2]) for b in bands if b[0] == main_pno]
            if p_bands:
                by0 = max(0.0, min(x[0] for x in p_bands) - 6.0)
                by1 = max(x[1] for x in p_bands) + 10.0
                want_crop = has_img_ov or page_has_visual_in_band(main_pno, by0, by1) or bool(FIG_REF_RE.search(pr["statement_md"]))
                if want_crop:
                    try:
                        pg = doc[main_pno - 1]
                        clip = fitz.Rect(pg.rect.width * 0.04, by0, pg.rect.width * 0.96, min(pg.rect.height * 0.955, by1))
                        if clip.height >= 28 and clip.width >= 80:
                            os.makedirs(assets_out_dir, exist_ok=True)
                            fname = f"q_{figure_count + 1:03d}.png"
                            out_img = os.path.join(assets_out_dir, fname)
                            pix = pg.get_pixmap(dpi=160, clip=clip, colorspace=fitz.csRGB)
                            pix.save(out_img)
                            rel = f"imported/{import_slug}/{fname}"
                            pr["statement_md"] = (pr["statement_md"] + f"\n\n![{pr['display_code']} 原卷图示](/api/study/asset?path={rel})").strip()
                            figure_count += 1
                    except Exception:
                        pass

        if pr["kind"] == "choice":
            choice_count += 1
        elif pr["kind"] in ("coding_full", "coding_func"):
            coding_count += 1
        else:
            short_count += 1

if len(chapters) > 80:
    chapters = chapters[:80]

avg_chars = total_chars / max(1, (p_end - p_start + 1))
is_scanned = (avg_chars < 20 and ocr_pages == 0)

result = {
    "ok": True,
    "title": base_name,
    "subject": "PDF 导入",
    "source_pdf_path": pdf_path,
    "parser": "pymupdf_v2",
    "total_pages": total_pages,
    "page_start": p_start,
    "page_end": p_end,
    "is_scanned_pdf": is_scanned,
    "ocr_available": (get_ocr()[0] is not None),
    "ocr_pages": ocr_pages,
    "stats": {
        "choice_count": choice_count,
        "coding_count": coding_count,
        "short_count": short_count,
        "table_count": table_count,
        "figure_count": figure_count,
        "code_block_count": code_block_count,
        "answered_count": answered_count,
        "ocr_pages": ocr_pages,
    },
    "description": f"通过 PyMuPDF v2 解析第 {p_start}-{p_end} 页（共 {total_pages} 页）",
    "chapters": chapters,
}
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(result, f, ensure_ascii=False)
