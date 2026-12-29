from flask import Flask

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


if __name__ == "__main__":
    app.run(debug=True)
