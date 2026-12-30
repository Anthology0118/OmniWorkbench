#include "study_internal.hpp"

#include "generated/embedded_ui.hpp"
#include "platform_utils.hpp"

#include <zlib.h>

#include <algorithm>
#include <filesystem>
#include <fstream>
#include <regex>
#include <sstream>

namespace omni {

namespace fs = std::filesystem;

namespace study_detail {

bool inflate_zlib_bytes(const unsigned char* data, size_t len, std::string& out) {
    if (len == 0) return false;
    uLongf cap = static_cast<uLongf>(std::min<size_t>(std::max<size_t>(len * 6, 4096), 4 * 1024 * 1024));
    for (int attempt = 0; attempt < 4; ++attempt) {
        out.resize(cap);
        uLongf actual = cap;
        int rc = uncompress(reinterpret_cast<Bytef*>(&out[0]), &actual, data, static_cast<uLong>(len));
        if (rc == Z_OK) {
            out.resize(actual);
            return true;
        }
        if (rc == Z_BUF_ERROR && cap < 16 * 1024 * 1024) {
            cap *= 2;
            continue;
        }
        break;
    }
    return false;
}

std::string extract_pdf_literal_text(const std::string& stream) {
    std::string out;
    bool in_str = false;
    bool esc = false;
    int paren_depth = 0;
    for (size_t i = 0; i < stream.size(); ++i) {
        char c = stream[i];
        if (!in_str) {
            if (c == '(') {
                in_str = true;
                paren_depth = 1;
            }
        } else {
            if (esc) {
                if (c == 'n') out.push_back('\n');
                else if (c == 'r') out.push_back('\n');
                else if (c == 't') out.push_back('\t');
                else out.push_back(c);
                esc = false;
            } else if (c == '\\') {
                esc = true;
            } else if (c == '(') {
                ++paren_depth;
                out.push_back(c);
            } else if (c == ')') {
                --paren_depth;
                if (paren_depth == 0) {
                    in_str = false;
                    out.push_back(' ');
                } else {
                    out.push_back(c);
                }
            } else {
                out.push_back(c);
            }
        }
    }
    return out;
}

} // namespace study_detail

using namespace study_detail;

bool StudyManager::parse_markdown_book(const std::string& md_path, JsonValue& out_draft, std::string* err) const {
    std::string raw;
    if (!read_file_utf8(md_path, raw, err)) return false;

    std::string stem = fs::path(utf8_to_path(md_path)).stem().string();
    std::string book_title = stem;

    struct DraftProb {
        std::string title;
        std::string kind = "coding_full";
        std::string body;
        std::string code;
        std::string sample_in;
        std::string sample_out;
        std::string analysis;
        std::string choice_ans;
        std::vector<std::pair<std::string, std::string>> choices;
    };
    struct DraftChap {
        std::string title;
        std::string notes_md;
        std::vector<DraftProb> probs;
    };

    std::vector<DraftChap> chaps;
    DraftChap cur_chap;
    cur_chap.title = "第 1 章｜默认章节";
    DraftProb cur_prob;
    bool has_prob = false;
    bool in_fence = false;
    std::string fence_buf;

    auto flush_prob = [&]() {
        if (!has_prob) return;
        cur_prob.body = trim_copy(cur_prob.body);
        if (!cur_prob.choices.empty()) {
            cur_prob.kind = "choice";
        } else if (cur_prob.code.empty() && cur_prob.sample_in.empty()) {
            cur_prob.kind = "short_answer";
        } else if (cur_prob.code.find("int main") == std::string::npos && !cur_prob.code.empty()) {
            cur_prob.kind = "coding_func";
        }
        cur_chap.probs.push_back(std::move(cur_prob));
        cur_prob = DraftProb{};
        has_prob = false;
    };

    auto flush_chap = [&]() {
        flush_prob();
        if (!cur_chap.probs.empty() || !trim_copy(cur_chap.notes_md).empty()) {
            cur_chap.notes_md = trim_copy(cur_chap.notes_md);
            chaps.push_back(std::move(cur_chap));
        }
        cur_chap = DraftChap{};
    };

    std::istringstream iss(raw);
    std::string line;
    std::string mode;
    while (std::getline(iss, line)) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (line.rfind("```", 0) == 0) {
            if (!in_fence) {
                in_fence = true;
                fence_buf.clear();
            } else {
                in_fence = false;
                if (has_prob) {
                    if (mode == "sample_in") cur_prob.sample_in = trim_copy(fence_buf);
                    else if (mode == "sample_out") cur_prob.sample_out = trim_copy(fence_buf);
                    else if (cur_prob.code.empty()) cur_prob.code = trim_copy(fence_buf);
                    else cur_prob.body += "\n```\n" + fence_buf + "```\n";
                } else {
                    cur_chap.notes_md += "\n```text\n" + fence_buf + "```\n\n";
                }
                mode.clear();
            }
            continue;
        }
        if (in_fence) {
            fence_buf += line + "\n";
            continue;
        }

        if (line.rfind("# ", 0) == 0) {
            book_title = trim_copy(line.substr(2));
        } else if (line.rfind("## ", 0) == 0) {
            flush_chap();
            cur_chap.title = trim_copy(line.substr(3));
        } else if (line.rfind("### ", 0) == 0) {
            flush_prob();
            cur_prob.title = trim_copy(line.substr(4));
            has_prob = true;
            mode.clear();
        } else if (has_prob) {
            std::string tl = trim_copy(line);
            if (tl.rfind("样例输入", 0) == 0) {
                mode = "sample_in";
                size_t col = tl.find(':');
                if (col == std::string::npos) col = tl.find("：");
                if (col != std::string::npos && col + 1 < tl.size()) {
                    cur_prob.sample_in = trim_copy(tl.substr(col + (tl[col] == ':' ? 1 : 3)));
                }
            } else if (tl.rfind("样例输出", 0) == 0) {
                mode = "sample_out";
                size_t col = tl.find(':');
                if (col == std::string::npos) col = tl.find("：");
                if (col != std::string::npos && col + 1 < tl.size()) {
                    cur_prob.sample_out = trim_copy(tl.substr(col + (tl[col] == ':' ? 1 : 3)));
                }
            } else if (tl.rfind("答案", 0) == 0) {
                size_t col = tl.find(':');
                if (col == std::string::npos) col = tl.find("：");
                if (col != std::string::npos) {
                    std::string ans = trim_copy(tl.substr(col + (tl[col] == ':' ? 1 : 3)));
                    if (!ans.empty()) cur_prob.choice_ans = std::string(1, static_cast<char>(std::toupper(static_cast<unsigned char>(ans[0]))));
                }
            } else if (tl.rfind("解析", 0) == 0) {
                mode = "analysis";
                size_t col = tl.find(':');
                if (col == std::string::npos) col = tl.find("：");
                if (col != std::string::npos) {
                    cur_prob.analysis += trim_copy(tl.substr(col + (tl[col] == ':' ? 1 : 3))) + "\n";
                }
            } else if (tl.size() > 2 && tl[0] >= 'A' && tl[0] <= 'D' && (tl[1] == '.' || tl.compare(1, 3, "、") == 0 || tl[1] == ')')) {
                size_t step = (tl[1] == '.' || tl[1] == ')') ? 2 : 4;
                cur_prob.choices.push_back({std::string(1, tl[0]), trim_copy(tl.substr(std::min(step, tl.size())))});
            } else if (mode == "analysis") {
                cur_prob.analysis += line + "\n";
            } else {
                cur_prob.body += line + "\n";
            }
        } else {
            cur_chap.notes_md += line + "\n";
        }
    }
    flush_chap();

