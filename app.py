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


@app.route("/api/lessons-file", methods=["POST"])
def lessons_file():
    uploaded = request.files.get("file")
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "No file provided"}), 400
    try:
        from google.genai import types
        from ai import MODEL, LESSON_RULES, LessonList, get_client

        mime = uploaded.mimetype or "application/octet-stream"
        if uploaded.filename.lower().endswith(".pdf"):
            mime = "application/pdf"
        raw = uploaded.read()
        client = get_client()
        reply = client.models.generate_content(
            model=MODEL,
            config=types.GenerateContentConfig(
                system_instruction=LESSON_RULES,
                response_mime_type="application/json",
                response_schema=LessonList,
            ),
            contents=[
                types.Part.from_bytes(data=raw, mime_type=mime),
                "Visually analyze this file and turn its contents into short study lessons, explanations, and practice points.",
            ],
        )
        result = LessonList.model_validate_json(reply.text)
        generated = [{"id": i, **lesson.model_dump()} for i, lesson in enumerate(result.lessons, start=1)]
        return jsonify({"lessons": generated})
    except ImportError:
        return jsonify({"error": "AI packages are not installed. Run: pip install -r requirements.txt"}), 500
    except KeyError:
        return jsonify({"error": "API key is not configured on the server."}), 500
    except Exception as exc:
        return jsonify({"error": f"Failed to generate lessons from file: {exc}"}), 500


@app.route("/api/assistant-file", methods=["POST"])
def assistant_file():
    uploaded = request.files.get("file")
    question = (request.form.get("question") or "Summarize this file clearly and help me study it.").strip()
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "No file provided"}), 400
    try:
        from google.genai import types
        from ai import MODEL, get_client
        from assistant import ASSISTANT_RULES

        mime = uploaded.mimetype or "application/pdf"
        if uploaded.filename.lower().endswith(".pdf"):
            mime = "application/pdf"
        raw = uploaded.read()
        client = get_client()
        response = client.models.generate_content(
            model=MODEL,
            config=types.GenerateContentConfig(system_instruction=ASSISTANT_RULES),
            contents=[
                types.Part.from_bytes(data=raw, mime_type=mime),
                question,
            ],
        )
        return jsonify({"answer": response.text or ""})
    except ImportError:
        return jsonify({"error": "AI packages are not installed. Run: pip install -r requirements.txt"}), 500
    except KeyError:
        return jsonify({"error": "API key is not configured on the server."}), 500
    except Exception as exc:
        return jsonify({"error": f"Failed to analyze file: {exc}"}), 500


@app.route("/api/extract", methods=["POST"])
def extract_file():
    import io
    import re
    import zipfile
    import xml.etree.ElementTree as ET

    uploaded = request.files.get("file")
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "No file provided"}), 400

    name = uploaded.filename.lower()
    raw = uploaded.read()

    try:
        if name.endswith(".pptx"):
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                slides = sorted(
                    [f for f in zf.namelist() if re.match(r"ppt/slides/slide\d+\.xml$", f)],
                    key=lambda p: int(re.search(r"(\d+)", p).group(1)),
                )
                parts = []
                for idx, slide_path in enumerate(slides, start=1):
                    root = ET.fromstring(zf.read(slide_path))
                    texts = [el.text.strip() for el in root.iter() if el.tag.endswith("}t") and el.text and el.text.strip()]
                    if texts:
                        parts.append(f"--- Slide {idx} ---\n" + "\n".join(texts))
                return jsonify({"text": "\n\n".join(parts) or "(no text found in slides)"})

        if name.endswith(".docx"):
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                xml_data = zf.read("word/document.xml")
                root = ET.fromstring(xml_data)
                paragraphs = []
                for p in root.iter():
                    if p.tag.endswith("}p"):
                        line = "".join(el.text for el in p.iter() if el.tag.endswith("}t") and el.text)
                        if line.strip():
                            paragraphs.append(line.strip())
                return jsonify({"text": "\n\n".join(paragraphs) or "(no text found in document)"})

        if name.endswith(".xlsx"):
            with zipfile.ZipFile(io.BytesIO(raw)) as zf:
                shared = []
                if "xl/sharedStrings.xml" in zf.namelist():
                    root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
                    for si in root.iter():
                        if si.tag.endswith("}si"):
                            txt = "".join(el.text for el in si.iter() if el.tag.endswith("}t") and el.text)
                            shared.append(txt)
                sheets = sorted(
                    [f for f in zf.namelist() if re.match(r"xl/worksheets/sheet\d+\.xml$", f)],
                    key=lambda p: int(re.search(r"(\d+)", p).group(1)),
                )
                out = []
                for idx, sheet_path in enumerate(sheets, start=1):
                    root = ET.fromstring(zf.read(sheet_path))
                    rows = []
                    for row in root.iter():
                        if row.tag.endswith("}row"):
                            vals = []
                            for c in row:
                                if not c.tag.endswith("}c"):
                                    continue
                                cell_type = c.attrib.get("t", "")
                                v = next((ch.text for ch in c if ch.tag.endswith("}v") and ch.text is not None), "")
                                if cell_type == "s" and v.isdigit() and int(v) < len(shared):
                                    v = shared[int(v)]
                                vals.append(v)
                            if any(val for val in vals):
                                rows.append("\t".join(vals))
                    if rows:
                        out.append(f"--- Sheet {idx} ---\n" + "\n".join(rows))
                return jsonify({"text": "\n\n".join(out) or "(no data found in workbook)"})

        if name.endswith(".pdf"):
            try:
                from pypdf import PdfReader
                reader = PdfReader(io.BytesIO(raw))
                pages = [f"--- Page {i} ---\n{(p.extract_text() or '').strip()}" for i, p in enumerate(reader.pages, start=1)]
                return jsonify({"text": "\n\n".join(pages).strip() or "(no extractable text in PDF)"})
            except ImportError:
                return jsonify({"error": "PDF text extraction unavailable"}), 501

        return jsonify({"text": raw.decode("utf-8", errors="replace")})
    except Exception as exc:
        return jsonify({"error": f"Could not extract file content: {exc}"}), 500


if __name__ == "__main__":
    app.run(debug=True)
