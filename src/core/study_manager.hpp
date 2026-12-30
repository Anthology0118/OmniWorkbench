#pragma once

#include "json.hpp"

#include <string>
#include <vector>

namespace omni {

struct StudyBook {
    std::string id;
    std::string title;
    std::string subject;
    std::string source_pdf_path;
    std::string description;
    std::string created_at;
    bool is_builtin = false;
    std::string deleted_at;
};

struct StudyChapter {
    std::string id;
    std::string book_id;
    int sort_order = 0;
    std::string title;
    int page_start = 1;
    int page_end = 1;
    std::string notes_md;
};

struct StudyProblem {
    std::string id;
    std::string book_id;
    std::string chapter_id;
    int sort_order = 0;
    std::string display_code;     // e.g. "DS-101"
    std::string title;
    std::string kind;             // "coding_full" | "coding_func" | "choice" | "short_answer"
    int difficulty = 1;           // 1 (基础) .. 5 (拓展)
    std::string tags_json;        // ["链表","双指针"]
    std::string statement_md;
    std::string input_desc;
    std::string output_desc;
    std::string constraints_desc;
    std::string sample_input;
    std::string sample_output;
    std::string hints_json;       // ["提示1","提示2","提示3"]
    std::string starter_code;
    std::string driver_prefix;
    std::string driver_suffix;
    std::string solution_code;
    std::string analysis_md;
    std::string choices_json;     // [{"key":"A","text":"..."}]
    std::string choice_answer;    // "A" | "B" | "C" | "D"
    std::string rubric_json;      // ["采分点1","采分点2"]
    std::string tests_json;       // [{"label":"...","input":"...","expected":"..."}]
    int source_page = 0;
    bool is_template = false;
};

struct StudySubmission {
    int id = 0;
    std::string problem_id;
    std::string status;           // "AC" | "WA" | "TLE" | "CE" | "RE" | "SELF_OK" | "SELF_REVIEW"
    std::string language;         // "cpp17" | "c11" | "choice" | "text"
    std::string code;
    int passed_cnt = 0;
    int total_cnt = 0;
    double time_ms = 0.0;
    int elapsed_sec = 0;
    std::string detail_json;      // array of case results
    std::string created_at;
};

struct StudyNote {
    std::string problem_id;
    int status = 0;               // 0=未做, 1=待巩固/错误, 2=已通过
    int review_stage = 0;         // 0..4
    std::string next_review_date; // YYYY-MM-DD (empty if mastered / not scheduled)
    std::string mistake_tags_json;// ["边界特判","指针断链"]
    std::string summary_md;
    std::string pitfall_md;
    std::string draft_code;
    bool favorite = false;
    bool used_hint = false;
    bool saved_template = false;
    int attempts = 0;
    std::string updated_at;
};

struct StudyDailyPlan {
    std::string exam_date = "2027-12-25";
    std::string target_school = "目标院校 · 计算机考研";
    std::string preset_mode = "intensive"; // "foundation" | "intensive" | "sprint" | "custom"
    int daily_new_target = 6;
    int daily_review_target = 4;
    int daily_choice_target = 8;
    std::string active_book_id = "book_408_ds";
    bool link_english_task = true;
    bool link_note_task = true;
};

struct StudyDailyLog {
    std::string log_date;         // YYYY-MM-DD
    int solved_new = 0;
    int solved_review = 0;
    int solved_choice = 0;
    int focus_minutes = 0;
    int submissions_count = 0;
};

struct StudySubmitResult {
    bool ok = false;
    bool compiled = false;
    bool all_passed = false;
    std::string status;           // "AC" | "WA" | "TLE" | "CE" | "RE" | "SELF_OK" | "SELF_REVIEW"
    std::string compiler_used;
    double compile_ms = 0.0;
    double max_time_ms = 0.0;
    int passed_count = 0;
    int total_count = 0;
    std::string stdout_text;
    std::string stderr_text;
    std::string choice_answer;
    std::string analysis_md;
    std::string next_review_date;
    int review_stage = 0;
    JsonValue case_results;
};

/**
 * Kaoyan Book-Practice & Daily Study Loop Manager.
 * Backed by SQLite3 (`omni_study.db`) with JSON file fallback when SQLite3 is disabled.
 * Supports:
 *  - Multi-book shelf & chapter/problem parsing from PDF (PyMuPDF or built-in fallback), JSON, and Markdown.
 *  - Full coding, core-function (driver-wrapped), objective choice, and short-answer rubric problems.
 *  - Local g++ / gcc compilation & per-testcase grading with timeout termination and line-number adjustment.
 *  - Daily study planner, gentle spaced-repetition mistake queue, 90-day heatmap, weak-chapter diagnostics.
 *  - Structured reflection notes, template blind-write gallery, mock exam generator, mistake handbook export.
 */
class StudyManager {
public:
    explicit StudyManager(std::string db_path = "");
    ~StudyManager();

    StudyManager(const StudyManager&) = delete;
    StudyManager& operator=(const StudyManager&) = delete;

    bool init();

    // Dashboard & Planner
    JsonValue get_dashboard(const std::string& today_override = "") const;
    bool update_plan(const JsonValue& plan_json, std::string* err = nullptr);
    StudyDailyPlan get_plan() const { return plan_; }