    out_draft = JsonValue::make_object();
    out_draft["ok"] = true;
    out_draft["title"] = book_title;
    out_draft["subject"] = "导入题库";
    out_draft["source_pdf_path"] = md_path;
    out_draft["parser"] = "markdown";
    out_draft["is_scanned_pdf"] = false;
    out_draft["description"] = "从 Markdown 文档提取的章节与题目";

    JsonValue jchaps = JsonValue::make_array();
    int pseq = 1;
    for (size_t ci = 0; ci < chaps.size(); ++ci) {
        JsonValue co = JsonValue::make_object();
        co["title"] = chaps[ci].title;
        co["page_start"] = 1;
        co["page_end"] = 1;
        co["notes_md"] = chaps[ci].notes_md;
        JsonValue jprobs = JsonValue::make_array();
        for (const auto& dp : chaps[ci].probs) {
            JsonValue po = JsonValue::make_object();
            po["display_code"] = "IMP-" + std::to_string(pseq++);
            po["title"] = dp.title.empty() ? ("导入题目 " + std::to_string(pseq - 1)) : dp.title;
            po["kind"] = dp.kind;
            po["difficulty"] = 2;
            po["statement_md"] = dp.body.empty() ? dp.title : dp.body;
            po["starter_code"] = dp.code;
            po["solution_code"] = dp.code;
            po["sample_input"] = dp.sample_in;
            po["sample_output"] = dp.sample_out;
            po["analysis_md"] = trim_copy(dp.analysis);
            po["choice_answer"] = dp.choice_ans;
            JsonValue jch = JsonValue::make_array();
            for (const auto& kv : dp.choices) {
                JsonValue citem = JsonValue::make_object();
                citem["key"] = kv.first;
                citem["text"] = kv.second;
                jch.push_back(std::move(citem));
            }
            po["choices"] = std::move(jch);
            po["tests"] = JsonValue::make_array();
            if (!dp.sample_in.empty() && !dp.sample_out.empty()) {
                JsonValue tc = JsonValue::make_object();
                tc["label"] = "样例 1";
                tc["input"] = dp.sample_in;
                tc["expected"] = dp.sample_out;
                po["tests"].push_back(std::move(tc));
            }
            po["tags"] = JsonValue::make_array();
            jprobs.push_back(std::move(po));
        }
        co["problems"] = std::move(jprobs);
        jchaps.push_back(std::move(co));
    }
    out_draft["chapters"] = std::move(jchaps);
    return true;
}

