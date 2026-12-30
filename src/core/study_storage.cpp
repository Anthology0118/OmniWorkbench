#include "study_internal.hpp"

#include "platform_utils.hpp"
#include "study_seed_books.hpp"

#include <algorithm>
#include <atomic>
#include <cctype>
#include <chrono>
#include <cmath>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <set>
#include <sstream>

namespace omni {

namespace fs = std::filesystem;

namespace study_detail {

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


JsonValue parse_json_array_or_empty(const std::string& raw) {
    JsonValue out;
    if (!raw.empty() && JsonValue::parse(raw, out) && out.is_array()) {
        return out;
    }
    return JsonValue::make_array();
}

std::string json_array_to_string(const JsonValue& v, const std::string& fallback) {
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

} // namespace study_detail

using namespace study_detail;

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

StudyManager::StudyManager(std::string db_path) : db_path_(std::move(db_path)) {
    if (db_path_.empty()) {
        db_path_ = path_to_utf8(utf8_to_path(get_app_data_dir()) / "omni_study.db");
    }
    fs::path p = utf8_to_path(db_path_);
    fallback_path_ = path_to_utf8(p.parent_path() / (p.stem().string() + "_fallback.json"));
}

std::string StudyManager::assets_dir() const {
    fs::path p = utf8_to_path(db_path_);
    fs::path parent = p.parent_path();
    if (parent.empty()) return "study_assets";
    return path_to_utf8(parent / "study_assets");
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
        "  is_builtin INTEGER DEFAULT 0,"
        "  deleted_at TEXT DEFAULT ''"
        ");"
    );
    exec_sql("ALTER TABLE study_books ADD COLUMN deleted_at TEXT DEFAULT '';");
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
    if (sqlite3_prepare_v2(db, "SELECT id,title,subject,source_pdf_path,description,created_at,is_builtin,COALESCE(deleted_at,'') FROM study_books ORDER BY is_builtin DESC, created_at ASC", -1, &st, nullptr) == SQLITE_OK) {
        while (sqlite3_step(st) == SQLITE_ROW) {
            StudyBook b;
            b.id = read_text_col(st, 0);
            b.title = read_text_col(st, 1);
            b.subject = read_text_col(st, 2);
            b.source_pdf_path = read_text_col(st, 3);
            b.description = read_text_col(st, 4);
            b.created_at = read_text_col(st, 5);
            b.is_builtin = sqlite3_column_int(st, 6) != 0;
            b.deleted_at = read_text_col(st, 7);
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
        "INSERT OR REPLACE INTO study_books (id,title,subject,source_pdf_path,description,created_at,is_builtin,deleted_at) "
        "VALUES (?,?,?,?,?,?,?,?)", -1, &st, nullptr) == SQLITE_OK) {
        bind_text_col(st, 1, b.id);
        bind_text_col(st, 2, b.title);
        bind_text_col(st, 3, b.subject);
        bind_text_col(st, 4, b.source_pdf_path);
        bind_text_col(st, 5, b.description);
        bind_text_col(st, 6, b.created_at);
        sqlite3_bind_int(st, 7, b.is_builtin ? 1 : 0);
        bind_text_col(st, 8, b.deleted_at);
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
            b.deleted_at = v.get("deleted_at").as_string();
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
        o["deleted_at"] = b.deleted_at;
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


bool StudyManager::is_book_deleted(const std::string& book_id) const {
    const StudyBook* b = find_book(book_id);
    return b && !b->deleted_at.empty();
}

int StudyManager::total_books() const {
    int cnt = 0;
    for (const auto& b : books_) {
        if (b.deleted_at.empty()) ++cnt;
    }
    return cnt;
}

int StudyManager::total_deleted_books() const {
    int cnt = 0;
    for (const auto& b : books_) {
        if (!b.deleted_at.empty()) ++cnt;
    }
    return cnt;
}

int StudyManager::total_problems() const {
    int cnt = 0;
    for (const auto& p : problems_) {
        if (!is_book_deleted(p.book_id)) ++cnt;
    }
    return cnt;
}

} // namespace omni
