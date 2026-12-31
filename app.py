import os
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


@app.route("/api/test", methods=["POST"])
def generate_test():
    data = request.get_json(silent=True) or {}
    notes = (data.get("notes") or "").strip()
    mode = (data.get("mode") or "mcq").strip().lower()
    count = data.get("count", 5)
    if not notes:
        return jsonify({"error": "notes text is required"}), 400
    if mode not in ("mcq", "short", "long"):
        return jsonify({"error": "mode must be mcq, short, or long"}), 400
    try:
        from ai import make_test
        questions = make_test(notes, mode=mode, count=count)
        return jsonify({"mode": mode, "questions": questions})
    except ImportError:
        return jsonify({"error": "AI packages are not installed. Run: pip install -r requirements.txt"}), 500
    except KeyError:
        return jsonify({"error": "API key is not configured on the server."}), 500
    except Exception as exc:
        return jsonify({"error": f"Failed to generate test: {exc}"}), 500


@app.route("/api/test/grade", methods=["POST"])
def grade_test_route():
    data = request.get_json(silent=True) or {}
    mode = (data.get("mode") or "short").strip().lower()
    items = data.get("items") or []
    if not isinstance(items, list) or not items:
        return jsonify({"error": "items list is required"}), 400
    try:
        from ai import grade_test
        graded = grade_test(mode, items)
        return jsonify(graded)
    except ImportError:
        return jsonify({"error": "AI packages are not installed. Run: pip install -r requirements.txt"}), 500
    except KeyError:
        return jsonify({"error": "API key is not configured on the server."}), 500
    except Exception as exc:
        return jsonify({"error": f"Failed to grade test: {exc}"}), 500


@app.route("/api/test-file", methods=["POST"])
def generate_test_from_file():
    uploaded = request.files.get("file")
    mode = (request.form.get("mode") or "mcq").strip().lower()
    count = max(1, min(10, int(request.form.get("count") or 5)))
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "No file provided"}), 400
    if mode not in ("mcq", "short", "long"):
        return jsonify({"error": "mode must be mcq, short, or long"}), 400
    try:
        from google.genai import types
        from ai import MODEL, TEST_RULES, McqTest, TextTest, clean_mcq_question, get_client

        mime = uploaded.mimetype or "application/octet-stream"
        if uploaded.filename.lower().endswith(".pdf"):
            mime = "application/pdf"
        raw = uploaded.read()
        schema_cls = McqTest if mode == "mcq" else TextTest
        client = get_client()
        reply = client.models.generate_content(
            model=MODEL,
            config=types.GenerateContentConfig(
                system_instruction=TEST_RULES[mode],
                response_mime_type="application/json",
                response_schema=schema_cls,
            ),
            contents=[
                types.Part.from_bytes(data=raw, mime_type=mime),
                f"Read EVERY page and section of this file carefully, understand all concepts, formulas, diagrams, and examples, and create exactly {count} {mode.upper()} questions covering the entire document.",
            ],
        )
        result = schema_cls.model_validate_json(reply.text)
        questions = []
        for q in result.questions[:count]:
            item = {"id": len(questions) + 1, **q.model_dump()}
            if mode == "mcq":
                item = clean_mcq_question(item)
                if item is None:
                    continue
            questions.append(item)
        return jsonify({"mode": mode, "questions": questions})
    except ImportError:
        return jsonify({"error": "AI packages are not installed. Run: pip install -r requirements.txt"}), 500
    except KeyError:
        return jsonify({"error": "API key is not configured on the server."}), 500
    except Exception as exc:
        return jsonify({"error": f"Failed to generate test from file: {exc}"}), 500


@app.route("/api/assistant", methods=["POST"])
def assistant():
    data = request.get_json(silent=True) or {}
    lesson_text = (data.get("lesson_text") or "").strip()
    question = (data.get("question") or "").strip()
    if not question:
        return jsonify({"error": "question is required"}), 400
    try:
        from assistant import answer_question
        answer = answer_question(lesson_text, question, data.get("history"))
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
    import json
    uploaded = request.files.get("file")
    question = (request.form.get("question") or "Summarize this file clearly and help me study it.").strip()
    try:
        history = json.loads(request.form.get("history") or "[]")
    except ValueError:
        history = []
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "No file provided"}), 400
    try:
        from google.genai import types
        from ai import MODEL, get_client
        from assistant import ASSISTANT_RULES, add_history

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
                add_history(question, history),
            ],
        )
        return jsonify({"answer": response.text or ""})
    except ImportError:
        return jsonify({"error": "AI packages are not installed. Run: pip install -r requirements.txt"}), 500
    except KeyError:
        return jsonify({"error": "API key is not configured on the server."}), 500
    except Exception as exc:
        return jsonify({"error": f"Failed to analyze file: {exc}"}), 500