bool StudyManager::parse_pdf_via_pymupdf(const std::string& pdf_path,
                                         int page_start,
                                         int page_end,
                                         JsonValue& out_draft,
                                         std::string* err) const {
    std::string py = find_python_with_pymupdf();
    if (py.empty()) {
        if (err) *err = "未检测到包含 PyMuPDF 的 Python 环境";
        return false;
    }

    std::error_code ec;
    fs::path tmp_dir = utf8_to_path(get_temp_dir()) / "omni_study_pdf_extract";
    fs::create_directories(tmp_dir, ec);
    std::string a_dir = assets_dir();
    if (!a_dir.empty()) {
        fs::create_directories(utf8_to_path(a_dir), ec);
    }
    std::string script_p = path_to_utf8(tmp_dir / "extract_book.py");
    std::string out_json_p = path_to_utf8(tmp_dir / "result.json");
    std::string stdout_p = path_to_utf8(tmp_dir / "py_out.txt");
    std::string stderr_p = path_to_utf8(tmp_dir / "py_err.txt");

    write_file_utf8(script_p, get_embedded_pdf_extractor_py());
    std::string target_pdf = pdf_path;
    std::string target_out = out_json_p;
    std::string target_script = script_p;
    std::string target_assets = a_dir;
#ifdef _WIN32
    target_pdf = to_win_path_if_wsl(pdf_path);
    target_out = to_win_path_if_wsl(out_json_p);
    target_script = to_win_path_if_wsl(script_p);
    target_assets = to_win_path_if_wsl(a_dir);
#endif
    SubprocessResult r = exec_study_subprocess(
        py,
        {target_script, target_pdf, target_out, std::to_string(std::max(1, page_start)), std::to_string(std::max(0, page_end)), target_assets},
        "", stdout_p, stderr_p, 120000);
    if (!r.launched || r.timed_out || r.exit_code != 0) {
        std::string pyerr;
        read_file_utf8(stderr_p, pyerr);
        if (err) *err = "PyMuPDF 解析失败：" + (r.timed_out ? "超时" : pyerr);
        return false;
    }

    std::string json_raw;
    if (!read_file_utf8(out_json_p, json_raw, err) || json_raw.empty()) {
        if (err) *err = "未能读取 PDF 解析结果";
        return false;
    }
    if (!JsonValue::parse(json_raw, out_draft, err)) {
        return false;
    }
    return true;
}