    // Books & Chapters
    JsonValue get_books() const;
    JsonValue get_deleted_books() const;
    bool delete_book(const std::string& book_id, std::string* err = nullptr);
    bool restore_book(const std::string& book_id, std::string* err = nullptr);
    bool purge_book(const std::string& book_id, std::string* err = nullptr);
    int empty_trash();

    // Import pipeline
    bool parse_book_file(const std::string& file_path,
                         int page_start,
                         int page_end,
                         JsonValue& out_draft,
                         std::string* err = nullptr) const;
    bool import_book_confirm(const JsonValue& book_draft,
                             std::string& out_book_id,
                             std::string* err = nullptr);

    // Problems
    JsonValue get_problems(const std::string& book_id = "",
                           const std::string& chapter_id = "",
                           const std::string& kind = "",
                           const std::string& status_filter = "",
                           int difficulty = 0,
                           const std::string& query = "") const;
    JsonValue get_problem_detail(const std::string& problem_id) const;
    bool upsert_problem(const JsonValue& prob_json, std::string& out_id, std::string* err = nullptr);

    // Submission & Grading
    StudySubmitResult submit_problem(const std::string& problem_id,
                                     const std::string& language,
                                     const std::string& code,
                                     const std::string& selected_choice,
                                     const std::string& self_rating,
                                     const std::string& custom_input,
                                     bool run_tests,
                                     bool used_hint,
                                     int elapsed_sec,
                                     const std::string& today_override = "");

    // Notes & Spaced Repetition
    bool save_note(const std::string& problem_id,
                   const std::string& mistake_tags_json,
                   const std::string& summary_md,
                   const std::string& pitfall_md,
                   bool favorite,
                   bool saved_template,
                   bool has_used_hint,
                   bool used_hint,
                   const std::string& draft_code,
                   std::string* err = nullptr);

    // Templates & Mock Exam
    JsonValue get_templates() const;
    JsonValue generate_mock_exam(const std::string& book_id,
                                 const std::string& chapter_id,
                                 int choice_count,
                                 int coding_count,
                                 int duration_minutes) const;

    // Export Mistake Handbook
    std::string build_mistakes_markdown(const std::string& book_id = "",
                                        const std::string& chapter_id = "",
                                        const std::string& mistake_tag = "",
                                        bool include_all_noted = true,
                                        std::string* out_title = nullptr) const;
    std::string build_problem_note_markdown(const std::string& problem_id) const;
    std::string build_chapter_notes_markdown(const std::string& chapter_id,
                                             std::string* out_book_title = nullptr,
                                             std::string* out_chapter_title = nullptr) const;

    // Stats helpers
    int total_problems() const;
    int total_books() const;
    int total_deleted_books() const;
    int today_completed_count(const std::string& today_override = "") const;
    std::string assets_dir() const;

    static std::string find_cpp_compiler();
    static std::string find_c_compiler();
    static std::string find_python_with_pymupdf();
    static std::string current_date_str();
    static std::string add_days_str(const std::string& ymd, int days);

private:
    std::string db_path_;
    std::string fallback_path_;
    void* db_handle_ = nullptr;
    bool sqlite_ready_ = false;

    std::vector<StudyBook> books_;
    std::vector<StudyChapter> chapters_;
    std::vector<StudyProblem> problems_;
    std::vector<StudySubmission> submissions_;
    std::vector<StudyNote> notes_;
    StudyDailyPlan plan_;
    std::vector<StudyDailyLog> daily_logs_;
    int next_sub_id_ = 1;

    bool exec_sql(const std::string& sql);
    void init_schema();
    void seed_builtin_books();
    void load_from_sqlite();
    void save_book_to_sqlite(const StudyBook& b);
    void save_chapter_to_sqlite(const StudyChapter& c);
    void save_problem_to_sqlite(const StudyProblem& p);
    void save_note_to_sqlite(const StudyNote& n);
    void save_submission_to_sqlite(StudySubmission& s);
    void save_plan_to_sqlite();
    void save_daily_log_to_sqlite(const StudyDailyLog& l);

    void load_fallback_json();
    void save_fallback_json() const;

    StudyNote& ensure_note_mut(const std::string& problem_id);
    const StudyNote* find_note(const std::string& problem_id) const;
    StudyDailyLog& ensure_daily_log_mut(const std::string& ymd);
    const StudyDailyLog* find_daily_log(const std::string& ymd) const;
    const StudyProblem* find_problem(const std::string& problem_id) const;
    const StudyBook* find_book(const std::string& book_id) const;
    bool is_book_deleted(const std::string& book_id) const;
    const StudyChapter* find_chapter(const std::string& chapter_id) const;

    void apply_spaced_repetition(StudyNote& note, const std::string& status, bool used_hint, const std::string& today);
    JsonValue problem_to_summary_json(const StudyProblem& p) const;
    JsonValue problem_to_full_json(const StudyProblem& p) const;
    bool parse_pdf_via_pymupdf(const std::string& pdf_path, int page_start, int page_end, JsonValue& out_draft, std::string* err) const;
    bool parse_pdf_fallback_cpp(const std::string& pdf_path, int page_start, int page_end, JsonValue& out_draft, std::string* err) const;
    bool parse_markdown_book(const std::string& md_path, JsonValue& out_draft, std::string* err) const;
};

} // namespace omni
