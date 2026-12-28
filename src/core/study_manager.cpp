#include "study_manager.hpp"

#include "platform_utils.hpp"
#include "study_seed_books.hpp"

#include <zlib.h>

#include <algorithm>
#include <atomic>
#include <cctype>
#include <chrono>
#include <cmath>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <map>
#include <random>
#include <regex>
#include <set>
#include <sstream>

#ifdef OMNI_USE_SQLITE3
  #include <sqlite3.h>
#endif

#ifdef _WIN32
  #ifndef NOMINMAX
    #define NOMINMAX
  #endif
  #include <windows.h>
#else
  #include <fcntl.h>
  #include <signal.h>
  #include <sys/types.h>
  #include <sys/wait.h>
  #include <thread>
  #include <unistd.h>
#endif

namespace omni {

namespace fs = std::filesystem;

namespace {

constexpr int kStudyTestTimeoutMs = 2000;
constexpr int kStudyCompileTimeoutMs = 15000;

std::string to_lower_ascii(std::string s) {
    for (char& c : s) {
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    return s;
}

std::string trim_copy(const std::string& s) {
    size_t a = 0;
    while (a < s.size() && std::isspace(static_cast<unsigned char>(s[a]))) ++a;
    size_t b = s.size();
    while (b > a && std::isspace(static_cast<unsigned char>(s[b - 1]))) --b;
    return s.substr(a, b - a);
}

std::string normalize_output(const std::string& raw) {
    std::string norm;
    norm.reserve(raw.size());
    for (char c : raw) {
        if (c != '\r') norm.push_back(c);
    }
    std::vector<std::string> lines;
    std::istringstream iss(norm);
    std::string line;
    while (std::getline(iss, line)) {
        while (!line.empty() && (line.back() == ' ' || line.back() == '\t')) {
            line.pop_back();
        }
        lines.push_back(line);
    }
    while (!lines.empty() && lines.back().empty()) {
        lines.pop_back();
    }
    std::ostringstream oss;
    for (size_t i = 0; i < lines.size(); ++i) {
        if (i > 0) oss << "\n";
        oss << lines[i];
    }
    return oss.str();
}

int count_lines_in_prefix(const std::string& s) {
    if (s.empty()) return 0;
    int n = 0;
    for (char c : s) {
        if (c == '\n') ++n;
    }
    return n;
}

std::string adjust_compiler_line_numbers(const std::string& stderr_text, int offset_lines) {
    if (offset_lines <= 0 || stderr_text.empty()) return stderr_text;
    static const std::regex line_re(R"((main\.(?:cpp|c):)(\d+)(:))");
    std::string out;
    std::sregex_iterator it(stderr_text.begin(), stderr_text.end(), line_re);
    std::sregex_iterator end;
    size_t last_pos = 0;
    for (; it != end; ++it) {
        const auto& m = *it;
        out.append(stderr_text, last_pos, static_cast<size_t>(m.position()) - last_pos);
        int orig_line = 0;
        try {
            orig_line = std::stoi(m[2].str());
        } catch (...) {
            orig_line = 0;
        }
        int adj_line = orig_line - offset_lines;
        if (adj_line >= 1) {
            out += m[1].str() + std::to_string(adj_line) + m[3].str();
        } else {
            out += m[1].str() + "[驱动]" + std::to_string(orig_line) + m[3].str();
        }
        last_pos = static_cast<size_t>(m.position() + m.length());
    }
    out.append(stderr_text, last_pos, stderr_text.size() - last_pos);
    return out;
}

std::string make_uid(const std::string& prefix) {
    static std::atomic<uint64_t> seq{1};
    auto now = std::chrono::system_clock::now().time_since_epoch().count();
    return prefix + "_" + std::to_string(now % 100000000LL) + "_" + std::to_string(seq.fetch_add(1));
}

std::string current_timestamp_str() {
    std::time_t now = std::time(nullptr);
    std::tm tm_buf{};
#ifdef _WIN32
    localtime_s(&tm_buf, &now);
#else
    localtime_r(&now, &tm_buf);
#endif
    char buf[80];
    std::snprintf(buf, sizeof(buf), "%04d-%02d-%02d %02d:%02d:%02d",
                  tm_buf.tm_year + 1900, tm_buf.tm_mon + 1, tm_buf.tm_mday,
                  tm_buf.tm_hour, tm_buf.tm_min, tm_buf.tm_sec);
    return buf;
}

bool parse_ymd(const std::string& ymd, int& y, int& m, int& d) {
    if (ymd.size() < 10) return false;
    try {
        y = std::stoi(ymd.substr(0, 4));
        m = std::stoi(ymd.substr(5, 2));
        d = std::stoi(ymd.substr(8, 2));
        return (y >= 1970 && m >= 1 && m <= 12 && d >= 1 && d <= 31);
    } catch (...) {
        return false;
    }
}

int days_diff_ymd(const std::string& from_ymd, const std::string& to_ymd) {
    int y1 = 0, m1 = 0, d1 = 0;
    int y2 = 0, m2 = 0, d2 = 0;
    if (!parse_ymd(from_ymd, y1, m1, d1) || !parse_ymd(to_ymd, y2, m2, d2)) return 0;
    std::tm t1{};
    t1.tm_year = y1 - 1900;
    t1.tm_mon = m1 - 1;
    t1.tm_mday = d1;
    t1.tm_hour = 12;
    std::tm t2{};
    t2.tm_year = y2 - 1900;
    t2.tm_mon = m2 - 1;
    t2.tm_mday = d2;
    t2.tm_hour = 12;
    std::time_t e1 = std::mktime(&t1);
    std::time_t e2 = std::mktime(&t2);
    if (e1 == static_cast<std::time_t>(-1) || e2 == static_cast<std::time_t>(-1)) return 0;
    double sec = std::difftime(e2, e1);
    return static_cast<int>(std::llround(sec / 86400.0));
}

struct SubprocessResult {
    bool launched = false;
    bool timed_out = false;
    int exit_code = -1;
    double elapsed_ms = 0.0;
};

SubprocessResult exec_study_subprocess(
    const std::string& exe_path,
    const std::vector<std::string>& args,
    const std::string& stdin_path,
    const std::string& stdout_path,
    const std::string& stderr_path,
    int timeout_ms) {
    SubprocessResult res;
    auto t0 = std::chrono::steady_clock::now();

#ifdef _WIN32
    std::ostringstream cmd;
    cmd << "\"" << exe_path << "\"";
    for (const auto& a : args) {
        cmd << " \"" << a << "\"";
    }
    auto to_wide = [](const std::string& s) {
        if (s.empty()) return std::wstring();
        int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
        std::wstring w(static_cast<size_t>(n), L'\0');
        MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), &w[0], n);
        return w;
    };

    SECURITY_ATTRIBUTES sa{};
    sa.nLength = sizeof(sa);
    sa.bInheritHandle = TRUE;