bool StudyManager::parse_pdf_fallback_cpp(const std::string& pdf_path,
                                          int page_start,
                                          int page_end,
                                          JsonValue& out_draft,
                                          std::string* err) const {
    std::ifstream ifs(utf8_to_path(pdf_path), std::ios::binary);
    if (!ifs) {
        if (err) *err = "无法打开 PDF 文件";
        return false;
    }
    std::ostringstream oss;
    oss << ifs.rdbuf();
    std::string data = oss.str();

    std::string extracted;
    size_t pos = 0;
    int stream_cnt = 0;
    while (stream_cnt < 120 && extracted.size() < 200000) {
        size_t s = data.find("stream", pos);
        if (s == std::string::npos) break;
        size_t body_start = s + 6;
        if (body_start < data.size() && data[body_start] == '\r') ++body_start;
        if (body_start < data.size() && data[body_start] == '\n') ++body_start;
        size_t e = data.find("endstream", body_start);
        if (e == std::string::npos) break;
        size_t body_end = e;
        while (body_end > body_start && (data[body_end - 1] == '\r' || data[body_end - 1] == '\n')) --body_end;

        std::string dec;
        const unsigned char* ptr = reinterpret_cast<const unsigned char*>(data.data() + body_start);
        if (inflate_zlib_bytes(ptr, body_end - body_start, dec)) {
            std::string txt = extract_pdf_literal_text(dec);
            if (!trim_copy(txt).empty()) extracted += txt + "\n";
        }
        pos = e + 9;
        ++stream_cnt;
    }

    std::string title = fs::path(utf8_to_path(pdf_path)).stem().string();
    out_draft = JsonValue::make_object();
    out_draft["ok"] = true;
    out_draft["title"] = title;
    out_draft["subject"] = "PDF 导入";
    out_draft["source_pdf_path"] = pdf_path;
    out_draft["parser"] = "cpp_fallback";
    out_draft["page_start"] = std::max(1, page_start);
    out_draft["page_end"] = std::max(1, page_end);
    out_draft["is_scanned_pdf"] = (extracted.size() < 40);
    out_draft["description"] = extracted.size() < 40
        ? "未提取到足够文字（可能是扫描版 PDF，或需安装 PyMuPDF 进行高精度解析）"
        : "使用内置 C++ 流解码器提取的基础文本草稿";

    JsonValue jchaps = JsonValue::make_array();
    if (!trim_copy(extracted).empty()) {
        JsonValue co = JsonValue::make_object();
        co["title"] = "第 1 章｜基础提取文本";
        co["page_start"] = std::max(1, page_start);
        co["page_end"] = std::max(1, page_end);
        JsonValue jprobs = JsonValue::make_array();
        JsonValue po = JsonValue::make_object();
        po["display_code"] = "PDF-1";
        po["title"] = title + " 提取片段";
        po["kind"] = "short_answer";
        po["difficulty"] = 2;
        po["statement_md"] = extracted.substr(0, std::min<size_t>(extracted.size(), 4000));
        po["tests"] = JsonValue::make_array();
        po["tags"] = JsonValue::make_array();
        jprobs.push_back(std::move(po));
        co["problems"] = std::move(jprobs);
        jchaps.push_back(std::move(co));
    }
    out_draft["chapters"] = std::move(jchaps);
    return true;
}

bool StudyManager::parse_book_file(const std::string& file_path,
                                   int page_start,
                                   int page_end,
                                   JsonValue& out_draft,
                                   std::string* err) const {
    if (trim_copy(file_path).empty()) {
        if (err) *err = "文件路径不能为空";
        return false;
    }
    std::error_code ec;
    if (!fs::exists(utf8_to_path(file_path), ec)) {
        if (err) *err = "找不到指定文件：" + file_path;
        return false;
    }

    std::string ext = to_lower_ascii(fs::path(utf8_to_path(file_path)).extension().string());
    if (ext == ".json") {
        std::string raw;
        if (!read_file_utf8(file_path, raw, err)) return false;
        if (!JsonValue::parse(raw, out_draft, err) || !out_draft.is_object()) {
            if (err && err->empty()) *err = "JSON 题库格式无效";
            return false;
        }
        out_draft["ok"] = true;
        out_draft["parser"] = "json";
        if (!out_draft.has("title")) out_draft["title"] = fs::path(utf8_to_path(file_path)).stem().string();
        if (!out_draft.has("source_pdf_path")) out_draft["source_pdf_path"] = file_path;
        if (!out_draft.has("chapters")) out_draft["chapters"] = JsonValue::make_array();
        return true;
    }
    if (ext == ".md" || ext == ".markdown" || ext == ".txt") {
        return parse_markdown_book(file_path, out_draft, err);
    }
    if (ext == ".pdf") {
        std::string py_err;
        if (parse_pdf_via_pymupdf(file_path, page_start, page_end, out_draft, &py_err)) {
            return true;
        }
        return parse_pdf_fallback_cpp(file_path, page_start, page_end, out_draft, err);
    }
    if (err) *err = "暂不支持的文件格式：" + ext + "（支持 PDF / JSON / Markdown）";
    return false;
}

