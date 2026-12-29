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


if __name__ == "__main__":
    app.run(debug=True)