@app.route("/api/convert-ppt", methods=["POST"])
def convert_ppt():
    import os
    import time
    import uuid
    import json
    import urllib.request
    import urllib.error
    from dotenv import load_dotenv

    load_dotenv()
    api_key = (os.environ.get("CLOUDCONVERT_API_KEY") or "").strip()
    if not api_key:
        return jsonify({"error": "CLOUDCONVERT_API_KEY is not configured on the server."}), 500

    uploaded = request.files.get("file")
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "No file provided"}), 400

    filename = uploaded.filename
    raw = uploaded.read()
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }

    try:
        # 1. Create a CloudConvert job: import/upload -> convert to pdf -> export/url
        job_payload = {
            "tasks": {
                "import-file": {"operation": "import/upload"},
                "convert-file": {
                    "operation": "convert",
                    "input": "import-file",
                    "output_format": "pdf",
                },
                "export-file": {
                    "operation": "export/url",
                    "input": "convert-file",
                    "inline": True,
                },
            }
        }
        req = urllib.request.Request(
            "https://api.cloudconvert.com/v2/jobs",
            data=json.dumps(job_payload).encode("utf-8"),
            headers=headers,
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            job = json.loads(resp.read().decode("utf-8"))["data"]

        job_id = job["id"]
        import_task = next(t for t in job["tasks"] if t["name"] == "import-file")
        upload_form = import_task["result"]["form"]
        upload_url = upload_form["url"]
        upload_params = upload_form["parameters"]

        # 2. Upload file bytes as multipart/form-data to CloudConvert's upload URL
        boundary = f"----Taskademic{uuid.uuid4().hex}"
        chunks = []
        for k, v in upload_params.items():
            chunks.append(f"--{boundary}\r\n".encode("utf-8"))
            chunks.append(f'Content-Disposition: form-data; name="{k}"\r\n\r\n'.encode("utf-8"))
            chunks.append(str(v).encode("utf-8"))
            chunks.append(b"\r\n")
        chunks.append(f"--{boundary}\r\n".encode("utf-8"))
        chunks.append(f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'.encode("utf-8"))
        chunks.append(b"Content-Type: application/octet-stream\r\n\r\n")
        chunks.append(raw)
        chunks.append(f"\r\n--{boundary}--\r\n".encode("utf-8"))
        body = b"".join(chunks)

        up_req = urllib.request.Request(
            upload_url,
            data=body,
            headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
            method="POST",
        )
        with urllib.request.urlopen(up_req, timeout=30) as _:
            pass

        # 3. Poll until the export task finishes and return the signed PDF URL
        status_url = f"https://api.cloudconvert.com/v2/jobs/{job_id}"
        for _ in range(25):
            st_req = urllib.request.Request(status_url, headers=headers, method="GET")
            with urllib.request.urlopen(st_req, timeout=15) as st_resp:
                st_data = json.loads(st_resp.read().decode("utf-8"))["data"]
            if st_data.get("status") == "finished":
                export_task = next(t for t in st_data["tasks"] if t["name"] == "export-file")
                files = (export_task.get("result") or {}).get("files") or []
                if files and files[0].get("url"):
                    return jsonify({"pdf_url": files[0]["url"]})
                return jsonify({"error": "Conversion finished but no PDF URL was returned."}), 500
            if st_data.get("status") == "error":
                return jsonify({"error": "CloudConvert failed to convert this presentation."}), 500
            time.sleep(1.5)

        return jsonify({"error": "Conversion timed out. Please try again."}), 504
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        return jsonify({"error": f"CloudConvert error ({exc.code}): {detail[:200]}"}), 500
    except Exception as exc:
        return jsonify({"error": f"Conversion failed: {exc}"}), 500


@app.route("/api/convert-pptx", methods=["POST"])
def convert_pptx():
    import json
    import time
    import urllib.request
    import urllib.error

    api_key = os.environ.get("CLOUDCONVERT_API_KEY", "").strip()
    if not api_key:
        return jsonify({"error": "CLOUDCONVERT_API_KEY is not configured on the server."}), 501

    uploaded = request.files.get("file")
    if not uploaded or not uploaded.filename:
        return jsonify({"error": "No file provided"}), 400

    raw = uploaded.read()
    filename = uploaded.filename

    def cc_request(method, url, payload=None):
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
        )
        with urllib.request.urlopen(req, timeout=45) as resp:
            return json.loads(resp.read().decode("utf-8"))

    try:
        # 1. Create CloudConvert job: upload -> convert to pdf -> export url
        job = cc_request("POST", "https://api.cloudconvert.com/v2/jobs", {
            "tasks": {
                "import-file": {"operation": "import/upload"},
                "convert-pdf": {
                    "operation": "convert",
                    "input": "import-file",
                    "output_format": "pdf",
                },
                "export-pdf": {
                    "operation": "export/url",
                    "input": "convert-pdf",
                },
            }
        })
        job_data = job["data"]
        job_id = job_data["id"]
        import_task = next(t for t in job_data["tasks"] if t["name"] == "import-file")
        form_url = import_task["result"]["form"]["url"]
        form_params = import_task["result"]["form"]["parameters"]

        # 2. Upload PPTX bytes as multipart/form-data
        boundary = f"----taskademic{int(time.time() * 1000)}"
        parts = []
        for k, v in form_params.items():
            parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode("utf-8"))
        parts.append(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\n"
            f"Content-Type: application/vnd.openxmlformats-officedocument.presentationml.presentation\r\n\r\n".encode("utf-8")
            + raw + b"\r\n"
        )
        parts.append(f"--{boundary}--\r\n".encode("utf-8"))
        upload_req = urllib.request.Request(
            form_url,
            data=b"".join(parts),
            method="POST",
            headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        )
        with urllib.request.urlopen(upload_req, timeout=60):
            pass

        # 3. Poll job status until finished
        pdf_url = None
        for _ in range(30):
            time.sleep(1.5)
            status_data = cc_request("GET", f"https://api.cloudconvert.com/v2/jobs/{job_id}")["data"]
            if status_data["status"] == "finished":
                export_task = next(t for t in status_data["tasks"] if t["name"] == "export-pdf")
                pdf_url = export_task["result"]["files"][0]["url"]
                break
            if status_data["status"] == "error":
                return jsonify({"error": "CloudConvert conversion failed."}), 502

        if not pdf_url:
            return jsonify({"error": "CloudConvert conversion timed out."}), 504

        with urllib.request.urlopen(pdf_url, timeout=60) as pdf_resp:
            pdf_bytes = pdf_resp.read()

        return app.response_class(pdf_bytes, mimetype="application/pdf")
    except Exception as exc:
        return jsonify({"error": f"Conversion failed: {exc}"}), 500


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
                names = zf.namelist()
                slides = sorted(
                    [f for f in names if re.match(r"(?i)^ppt/slides/slide\d+\.xml$", f)],
                    key=lambda p: int(re.search(r"(\d+)\.xml$", p, re.I).group(1)),
                )
                notes_map = {}
                for nf in names:
                    m = re.match(r"(?i)^ppt/notesSlides/notesSlide(\d+)\.xml$", nf)
                    if m:
                        n_root = ET.fromstring(zf.read(nf))
                        n_texts = [el.text.strip() for el in n_root.iter() if el.tag.endswith("}t") and el.text and el.text.strip()]
                        if n_texts:
                            notes_map[int(m.group(1))] = " ".join(n_texts)
                parts = []
                for slide_path in slides:
                    idx = int(re.search(r"(\d+)\.xml$", slide_path, re.I).group(1))
                    root = ET.fromstring(zf.read(slide_path))
                    lines = []
                    for p in root.iter():
                        if p.tag.endswith("}p"):
                            line = "".join(el.text for el in p.iter() if el.tag.endswith("}t") and el.text)
                            if line.strip():
                                lines.append(line.strip())
                    if not lines:
                        lines = [el.text.strip() for el in root.iter() if el.tag.endswith("}t") and el.text and el.text.strip()]
                    note = notes_map.get(idx, "")
                    block = []
                    if lines:
                        block.append("\n".join(lines))
                    if note:
                        block.append(f"Speaker Notes: {note}")
                    if block:
                        parts.append(f"--- Slide {idx} ---\n" + "\n".join(block))
                return jsonify({"text": "\n\n".join(parts) or "(no text found in slides — this presentation may contain image-only slides)"})

        if name.endswith(".ppt"):
            return jsonify({"error": "Legacy .ppt files aren't supported directly. Please save/export it as .pptx or .pdf and upload again."}), 400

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
