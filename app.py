from flask import Flask, jsonify, request
from streak import get_streak

app = Flask(__name__, static_folder="public", static_url_path="")


@app.route("/")
def home():
    return """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Home</title>
  </head>
  <body>
    <h1>Home</h1>
    <p>Flask app is running.</p>
  </body>
</html>
"""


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
