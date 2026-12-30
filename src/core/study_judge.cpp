#include "study_internal.hpp"

#include "platform_utils.hpp"

#include <algorithm>
#include <atomic>
#include <cctype>
#include <chrono>
#include <filesystem>
#include <regex>
#include <sstream>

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

namespace study_detail {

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

} // namespace study_detail

using namespace study_detail;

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
    if (!self_rating.empty()) {
        std::string rating = to_lower_ascii(trim_copy(self_rating));
        bool ok_self = (rating == "ok" || rating == "pass" || rating == "self_ok" || rating == "mastered");
        res.ok = true;
        res.compiled = true;
        res.all_passed = ok_self;
        res.passed_count = ok_self ? 1 : 0;
        res.total_count = 1;
        res.status = ok_self ? "SELF_OK" : "SELF_REVIEW";
        res.analysis_md = p->analysis_md;
        record_attempt_and_log(res.status, language.empty() ? "cpp17" : language, code, res.passed_count, 1, 0.0, true);
        return res;
    }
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

} // namespace omni