    HANDLE h_in = INVALID_HANDLE_VALUE;
    if (!stdin_path.empty()) {
        std::wstring win = to_wide(stdin_path);
        h_in = CreateFileW(win.c_str(), GENERIC_READ, FILE_SHARE_READ, &sa, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    } else {
        h_in = CreateFileW(L"NUL", GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, &sa, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    }
    std::wstring wout = to_wide(stdout_path);
    std::wstring werr = to_wide(stderr_path);
    HANDLE h_out = CreateFileW(wout.c_str(), GENERIC_WRITE, FILE_SHARE_READ, &sa, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    HANDLE h_err = CreateFileW(werr.c_str(), GENERIC_WRITE, FILE_SHARE_READ, &sa, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);

    STARTUPINFOW si{};
    si.cb = sizeof(si);
    si.dwFlags = STARTF_USESHOWWINDOW | STARTF_USESTDHANDLES;
    si.wShowWindow = SW_HIDE;
    si.hStdInput = (h_in != INVALID_HANDLE_VALUE) ? h_in : GetStdHandle(STD_INPUT_HANDLE);
    si.hStdOutput = (h_out != INVALID_HANDLE_VALUE) ? h_out : GetStdHandle(STD_OUTPUT_HANDLE);
    si.hStdError = (h_err != INVALID_HANDLE_VALUE) ? h_err : GetStdHandle(STD_ERROR_HANDLE);

    std::wstring wcmd = to_wide(cmd.str());
    PROCESS_INFORMATION pi{};
    if (CreateProcessW(nullptr, &wcmd[0], nullptr, nullptr, TRUE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) {
        res.launched = true;
        DWORD wait_rc = WaitForSingleObject(pi.hProcess, static_cast<DWORD>(timeout_ms));
        if (wait_rc == WAIT_TIMEOUT) {
            res.timed_out = true;
            TerminateProcess(pi.hProcess, 124);
            WaitForSingleObject(pi.hProcess, 1000);
        }
        DWORD code = 1;
        GetExitCodeProcess(pi.hProcess, &code);
        res.exit_code = static_cast<int>(code);
        CloseHandle(pi.hThread);
        CloseHandle(pi.hProcess);
    }
    if (h_in != INVALID_HANDLE_VALUE) CloseHandle(h_in);
    if (h_out != INVALID_HANDLE_VALUE) CloseHandle(h_out);
    if (h_err != INVALID_HANDLE_VALUE) CloseHandle(h_err);
#else
    pid_t pid = fork();
    if (pid == 0) {
        if (!stdin_path.empty()) {
            int fdi = open(stdin_path.c_str(), O_RDONLY);
            if (fdi >= 0) { dup2(fdi, STDIN_FILENO); close(fdi); }
        } else {
            int fdn = open("/dev/null", O_RDONLY);
            if (fdn >= 0) { dup2(fdn, STDIN_FILENO); close(fdn); }
        }
        int fdo = open(stdout_path.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0644);
        if (fdo >= 0) { dup2(fdo, STDOUT_FILENO); close(fdo); }
        int fde = open(stderr_path.c_str(), O_WRONLY | O_CREAT | O_TRUNC, 0644);
        if (fde >= 0) { dup2(fde, STDERR_FILENO); close(fde); }

        std::vector<char*> argv;
        argv.push_back(const_cast<char*>(exe_path.c_str()));
        for (const auto& a : args) argv.push_back(const_cast<char*>(a.c_str()));
        argv.push_back(nullptr);
        execv(exe_path.c_str(), argv.data());
        _exit(127);
    }
    if (pid > 0) {
        res.launched = true;
        auto deadline = t0 + std::chrono::milliseconds(timeout_ms);
        while (true) {
            int status = 0;
            pid_t w = waitpid(pid, &status, WNOHANG);
            if (w == pid) {
                if (WIFEXITED(status)) res.exit_code = WEXITSTATUS(status);
                else if (WIFSIGNALED(status)) res.exit_code = 128 + WTERMSIG(status);
                break;
            }
            if (std::chrono::steady_clock::now() >= deadline) {
                res.timed_out = true;
                kill(pid, SIGKILL);
                waitpid(pid, &status, 0);
                res.exit_code = 124;
                break;
            }
            std::this_thread::sleep_for(std::chrono::milliseconds(5));
        }
    }
#endif
    auto t1 = std::chrono::steady_clock::now();
    res.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    return res;
}

JsonValue parse_json_array_or_empty(const std::string& raw) {
    JsonValue out;
    if (!raw.empty() && JsonValue::parse(raw, out) && out.is_array()) {
        return out;
    }
    return JsonValue::make_array();
}

std::string json_array_to_string(const JsonValue& v, const std::string& fallback = "[]") {
    if (v.is_array()) return v.dump(-1);
    if (v.is_string()) {
        JsonValue parsed;
        if (JsonValue::parse(v.str_val, parsed) && parsed.is_array()) return parsed.dump(-1);
    }
    return fallback;
}

void apply_preset_targets(StudyDailyPlan& plan) {
    if (plan.preset_mode == "foundation") {
        plan.daily_new_target = 3;
        plan.daily_review_target = 2;
        plan.daily_choice_target = 5;
    } else if (plan.preset_mode == "intensive") {
        plan.daily_new_target = 6;
        plan.daily_review_target = 4;
        plan.daily_choice_target = 8;
    } else if (plan.preset_mode == "sprint") {
        plan.daily_new_target = 4;
        plan.daily_review_target = 6;
        plan.daily_choice_target = 12;
    }
}

std::string status_label_zh(const std::string& s) {
    if (s == "AC") return "通过";
    if (s == "WA") return "答案错误";
    if (s == "TLE") return "运行超时";
    if (s == "CE") return "编译错误";
    if (s == "RE") return "运行异常";
    if (s == "SELF_OK") return "自评掌握";
    if (s == "SELF_REVIEW") return "待巩固";
    return s;
}

std::string kind_label_zh(const std::string& k) {
    if (k == "coding_func") return "核心函数补全";
    if (k == "choice") return "选择题";
    if (k == "short_answer") return "算法简答大题";
    return "完整编程题";
}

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

#ifdef OMNI_USE_SQLITE3
void bind_text_col(sqlite3_stmt* stmt, int idx, const std::string& val) {
    sqlite3_bind_text(stmt, idx, val.c_str(), static_cast<int>(val.size()), SQLITE_TRANSIENT);
}

std::string read_text_col(sqlite3_stmt* stmt, int idx) {
    const unsigned char* p = sqlite3_column_text(stmt, idx);
    if (!p) return "";
    return reinterpret_cast<const char*>(p);
}
#endif

} // namespace

std::string StudyManager::current_date_str() {
    std::time_t now = std::time(nullptr);
    std::tm tm_buf{};
#ifdef _WIN32
    localtime_s(&tm_buf, &now);
#else
    localtime_r(&now, &tm_buf);
#endif
    char buf[64];
    std::snprintf(buf, sizeof(buf), "%04d-%02d-%02d",
                  tm_buf.tm_year + 1900, tm_buf.tm_mon + 1, tm_buf.tm_mday);
    return buf;
}

std::string StudyManager::add_days_str(const std::string& ymd, int days) {
    int y = 0, m = 0, d = 0;
    if (!parse_ymd(ymd, y, m, d)) return current_date_str();
    std::tm t{};
    t.tm_year = y - 1900;
    t.tm_mon = m - 1;
    t.tm_mday = d + days;
    t.tm_hour = 12;
    if (std::mktime(&t) == static_cast<std::time_t>(-1)) return ymd;
    char buf[64];
    std::snprintf(buf, sizeof(buf), "%04d-%02d-%02d",
                  t.tm_year + 1900, t.tm_mon + 1, t.tm_mday);
    return buf;
}

std::string StudyManager::find_cpp_compiler() {
#ifdef _WIN32
    wchar_t buf[MAX_PATH] = {0};
    if (SearchPathW(nullptr, L"g++.exe", nullptr, MAX_PATH, buf, nullptr) > 0) {
        std::string found = path_to_utf8(fs::path(buf));
        if (!found.empty()) return found;
    }
    const char* candidates[] = {
        "D:\\msys\\ucrt64\\bin\\g++.exe",
        "D:\\msys\\mingw64\\bin\\g++.exe",
        "C:\\msys64\\ucrt64\\bin\\g++.exe",
        "C:\\msys64\\mingw64\\bin\\g++.exe",
        "C:\\mingw64\\bin\\g++.exe",
        "C:\\TDM-GCC-64\\bin\\g++.exe"
    };
    std::error_code ec;
    for (const char* c : candidates) {
        if (fs::exists(utf8_to_path(c), ec)) return c;
    }
    if (SearchPathW(nullptr, L"clang++.exe", nullptr, MAX_PATH, buf, nullptr) > 0) {
        std::string found = path_to_utf8(fs::path(buf));
        if (!found.empty()) return found;
    }
    return "";
#else
    const char* candidates[] = {"/usr/bin/g++", "/usr/local/bin/g++", "/usr/bin/clang++"};
    std::error_code ec;
    for (const char* c : candidates) {
        if (fs::exists(utf8_to_path(c), ec)) return c;
    }
    return "";
#endif
}

std::string StudyManager::find_c_compiler() {
#ifdef _WIN32
    wchar_t buf[MAX_PATH] = {0};
    if (SearchPathW(nullptr, L"gcc.exe", nullptr, MAX_PATH, buf, nullptr) > 0) {
        std::string found = path_to_utf8(fs::path(buf));
        if (!found.empty()) return found;
    }
    const char* candidates[] = {
        "D:\\msys\\ucrt64\\bin\\gcc.exe",
        "D:\\msys\\mingw64\\bin\\gcc.exe",
        "C:\\msys64\\ucrt64\\bin\\gcc.exe",
        "C:\\msys64\\mingw64\\bin\\gcc.exe",
        "C:\\mingw64\\bin\\gcc.exe",
        "C:\\TDM-GCC-64\\bin\\gcc.exe"
    };
    std::error_code ec;
    for (const char* c : candidates) {
        if (fs::exists(utf8_to_path(c), ec)) return c;
    }
    return find_cpp_compiler();
#else
    const char* candidates[] = {"/usr/bin/gcc", "/usr/local/bin/gcc", "/usr/bin/clang"};
    std::error_code ec;
    for (const char* c : candidates) {
        if (fs::exists(utf8_to_path(c), ec)) return c;
    }
    return find_cpp_compiler();
#endif
}

std::string StudyManager::find_python_with_pymupdf() {
    std::vector<std::string> candidates;
#ifdef _WIN32
    candidates.push_back("D:\\anaconda\\anaconda\\envs\\pytorch\\python.exe");
    wchar_t buf[MAX_PATH] = {0};
    if (SearchPathW(nullptr, L"python.exe", nullptr, MAX_PATH, buf, nullptr) > 0) {
        candidates.push_back(path_to_utf8(fs::path(buf)));
    }
    candidates.push_back("C:\\Python312\\python.exe");
    candidates.push_back("C:\\Python311\\python.exe");
#else
    candidates.push_back("/usr/bin/python3");
    candidates.push_back("/usr/local/bin/python3");
#endif

    std::error_code ec;
    fs::path tmp_dir = utf8_to_path(get_temp_dir());
    fs::create_directories(tmp_dir, ec);
    std::string out_p = path_to_utf8(tmp_dir / "omni_py_probe_out.txt");
    std::string err_p = path_to_utf8(tmp_dir / "omni_py_probe_err.txt");

    for (const auto& py : candidates) {
        if (!fs::exists(utf8_to_path(py), ec)) continue;
        SubprocessResult r = exec_study_subprocess(
            py, {"-c", "import fitz; print('OK')"}, "", out_p, err_p, 4000);
        if (r.launched && !r.timed_out && r.exit_code == 0) {
            return py;
        }
        SubprocessResult r2 = exec_study_subprocess(
            py, {"-c", "import pymupdf; print('OK')"}, "", out_p, err_p, 4000);
        if (r2.launched && !r2.timed_out && r2.exit_code == 0) {
            return py;
        }
    }
    return "";
}

StudyManager::StudyManager(std::string db_path) : db_path_(std::move(db_path)) {
    if (db_path_.empty()) {
        db_path_ = path_to_utf8(utf8_to_path(get_app_data_dir()) / "omni_study.db");
    }
    fs::path p = utf8_to_path(db_path_);
    fallback_path_ = path_to_utf8(p.parent_path() / (p.stem().string() + "_fallback.json"));
}

StudyManager::~StudyManager() {
#ifdef OMNI_USE_SQLITE3
    if (db_handle_) {
        sqlite3_close(static_cast<sqlite3*>(db_handle_));
        db_handle_ = nullptr;
    }
#endif
}

bool StudyManager::exec_sql(const std::string& sql) {
#ifdef OMNI_USE_SQLITE3
    if (!db_handle_) return false;
    char* err_msg = nullptr;
    int rc = sqlite3_exec(static_cast<sqlite3*>(db_handle_), sql.c_str(), nullptr, nullptr, &err_msg);
    if (err_msg) sqlite3_free(err_msg);
    return rc == SQLITE_OK;
#else
    (void)sql;
    return false;
#endif
}

void StudyManager::init_schema() {
#ifdef OMNI_USE_SQLITE3
    exec_sql(
        "CREATE TABLE IF NOT EXISTS study_books ("
        "  id TEXT PRIMARY KEY,"
        "  title TEXT,"
        "  subject TEXT,"
        "  source_pdf_path TEXT,"
        "  description TEXT,"
        "  created_at TEXT,"
        "  is_builtin INTEGER DEFAULT 0"
        ");"
    );
    exec_sql(
        "CREATE TABLE IF NOT EXISTS study_chapters ("
        "  id TEXT PRIMARY KEY,"
        "  book_id TEXT,"
        "  sort_order INTEGER,"
        "  title TEXT,"
        "  page_start INTEGER DEFAULT 1,"
        "  page_end INTEGER DEFAULT 1,"
        "  notes_md TEXT DEFAULT ''"
        ");"
    );
    exec_sql("ALTER TABLE study_chapters ADD COLUMN notes_md TEXT DEFAULT '';");
    exec_sql(
        "CREATE TABLE IF NOT EXISTS study_problems ("
        "  id TEXT PRIMARY KEY,"
        "  book_id TEXT,"
        "  chapter_id TEXT,"
        "  sort_order INTEGER,"
        "  display_code TEXT,"
        "  title TEXT,"
        "  kind TEXT,"
        "  difficulty INTEGER DEFAULT 1,"
        "  tags_json TEXT,"
        "  statement_md TEXT,"
        "  input_desc TEXT,"
        "  output_desc TEXT,"
        "  constraints_desc TEXT,"
        "  sample_input TEXT,"
        "  sample_output TEXT,"
        "  hints_json TEXT,"
        "  starter_code TEXT,"
        "  driver_prefix TEXT,"
        "  driver_suffix TEXT,"
        "  solution_code TEXT,"
        "  analysis_md TEXT,"
        "  choices_json TEXT,"
        "  choice_answer TEXT,"
        "  rubric_json TEXT,"
        "  tests_json TEXT,"
        "  source_page INTEGER DEFAULT 0,"
        "  is_template INTEGER DEFAULT 0"
        ");"
    );
    exec_sql(
        "CREATE TABLE IF NOT EXISTS study_submissions ("
        "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "  problem_id TEXT,"
        "  status TEXT,"
        "  language TEXT,"
        "  code TEXT,"
        "  passed_cnt INTEGER DEFAULT 0,"
        "  total_cnt INTEGER DEFAULT 0,"
        "  time_ms REAL DEFAULT 0,"
        "  elapsed_sec INTEGER DEFAULT 0,"
        "  detail_json TEXT,"
        "  created_at TEXT"
        ");"
    );
    exec_sql(
        "CREATE TABLE IF NOT EXISTS study_notes ("
        "  problem_id TEXT PRIMARY KEY,"
        "  status INTEGER DEFAULT 0,"
        "  review_stage INTEGER DEFAULT 0,"
        "  next_review_date TEXT,"
        "  mistake_tags_json TEXT,"
        "  summary_md TEXT,"
        "  pitfall_md TEXT,"
        "  draft_code TEXT,"
        "  favorite INTEGER DEFAULT 0,"
        "  used_hint INTEGER DEFAULT 0,"
        "  saved_template INTEGER DEFAULT 0,"
        "  attempts INTEGER DEFAULT 0,"
        "  updated_at TEXT"
        ");"
    );
    exec_sql(
        "CREATE TABLE IF NOT EXISTS study_daily_plans ("
        "  id INTEGER PRIMARY KEY CHECK (id = 1),"
        "  exam_date TEXT,"
        "  target_school TEXT,"
        "  preset_mode TEXT,"
        "  daily_new_target INTEGER DEFAULT 6,"
        "  daily_review_target INTEGER DEFAULT 4,"
        "  daily_choice_target INTEGER DEFAULT 8,"
        "  active_book_id TEXT,"
        "  link_english_task INTEGER DEFAULT 1,"
        "  link_note_task INTEGER DEFAULT 1"
        ");"
    );
    exec_sql(
        "CREATE TABLE IF NOT EXISTS study_daily_logs ("
        "  log_date TEXT PRIMARY KEY,"
        "  solved_new INTEGER DEFAULT 0,"
        "  solved_review INTEGER DEFAULT 0,"
        "  solved_choice INTEGER DEFAULT 0,"
        "  focus_minutes INTEGER DEFAULT 0,"
        "  submissions_count INTEGER DEFAULT 0"
        ");"
    );
#endif
}

bool StudyManager::init() {
    std::error_code ec;
    fs::path p = utf8_to_path(db_path_);
    if (p.has_parent_path()) fs::create_directories(p.parent_path(), ec);

#ifdef OMNI_USE_SQLITE3
    sqlite3* db = nullptr;
    if (sqlite3_open(db_path_.c_str(), &db) == SQLITE_OK) {
        db_handle_ = db;
        sqlite_ready_ = true;
        init_schema();
        load_from_sqlite();
        if (plan_.exam_date == "2026-12-20" && days_diff_ymd(current_date_str(), plan_.exam_date) <= 0) {
            plan_.exam_date = "2027-12-25";
        }
        seed_builtin_books();
        save_plan_to_sqlite();
        return true;
    }
#endif
    load_fallback_json();
    if (plan_.exam_date == "2026-12-20" && days_diff_ymd(current_date_str(), plan_.exam_date) <= 0) {
        plan_.exam_date = "2027-12-25";
    }
    seed_builtin_books();
    save_fallback_json();
    return true;
}

void StudyManager::seed_builtin_books() {
    std::vector<StudyBook> sbooks;
    std::vector<StudyChapter> schaps;
    std::vector<StudyProblem> sprobs;
    study_seed::seed_all(sbooks, schaps, sprobs);

    std::set<std::string> existing_books;
    for (const auto& b : books_) existing_books.insert(b.id);
    std::set<std::string> existing_chaps;
    for (const auto& c : chapters_) existing_chaps.insert(c.id);
    std::set<std::string> existing_probs;
    for (const auto& p : problems_) existing_probs.insert(p.id);

    for (const auto& b : sbooks) {
        if (existing_books.count(b.id) == 0) {
            books_.push_back(b);
            existing_books.insert(b.id);
            save_book_to_sqlite(b);
        }
    }
    for (const auto& c : schaps) {
        if (existing_chaps.count(c.id) == 0) {
            chapters_.push_back(c);
            existing_chaps.insert(c.id);
            save_chapter_to_sqlite(c);
        } else if (!c.notes_md.empty()) {
            for (auto& ec : chapters_) {
                if (ec.id == c.id && ec.notes_md.empty()) {
                    ec.notes_md = c.notes_md;
                    save_chapter_to_sqlite(ec);
                    break;
                }
            }
        }
    }
    for (const auto& p : sprobs) {
        if (existing_probs.count(p.id) == 0) {
            problems_.push_back(p);
            existing_probs.insert(p.id);
            save_problem_to_sqlite(p);
        }
    }
    if (!books_.empty() && find_book(plan_.active_book_id) == nullptr) {
        plan_.active_book_id = books_.front().id;
    }
}

void StudyManager::load_from_sqlite() {
#ifdef OMNI_USE_SQLITE3
    if (!sqlite_ready_) return;
    sqlite3* db = static_cast<sqlite3*>(db_handle_);
    books_.clear();
    chapters_.clear();
    problems_.clear();
    submissions_.clear();
    notes_.clear();
    daily_logs_.clear();

    sqlite3_stmt* st = nullptr;
    if (sqlite3_prepare_v2(db, "SELECT id,title,subject,source_pdf_path,description,created_at,is_builtin FROM study_books ORDER BY is_builtin DESC, created_at ASC", -1, &st, nullptr) == SQLITE_OK) {
        while (sqlite3_step(st) == SQLITE_ROW) {
            StudyBook b;
            b.id = read_text_col(st, 0);
            b.title = read_text_col(st, 1);
            b.subject = read_text_col(st, 2);
            b.source_pdf_path = read_text_col(st, 3);
            b.description = read_text_col(st, 4);
            b.created_at = read_text_col(st, 5);
            b.is_builtin = sqlite3_column_int(st, 6) != 0;
            books_.push_back(std::move(b));
        }
        sqlite3_finalize(st);
    }

    if (sqlite3_prepare_v2(db, "SELECT id,book_id,sort_order,title,page_start,page_end,notes_md FROM study_chapters ORDER BY book_id, sort_order", -1, &st, nullptr) == SQLITE_OK) {
        while (sqlite3_step(st) == SQLITE_ROW) {
            StudyChapter c;
            c.id = read_text_col(st, 0);
            c.book_id = read_text_col(st, 1);
            c.sort_order = sqlite3_column_int(st, 2);
            c.title = read_text_col(st, 3);
            c.page_start = sqlite3_column_int(st, 4);
            c.page_end = sqlite3_column_int(st, 5);
            c.notes_md = read_text_col(st, 6);
            chapters_.push_back(std::move(c));
        }
        sqlite3_finalize(st);
    }

    if (sqlite3_prepare_v2(db,
        "SELECT id,book_id,chapter_id,sort_order,display_code,title,kind,difficulty,tags_json,"
        "statement_md,input_desc,output_desc,constraints_desc,sample_input,sample_output,"
        "hints_json,starter_code,driver_prefix,driver_suffix,solution_code,analysis_md,"
        "choices_json,choice_answer,rubric_json,tests_json,source_page,is_template "
        "FROM study_problems ORDER BY book_id, chapter_id, sort_order", -1, &st, nullptr) == SQLITE_OK) {
        while (sqlite3_step(st) == SQLITE_ROW) {
            StudyProblem p;
            p.id = read_text_col(st, 0);
            p.book_id = read_text_col(st, 1);
            p.chapter_id = read_text_col(st, 2);
            p.sort_order = sqlite3_column_int(st, 3);
            p.display_code = read_text_col(st, 4);
            p.title = read_text_col(st, 5);
            p.kind = read_text_col(st, 6);
            p.difficulty = sqlite3_column_int(st, 7);
            p.tags_json = read_text_col(st, 8);
            p.statement_md = read_text_col(st, 9);
            p.input_desc = read_text_col(st, 10);
            p.output_desc = read_text_col(st, 11);
            p.constraints_desc = read_text_col(st, 12);
            p.sample_input = read_text_col(st, 13);
            p.sample_output = read_text_col(st, 14);
            p.hints_json = read_text_col(st, 15);
            p.starter_code = read_text_col(st, 16);
            p.driver_prefix = read_text_col(st, 17);
            p.driver_suffix = read_text_col(st, 18);
            p.solution_code = read_text_col(st, 19);
            p.analysis_md = read_text_col(st, 20);
            p.choices_json = read_text_col(st, 21);
            p.choice_answer = read_text_col(st, 22);
            p.rubric_json = read_text_col(st, 23);
            p.tests_json = read_text_col(st, 24);
            p.source_page = sqlite3_column_int(st, 25);
            p.is_template = sqlite3_column_int(st, 26) != 0;
            problems_.push_back(std::move(p));
        }
        sqlite3_finalize(st);
    }

    if (sqlite3_prepare_v2(db,
        "SELECT id,problem_id,status,language,code,passed_cnt,total_cnt,time_ms,elapsed_sec,detail_json,created_at "
        "FROM study_submissions ORDER BY id DESC LIMIT 1000", -1, &st, nullptr) == SQLITE_OK) {
        while (sqlite3_step(st) == SQLITE_ROW) {
            StudySubmission s;
            s.id = sqlite3_column_int(st, 0);
            s.problem_id = read_text_col(st, 1);
            s.status = read_text_col(st, 2);
            s.language = read_text_col(st, 3);
            s.code = read_text_col(st, 4);
            s.passed_cnt = sqlite3_column_int(st, 5);
            s.total_cnt = sqlite3_column_int(st, 6);
            s.time_ms = sqlite3_column_double(st, 7);
            s.elapsed_sec = sqlite3_column_int(st, 8);
            s.detail_json = read_text_col(st, 9);
            s.created_at = read_text_col(st, 10);
            if (s.id >= next_sub_id_) next_sub_id_ = s.id + 1;
            submissions_.push_back(std::move(s));
        }
        sqlite3_finalize(st);
    }

    if (sqlite3_prepare_v2(db,
        "SELECT problem_id,status,review_stage,next_review_date,mistake_tags_json,summary_md,pitfall_md,"
        "draft_code,favorite,used_hint,saved_template,attempts,updated_at FROM study_notes", -1, &st, nullptr) == SQLITE_OK) {
        while (sqlite3_step(st) == SQLITE_ROW) {
            StudyNote n;
            n.problem_id = read_text_col(st, 0);
            n.status = sqlite3_column_int(st, 1);
            n.review_stage = sqlite3_column_int(st, 2);
            n.next_review_date = read_text_col(st, 3);
            n.mistake_tags_json = read_text_col(st, 4);
            n.summary_md = read_text_col(st, 5);
            n.pitfall_md = read_text_col(st, 6);
            n.draft_code = read_text_col(st, 7);
            n.favorite = sqlite3_column_int(st, 8) != 0;
            n.used_hint = sqlite3_column_int(st, 9) != 0;
            n.saved_template = sqlite3_column_int(st, 10) != 0;
            n.attempts = sqlite3_column_int(st, 11);
            n.updated_at = read_text_col(st, 12);
            notes_.push_back(std::move(n));
        }
        sqlite3_finalize(st);
    }

    if (sqlite3_prepare_v2(db,
        "SELECT exam_date,target_school,preset_mode,daily_new_target,daily_review_target,daily_choice_target,"
        "active_book_id,link_english_task,link_note_task FROM study_daily_plans WHERE id=1", -1, &st, nullptr) == SQLITE_OK) {
        if (sqlite3_step(st) == SQLITE_ROW) {
            plan_.exam_date = read_text_col(st, 0);
            plan_.target_school = read_text_col(st, 1);
            plan_.preset_mode = read_text_col(st, 2);
            plan_.daily_new_target = sqlite3_column_int(st, 3);
            plan_.daily_review_target = sqlite3_column_int(st, 4);
            plan_.daily_choice_target = sqlite3_column_int(st, 5);
            plan_.active_book_id = read_text_col(st, 6);
            plan_.link_english_task = sqlite3_column_int(st, 7) != 0;
            plan_.link_note_task = sqlite3_column_int(st, 8) != 0;
        }
        sqlite3_finalize(st);
    }

    if (sqlite3_prepare_v2(db,
        "SELECT log_date,solved_new,solved_review,solved_choice,focus_minutes,submissions_count "
        "FROM study_daily_logs ORDER BY log_date ASC", -1, &st, nullptr) == SQLITE_OK) {
        while (sqlite3_step(st) == SQLITE_ROW) {
            StudyDailyLog l;
            l.log_date = read_text_col(st, 0);
            l.solved_new = sqlite3_column_int(st, 1);
            l.solved_review = sqlite3_column_int(st, 2);
            l.solved_choice = sqlite3_column_int(st, 3);
            l.focus_minutes = sqlite3_column_int(st, 4);
            l.submissions_count = sqlite3_column_int(st, 5);
            daily_logs_.push_back(std::move(l));
        }
        sqlite3_finalize(st);
    }
#endif
}

void StudyManager::save_book_to_sqlite(const StudyBook& b) {
#ifdef OMNI_USE_SQLITE3
    if (!sqlite_ready_) return;
    sqlite3_stmt* st = nullptr;
    if (sqlite3_prepare_v2(static_cast<sqlite3*>(db_handle_),
        "INSERT OR REPLACE INTO study_books (id,title,subject,source_pdf_path,description,created_at,is_builtin) "
        "VALUES (?,?,?,?,?,?,?)", -1, &st, nullptr) == SQLITE_OK) {
        bind_text_col(st, 1, b.id);
        bind_text_col(st, 2, b.title);
        bind_text_col(st, 3, b.subject);
        bind_text_col(st, 4, b.source_pdf_path);
        bind_text_col(st, 5, b.description);
        bind_text_col(st, 6, b.created_at);
        sqlite3_bind_int(st, 7, b.is_builtin ? 1 : 0);
        sqlite3_step(st);
        sqlite3_finalize(st);
    }
#else
    (void)b;
#endif
}

void StudyManager::save_chapter_to_sqlite(const StudyChapter& c) {
#ifdef OMNI_USE_SQLITE3
    if (!sqlite_ready_) return;
    sqlite3_stmt* st = nullptr;
    if (sqlite3_prepare_v2(static_cast<sqlite3*>(db_handle_),
        "INSERT OR REPLACE INTO study_chapters (id,book_id,sort_order,title,page_start,page_end,notes_md) "
        "VALUES (?,?,?,?,?,?,?)", -1, &st, nullptr) == SQLITE_OK) {
        bind_text_col(st, 1, c.id);
        bind_text_col(st, 2, c.book_id);
        sqlite3_bind_int(st, 3, c.sort_order);
        bind_text_col(st, 4, c.title);
        sqlite3_bind_int(st, 5, c.page_start);
        sqlite3_bind_int(st, 6, c.page_end);
        bind_text_col(st, 7, c.notes_md);
        sqlite3_step(st);
        sqlite3_finalize(st);
    }
#else
    (void)c;
#endif
}

void StudyManager::save_problem_to_sqlite(const StudyProblem& p) {
#ifdef OMNI_USE_SQLITE3
    if (!sqlite_ready_) return;
    sqlite3_stmt* st = nullptr;
    if (sqlite3_prepare_v2(static_cast<sqlite3*>(db_handle_),
        "INSERT OR REPLACE INTO study_problems ("
        "id,book_id,chapter_id,sort_order,display_code,title,kind,difficulty,tags_json,"
        "statement_md,input_desc,output_desc,constraints_desc,sample_input,sample_output,"
        "hints_json,starter_code,driver_prefix,driver_suffix,solution_code,analysis_md,"
        "choices_json,choice_answer,rubric_json,tests_json,source_page,is_template"
        ") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", -1, &st, nullptr) == SQLITE_OK) {
        bind_text_col(st, 1, p.id);
        bind_text_col(st, 2, p.book_id);
        bind_text_col(st, 3, p.chapter_id);
        sqlite3_bind_int(st, 4, p.sort_order);
        bind_text_col(st, 5, p.display_code);
        bind_text_col(st, 6, p.title);
        bind_text_col(st, 7, p.kind);
        sqlite3_bind_int(st, 8, p.difficulty);
        bind_text_col(st, 9, p.tags_json);
        bind_text_col(st, 10, p.statement_md);
        bind_text_col(st, 11, p.input_desc);
        bind_text_col(st, 12, p.output_desc);
        bind_text_col(st, 13, p.constraints_desc);
        bind_text_col(st, 14, p.sample_input);
        bind_text_col(st, 15, p.sample_output);
        bind_text_col(st, 16, p.hints_json);
        bind_text_col(st, 17, p.starter_code);
        bind_text_col(st, 18, p.driver_prefix);
        bind_text_col(st, 19, p.driver_suffix);
        bind_text_col(st, 20, p.solution_code);
        bind_text_col(st, 21, p.analysis_md);
        bind_text_col(st, 22, p.choices_json);
        bind_text_col(st, 23, p.choice_answer);
        bind_text_col(st, 24, p.rubric_json);
        bind_text_col(st, 25, p.tests_json);
        sqlite3_bind_int(st, 26, p.source_page);
        sqlite3_bind_int(st, 27, p.is_template ? 1 : 0);
        sqlite3_step(st);
        sqlite3_finalize(st);
    }
#else
    (void)p;
#endif
}

void StudyManager::save_note_to_sqlite(const StudyNote& n) {
#ifdef OMNI_USE_SQLITE3
    if (!sqlite_ready_) return;
    sqlite3_stmt* st = nullptr;
    if (sqlite3_prepare_v2(static_cast<sqlite3*>(db_handle_),
        "INSERT OR REPLACE INTO study_notes ("
        "problem_id,status,review_stage,next_review_date,mistake_tags_json,summary_md,pitfall_md,"
        "draft_code,favorite,used_hint,saved_template,attempts,updated_at"
        ") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", -1, &st, nullptr) == SQLITE_OK) {
        bind_text_col(st, 1, n.problem_id);
        sqlite3_bind_int(st, 2, n.status);
        sqlite3_bind_int(st, 3, n.review_stage);
        bind_text_col(st, 4, n.next_review_date);
        bind_text_col(st, 5, n.mistake_tags_json);
        bind_text_col(st, 6, n.summary_md);
        bind_text_col(st, 7, n.pitfall_md);
        bind_text_col(st, 8, n.draft_code);
        sqlite3_bind_int(st, 9, n.favorite ? 1 : 0);
        sqlite3_bind_int(st, 10, n.used_hint ? 1 : 0);
        sqlite3_bind_int(st, 11, n.saved_template ? 1 : 0);
        sqlite3_bind_int(st, 12, n.attempts);
        bind_text_col(st, 13, n.updated_at);
        sqlite3_step(st);
        sqlite3_finalize(st);
    }
#else
    (void)n;
#endif
}

void StudyManager::save_submission_to_sqlite(StudySubmission& s) {
#ifdef OMNI_USE_SQLITE3
    if (!sqlite_ready_) return;
    sqlite3* db = static_cast<sqlite3*>(db_handle_);
    sqlite3_stmt* st = nullptr;
    if (sqlite3_prepare_v2(db,
        "INSERT INTO study_submissions ("
        "problem_id,status,language,code,passed_cnt,total_cnt,time_ms,elapsed_sec,detail_json,created_at"
        ") VALUES (?,?,?,?,?,?,?,?,?,?)", -1, &st, nullptr) == SQLITE_OK) {
        bind_text_col(st, 1, s.problem_id);
        bind_text_col(st, 2, s.status);
        bind_text_col(st, 3, s.language);
        bind_text_col(st, 4, s.code);
        sqlite3_bind_int(st, 5, s.passed_cnt);
        sqlite3_bind_int(st, 6, s.total_cnt);
        sqlite3_bind_double(st, 7, s.time_ms);
        sqlite3_bind_int(st, 8, s.elapsed_sec);
        bind_text_col(st, 9, s.detail_json);
        bind_text_col(st, 10, s.created_at);
        sqlite3_step(st);
        sqlite3_finalize(st);
        s.id = static_cast<int>(sqlite3_last_insert_rowid(db));
        if (s.id >= next_sub_id_) next_sub_id_ = s.id + 1;
    }
#else
    s.id = next_sub_id_++;
#endif
}

void StudyManager::save_plan_to_sqlite() {
#ifdef OMNI_USE_SQLITE3
    if (!sqlite_ready_) return;
    sqlite3_stmt* st = nullptr;
    if (sqlite3_prepare_v2(static_cast<sqlite3*>(db_handle_),
        "INSERT OR REPLACE INTO study_daily_plans ("
        "id,exam_date,target_school,preset_mode,daily_new_target,daily_review_target,daily_choice_target,"
        "active_book_id,link_english_task,link_note_task"
        ") VALUES (1,?,?,?,?,?,?,?,?,?)", -1, &st, nullptr) == SQLITE_OK) {
        bind_text_col(st, 1, plan_.exam_date);
        bind_text_col(st, 2, plan_.target_school);
        bind_text_col(st, 3, plan_.preset_mode);
        sqlite3_bind_int(st, 4, plan_.daily_new_target);
        sqlite3_bind_int(st, 5, plan_.daily_review_target);
        sqlite3_bind_int(st, 6, plan_.daily_choice_target);
        bind_text_col(st, 7, plan_.active_book_id);
        sqlite3_bind_int(st, 8, plan_.link_english_task ? 1 : 0);
        sqlite3_bind_int(st, 9, plan_.link_note_task ? 1 : 0);
        sqlite3_step(st);
        sqlite3_finalize(st);
    }
#endif
}

void StudyManager::save_daily_log_to_sqlite(const StudyDailyLog& l) {
#ifdef OMNI_USE_SQLITE3
    if (!sqlite_ready_) return;
    sqlite3_stmt* st = nullptr;
    if (sqlite3_prepare_v2(static_cast<sqlite3*>(db_handle_),
        "INSERT OR REPLACE INTO study_daily_logs ("
        "log_date,solved_new,solved_review,solved_choice,focus_minutes,submissions_count"
        ") VALUES (?,?,?,?,?,?)", -1, &st, nullptr) == SQLITE_OK) {
        bind_text_col(st, 1, l.log_date);
        sqlite3_bind_int(st, 2, l.solved_new);
        sqlite3_bind_int(st, 3, l.solved_review);
        sqlite3_bind_int(st, 4, l.solved_choice);
        sqlite3_bind_int(st, 5, l.focus_minutes);
        sqlite3_bind_int(st, 6, l.submissions_count);
        sqlite3_step(st);
        sqlite3_finalize(st);
    }
#else
    (void)l;
#endif
}

void StudyManager::load_fallback_json() {
    std::string raw;
    if (!read_file_utf8(fallback_path_, raw) || raw.empty()) return;
    JsonValue root;
    if (!JsonValue::parse(raw, root) || !root.is_object()) return;

    books_.clear();
    chapters_.clear();
    problems_.clear();
    submissions_.clear();
    notes_.clear();
    daily_logs_.clear();

    if (root.get("books").is_array()) {
        for (const auto& v : root.get("books").arr_val) {
            StudyBook b;
            b.id = v.get("id").as_string();
            b.title = v.get("title").as_string();
            b.subject = v.get("subject").as_string();
            b.source_pdf_path = v.get("source_pdf_path").as_string();
            b.description = v.get("description").as_string();
            b.created_at = v.get("created_at").as_string();
            b.is_builtin = v.get("is_builtin").as_bool(false);
            if (!b.id.empty()) books_.push_back(std::move(b));
        }
    }
    if (root.get("chapters").is_array()) {
        for (const auto& v : root.get("chapters").arr_val) {
            StudyChapter c;
            c.id = v.get("id").as_string();
            c.book_id = v.get("book_id").as_string();
            c.sort_order = v.get("sort_order").as_int();
            c.title = v.get("title").as_string();
            c.page_start = v.get("page_start").as_int(1);
            c.page_end = v.get("page_end").as_int(1);
            c.notes_md = v.get("notes_md").as_string();
            if (!c.id.empty()) chapters_.push_back(std::move(c));
        }
    }
    if (root.get("problems").is_array()) {
        for (const auto& v : root.get("problems").arr_val) {
            StudyProblem p;
            p.id = v.get("id").as_string();
            p.book_id = v.get("book_id").as_string();
            p.chapter_id = v.get("chapter_id").as_string();
            p.sort_order = v.get("sort_order").as_int();
            p.display_code = v.get("display_code").as_string();
            p.title = v.get("title").as_string();
            p.kind = v.get("kind").as_string("coding_full");
            p.difficulty = v.get("difficulty").as_int(1);
            p.tags_json = v.get("tags_json").as_string("[]");
            p.statement_md = v.get("statement_md").as_string();
            p.input_desc = v.get("input_desc").as_string();
            p.output_desc = v.get("output_desc").as_string();
            p.constraints_desc = v.get("constraints_desc").as_string();
            p.sample_input = v.get("sample_input").as_string();
            p.sample_output = v.get("sample_output").as_string();
            p.hints_json = v.get("hints_json").as_string("[]");
            p.starter_code = v.get("starter_code").as_string();
            p.driver_prefix = v.get("driver_prefix").as_string();
            p.driver_suffix = v.get("driver_suffix").as_string();
            p.solution_code = v.get("solution_code").as_string();
            p.analysis_md = v.get("analysis_md").as_string();
            p.choices_json = v.get("choices_json").as_string("[]");
            p.choice_answer = v.get("choice_answer").as_string();
            p.rubric_json = v.get("rubric_json").as_string("[]");
            p.tests_json = v.get("tests_json").as_string("[]");
            p.source_page = v.get("source_page").as_int(0);
            p.is_template = v.get("is_template").as_bool(false);
            if (!p.id.empty()) problems_.push_back(std::move(p));
        }
    }
    if (root.get("submissions").is_array()) {
        for (const auto& v : root.get("submissions").arr_val) {
            StudySubmission s;
            s.id = v.get("id").as_int();
            s.problem_id = v.get("problem_id").as_string();
            s.status = v.get("status").as_string();
            s.language = v.get("language").as_string();
            s.code = v.get("code").as_string();
            s.passed_cnt = v.get("passed_cnt").as_int();
            s.total_cnt = v.get("total_cnt").as_int();
            s.time_ms = v.get("time_ms").as_double();
            s.elapsed_sec = v.get("elapsed_sec").as_int();
            s.detail_json = v.get("detail_json").as_string("[]");
            s.created_at = v.get("created_at").as_string();
            if (s.id >= next_sub_id_) next_sub_id_ = s.id + 1;
            submissions_.push_back(std::move(s));
        }
    }
    if (root.get("notes").is_array()) {
        for (const auto& v : root.get("notes").arr_val) {
            StudyNote n;
            n.problem_id = v.get("problem_id").as_string();
            n.status = v.get("status").as_int();
            n.review_stage = v.get("review_stage").as_int();
            n.next_review_date = v.get("next_review_date").as_string();
            n.mistake_tags_json = v.get("mistake_tags_json").as_string("[]");
            n.summary_md = v.get("summary_md").as_string();
            n.pitfall_md = v.get("pitfall_md").as_string();
            n.draft_code = v.get("draft_code").as_string();
            n.favorite = v.get("favorite").as_bool(false);
            n.used_hint = v.get("used_hint").as_bool(false);
            n.saved_template = v.get("saved_template").as_bool(false);
            n.attempts = v.get("attempts").as_int();
            n.updated_at = v.get("updated_at").as_string();
            if (!n.problem_id.empty()) notes_.push_back(std::move(n));
        }
    }
    if (root.get("plan").is_object()) {
        const auto& pl = root.get("plan");
        plan_.exam_date = pl.get("exam_date").as_string(plan_.exam_date);
        plan_.target_school = pl.get("target_school").as_string(plan_.target_school);
        plan_.preset_mode = pl.get("preset_mode").as_string(plan_.preset_mode);
        plan_.daily_new_target = pl.get("daily_new_target").as_int(plan_.daily_new_target);
        plan_.daily_review_target = pl.get("daily_review_target").as_int(plan_.daily_review_target);
        plan_.daily_choice_target = pl.get("daily_choice_target").as_int(plan_.daily_choice_target);
        plan_.active_book_id = pl.get("active_book_id").as_string(plan_.active_book_id);
        plan_.link_english_task = pl.get("link_english_task").as_bool(true);
        plan_.link_note_task = pl.get("link_note_task").as_bool(true);
    }
    if (root.get("daily_logs").is_array()) {
        for (const auto& v : root.get("daily_logs").arr_val) {
            StudyDailyLog l;
            l.log_date = v.get("log_date").as_string();
            l.solved_new = v.get("solved_new").as_int();
            l.solved_review = v.get("solved_review").as_int();
            l.solved_choice = v.get("solved_choice").as_int();
            l.focus_minutes = v.get("focus_minutes").as_int();
            l.submissions_count = v.get("submissions_count").as_int();
            if (!l.log_date.empty()) daily_logs_.push_back(std::move(l));
        }
    }
}

void StudyManager::save_fallback_json() const {
    if (sqlite_ready_) return;
    JsonValue root = JsonValue::make_object();

    JsonValue jbooks = JsonValue::make_array();
    for (const auto& b : books_) {
        JsonValue o = JsonValue::make_object();
        o["id"] = b.id;
        o["title"] = b.title;
        o["subject"] = b.subject;
        o["source_pdf_path"] = b.source_pdf_path;
        o["description"] = b.description;
        o["created_at"] = b.created_at;
        o["is_builtin"] = b.is_builtin;
        jbooks.push_back(std::move(o));
    }
    root["books"] = std::move(jbooks);

    JsonValue jchaps = JsonValue::make_array();
    for (const auto& c : chapters_) {
        JsonValue o = JsonValue::make_object();
        o["id"] = c.id;
        o["book_id"] = c.book_id;
        o["sort_order"] = c.sort_order;
        o["title"] = c.title;
        o["page_start"] = c.page_start;
        o["page_end"] = c.page_end;
        o["notes_md"] = c.notes_md;
        jchaps.push_back(std::move(o));
    }
    root["chapters"] = std::move(jchaps);

    JsonValue jprobs = JsonValue::make_array();
    for (const auto& p : problems_) {
        JsonValue o = JsonValue::make_object();
        o["id"] = p.id;
        o["book_id"] = p.book_id;
        o["chapter_id"] = p.chapter_id;
        o["sort_order"] = p.sort_order;
        o["display_code"] = p.display_code;
        o["title"] = p.title;
        o["kind"] = p.kind;
        o["difficulty"] = p.difficulty;
        o["tags_json"] = p.tags_json;
        o["statement_md"] = p.statement_md;
        o["input_desc"] = p.input_desc;
        o["output_desc"] = p.output_desc;
        o["constraints_desc"] = p.constraints_desc;
        o["sample_input"] = p.sample_input;
        o["sample_output"] = p.sample_output;
        o["hints_json"] = p.hints_json;
        o["starter_code"] = p.starter_code;
        o["driver_prefix"] = p.driver_prefix;
        o["driver_suffix"] = p.driver_suffix;
        o["solution_code"] = p.solution_code;
        o["analysis_md"] = p.analysis_md;
        o["choices_json"] = p.choices_json;
        o["choice_answer"] = p.choice_answer;
        o["rubric_json"] = p.rubric_json;
        o["tests_json"] = p.tests_json;
        o["source_page"] = p.source_page;
        o["is_template"] = p.is_template;
        jprobs.push_back(std::move(o));
    }
    root["problems"] = std::move(jprobs);

    JsonValue jsubs = JsonValue::make_array();
    size_t limit = std::min<size_t>(submissions_.size(), 500);
    for (size_t i = 0; i < limit; ++i) {
        const auto& s = submissions_[i];
        JsonValue o = JsonValue::make_object();
        o["id"] = s.id;
        o["problem_id"] = s.problem_id;
        o["status"] = s.status;
        o["language"] = s.language;
        o["code"] = s.code;
        o["passed_cnt"] = s.passed_cnt;
        o["total_cnt"] = s.total_cnt;
        o["time_ms"] = s.time_ms;
        o["elapsed_sec"] = s.elapsed_sec;
        o["detail_json"] = s.detail_json;
        o["created_at"] = s.created_at;
        jsubs.push_back(std::move(o));
    }
    root["submissions"] = std::move(jsubs);

    JsonValue jnotes = JsonValue::make_array();
    for (const auto& n : notes_) {
        JsonValue o = JsonValue::make_object();
        o["problem_id"] = n.problem_id;
        o["status"] = n.status;
        o["review_stage"] = n.review_stage;
        o["next_review_date"] = n.next_review_date;
        o["mistake_tags_json"] = n.mistake_tags_json;
        o["summary_md"] = n.summary_md;
        o["pitfall_md"] = n.pitfall_md;
        o["draft_code"] = n.draft_code;
        o["favorite"] = n.favorite;
        o["used_hint"] = n.used_hint;
        o["saved_template"] = n.saved_template;
        o["attempts"] = n.attempts;
        o["updated_at"] = n.updated_at;
        jnotes.push_back(std::move(o));
    }
    root["notes"] = std::move(jnotes);

    JsonValue pl = JsonValue::make_object();
    pl["exam_date"] = plan_.exam_date;
    pl["target_school"] = plan_.target_school;
    pl["preset_mode"] = plan_.preset_mode;
    pl["daily_new_target"] = plan_.daily_new_target;
    pl["daily_review_target"] = plan_.daily_review_target;
    pl["daily_choice_target"] = plan_.daily_choice_target;
    pl["active_book_id"] = plan_.active_book_id;
    pl["link_english_task"] = plan_.link_english_task;
    pl["link_note_task"] = plan_.link_note_task;
    root["plan"] = std::move(pl);

    JsonValue jlogs = JsonValue::make_array();
    for (const auto& l : daily_logs_) {
        JsonValue o = JsonValue::make_object();
        o["log_date"] = l.log_date;
        o["solved_new"] = l.solved_new;
        o["solved_review"] = l.solved_review;
        o["solved_choice"] = l.solved_choice;
        o["focus_minutes"] = l.focus_minutes;
        o["submissions_count"] = l.submissions_count;
        jlogs.push_back(std::move(o));
    }
    root["daily_logs"] = std::move(jlogs);

    write_file_utf8(fallback_path_, root.dump(2));
}

StudyNote& StudyManager::ensure_note_mut(const std::string& problem_id) {
    for (auto& n : notes_) {
        if (n.problem_id == problem_id) return n;
    }
    StudyNote n;
    n.problem_id = problem_id;
    n.mistake_tags_json = "[]";
    notes_.push_back(std::move(n));
    return notes_.back();
}

const StudyNote* StudyManager::find_note(const std::string& problem_id) const {
    for (const auto& n : notes_) {
        if (n.problem_id == problem_id) return &n;
    }
    return nullptr;
}

StudyDailyLog& StudyManager::ensure_daily_log_mut(const std::string& ymd) {
    for (auto& l : daily_logs_) {
        if (l.log_date == ymd) return l;
    }
    StudyDailyLog l;
    l.log_date = ymd;
    daily_logs_.push_back(std::move(l));
    return daily_logs_.back();
}

const StudyDailyLog* StudyManager::find_daily_log(const std::string& ymd) const {
    for (const auto& l : daily_logs_) {
        if (l.log_date == ymd) return &l;
    }
    return nullptr;
}

const StudyProblem* StudyManager::find_problem(const std::string& problem_id) const {
    for (const auto& p : problems_) {
        if (p.id == problem_id) return &p;
    }
    return nullptr;
}

const StudyBook* StudyManager::find_book(const std::string& book_id) const {
    for (const auto& b : books_) {
        if (b.id == book_id) return &b;
    }
    return nullptr;
}

const StudyChapter* StudyManager::find_chapter(const std::string& chapter_id) const {
    for (const auto& c : chapters_) {
        if (c.id == chapter_id) return &c;
    }
    return nullptr;
}

int StudyManager::today_completed_count(const std::string& today_override) const {
    std::string today = today_override.empty() ? current_date_str() : today_override;
    const StudyDailyLog* log = find_daily_log(today);
    if (!log) return 0;
    return log->solved_new + log->solved_review + log->solved_choice;
}

void StudyManager::apply_spaced_repetition(StudyNote& note, const std::string& status, bool used_hint, const std::string& today) {
    static const int kIntervals[5] = {1, 2, 5, 10, 0};
    bool is_pass = (status == "AC" || status == "SELF_OK");
    if (is_pass) {
        note.status = 2;
        if (used_hint || note.used_hint) {
            note.review_stage = std::max(note.review_stage, 0);
            note.next_review_date = add_days_str(today, 1);
            note.used_hint = true;
        } else {
            int next_stage = std::min(note.review_stage + 1, 4);
            note.review_stage = next_stage;
            int wait_days = kIntervals[next_stage];
            if (wait_days > 0) {
                note.next_review_date = add_days_str(today, wait_days);
            } else {
                note.next_review_date.clear();
            }
        }
    } else if (status == "WA" || status == "TLE" || status == "CE" || status == "RE" || status == "SELF_REVIEW") {
        note.status = 1;
        note.review_stage = 0;
        note.next_review_date = add_days_str(today, 1);
    }
    note.updated_at = current_timestamp_str();
}

JsonValue StudyManager::problem_to_summary_json(const StudyProblem& p) const {
    const StudyNote* n = find_note(p.id);
    const StudyBook* b = find_book(p.book_id);
    const StudyChapter* c = find_chapter(p.chapter_id);

    JsonValue o = JsonValue::make_object();
    o["id"] = p.id;
    o["book_id"] = p.book_id;
    o["book_title"] = b ? b->title : "";
    o["chapter_id"] = p.chapter_id;
    o["chapter_title"] = c ? c->title : "";
    o["sort_order"] = p.sort_order;
    o["display_code"] = p.display_code;
    o["title"] = p.title;
    o["kind"] = p.kind;
    o["kind_label"] = kind_label_zh(p.kind);
    o["difficulty"] = p.difficulty;
    o["tags"] = parse_json_array_or_empty(p.tags_json);
    o["source_page"] = p.source_page;
    o["is_template"] = p.is_template || (n && n->saved_template);
    o["status"] = n ? n->status : 0;
    o["review_stage"] = n ? n->review_stage : 0;
    o["next_review_date"] = n ? n->next_review_date : "";
    o["favorite"] = n ? n->favorite : false;
    o["attempts"] = n ? n->attempts : 0;
    o["has_note"] = n ? (!n->summary_md.empty() || !n->pitfall_md.empty()) : false;
    o["mistake_tags"] = n ? parse_json_array_or_empty(n->mistake_tags_json) : JsonValue::make_array();
    return o;
}

JsonValue StudyManager::problem_to_full_json(const StudyProblem& p) const {
    JsonValue o = problem_to_summary_json(p);
    o["statement_md"] = p.statement_md;
    o["input_desc"] = p.input_desc;
    o["output_desc"] = p.output_desc;
    o["constraints_desc"] = p.constraints_desc;
    o["sample_input"] = p.sample_input;
    o["sample_output"] = p.sample_output;
    o["hints"] = parse_json_array_or_empty(p.hints_json);
    o["starter_code"] = p.starter_code;
    o["driver_prefix"] = p.driver_prefix;
    o["driver_suffix"] = p.driver_suffix;
    o["solution_code"] = p.solution_code;
    o["analysis_md"] = p.analysis_md;
    o["choices"] = parse_json_array_or_empty(p.choices_json);
    o["choice_answer"] = p.choice_answer;
    o["rubric"] = parse_json_array_or_empty(p.rubric_json);
    o["tests"] = parse_json_array_or_empty(p.tests_json);

    const StudyNote* n = find_note(p.id);
    JsonValue note_o = JsonValue::make_object();
    if (n) {
        note_o["status"] = n->status;
        note_o["review_stage"] = n->review_stage;
        note_o["next_review_date"] = n->next_review_date;
        note_o["mistake_tags"] = parse_json_array_or_empty(n->mistake_tags_json);
        note_o["summary_md"] = n->summary_md;
        note_o["pitfall_md"] = n->pitfall_md;
        note_o["draft_code"] = n->draft_code;
        note_o["favorite"] = n->favorite;
        note_o["used_hint"] = n->used_hint;
        note_o["saved_template"] = n->saved_template;
        note_o["attempts"] = n->attempts;
        note_o["updated_at"] = n->updated_at;
    } else {
        note_o["status"] = 0;
        note_o["review_stage"] = 0;
        note_o["next_review_date"] = "";
        note_o["mistake_tags"] = JsonValue::make_array();
        note_o["summary_md"] = "";
        note_o["pitfall_md"] = "";
        note_o["draft_code"] = "";
        note_o["favorite"] = false;
        note_o["used_hint"] = false;
        note_o["saved_template"] = false;
        note_o["attempts"] = 0;
        note_o["updated_at"] = "";
    }
    o["note"] = std::move(note_o);

    JsonValue subs = JsonValue::make_array();
    int cnt = 0;
    for (const auto& s : submissions_) {
        if (s.problem_id != p.id) continue;
        JsonValue so = JsonValue::make_object();
        so["id"] = s.id;
        so["status"] = s.status;
        so["status_label"] = status_label_zh(s.status);
        so["language"] = s.language;
        so["code"] = s.code;
        so["passed_cnt"] = s.passed_cnt;
        so["total_cnt"] = s.total_cnt;
        so["time_ms"] = s.time_ms;
        so["elapsed_sec"] = s.elapsed_sec;
        so["cases"] = parse_json_array_or_empty(s.detail_json);
        so["created_at"] = s.created_at;
        subs.push_back(std::move(so));
        if (++cnt >= 20) break;
    }
    o["submissions"] = std::move(subs);
    return o;
}

JsonValue StudyManager::get_books() const {
    JsonValue arr = JsonValue::make_array();
    for (const auto& b : books_) {
        JsonValue bo = JsonValue::make_object();
        bo["id"] = b.id;
        bo["title"] = b.title;
        bo["subject"] = b.subject;
        bo["source_pdf_path"] = b.source_pdf_path;
        bo["description"] = b.description;
        bo["created_at"] = b.created_at;
        bo["is_builtin"] = b.is_builtin;

        int book_total = 0;
        int book_done = 0;
        int book_review = 0;
        JsonValue jchaps = JsonValue::make_array();
        for (const auto& c : chapters_) {
            if (c.book_id != b.id) continue;
            int ct = 0, cd = 0, cr = 0;
            for (const auto& p : problems_) {
                if (p.book_id == b.id && p.chapter_id == c.id) {
                    ++ct;
                    const StudyNote* n = find_note(p.id);
                    if (n && n->status == 2) ++cd;
                    else if (n && n->status == 1) ++cr;
                }
            }
            book_total += ct;
            book_done += cd;
            book_review += cr;
            JsonValue co = JsonValue::make_object();
            co["id"] = c.id;
            co["book_id"] = c.book_id;
            co["sort_order"] = c.sort_order;
            co["title"] = c.title;
            co["page_start"] = c.page_start;
            co["page_end"] = c.page_end;
            co["notes_md"] = c.notes_md;
            co["has_notes"] = !trim_copy(c.notes_md).empty();
            co["total_count"] = ct;
            co["done_count"] = cd;
            co["review_count"] = cr;
            jchaps.push_back(std::move(co));
        }
        bo["total_count"] = book_total;
        bo["done_count"] = book_done;
        bo["review_count"] = book_review;
        bo["chapters"] = std::move(jchaps);
        arr.push_back(std::move(bo));
    }
    return arr;
}

bool StudyManager::delete_book(const std::string& book_id, std::string* err) {
    auto it = std::find_if(books_.begin(), books_.end(), [&](const StudyBook& b) { return b.id == book_id; });
    if (it == books_.end()) {
        if (err) *err = "未找到指定书籍";
        return false;
    }
    if (it->is_builtin) {
        if (err) *err = "内置精选题库不支持删除";
        return false;
    }

    std::set<std::string> removed_probs;
    for (const auto& p : problems_) {
        if (p.book_id == book_id) removed_probs.insert(p.id);
    }

    books_.erase(it);
    chapters_.erase(std::remove_if(chapters_.begin(), chapters_.end(),
        [&](const StudyChapter& c) { return c.book_id == book_id; }), chapters_.end());
    problems_.erase(std::remove_if(problems_.begin(), problems_.end(),
        [&](const StudyProblem& p) { return p.book_id == book_id; }), problems_.end());
    notes_.erase(std::remove_if(notes_.begin(), notes_.end(),
        [&](const StudyNote& n) { return removed_probs.count(n.problem_id) > 0; }), notes_.end());
    submissions_.erase(std::remove_if(submissions_.begin(), submissions_.end(),
        [&](const StudySubmission& s) { return removed_probs.count(s.problem_id) > 0; }), submissions_.end());

#ifdef OMNI_USE_SQLITE3
    if (sqlite_ready_) {
        sqlite3* db = static_cast<sqlite3*>(db_handle_);
        auto del_by_book = [&](const char* sql) {
            sqlite3_stmt* st = nullptr;
            if (sqlite3_prepare_v2(db, sql, -1, &st, nullptr) == SQLITE_OK) {
                bind_text_col(st, 1, book_id);
                sqlite3_step(st);
                sqlite3_finalize(st);
            }
        };
        del_by_book("DELETE FROM study_notes WHERE problem_id IN (SELECT id FROM study_problems WHERE book_id=?)");
        del_by_book("DELETE FROM study_submissions WHERE problem_id IN (SELECT id FROM study_problems WHERE book_id=?)");
        del_by_book("DELETE FROM study_problems WHERE book_id=?");
        del_by_book("DELETE FROM study_chapters WHERE book_id=?");
        del_by_book("DELETE FROM study_books WHERE id=?");
    }
#endif
    if (plan_.active_book_id == book_id && !books_.empty()) {
        plan_.active_book_id = books_.front().id;
        save_plan_to_sqlite();
    }
    save_fallback_json();
    return true;
}

bool StudyManager::update_plan(const JsonValue& plan_json, std::string* err) {
    if (!plan_json.is_object()) {
        if (err) *err = "计划参数格式无效";
        return false;
    }
    if (plan_json.has("exam_date")) plan_.exam_date = trim_copy(plan_json.get("exam_date").as_string(plan_.exam_date));
    if (plan_json.has("target_school")) plan_.target_school = trim_copy(plan_json.get("target_school").as_string(plan_.target_school));
    if (plan_json.has("preset_mode")) {
        std::string mode = plan_json.get("preset_mode").as_string(plan_.preset_mode);
        if (mode == "foundation" || mode == "intensive" || mode == "sprint" || mode == "custom") {
            plan_.preset_mode = mode;
            if (mode != "custom") apply_preset_targets(plan_);
        }
    }
    if (plan_.preset_mode == "custom" || plan_json.has("daily_new_target")) {
        int v = plan_json.get("daily_new_target").as_int(plan_.daily_new_target);
        plan_.daily_new_target = std::max(0, std::min(50, v));
    }
    if (plan_.preset_mode == "custom" || plan_json.has("daily_review_target")) {
        int v = plan_json.get("daily_review_target").as_int(plan_.daily_review_target);
        plan_.daily_review_target = std::max(0, std::min(50, v));
    }
    if (plan_.preset_mode == "custom" || plan_json.has("daily_choice_target")) {
        int v = plan_json.get("daily_choice_target").as_int(plan_.daily_choice_target);
        plan_.daily_choice_target = std::max(0, std::min(100, v));
    }
    if (plan_json.has("active_book_id")) {
        std::string bid = plan_json.get("active_book_id").as_string();
        if (!bid.empty() && find_book(bid) != nullptr) plan_.active_book_id = bid;
    }
    if (plan_json.has("link_english_task")) plan_.link_english_task = plan_json.get("link_english_task").as_bool(plan_.link_english_task);
    if (plan_json.has("link_note_task")) plan_.link_note_task = plan_json.get("link_note_task").as_bool(plan_.link_note_task);

    save_plan_to_sqlite();
    save_fallback_json();
    return true;
}

JsonValue StudyManager::get_dashboard(const std::string& today_override) const {
    std::string today = today_override.empty() ? current_date_str() : today_override;
    int countdown = days_diff_ymd(today, plan_.exam_date);
    if (countdown < 0) countdown = 0;

    const StudyDailyLog* tlog = find_daily_log(today);
    int solved_new = tlog ? tlog->solved_new : 0;
    int solved_review = tlog ? tlog->solved_review : 0;
    int solved_choice = tlog ? tlog->solved_choice : 0;
    int focus_min = tlog ? tlog->focus_minutes : 0;
    int total_target = plan_.daily_new_target + plan_.daily_review_target + plan_.daily_choice_target;
    int total_done = solved_new + solved_review + solved_choice;

    // Streak calculation
    int streak = 0;
    std::string cursor = today;
    for (int i = 0; i < 365; ++i) {
        const StudyDailyLog* l = find_daily_log(cursor);
        int cnt = l ? (l->solved_new + l->solved_review + l->solved_choice + l->submissions_count) : 0;
        if (cnt > 0) {
            ++streak;
            cursor = add_days_str(cursor, -1);
        } else if (i == 0) {
            cursor = add_days_str(cursor, -1);
        } else {
            break;
        }
    }

    // Overdue spaced-repetition review queue (gently capped to daily_review_target)
    std::vector<const StudyProblem*> overdue_all;
    for (const auto& p : problems_) {
        const StudyNote* n = find_note(p.id);
        if (!n) continue;
        bool due = false;
        if (!n->next_review_date.empty() && n->next_review_date <= today) due = true;
        else if (n->status == 1 && n->next_review_date.empty()) due = true;
        if (due) overdue_all.push_back(&p);
    }
    std::sort(overdue_all.begin(), overdue_all.end(), [&](const StudyProblem* a, const StudyProblem* b) {
        const StudyNote* na = find_note(a->id);
        const StudyNote* nb = find_note(b->id);
        int sa = na ? na->status : 0;
        int sb = nb ? nb->status : 0;
        if (sa != sb) return sa < sb;
        std::string da = na ? na->next_review_date : "";
        std::string db = nb ? nb->next_review_date : "";
        return da < db;
    });

    JsonValue review_queue = JsonValue::make_array();
    int review_cap = std::max(plan_.daily_review_target, 1);
    for (size_t i = 0; i < overdue_all.size() && static_cast<int>(i) < review_cap; ++i) {
        review_queue.push_back(problem_to_summary_json(*overdue_all[i]));
    }

    // New coding/algorithm problems from active book
    JsonValue new_queue = JsonValue::make_array();
    int new_cap = std::max(plan_.daily_new_target, 1);
    for (const auto& p : problems_) {
        if (!plan_.active_book_id.empty() && p.book_id != plan_.active_book_id) continue;
        if (p.kind == "choice") continue;
        const StudyNote* n = find_note(p.id);
        if (!n || n->status == 0) {
            new_queue.push_back(problem_to_summary_json(p));
            if (static_cast<int>(new_queue.arr_val.size()) >= new_cap) break;
        }
    }

    // Objective choice drill queue
    JsonValue choice_queue = JsonValue::make_array();
    int choice_cap = std::max(plan_.daily_choice_target, 1);
    for (const auto& p : problems_) {
        if (p.kind != "choice") continue;
        const StudyNote* n = find_note(p.id);
        if (!n || n->status != 2) {
            choice_queue.push_back(problem_to_summary_json(p));
            if (static_cast<int>(choice_queue.arr_val.size()) >= choice_cap) break;
        }
    }

    // Overall stats
    int all_done = 0, all_review = 0, all_fav = 0, all_notes = 0, all_templates = 0;
    for (const auto& p : problems_) {
        const StudyNote* n = find_note(p.id);
        if (p.is_template || (n && n->saved_template)) ++all_templates;
        if (n) {
            if (n->status == 2) ++all_done;
            else if (n->status == 1) ++all_review;
            if (n->favorite) ++all_fav;
            if (!n->summary_md.empty() || !n->pitfall_md.empty()) ++all_notes;
        }
    }

    // 90-day activity heatmap
    JsonValue heatmap = JsonValue::make_array();
    for (int d = -89; d <= 0; ++d) {
        std::string day = add_days_str(today, d);
        const StudyDailyLog* l = find_daily_log(day);
        int cnt = l ? (l->solved_new + l->solved_review + l->solved_choice) : 0;
        int subs = l ? l->submissions_count : 0;
        int mins = l ? l->focus_minutes : 0;
        JsonValue cell = JsonValue::make_object();
        cell["date"] = day;
        cell["count"] = cnt;
        cell["submissions"] = subs;
        cell["minutes"] = mins;
        int level = 0;
        if (cnt >= 10 || subs >= 15) level = 4;
        else if (cnt >= 6 || subs >= 8) level = 3;
        else if (cnt >= 3 || subs >= 4) level = 2;
        else if (cnt >= 1 || subs >= 1) level = 1;
        cell["level"] = level;
        heatmap.push_back(std::move(cell));
    }

    // Weak-chapter diagnostics
    JsonValue weak_chapters = JsonValue::make_array();
    struct ChapStat {
        std::string id, book_id, title;
        int total = 0, done = 0, wrong = 0, attempts = 0;
    };
    std::vector<ChapStat> cstats;
    for (const auto& c : chapters_) {
        ChapStat cs{c.id, c.book_id, c.title, 0, 0, 0, 0};
        for (const auto& p : problems_) {
            if (p.chapter_id == c.id) {
                ++cs.total;
                const StudyNote* n = find_note(p.id);
                if (n) {
                    if (n->status == 2) ++cs.done;
                    if (n->status == 1) ++cs.wrong;
                    cs.attempts += n->attempts;
                }
            }
        }
        if (cs.total > 0) cstats.push_back(std::move(cs));
    }
    std::sort(cstats.begin(), cstats.end(), [](const ChapStat& a, const ChapStat& b) {
        if (a.wrong != b.wrong) return a.wrong > b.wrong;
        double ra = static_cast<double>(a.done) / std::max(1, a.total);
        double rb = static_cast<double>(b.done) / std::max(1, b.total);
        return ra < rb;
    });
    for (size_t i = 0; i < cstats.size() && i < 6; ++i) {
        const auto& cs = cstats[i];
        JsonValue co = JsonValue::make_object();
        co["chapter_id"] = cs.id;
        co["book_id"] = cs.book_id;
        co["title"] = cs.title;
        co["total"] = cs.total;
        co["done"] = cs.done;
        co["wrong"] = cs.wrong;
        co["accuracy_pct"] = cs.total > 0 ? static_cast<int>(std::lround(100.0 * cs.done / cs.total)) : 0;
        weak_chapters.push_back(std::move(co));
    }

    JsonValue out = JsonValue::make_object();
    out["ok"] = true;
    out["today"] = today;
    out["exam_date"] = plan_.exam_date;
    out["countdown_days"] = countdown;
    out["streak_days"] = streak;
    out["compiler_ready"] = !find_cpp_compiler().empty();
    out["compiler_path"] = find_cpp_compiler();
    out["pymupdf_ready"] = !find_python_with_pymupdf().empty();

    JsonValue pl = JsonValue::make_object();
    pl["exam_date"] = plan_.exam_date;
    pl["target_school"] = plan_.target_school;
    pl["preset_mode"] = plan_.preset_mode;
    pl["daily_new_target"] = plan_.daily_new_target;
    pl["daily_review_target"] = plan_.daily_review_target;
    pl["daily_choice_target"] = plan_.daily_choice_target;
    pl["active_book_id"] = plan_.active_book_id;
    pl["link_english_task"] = plan_.link_english_task;
    pl["link_note_task"] = plan_.link_note_task;
    out["plan"] = std::move(pl);

    JsonValue tp = JsonValue::make_object();
    tp["solved_new"] = solved_new;
    tp["solved_review"] = solved_review;
    tp["solved_choice"] = solved_choice;
    tp["focus_minutes"] = focus_min;
    tp["total_done"] = total_done;
    tp["total_target"] = total_target;
    tp["percent"] = total_target > 0 ? std::min(100, static_cast<int>(std::lround(100.0 * total_done / total_target))) : 0;
    out["today_progress"] = std::move(tp);

    JsonValue stats = JsonValue::make_object();
    stats["total_books"] = static_cast<int>(books_.size());
    stats["total_problems"] = static_cast<int>(problems_.size());
    stats["done_problems"] = all_done;
    stats["review_problems"] = all_review;
    stats["overdue_total"] = static_cast<int>(overdue_all.size());
    stats["favorite_problems"] = all_fav;
    stats["note_count"] = all_notes;
    stats["template_count"] = all_templates;
    out["stats"] = std::move(stats);

    out["review_queue"] = std::move(review_queue);
    out["new_queue"] = std::move(new_queue);
    out["choice_queue"] = std::move(choice_queue);
    out["heatmap"] = std::move(heatmap);
    out["weak_chapters"] = std::move(weak_chapters);
    out["books"] = get_books();
    return out;
}

JsonValue StudyManager::get_problems(const std::string& book_id,
                                     const std::string& chapter_id,
                                     const std::string& kind,
                                     const std::string& status_filter,
                                     int difficulty,
                                     const std::string& query) const {
    std::string q = to_lower_ascii(trim_copy(query));
    JsonValue arr = JsonValue::make_array();
    for (const auto& p : problems_) {
        if (!book_id.empty() && p.book_id != book_id) continue;
        if (!chapter_id.empty() && p.chapter_id != chapter_id) continue;
        if (!kind.empty() && kind != "all" && p.kind != kind) continue;
        if (difficulty > 0 && p.difficulty != difficulty) continue;

        const StudyNote* n = find_note(p.id);
        int st = n ? n->status : 0;
        if (status_filter == "todo" && st != 0) continue;
        if (status_filter == "review" && st != 1) continue;
        if (status_filter == "done" && st != 2) continue;
        if (status_filter == "fav" && !(n && n->favorite)) continue;
        if (status_filter == "template" && !(p.is_template || (n && n->saved_template))) continue;

        if (!q.empty()) {
            std::string hay = to_lower_ascii(p.display_code + " " + p.title + " " + p.tags_json + " " + p.statement_md);
            if (hay.find(q) == std::string::npos) continue;
        }
        arr.push_back(problem_to_summary_json(p));
    }
    return arr;
}

JsonValue StudyManager::get_problem_detail(const std::string& problem_id) const {
    const StudyProblem* p = find_problem(problem_id);
    if (!p) {
        JsonValue err = JsonValue::make_object();
        err["ok"] = false;
        err["error"] = "未找到指定题目";
        return err;
    }
    JsonValue o = problem_to_full_json(*p);
    o["ok"] = true;
    return o;
}

bool StudyManager::upsert_problem(const JsonValue& prob_json, std::string& out_id, std::string* err) {
    if (!prob_json.is_object()) {
        if (err) *err = "题目数据格式错误";
        return false;
    }
    std::string id = trim_copy(prob_json.get("id").as_string());
    bool is_new = false;
    StudyProblem* target = nullptr;
    if (!id.empty()) {
        for (auto& p : problems_) {
            if (p.id == id) { target = &p; break; }
        }
    }
    if (!target) {
        is_new = true;
        StudyProblem np;
        np.id = id.empty() ? make_uid("sp") : id;
        np.book_id = prob_json.get("book_id").as_string(plan_.active_book_id);
        np.chapter_id = prob_json.get("chapter_id").as_string();
        if (np.book_id.empty() && !books_.empty()) np.book_id = books_.front().id;
        if (np.chapter_id.empty()) {
            for (const auto& c : chapters_) {
                if (c.book_id == np.book_id) { np.chapter_id = c.id; break; }
            }
        }
        np.sort_order = static_cast<int>(problems_.size()) + 1;
        np.display_code = prob_json.get("display_code").as_string("EXT-" + std::to_string(np.sort_order));
        np.kind = prob_json.get("kind").as_string("coding_full");
        np.tags_json = "[]";
        np.hints_json = "[]";
        np.choices_json = "[]";
        np.rubric_json = "[]";
        np.tests_json = "[]";
        problems_.push_back(std::move(np));
        target = &problems_.back();
    }

    if (prob_json.has("title")) target->title = prob_json.get("title").as_string(target->title);
    if (prob_json.has("display_code")) target->display_code = prob_json.get("display_code").as_string(target->display_code);
    if (prob_json.has("kind")) target->kind = prob_json.get("kind").as_string(target->kind);
    if (prob_json.has("difficulty")) target->difficulty = std::max(1, std::min(5, prob_json.get("difficulty").as_int(target->difficulty)));
    if (prob_json.has("tags")) target->tags_json = json_array_to_string(prob_json.get("tags"), target->tags_json);
    if (prob_json.has("statement_md")) target->statement_md = prob_json.get("statement_md").as_string(target->statement_md);
    if (prob_json.has("input_desc")) target->input_desc = prob_json.get("input_desc").as_string(target->input_desc);
    if (prob_json.has("output_desc")) target->output_desc = prob_json.get("output_desc").as_string(target->output_desc);
    if (prob_json.has("constraints_desc")) target->constraints_desc = prob_json.get("constraints_desc").as_string(target->constraints_desc);
    if (prob_json.has("sample_input")) target->sample_input = prob_json.get("sample_input").as_string(target->sample_input);
    if (prob_json.has("sample_output")) target->sample_output = prob_json.get("sample_output").as_string(target->sample_output);
    if (prob_json.has("hints")) target->hints_json = json_array_to_string(prob_json.get("hints"), target->hints_json);
    if (prob_json.has("starter_code")) target->starter_code = prob_json.get("starter_code").as_string(target->starter_code);
    if (prob_json.has("driver_prefix")) target->driver_prefix = prob_json.get("driver_prefix").as_string(target->driver_prefix);
    if (prob_json.has("driver_suffix")) target->driver_suffix = prob_json.get("driver_suffix").as_string(target->driver_suffix);
    if (prob_json.has("solution_code")) target->solution_code = prob_json.get("solution_code").as_string(target->solution_code);
    if (prob_json.has("analysis_md")) target->analysis_md = prob_json.get("analysis_md").as_string(target->analysis_md);
    if (prob_json.has("choices")) target->choices_json = json_array_to_string(prob_json.get("choices"), target->choices_json);
    if (prob_json.has("choice_answer")) target->choice_answer = prob_json.get("choice_answer").as_string(target->choice_answer);
    if (prob_json.has("rubric")) target->rubric_json = json_array_to_string(prob_json.get("rubric"), target->rubric_json);
    if (prob_json.has("tests")) target->tests_json = json_array_to_string(prob_json.get("tests"), target->tests_json);
    if (prob_json.has("is_template")) target->is_template = prob_json.get("is_template").as_bool(target->is_template);
    if (prob_json.has("source_page")) target->source_page = prob_json.get("source_page").as_int(target->source_page);

    if (trim_copy(target->title).empty()) {
        if (is_new) problems_.pop_back();
        if (err) *err = "题目标题不能为空";
        return false;
    }

    out_id = target->id;
    save_problem_to_sqlite(*target);
    save_fallback_json();
    return true;
}

StudySubmitResult StudyManager::submit_problem(const std::string& problem_id,
                                               const std::string& language,
                                               const std::string& code,
                                               const std::string& selected_choice,
                                               const std::string& self_rating,
                                               const std::string& custom_input,
                                               bool run_tests,
                                               bool used_hint,
                                               int elapsed_sec,
                                               const std::string& today_override) {
    StudySubmitResult res;
    res.case_results = JsonValue::make_array();
    std::string today = today_override.empty() ? current_date_str() : today_override;

    const StudyProblem* p = find_problem(problem_id);
    if (!p) {
        res.ok = false;
        res.stderr_text = "未找到指定题目";
        return res;
    }

    auto record_attempt_and_log = [&](const std::string& status,
                                      const std::string& lang,
                                      const std::string& saved_code,
                                      int pass_cnt,
                                      int tot_cnt,
                                      double t_ms,
                                      bool count_towards_srs) {
        StudyNote& note = ensure_note_mut(problem_id);
        int prev_status = note.status;
        bool was_overdue = (!note.next_review_date.empty() && note.next_review_date <= today) || prev_status == 1;
        if (!saved_code.empty() && (p->kind == "coding_full" || p->kind == "coding_func" || p->kind == "short_answer")) {
            note.draft_code = saved_code;
        }
        note.attempts += 1;
        if (used_hint) note.used_hint = true;

        if (count_towards_srs) {
            apply_spaced_repetition(note, status, used_hint, today);
        } else {
            note.updated_at = current_timestamp_str();
        }
        save_note_to_sqlite(note);

        StudySubmission sub;
        sub.problem_id = problem_id;
        sub.status = status;
        sub.language = lang;
        sub.code = saved_code;
        sub.passed_cnt = pass_cnt;
        sub.total_cnt = tot_cnt;
        sub.time_ms = t_ms;
        sub.elapsed_sec = std::max(0, elapsed_sec);
        sub.detail_json = res.case_results.dump(-1);
        sub.created_at = current_timestamp_str();
        save_submission_to_sqlite(sub);
        submissions_.insert(submissions_.begin(), sub);
        if (submissions_.size() > 1000) submissions_.pop_back();

        StudyDailyLog& log = ensure_daily_log_mut(today);
        log.submissions_count += 1;
        if (elapsed_sec >= 60) {
            log.focus_minutes += elapsed_sec / 60;
        } else if (count_towards_srs) {
            log.focus_minutes += 1;
        }
        bool is_pass = (status == "AC" || status == "SELF_OK");
        if (count_towards_srs && is_pass && prev_status != 2) {
            if (p->kind == "choice") log.solved_choice += 1;
            else if (was_overdue) log.solved_review += 1;
            else log.solved_new += 1;
        } else if (count_towards_srs && is_pass && was_overdue) {
            log.solved_review += 1;
        }
        save_daily_log_to_sqlite(log);
        save_fallback_json();

        res.next_review_date = note.next_review_date;
        res.review_stage = note.review_stage;
    };

    // 1. Choice grading
    if (p->kind == "choice") {
        std::string pick = trim_copy(selected_choice);
        for (char& c : pick) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
        std::string ans = trim_copy(p->choice_answer);
        for (char& c : ans) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
        bool ok_pick = (!pick.empty() && pick == ans);
        res.ok = true;
        res.compiled = true;
        res.all_passed = ok_pick;
        res.passed_count = ok_pick ? 1 : 0;
        res.total_count = 1;
        res.status = ok_pick ? "AC" : "WA";
        res.choice_answer = ans;
        res.analysis_md = p->analysis_md;
        JsonValue cr = JsonValue::make_object();
        cr["label"] = "答案校验";
        cr["status"] = res.status;
        cr["passed"] = ok_pick;
        cr["expected"] = ans;
        cr["actual"] = pick;
        cr["time_ms"] = 1.0;
        res.case_results.push_back(std::move(cr));
        record_attempt_and_log(res.status, "choice", pick, res.passed_count, 1, 1.0, true);
        return res;
    }

    // 2. Short answer rubric self-rating
    if (p->kind == "short_answer") {
        std::string rating = to_lower_ascii(trim_copy(self_rating));
        bool ok_self = (rating == "ok" || rating == "pass" || rating == "self_ok" || rating == "mastered");
        res.ok = true;
        res.compiled = true;
        res.all_passed = ok_self;
        res.passed_count = ok_self ? 1 : 0;
        res.total_count = 1;
        res.status = ok_self ? "SELF_OK" : "SELF_REVIEW";
        res.analysis_md = p->analysis_md;
        record_attempt_and_log(res.status, "text", code, res.passed_count, 1, 0.0, true);
        return res;
    }

    // 3. Coding problems (coding_full / coding_func)
    std::string lang = to_lower_ascii(trim_copy(language));
    bool use_c = (lang == "c" || lang == "c11");
    if (p->kind == "coding_func" && p->driver_prefix.find("iostream") != std::string::npos) {
        use_c = false;
    }
    std::string compiler = use_c ? find_c_compiler() : find_cpp_compiler();
    res.compiler_used = compiler;
    if (compiler.empty()) {
        res.ok = false;
        res.compiled = false;
        res.status = "CE";
        res.stderr_text = "未在本机检测到 g++ / gcc 编译器。请确认已安装 MinGW-w64 / MSYS2（如 D:\\msys\\ucrt64\\bin\\g++.exe）或系统 PATH 中包含编译器。";
        return res;
    }

    std::error_code ec;
    static std::atomic<int> run_seq{0};
    int seq = ++run_seq;
    fs::path tmp_dir = utf8_to_path(get_temp_dir()) / ("omni_study_run_" + std::to_string(seq));
    fs::create_directories(tmp_dir, ec);

    std::string full_source = code;
    int offset_lines = 0;
    if (p->kind == "coding_func" && (!p->driver_prefix.empty() || !p->driver_suffix.empty())) {
        std::string prefix = p->driver_prefix + "\n";
        offset_lines = count_lines_in_prefix(prefix);
        full_source = prefix + code + "\n" + p->driver_suffix + "\n";
    }

    fs::path src_p = tmp_dir / (use_c ? "main.c" : "main.cpp");
#ifdef _WIN32
    fs::path bin_p = tmp_dir / "main.exe";
#else
    fs::path bin_p = tmp_dir / "main.bin";
#endif
    fs::path comp_out = tmp_dir / "compile_out.txt";
    fs::path comp_err = tmp_dir / "compile_err.txt";
    fs::path run_in = tmp_dir / "stdin.txt";
    fs::path run_out = tmp_dir / "stdout.txt";
    fs::path run_err = tmp_dir / "stderr.txt";

    write_file_utf8(path_to_utf8(src_p), full_source);

    std::vector<std::string> c_args;
    if (use_c) {
        c_args.push_back("-std=c11");
    } else {
        c_args.push_back("-std=c++17");
    }
    c_args.push_back("-O2");
    c_args.push_back("-Wall");
#ifdef _WIN32
    c_args.push_back("-static");
#endif
    c_args.push_back(path_to_utf8(src_p));
    c_args.push_back("-o");
    c_args.push_back(path_to_utf8(bin_p));

    SubprocessResult cres = exec_study_subprocess(
        compiler, c_args, "", path_to_utf8(comp_out), path_to_utf8(comp_err), kStudyCompileTimeoutMs);
    res.compile_ms = cres.elapsed_ms;

    if (!cres.launched || cres.exit_code != 0 || !fs::exists(bin_p, ec)) {
        res.ok = true;
        res.compiled = false;
        res.status = "CE";
        std::string raw_err;
        read_file_utf8(path_to_utf8(comp_err), raw_err);
        res.stderr_text = adjust_compiler_line_numbers(raw_err, offset_lines);
        if (res.stderr_text.empty()) {
            res.stderr_text = "编译失败（exit code " + std::to_string(cres.exit_code) + "）";
        }
        record_attempt_and_log("CE", use_c ? "c11" : "cpp17", code, 0, 0, res.compile_ms, run_tests);
        fs::remove_all(tmp_dir, ec);
        return res;
    }

    res.ok = true;
    res.compiled = true;

    JsonValue parsed_cases = parse_json_array_or_empty(p->tests_json);
    if (!run_tests || parsed_cases.arr_val.empty()) {
        std::string stdin_data = custom_input.empty() ? p->sample_input : custom_input;
        write_file_utf8(path_to_utf8(run_in), stdin_data);
        SubprocessResult rres = exec_study_subprocess(
            path_to_utf8(bin_p), {}, path_to_utf8(run_in), path_to_utf8(run_out), path_to_utf8(run_err), kStudyTestTimeoutMs);
        read_file_utf8(path_to_utf8(run_out), res.stdout_text);
        read_file_utf8(path_to_utf8(run_err), res.stderr_text);
        res.max_time_ms = rres.elapsed_ms;
        if (rres.timed_out) {
            res.status = "TLE";
            res.stderr_text += "\n[运行超时 > 2.0s]";
        } else if (rres.exit_code != 0) {
            res.status = "RE";
        } else {
            res.status = "RAN";
        }
        // Only update draft code on custom run without altering review schedule
        StudyNote& note = ensure_note_mut(problem_id);
        note.draft_code = code;
        note.updated_at = current_timestamp_str();
        save_note_to_sqlite(note);
        save_fallback_json();
        fs::remove_all(tmp_dir, ec);
        return res;
    }

    int pass_cnt = 0;
    int tot_cnt = static_cast<int>(parsed_cases.arr_val.size());
    bool any_tle = false, any_re = false;
    double max_ms = 0.0;

    for (size_t i = 0; i < parsed_cases.arr_val.size(); ++i) {
        const JsonValue& tc = parsed_cases.arr_val[i];
        std::string label = tc.get("label").as_string("测试点 " + std::to_string(i + 1));
        std::string inp = tc.get("input").as_string("");
        std::string exp = normalize_output(tc.get("expected").as_string(""));

        write_file_utf8(path_to_utf8(run_in), inp);
        SubprocessResult rres = exec_study_subprocess(
            path_to_utf8(bin_p), {}, path_to_utf8(run_in), path_to_utf8(run_out), path_to_utf8(run_err), kStudyTestTimeoutMs);
        max_ms = std::max(max_ms, rres.elapsed_ms);

        std::string out_raw, err_raw;
        read_file_utf8(path_to_utf8(run_out), out_raw);
        read_file_utf8(path_to_utf8(run_err), err_raw);
        std::string act = normalize_output(out_raw);

        std::string cstatus = "WA";
        if (rres.timed_out) {
            cstatus = "TLE";
            any_tle = true;
        } else if (rres.exit_code != 0) {
            cstatus = "RE";
            any_re = true;
        } else if (act == exp) {
            cstatus = "AC";
            ++pass_cnt;
        }

        if (i == 0) {
            res.stdout_text = out_raw;
            res.stderr_text = err_raw;
        }

        JsonValue cr = JsonValue::make_object();
        cr["index"] = static_cast<int>(i + 1);
        cr["label"] = label;
        cr["status"] = cstatus;
        cr["passed"] = (cstatus == "AC");
        cr["timed_out"] = rres.timed_out;
        cr["exit_code"] = rres.exit_code;
        cr["input"] = inp;
        cr["expected"] = exp;
        cr["actual"] = rres.timed_out ? "[运行超时 > 2.0s]" : act;
        cr["stderr"] = err_raw;
        cr["time_ms"] = rres.elapsed_ms;
        res.case_results.push_back(std::move(cr));
    }

    res.passed_count = pass_cnt;
    res.total_count = tot_cnt;
    res.max_time_ms = max_ms;
    res.all_passed = (pass_cnt == tot_cnt && tot_cnt > 0);
    if (res.all_passed) res.status = "AC";
    else if (any_tle && pass_cnt < tot_cnt) res.status = "TLE";
    else if (any_re && pass_cnt < tot_cnt) res.status = "RE";
    else res.status = "WA";

    record_attempt_and_log(res.status, use_c ? "c11" : "cpp17", code, pass_cnt, tot_cnt, max_ms, true);
    fs::remove_all(tmp_dir, ec);
    return res;
}

bool StudyManager::save_note(const std::string& problem_id,
                             const std::string& mistake_tags_json,
                             const std::string& summary_md,
                             const std::string& pitfall_md,
                             bool favorite,
                             bool saved_template,
                             bool has_used_hint,
                             bool used_hint,
                             const std::string& draft_code,
                             std::string* err) {
    if (!find_problem(problem_id)) {
        if (err) *err = "未找到指定题目";
        return false;
    }
    StudyNote& n = ensure_note_mut(problem_id);
    if (!mistake_tags_json.empty()) {
        n.mistake_tags_json = parse_json_array_or_empty(mistake_tags_json).dump(-1);
    }
    n.summary_md = summary_md;
    n.pitfall_md = pitfall_md;
    n.favorite = favorite;
    n.saved_template = saved_template;
    if (has_used_hint) n.used_hint = used_hint;
    if (!draft_code.empty()) n.draft_code = draft_code;
    n.updated_at = current_timestamp_str();
    save_note_to_sqlite(n);
    save_fallback_json();
    return true;
}

JsonValue StudyManager::get_templates() const {
    JsonValue arr = JsonValue::make_array();
    for (const auto& p : problems_) {
        const StudyNote* n = find_note(p.id);
        if (p.is_template || (n && n->saved_template)) {
            JsonValue o = problem_to_summary_json(p);
            o["starter_code"] = p.starter_code;
            o["solution_code"] = p.solution_code;
            o["analysis_md"] = p.analysis_md;
            arr.push_back(std::move(o));
        }
    }
    return arr;
}

JsonValue StudyManager::generate_mock_exam(const std::string& book_id,
                                           const std::string& chapter_id,
                                           int choice_count,
                                           int coding_count,
                                           int duration_minutes) const {
    auto seed = static_cast<unsigned int>(
        std::chrono::steady_clock::now().time_since_epoch().count() & 0xffffffffu);
    std::mt19937 rng(seed);

    std::vector<const StudyProblem*> picked_choices;
    std::vector<const StudyProblem*> picked_codings;

    if (book_id == "408_all") {
        // Draw proportionally across all four 408 subjects (DS, CO, OS, CN)
        const std::vector<std::string> subj_books = {
            "book_408_ds", "book_408_co", "book_408_os", "book_408_cn"
        };
        std::vector<std::vector<const StudyProblem*>> c_buckets(4), d_buckets(4);
        for (const auto& p : problems_) {
            for (size_t si = 0; si < subj_books.size(); ++si) {
                if (p.book_id == subj_books[si]) {
                    if (p.kind == "choice") c_buckets[si].push_back(&p);
                    else d_buckets[si].push_back(&p);
                    break;
                }
            }
        }
        for (size_t si = 0; si < 4; ++si) {
            std::shuffle(c_buckets[si].begin(), c_buckets[si].end(), rng);
            std::shuffle(d_buckets[si].begin(), d_buckets[si].end(), rng);
        }
        // Round-robin pick to guarantee multi-subject balance
        int want_c = std::max(0, choice_count);
        for (int round = 0; static_cast<int>(picked_choices.size()) < want_c; ++round) {
            bool added = false;
            for (size_t si = 0; si < 4 && static_cast<int>(picked_choices.size()) < want_c; ++si) {
                if (round < static_cast<int>(c_buckets[si].size())) {
                    picked_choices.push_back(c_buckets[si][round]);
                    added = true;
                }
            }
            if (!added) break;
        }
        int want_d = std::max(0, coding_count);
        for (int round = 0; static_cast<int>(picked_codings.size()) < want_d; ++round) {
            bool added = false;
            for (size_t si = 0; si < 4 && static_cast<int>(picked_codings.size()) < want_d; ++si) {
                if (round < static_cast<int>(d_buckets[si].size())) {
                    picked_codings.push_back(d_buckets[si][round]);
                    added = true;
                }
            }
            if (!added) break;
        }
    } else {
        std::vector<const StudyProblem*> choices;
        std::vector<const StudyProblem*> codings;
        for (const auto& p : problems_) {
            if (!book_id.empty() && book_id != "all" && p.book_id != book_id) continue;
            if (!chapter_id.empty() && chapter_id != "all" && p.chapter_id != chapter_id) continue;
            if (p.kind == "choice") choices.push_back(&p);
            else codings.push_back(&p);
        }
        std::shuffle(choices.begin(), choices.end(), rng);
        std::shuffle(codings.begin(), codings.end(), rng);
        int cc = std::min(std::max(0, choice_count), static_cast<int>(choices.size()));
        int dc = std::min(std::max(0, coding_count), static_cast<int>(codings.size()));
        picked_choices.assign(choices.begin(), choices.begin() + cc);
        picked_codings.assign(codings.begin(), codings.begin() + dc);
    }

    JsonValue items = JsonValue::make_array();
    int cc = static_cast<int>(picked_choices.size());
    int dc = static_cast<int>(picked_codings.size());

    for (int i = 0; i < cc; ++i) {
        JsonValue item = problem_to_summary_json(*picked_choices[i]);
        item["exam_order"] = static_cast<int>(items.arr_val.size()) + 1;
        item["points"] = 5;
        items.push_back(std::move(item));
    }
    for (int i = 0; i < dc; ++i) {
        JsonValue item = problem_to_summary_json(*picked_codings[i]);
        item["exam_order"] = static_cast<int>(items.arr_val.size()) + 1;
        item["points"] = 15;
        items.push_back(std::move(item));
    }

    JsonValue exam = JsonValue::make_object();
    exam["ok"] = true;
    exam["exam_id"] = make_uid("mock");
    exam["title"] = (book_id == "408_all") ? "408 全四科按大纲混合模拟" : "全真限时模拟训练";
    exam["duration_minutes"] = std::max(5, std::min(180, duration_minutes));
    exam["created_at"] = current_timestamp_str();
    exam["total_points"] = cc * 5 + dc * 15;
    exam["items"] = std::move(items);
    return exam;
}

std::string StudyManager::build_chapter_notes_markdown(const std::string& chapter_id,
                                                       std::string* out_book_title,
                                                       std::string* out_chapter_title) const {
    const StudyChapter* c = find_chapter(chapter_id);
    if (!c) return "";
    const StudyBook* b = find_book(c->book_id);
    if (out_book_title) *out_book_title = b ? b->title : "408 讲义";
    if (out_chapter_title) *out_chapter_title = c->title;
    std::ostringstream md;
    md << "# " << (b ? b->title + " · " : "") << c->title << "\n\n";
    if (!trim_copy(c->notes_md).empty()) {
        md << c->notes_md << "\n";
    } else {
        md << "> 本章暂无预置知识点讲义，可在导入书籍时提取或手动补充。\n";
    }
    return md.str();
}

std::string StudyManager::build_problem_note_markdown(const std::string& problem_id) const {
    const StudyProblem* p = find_problem(problem_id);
    if (!p) return "";
    const StudyBook* b = find_book(p->book_id);
    const StudyChapter* c = find_chapter(p->chapter_id);
    const StudyNote* n = find_note(p->id);

    std::ostringstream md;
    md << "# " << p->display_code << " " << p->title << "\n\n";
    md << "- **所属书籍**：" << (b ? b->title : "未分类") << "\n";
    md << "- **章节**：" << (c ? c->title : "未分类") << "\n";
    md << "- **题型 / 难度**：" << kind_label_zh(p->kind) << " · L" << p->difficulty << "\n";
    if (n && !n->mistake_tags_json.empty() && n->mistake_tags_json != "[]") {
        JsonValue tags = parse_json_array_or_empty(n->mistake_tags_json);
        if (!tags.arr_val.empty()) {
            md << "- **错因标签**：";
            for (size_t i = 0; i < tags.arr_val.size(); ++i) {
                if (i > 0) md << " / ";
                md << "`" << tags.arr_val[i].as_string() << "`";
            }
            md << "\n";
        }
    }
    if (n) {
        md << "- **当前状态**：" << (n->status == 2 ? "已通过" : (n->status == 1 ? "待巩固" : "未完成"))
           << "（复习阶段 " << n->review_stage << "/4）\n";
    }
    md << "\n## 题目描述\n\n" << p->statement_md << "\n\n";
    if (!p->sample_input.empty() || !p->sample_output.empty()) {
        md << "### 样例\n\n```text\n输入：\n" << p->sample_input << "\n\n输出：\n" << p->sample_output << "\n```\n\n";
    }
    if (n && !n->summary_md.empty()) {
        md << "## 思路总结\n\n" << n->summary_md << "\n\n";
    }
    if (n && !n->pitfall_md.empty()) {
        md << "## 易错点与复盘\n\n" << n->pitfall_md << "\n\n";
    }
    if (n && !n->draft_code.empty()) {
        md << "## 我的代码 / 作答记录\n\n```cpp\n" << n->draft_code << "\n```\n\n";
    }
    if (!p->solution_code.empty()) {
        md << "## 参考实现\n\n```cpp\n" << p->solution_code << "\n```\n\n";
    }
    if (!p->analysis_md.empty()) {
        md << "## 解析\n\n" << p->analysis_md << "\n\n";
    }
    return md.str();
}

std::string StudyManager::build_mistakes_markdown(const std::string& book_id,
                                                  const std::string& chapter_id,
                                                  const std::string& mistake_tag,
                                                  bool include_all_noted,
                                                  std::string* out_title) const {
    std::string title = "考研刷题错题与复盘手册";
    if (!book_id.empty()) {
        const StudyBook* b = find_book(book_id);
        if (b) title = b->title + " — 错题与复盘手册";
    }
    if (out_title) *out_title = title;

    std::ostringstream md;
    md << "# " << title << "\n\n";
    md << "> 生成日期：" << current_date_str() << " · 本地离线导出\n\n";

    int exported = 0;
    for (const auto& p : problems_) {
        if (!book_id.empty() && book_id != "all" && p.book_id != book_id) continue;
        if (!chapter_id.empty() && chapter_id != "all" && p.chapter_id != chapter_id) continue;
        const StudyNote* n = find_note(p.id);
        if (!n) continue;

        bool match = (n->status == 1) || n->favorite;
        if (include_all_noted && (!n->summary_md.empty() || !n->pitfall_md.empty())) match = true;
        if (!mistake_tag.empty()) {
            match = (n->mistake_tags_json.find(mistake_tag) != std::string::npos);
        }
        if (!match) continue;

        ++exported;
        md << "---\n\n";
        md << build_problem_note_markdown(p.id) << "\n";
    }

    if (exported == 0) {
        md << "当前筛选条件下暂无错题或复盘笔记记录。请在做题台标记「待巩固 / 收藏」或保存复盘笔记后再次导出。\n";
    }
    return md.str();
}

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
    std::string script_p = path_to_utf8(tmp_dir / "extract_book.py");
    std::string out_json_p = path_to_utf8(tmp_dir / "result.json");
    std::string stdout_p = path_to_utf8(tmp_dir / "py_out.txt");
    std::string stderr_p = path_to_utf8(tmp_dir / "py_err.txt");

    static const char* kPyScript = R"PY(
import sys, os, re, json

try:
    import fitz
except ImportError:
    import pymupdf as fitz

pdf_path = sys.argv[1]
out_path = sys.argv[2]
p_start = int(sys.argv[3]) if len(sys.argv) > 3 else 1
p_end = int(sys.argv[4]) if len(sys.argv) > 4 else 0

doc = fitz.open(pdf_path)
total_pages = len(doc)
if p_start < 1: p_start = 1
if p_end <= 0 or p_end > total_pages: p_end = total_pages
if p_end < p_start: p_end = p_start
# Cap single preview extraction to 150 pages to stay responsive
if p_end - p_start + 1 > 150:
    p_end = p_start + 149

def is_mono_span(span):
    flags = span.get("flags", 0)
    font = (span.get("font") or "").lower()
    if flags & 8:
        return True
    for kw in ("mono", "courier", "consolas", "menlo", "code", "sourcecode", "fira"):
        if kw in font:
            return True
    return False

code_kw_re = re.compile(r'(#include|int\s+main\s*\(|void\s+\w+\s*\(|struct\s+\w+|return\s+0;|printf\s*\(|scanf\s*\(|cin\s*>>|cout\s*<<|\bfor\s*\(|\bwhile\s*\()')
chap_re = re.compile(r'^\s*(第\s*[0-9一二三四五六七八九十百]+\s*[章讲节部分篇]|Chapter\s+\d+|\d+\.\d*\s+[\u4e00-\u9fa5A-Za-z])')
prob_re = re.compile(r'^\s*(例题?\s*\d+[\.\d-]*|练习\s*\d+[\.\d-]*|习题\s*\d+[\.\d-]*|真题\s*\d+[\.\d-]*|\d{4}\s*真题|题目\s*\d+|Problem\s+\d+|Question\s+\d+|\d+[\.、]\s*【?\S+)')
choice_re = re.compile(r'^\s*([A-D])\s*[\.、\)）]\s*(.+)')

chapters = []
cur_chap = {"title": "第 1 章｜提取内容", "page_start": p_start, "page_end": p_start, "notes_md": "", "problems": []}
cur_prob = None
cur_code_lines = []
total_chars = 0

def append_note(line):
    global cur_chap
    if not line:
        return
    if len(cur_chap["notes_md"]) < 12000:
        cur_chap["notes_md"] += line + "\n"

def flush_code():
    global cur_code_lines, cur_prob
    if cur_code_lines:
        snippet = "\n".join(cur_code_lines).strip()
        if snippet:
            if cur_prob is not None:
                if not cur_prob["solution_code"]:
                    cur_prob["solution_code"] = snippet
                else:
                    cur_prob["solution_code"] += "\n\n" + snippet
            else:
                append_note("```cpp\n" + snippet + "\n```")
    cur_code_lines = []

def flush_prob():
    global cur_prob
    flush_code()
    if cur_prob is not None:
        cur_prob["statement_md"] = cur_prob["statement_md"].strip()
        if cur_prob["choices"]:
            cur_prob["kind"] = "choice"
        elif cur_prob["solution_code"]:
            if "int main" in cur_prob["solution_code"]:
                cur_prob["kind"] = "coding_full"
            else:
                cur_prob["kind"] = "coding_func"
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

# Use TOC when available
toc = doc.get_toc() or []
toc_pages = {}
for item in toc:
    if len(item) >= 3 and item[0] <= 2 and p_start <= item[2] <= p_end:
        toc_pages.setdefault(item[2], item[1].strip())

prob_counter = 1
for pno in range(p_start, p_end + 1):
    page = doc[pno - 1]
    if pno in toc_pages:
        if cur_chap["problems"] or len(cur_chap["notes_md"]) > 80:
            flush_chap()
            cur_chap = {"title": toc_pages[pno][:60], "page_start": pno, "page_end": pno, "notes_md": "", "problems": []}
        else:
            cur_chap["title"] = toc_pages[pno][:60]
    cur_chap["page_end"] = pno
    d = page.get_text("dict")
    for block in d.get("blocks", []):
        if block.get("type", 0) != 0:
            continue
        for ln in block.get("lines", []):
            spans = ln.get("spans", [])
            line_text = "".join(s.get("text", "") for s in spans).rstrip()
            stripped = line_text.strip()
            if not stripped:
                continue
            total_chars += len(stripped)
            mono_ratio = sum(len(s.get("text","")) for s in spans if is_mono_span(s)) / max(1, len(line_text))
            is_code = (mono_ratio >= 0.55 and len(stripped) >= 2) or bool(code_kw_re.search(stripped))

            if not is_code and chap_re.match(stripped) and len(stripped) <= 45 and not stripped.endswith("。") and not stripped.endswith("；"):
                if cur_chap["problems"] or len(cur_chap["notes_md"]) > 120:
                    flush_chap()
                    cur_chap = {"title": stripped, "page_start": pno, "page_end": pno, "notes_md": "", "problems": []}
                else:
                    cur_chap["title"] = stripped
                continue

            if not is_code and prob_re.match(stripped) and len(stripped) <= 90:
                flush_prob()
                cur_prob = {
                    "display_code": f"PDF-{prob_counter}",
                    "title": stripped[:56],
                    "kind": "short_answer",
                    "difficulty": 2,
                    "source_page": pno,
                    "statement_md": stripped + "\n",
                    "sample_input": "",
                    "sample_output": "",
                    "starter_code": "",
                    "solution_code": "",
                    "analysis_md": "",
                    "choices": [],
                    "choice_answer": "",
                    "tests": [],
                    "tags": ["PDF提取"]
                }
                prob_counter += 1
                continue

            if cur_prob is None:
                if is_code:
                    cur_code_lines.append(line_text)
                else:
                    if cur_code_lines:
                        flush_code()
                    append_note(stripped)
                continue

            if is_code:
                cur_code_lines.append(line_text)
            else:
                if cur_code_lines:
                    flush_code()
                cm = choice_re.match(stripped)
                if cm:
                    cur_prob["choices"].append({"key": cm.group(1), "text": cm.group(2).strip()})
                else:
                    cur_prob["statement_md"] += stripped + "\n"

flush_chap()

avg_chars = total_chars / max(1, (p_end - p_start + 1))
is_scanned = (avg_chars < 20)

# Trim excessively long chapters/problems for responsive preview
for ch in chapters:
    if len(ch["problems"]) > 40:
        ch["problems"] = ch["problems"][:40]
if len(chapters) > 30:
    chapters = chapters[:30]

title = os.path.splitext(os.path.basename(pdf_path))[0]
result = {
    "ok": True,
    "title": title,
    "subject": "PDF 导入",
    "source_pdf_path": pdf_path,
    "parser": "pymupdf",
    "total_pages": total_pages,
    "page_start": p_start,
    "page_end": p_end,
    "is_scanned_pdf": is_scanned,
    "description": f"通过 PyMuPDF 解析第 {p_start}-{p_end} 页（共 {total_pages} 页）",
    "chapters": chapters
}
with open(out_path, "w", encoding="utf-8") as f:
    json.dump(result, f, ensure_ascii=False)
)PY";

    write_file_utf8(script_p, kPyScript);
    std::string target_pdf = pdf_path;
    std::string target_out = out_json_p;
    std::string target_script = script_p;
#ifdef _WIN32
    target_pdf = to_win_path_if_wsl(pdf_path);
    target_out = to_win_path_if_wsl(out_json_p);
    target_script = to_win_path_if_wsl(script_p);
#endif
    SubprocessResult r = exec_study_subprocess(
        py,
        {target_script, target_pdf, target_out, std::to_string(std::max(1, page_start)), std::to_string(std::max(0, page_end))},
        "", stdout_p, stderr_p, 25000);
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