bool StudyManager::import_book_confirm(const JsonValue& book_draft,
                                       std::string& out_book_id,
                                       std::string* err) {
    if (!book_draft.is_object()) {
        if (err) *err = "导入草稿格式无效";
        return false;
    }
    std::string title = trim_copy(book_draft.get("title").as_string());
    if (title.empty()) {
        if (err) *err = "书籍名称不能为空";
        return false;
    }

    StudyBook b;
    b.id = make_uid("book");
    b.title = title;
    b.subject = trim_copy(book_draft.get("subject").as_string("自定义题库"));
    b.source_pdf_path = book_draft.get("source_pdf_path").as_string();
    b.description = book_draft.get("description").as_string();
    b.created_at = current_date_str();
    b.is_builtin = false;

    books_.push_back(b);
    save_book_to_sqlite(b);

    int c_ord = 1;
    int p_ord = 1;
    if (book_draft.get("chapters").is_array()) {
        for (const auto& jc : book_draft.get("chapters").arr_val) {
            if (!jc.is_object()) continue;
            StudyChapter ch;
            ch.id = make_uid("ch");
            ch.book_id = b.id;
            ch.sort_order = c_ord++;
            ch.title = trim_copy(jc.get("title").as_string("第 " + std::to_string(ch.sort_order) + " 章"));
            ch.page_start = jc.get("page_start").as_int(1);
            ch.page_end = jc.get("page_end").as_int(ch.page_start);
            ch.notes_md = jc.get("notes_md").as_string();
            chapters_.push_back(ch);
            save_chapter_to_sqlite(ch);

            if (jc.get("problems").is_array()) {
                for (const auto& jp : jc.get("problems").arr_val) {
                    if (!jp.is_object()) continue;
                    StudyProblem p;
                    p.id = make_uid("sp");
                    p.book_id = b.id;
                    p.chapter_id = ch.id;
                    p.sort_order = p_ord++;
                    p.display_code = trim_copy(jp.get("display_code").as_string("EX-" + std::to_string(p.sort_order)));
                    p.title = trim_copy(jp.get("title").as_string("未命名题目 " + std::to_string(p.sort_order)));
                    p.kind = jp.get("kind").as_string("coding_full");
                    if (p.kind != "coding_full" && p.kind != "coding_func" && p.kind != "choice" && p.kind != "short_answer") {
                        p.kind = "coding_full";
                    }
                    p.difficulty = std::max(1, std::min(5, jp.get("difficulty").as_int(2)));
                    p.tags_json = json_array_to_string(jp.get("tags"), "[]");
                    p.statement_md = jp.get("statement_md").as_string(p.title);
                    p.input_desc = jp.get("input_desc").as_string();
                    p.output_desc = jp.get("output_desc").as_string();
                    p.constraints_desc = jp.get("constraints_desc").as_string();
                    p.sample_input = jp.get("sample_input").as_string();
                    p.sample_output = jp.get("sample_output").as_string();
                    p.hints_json = json_array_to_string(jp.get("hints"), "[]");
                    p.starter_code = jp.get("starter_code").as_string();
                    p.driver_prefix = jp.get("driver_prefix").as_string();
                    p.driver_suffix = jp.get("driver_suffix").as_string();
                    p.solution_code = jp.get("solution_code").as_string();
                    p.analysis_md = jp.get("analysis_md").as_string();
                    p.choices_json = json_array_to_string(jp.get("choices"), "[]");
                    p.choice_answer = jp.get("choice_answer").as_string();
                    p.rubric_json = json_array_to_string(jp.get("rubric"), "[]");
                    p.tests_json = json_array_to_string(jp.get("tests"), "[]");
                    p.source_page = jp.get("source_page").as_int(0);
                    p.is_template = jp.get("is_template").as_bool(false);
                    problems_.push_back(p);
                    save_problem_to_sqlite(p);
                }
            }
        }
    }

    out_book_id = b.id;
    plan_.active_book_id = b.id;
    save_plan_to_sqlite();
    save_fallback_json();
    return true;
}

} // namespace omni
