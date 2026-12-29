from datetime import date, timedelta


def get_streak(sessions, today):
    """Count consecutive days with at least one finished session.

    Uses the `today` string ("YYYY-MM-DD") passed in from the browser,
    not the server clock. If nothing is done today yet, yesterday's
    streak is kept.
    """
    # Collect unique dates ("YYYY-MM-DD") that have a finished session.
    done_days = {
        s["done_on"]
        for s in sessions
        if s.get("done") and s.get("done_on")
    }

    day = date.fromisoformat(today)

    # If nothing is finished today yet, start checking from yesterday.
    if day.isoformat() not in done_days:
        day -= timedelta(days=1)

    streak = 0
    while day.isoformat() in done_days:
        streak += 1
        day -= timedelta(days=1)

    return streak


if __name__ == "__main__":
    today = "2026-12-30"

    # Case 1: 3 consecutive days (two sessions on Dec 30 still count as 1 day).
    case_1 = [
        {"id": 1, "lesson_id": 1, "lesson": "Loops", "date": "2026-12-30", "minutes": 25, "done": True, "done_on": "2026-12-30"},
        {"id": 2, "lesson_id": 2, "lesson": "Lists", "date": "2026-12-30", "minutes": 25, "done": True, "done_on": "2026-12-30"},
        {"id": 3, "lesson_id": 3, "lesson": "Dicts", "date": "2026-12-29", "minutes": 25, "done": True, "done_on": "2026-12-29"},
        {"id": 4, "lesson_id": 4, "lesson": "Sets", "date": "2026-12-28", "minutes": 25, "done": True, "done_on": "2026-12-28"},
        {"id": 5, "lesson_id": 5, "lesson": "Files", "date": "2026-12-27", "minutes": 25, "done": False, "done_on": None},
    ]
    result_1 = get_streak(case_1, today)
    assert result_1 == 3, f"Expected 3, got {result_1}"
    print(f"Case 1 (active + duplicate same day): {result_1} (expected 3)")

    # Case 2: Nothing finished today yet, so yesterday's 2-day streak is kept.
    case_2 = [
        {"id": 1, "lesson_id": 1, "lesson": "Loops", "date": "2026-12-30", "minutes": 25, "done": False, "done_on": None},
        {"id": 2, "lesson_id": 2, "lesson": "Lists", "date": "2026-12-29", "minutes": 25, "done": True, "done_on": "2026-12-29"},
        {"id": 3, "lesson_id": 3, "lesson": "Dicts", "date": "2026-12-28", "minutes": 25, "done": True, "done_on": "2026-12-28"},
    ]
    result_2 = get_streak(case_2, today)
    assert result_2 == 2, f"Expected 2, got {result_2}"
    print(f"Case 2 (nothing today, keeps yesterday): {result_2} (expected 2)")

    # Case 3: Missed both today and yesterday, so the streak resets to 0.
    case_3 = [
        {"id": 1, "lesson_id": 1, "lesson": "Loops", "date": "2026-12-28", "minutes": 25, "done": True, "done_on": "2026-12-28"},
        {"id": 2, "lesson_id": 2, "lesson": "Lists", "date": "2026-12-27", "minutes": 25, "done": True, "done_on": "2026-12-27"},
    ]
    result_3 = get_streak(case_3, today)
    assert result_3 == 0, f"Expected 0, got {result_3}"
    print(f"Case 3 (gap breaks streak): {result_3} (expected 0)")

    print("All 3 streak tests passed.")
