from flask import Flask, jsonify, request
from streak import get_streak

app = Flask(__name__, static_folder="public", static_url_path="")


@app.route("/")
def home():
    """Serve the front page from public/index.html."""
    return app.send_static_file("index.html")

@app.route("/favicon.ico")
def favicon():
    """Return an empty icon so browsers don't log a 404 on every page load."""
    return "", 204


@app.route("/api/streak", methods=["POST"])
def streak():
    data = request.get_json(silent=True) or {}
    sessions = data.get("sessions", [])
    today = data.get("today")
    if not today:
        return jsonify({"error": "today is required"}), 400
    return jsonify({"streak": get_streak(sessions, today)})


@app.route("/api/lessons", methods=["POST"])
def lessons():
    data = request.get_json(silent=True) or {}
    notes = (data.get("notes") or "").strip()
    if not notes:
        return jsonify({"error": "notes text is required"}), 400
    try:
        from ai import make_lessons
        generated = make_lessons(notes)
        return jsonify({"lessons": generated})
    except ImportError:
        return jsonify({"error": "AI packages are not installed. Run: pip install -r requirements.txt"}), 500
    except KeyError:
        return jsonify({"error": "API key is not configured on the server."}), 500
    except Exception as exc:
        return jsonify({"error": f"Failed to generate lessons: {exc}"}), 500


@app.route("/api/assistant", methods=["POST"])
def assistant():
    data = request.get_json(silent=True) or {}
    lesson_text = (data.get("lesson_text") or "").strip()
    question = (data.get("question") or "").strip()
    if not question:
        return jsonify({"error": "question is required"}), 400
    if not lesson_text:
        return jsonify({"error": "Please upload or open a file first so I have study material to work with."}), 400
    try:
        from assistant import answer_question
        answer = answer_question(lesson_text, question)
        return jsonify({"answer": answer})
    except ImportError:
        return jsonify({"error": "AI packages are not installed. Run: pip install -r requirements.txt"}), 500
    except KeyError:
        return jsonify({"error": "API key is not configured on the server."}), 500
    except Exception as exc:
        return jsonify({"error": f"Failed to answer question: {exc}"}), 500


if __name__ == "__main__":
    app.run(debug=True)
