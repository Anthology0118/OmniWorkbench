#include "study_internal.hpp"

#include "platform_utils.hpp"

#include <algorithm>
#include <cmath>
#include <map>
#include <random>
#include <set>
#include <sstream>

namespace omni {

using namespace study_detail;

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
        if (!b.deleted_at.empty()) continue;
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

JsonValue StudyManager::get_deleted_books() const {
    std::vector<const StudyBook*> trashed;
    for (const auto& b : books_) {
        if (!b.deleted_at.empty()) trashed.push_back(&b);
    }
    std::sort(trashed.begin(), trashed.end(), [](const StudyBook* a, const StudyBook* b) {
        return a->deleted_at > b->deleted_at;
    });
    JsonValue arr = JsonValue::make_array();
    for (const StudyBook* b : trashed) {
        int ch_cnt = 0;
        for (const auto& c : chapters_) {
            if (c.book_id == b->id) ++ch_cnt;
        }
        int tot = 0, done = 0;
        for (const auto& p : problems_) {
            if (p.book_id == b->id) {
                ++tot;
                const StudyNote* n = find_note(p.id);
                if (n && n->status == 2) ++done;
            }
        }
        JsonValue bo = JsonValue::make_object();
        bo["id"] = b->id;
        bo["title"] = b->title;
        bo["subject"] = b->subject;
        bo["source_pdf_path"] = b->source_pdf_path;
        bo["description"] = b->description;
        bo["created_at"] = b->created_at;
        bo["deleted_at"] = b->deleted_at;
        bo["chapter_count"] = ch_cnt;
        bo["total_count"] = tot;
        bo["done_count"] = done;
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
    if (!it->deleted_at.empty()) {
        if (err) *err = "该书籍已在回收站中";
        return false;
    }

    it->deleted_at = current_timestamp_str();
    save_book_to_sqlite(*it);

    if (plan_.active_book_id == book_id) {
        std::string fallback_id;
        for (const auto& b : books_) {
            if (b.deleted_at.empty()) { fallback_id = b.id; break; }
        }
        plan_.active_book_id = fallback_id;
        save_plan_to_sqlite();
    }
    save_fallback_json();
    return true;
}

bool StudyManager::restore_book(const std::string& book_id, std::string* err) {
    auto it = std::find_if(books_.begin(), books_.end(), [&](const StudyBook& b) { return b.id == book_id; });
    if (it == books_.end()) {
        if (err) *err = "未找到指定书籍";
        return false;
    }
    if (it->deleted_at.empty()) {
        if (err) *err = "该书籍未在回收站中";
        return false;
    }
    it->deleted_at.clear();
    save_book_to_sqlite(*it);
    save_fallback_json();
    return true;
}

bool StudyManager::purge_book(const std::string& book_id, std::string* err) {
    auto it = std::find_if(books_.begin(), books_.end(), [&](const StudyBook& b) { return b.id == book_id; });
    if (it == books_.end()) {
        if (err) *err = "未找到指定书籍";
        return false;
    }
    if (it->is_builtin) {
        if (err) *err = "内置精选题库不支持删除";
        return false;
    }
    if (it->deleted_at.empty()) {
        if (err) *err = "请先将书籍移入回收站后再彻底删除";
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
    save_fallback_json();
    return true;
}

int StudyManager::empty_trash() {
    std::vector<std::string> ids;
    for (const auto& b : books_) {
        if (!b.is_builtin && !b.deleted_at.empty()) ids.push_back(b.id);
    }
    int purged = 0;
    for (const auto& id : ids) {
        if (purge_book(id, nullptr)) ++purged;
    }
    return purged;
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
        if (!bid.empty() && find_book(bid) != nullptr && !is_book_deleted(bid)) plan_.active_book_id = bid;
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
        if (is_book_deleted(p.book_id)) continue;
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
        if (is_book_deleted(p.book_id)) continue;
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
        if (is_book_deleted(p.book_id)) continue;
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
        if (is_book_deleted(p.book_id)) continue;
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
        if (is_book_deleted(c.book_id)) continue;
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
    stats["total_books"] = total_books();
    stats["total_problems"] = total_problems();
    stats["deleted_books"] = total_deleted_books();
    stats["done_problems"] = all_done;
    stats["review_problems"] = all_review;
    stats["overdue_total"] = static_cast<int>(overdue_all.size());
    stats["favorite_problems"] = all_fav;
    stats["note_count"] = all_notes;
    stats["template_count"] = all_templates;
    out["stats"] = std::move(stats);
    out["deleted_books_count"] = total_deleted_books();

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
        if (is_book_deleted(p.book_id)) continue;
        if (!book_id.empty() && p.book_id != book_id) continue;
        if (!chapter_id.empty() && p.chapter_id != chapter_id) continue;
        if (!kind.empty() && kind != "all") {
            if (kind == "coding") {
                if (p.kind != "coding_full" && p.kind != "coding_func") continue;
            } else if (p.kind != kind) {
                continue;
            }
        }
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
        if (is_book_deleted(p.book_id)) continue;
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
            if (is_book_deleted(p.book_id)) continue;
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
        if (is_book_deleted(p.book_id)) continue;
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

} // namespace omni
