#pragma once

#include "study_manager.hpp"

#include <string>
#include <vector>

#ifdef OMNI_USE_SQLITE3
  #include <sqlite3.h>
#endif

namespace omni::study_detail {

constexpr int kStudyTestTimeoutMs = 2000;
constexpr int kStudyCompileTimeoutMs = 15000;

struct SubprocessResult {
    bool launched = false;
    bool timed_out = false;
    int exit_code = -1;
    double elapsed_ms = 0.0;
};

// Shared string / JSON / date helpers (implemented in study_storage.cpp)
std::string to_lower_ascii(std::string s);
std::string trim_copy(const std::string& s);
std::string make_uid(const std::string& prefix);
std::string current_timestamp_str();
bool parse_ymd(const std::string& ymd, int& y, int& m, int& d);
int days_diff_ymd(const std::string& from_ymd, const std::string& to_ymd);
JsonValue parse_json_array_or_empty(const std::string& raw);
std::string json_array_to_string(const JsonValue& v, const std::string& fallback = "[]");
void apply_preset_targets(StudyDailyPlan& plan);
std::string status_label_zh(const std::string& s);
std::string kind_label_zh(const std::string& k);

#ifdef OMNI_USE_SQLITE3
void bind_text_col(sqlite3_stmt* stmt, int idx, const std::string& val);
std::string read_text_col(sqlite3_stmt* stmt, int idx);
#endif

// Subprocess & judge helpers (implemented in study_judge.cpp)
std::string normalize_output(const std::string& raw);
int count_lines_in_prefix(const std::string& s);
std::string adjust_compiler_line_numbers(const std::string& stderr_text, int offset_lines);
SubprocessResult exec_study_subprocess(
    const std::string& exe_path,
    const std::vector<std::string>& args,
    const std::string& stdin_path,
    const std::string& stdout_path,
    const std::string& stderr_path,
    int timeout_ms);

// PDF fallback helpers (implemented in study_importer.cpp)
bool inflate_zlib_bytes(const unsigned char* data, size_t len, std::string& out);
std::string extract_pdf_literal_text(const std::string& stream);

} // namespace omni::study_detail
