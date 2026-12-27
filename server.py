import csv
import io
import json
import mimetypes
import os
import sys
from collections import OrderedDict
from email import policy
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from auth_store import (
    DatabaseUnavailable,
    EmailAlreadyRegistered,
    authenticate_user,
    cleared_session_cookie,
    create_session,
    create_user,
    delete_session,
    get_user_for_session,
    MAX_AVATAR_BYTES,
    profile_for_user,
    public_user,
    session_cookie,
    session_token_from_cookie,
    update_user_profile,
)

sys.path.insert(0, str(Path(__file__).resolve().parent / "pyq-analyzer"))
from src.analyzer import analyze_files
from src.pdf_report import create_questions_pdf, pdf_filename
from src.topic_extractor import build_topic_frequency, normalize_topics, process_csv_rows

ROOT = Path(__file__).resolve().parent
HOST = "127.0.0.1"
PORT = int(os.getenv("PORT", "8000"))
MAX_BODY_BYTES = 50 * 1024 * 1024


def load_local_env():
    env_file = ROOT / ".env"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        os.environ.setdefault(name.strip(), value.strip().strip("'\""))


def gemini_request(contents, generation_config=None):
    api_key = os.getenv("GEMINI_API_KEY")
    model = os.getenv("GEMINI_MODEL", "gemini-3.6-flash")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured")

    endpoint = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    request_body = {"contents": contents}
    if generation_config:
        request_body["generationConfig"] = generation_config
    body = json.dumps(request_body).encode("utf-8")
    request = Request(
        endpoint,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urlopen(request, timeout=120) as response:
            return json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Gemini API error ({error.code}): {detail}") from error
    except URLError as error:
        raise RuntimeError(f"Could not reach Gemini: {error.reason}") from error


def response_text(payload):
    try:
        parts = payload["candidates"][0]["content"]["parts"]
        return "\n".join(part["text"] for part in parts if "text" in part)
    except (KeyError, IndexError, TypeError) as error:
        raise RuntimeError("Gemini returned no text response") from error


def inline_file(file_data):
    return {
        "inlineData": {
            "mimeType": file_data.get("mimeType") or "application/octet-stream",
            "data": file_data["data"],
        }
    }


def chat_contents(payload):
    parts = [{
        "text": (
            "You are AI Study Assistant, a concise and accurate study tutor. "
            "Explain concepts clearly and use simple language. Format every answer for easy reading: "
            "start with a short direct answer, then use plain-text headings and short bullet points. "
            "Use numbered steps for procedures. Put code in Markdown backticks or fenced code blocks. "
            "Avoid emojis, decorative symbols, excessive punctuation, and long unbroken paragraphs. "
            "Keep the answer focused on the question.\n\n"
            + payload.get("message", "")
        )
    }]
    attachment = payload.get("attachment")
    if attachment:
        source_code = attachment.get("text")
        if isinstance(source_code, str):
            filename = attachment.get("name") or "attached source file"
            parts.append({
                "text": f"Contents of attached source file {filename}:\n{source_code}"
            })
        elif attachment.get("data"):
            parts.append(inline_file(attachment))

    contents = []
    for item in payload.get("history", [])[-12:]:
        role = "model" if item.get("type") == "bot" else "user"
        contents.append({"role": role, "parts": [{"text": str(item.get("message", ""))}]})
    contents.append({"role": "user", "parts": parts})
    return contents


def analyze_contents(payload):
    parts = [{
        "text": (
            "Analyze these previous-year question papers for a student. Return a clear report "
            "with the subject, question count estimate, repeated questions, important topics, "
            "topic frequency, and likely predicted questions. Mention uncertainty where needed."
        )
    }]
    for file_data in payload.get("files", []):
        if file_data.get("data"):
            parts.append({"text": f"File: {file_data.get('name', 'uploaded file')}"})
            parts.append(inline_file(file_data))
    return [{"role": "user", "parts": parts}]


def _json_response_text(payload):
    value = response_text(payload).strip()
    value = value.removeprefix("```json").removesuffix("```").strip()
    return json.loads(value)


def _topic_ai_request(prompt):
    return _json_response_text(gemini_request(
        [{"role": "user", "parts": [{"text": prompt}]}],
        {"responseMimeType": "application/json"},
    ))


def _normalise_question_item(item):
    if not isinstance(item, dict):
        return {"question": ""}
    question = item.get("question") or item.get("Question") or item.get("text") or ""
    return {"question": str(question).strip()}


def parse_csv_rows(csv_text):
    if not csv_text or not csv_text.strip():
        raise ValueError("CSV file is empty.")
    reader = csv.DictReader(io.StringIO(csv_text))
    if reader.fieldnames is None:
        raise ValueError("CSV file is missing a header row.")

    fieldnames = [str(field or "").strip() for field in reader.fieldnames]
    normalised = []
    for field in fieldnames:
        key = field.lower().replace(" ", "").replace("-", "").replace("_", "")
        normalised.append({"raw": field, "key": key})

    if not any(item["key"] == "question" for item in normalised):
        raise ValueError("CSV must contain a Question column.")

    rows = []
    for row in reader:
        cleaned = {}
        for raw_field, value in row.items():
            cleaned[raw_field.strip()] = "" if value is None else str(value).strip()
        rows.append(cleaned)
    return rows


def build_processed_rows(rows):
    valid_rows = process_csv_rows(rows)
    if not valid_rows:
        return [], []

    question_map = OrderedDict()
    for row in valid_rows:
        question = str(row.get("Question") or row.get("question") or "").strip()
        if question:
            question_map.setdefault(question, {**row, "Question": question})

    unique_questions = [{"question": question} for question in question_map.keys()]
    extracted = extract_topics_with_ai(unique_questions)
    extracted_map = {item["question"]: item for item in extracted}

    processed = []
    for row in valid_rows:
        question = str(row.get("Question") or row.get("question") or "").strip()
        info = extracted_map.get(question, {"topic": "Other", "normalized_topic": "Other"})
        result = dict(row)
        result["Topic"] = info.get("topic") or "Other"
        result["Normalized Topic"] = info.get("normalized_topic") or result["Topic"]
        processed.append(result)

    frequency = build_topic_frequency(processed)
    return processed, frequency


def extract_topics_with_ai(items):
    safe_items = [_normalise_question_item(item) for item in items if item is not None]
    safe_items = [item for item in safe_items if item.get("question")]
    if not safe_items:
        return []

    unique_items = []
    seen = set()
    for item in safe_items:
        question = item["question"]
        if question in seen:
            continue
        seen.add(question)
        unique_items.append({"question": question})

    fallback = normalize_topics(unique_items)
    fallback_map = {item["question"]: item for item in fallback}
    if not os.getenv("GEMINI_API_KEY"):
        return [
            {"question": item["question"], "topic": fallback_map.get(item["question"], {}).get("topic", "Other"), "normalized_topic": fallback_map.get(item["question"], {}).get("normalized_topic", "Other")}
            for item in safe_items
        ]

    questions = [item["question"] for item in unique_items]
    try:
        raw_topics = _topic_ai_request(
            "Extract exactly one short topic name for each question below. "
            "Return only a JSON array of strings in the same order. Do not answer the questions.\n\n"
            + json.dumps(questions, ensure_ascii=False)
        )
        if not isinstance(raw_topics, list) or len(raw_topics) != len(questions):
            raise ValueError("Invalid topic extraction response")
        raw_topics = [str(topic).strip() or "Other" for topic in raw_topics]

        unique_raw = list(dict.fromkeys(raw_topics))
        normalized_topics = _topic_ai_request(
            "You are normalizing topics extracted from exam questions.\n"
            "Group topics only when they refer to the same underlying concept.\n"
            "Do not use any predefined subject or topic list.\n"
            "Do not merge topics merely because they belong to the same broad area.\n"
            "Give each group one short canonical topic name.\n"
            "Preserve genuinely different concepts as separate topics.\n"
            "Return one normalized topic for every input topic, in the same order.\n\n"
            + json.dumps(unique_raw, ensure_ascii=False)
        )
        if not isinstance(normalized_topics, list) or len(normalized_topics) != len(unique_raw):
            raise ValueError("Invalid topic normalization response")

        mapping = dict(zip(unique_raw, [str(topic).strip() or "Other" for topic in normalized_topics]))
        answer = []
        for item in safe_items:
            question = item["question"]
            raw = raw_topics[questions.index(question)] if question in questions else "Other"
            fallback_entry = fallback_map.get(question, {})
            normalized = fallback_entry.get("normalized_topic") or mapping.get(raw, raw) or "Other"
            answer.append({
                "question": question,
                "topic": raw,
                "normalized_topic": normalized,
            })
        return answer
    except (RuntimeError, ValueError, json.JSONDecodeError, TypeError):
        return [
            {"question": item["question"], "topic": fallback_map.get(item["question"], {}).get("topic", "Other"), "normalized_topic": fallback_map.get(item["question"], {}).get("normalized_topic", "Other")}
            for item in safe_items
        ]


def parse_profile_form(content_type, body):
    header = (
        f"Content-Type: {content_type}\r\n"
        "MIME-Version: 1.0\r\n\r\n"
    ).encode("ascii")
    message = BytesParser(policy=policy.default).parsebytes(header + body)
    if not message.is_multipart():
        raise ValueError("Profile updates must use multipart form data.")

    values = {}
    avatar = None
    allowed_fields = {"name", "email", "role", "phone", "bio", "remove_avatar"}
    for part in message.iter_parts():
        if part.get_content_disposition() != "form-data":
            continue
        field_name = part.get_param("name", header="content-disposition")
        if not field_name:
            continue

        data = part.get_payload(decode=True) or b""
        filename = part.get_filename()
        if field_name == "avatar" and filename:
            if len(data) > MAX_AVATAR_BYTES:
                raise ValueError("Profile photos must be 4 MB or smaller.")
            avatar = (part.get_content_type(), data)
        elif field_name in allowed_fields:
            if field_name in values:
                raise ValueError("Duplicate profile fields are not allowed.")
            values[field_name] = data.decode("utf-8").strip()

    for required_field in ("name", "email", "role"):
        if required_field not in values:
            raise ValueError(f"Missing profile field: {required_field}.")
    return values, avatar


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, payload, extra_headers=None):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        for name, value in (extra_headers or {}).items():
            self.send_header(name, value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_pdf(self, payload):
        pdf = create_questions_pdf(payload.get("subject"), payload.get("rows", []))
        filename = pdf_filename(payload.get("subject"))
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(pdf)))
        self.end_headers()
        self.wfile.write(pdf)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json(400, {"error": "Invalid Content-Length header."})
            return
        request_limit = MAX_AVATAR_BYTES + 64 * 1024 if self.path == "/api/profile" else MAX_BODY_BYTES
        if length > MAX_BODY_BYTES:
            self.send_json(413, {"error": "Uploaded data is too large (maximum 50 MB)."})
            return
        if length > request_limit:
            self.send_json(413, {"error": "Profile photos must be 4 MB or smaller."})
            return
        try:
            body = self.rfile.read(length)
            if self.path == "/api/profile":
                content_type = self.headers.get("Content-Type", "")
                if not content_type.lower().startswith("multipart/form-data;"):
                    self.send_json(400, {"error": "Profile updates must use multipart form data."})
                    return
                values, avatar = parse_profile_form(content_type, body)
                token = session_token_from_cookie(self.headers.get("Cookie"))
                user = get_user_for_session(token)
                if not user:
                    self.send_json(401, {"error": "Please sign in to update your profile."})
                    return
                updated_user = update_user_profile(
                    user["_id"],
                    values,
                    avatar=avatar,
                    remove_avatar=values.get("remove_avatar") == "true",
                )
                self.send_json(200, {"user": profile_for_user(updated_user)})
                return

            payload = (
                {}
                if self.path == "/api/logout" and not body
                else json.loads(body.decode("utf-8"))
            )
            if not isinstance(payload, dict):
                self.send_json(400, {"error": "Request body must be a JSON object."})
                return
            if self.path == "/api/register":
                user = create_user(
                    payload.get("name"),
                    payload.get("email"),
                    payload.get("password"),
                )
                token, max_age = create_session(user["_id"], remember_me=True)
                self.send_json(
                    201,
                    {"user": public_user(user)},
                    {"Set-Cookie": session_cookie(token, max_age)},
                )
                return
            elif self.path == "/api/login":
                user = authenticate_user(
                    payload.get("email"),
                    payload.get("password"),
                )
                if not user:
                    self.send_json(401, {"error": "Invalid email or password."})
                    return
                token, max_age = create_session(
                    user["_id"],
                    remember_me=payload.get("remember_me") is True,
                )
                self.send_json(
                    200,
                    {"user": public_user(user)},
                    {"Set-Cookie": session_cookie(token, max_age)},
                )
                return
            elif self.path == "/api/logout":
                token = session_token_from_cookie(self.headers.get("Cookie"))
                delete_session(token)
                self.send_json(
                    200,
                    {"message": "Signed out."},
                    {"Set-Cookie": cleared_session_cookie()},
                )
                return
            if self.path == "/api/chat":
                result = gemini_request(chat_contents(payload))
                self.send_json(200, {"reply": response_text(result)})
                return
            elif self.path == "/api/analyze-pyq":
                self.send_json(200, analyze_files(payload.get("files", [])))
                return
            elif self.path == "/api/download-pyq-pdf":
                self.send_pdf(payload)
                return
            elif self.path == "/api/extract-topics":
                if payload.get("csv_text") is not None:
                    rows = parse_csv_rows(payload["csv_text"])
                    processed, frequency = build_processed_rows(rows)
                    self.send_json(200, {
                        "rows": processed,
                        "topics": [{
                            "question": row.get("Question", ""),
                            "topic": row.get("Topic", "Other"),
                            "normalized_topic": row.get("Normalized Topic", row.get("Topic", "Other")),
                        } for row in processed],
                        "frequency": frequency,
                        "metadata": {"total_questions": len(processed), "unique_topics": len({row.get("Normalized Topic", row.get("Topic", "Other")) for row in processed})},
                    })
                    return

                questions = payload.get("questions", payload.get("rows", []))
                if questions and isinstance(questions[0], dict) and ("Question" in questions[0] or "question" in questions[0]):
                    clean_rows = process_csv_rows(questions)
                    processed, frequency = build_processed_rows(clean_rows)
                    self.send_json(200, {
                        "rows": processed,
                        "topics": [{
                            "question": row.get("Question", ""),
                            "topic": row.get("Topic", "Other"),
                            "normalized_topic": row.get("Normalized Topic", row.get("Topic", "Other")),
                        } for row in processed],
                        "frequency": frequency,
                        "metadata": {"total_questions": len(processed), "unique_topics": len({row.get("Normalized Topic", row.get("Topic", "Other")) for row in processed})},
                    })
                    return

                self.send_json(200, {"topics": extract_topics_with_ai(questions)})
                return
            elif self.path == "/api/analyze":
                result = gemini_request(analyze_contents(payload))
            else:
                self.send_json(404, {"error": "API endpoint not found"})
                return
            self.send_json(200, {"reply": response_text(result)})
        except EmailAlreadyRegistered as error:
            self.send_json(409, {"error": str(error)})
        except DatabaseUnavailable as error:
            print(f"Authentication database error: {error}")
            self.send_json(503, {"error": str(error)})
        except (json.JSONDecodeError, KeyError, RuntimeError, ValueError) as error:
            self.send_json(400, {"error": str(error)})

    def do_GET(self):
        path = urlparse(self.path).path
        if path in {"/api/me", "/api/profile", "/api/profile/avatar"}:
            try:
                token = session_token_from_cookie(self.headers.get("Cookie"))
                user = get_user_for_session(token)
                if not user:
                    self.send_json(401, {"error": "Not signed in."})
                    return
                if path == "/api/profile/avatar":
                    image = user.get("avatar_data")
                    content_type = user.get("avatar_content_type")
                    if not image or content_type not in {"image/jpeg", "image/png", "image/webp"}:
                        self.send_error(404, "Profile photo not found")
                        return
                    body = bytes(image)
                    self.send_response(200)
                    self.send_header("Content-Type", content_type)
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("X-Content-Type-Options", "nosniff")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)
                    return
                if path == "/api/profile":
                    self.send_json(200, {"user": profile_for_user(user)})
                    return
                self.send_json(200, {"user": public_user(user)})
            except DatabaseUnavailable as error:
                print(f"Authentication database error: {error}")
                self.send_json(503, {"error": str(error)})
            return

        relative = "index.html" if path == "/" else path.lstrip("/")
        requested = (ROOT / relative).resolve()
        if ROOT not in requested.parents and requested != ROOT:
            self.send_error(403)
            return
        if not requested.is_file():
            self.send_error(404)
            return
        content_type = mimetypes.guess_type(requested.name)[0] or "application/octet-stream"
        body = requested.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format_string, *args):
        print(f"{self.address_string()} - {format_string % args}")


if __name__ == "__main__":
    load_local_env()
    print(f"AI Study Assistant running at http://{HOST}:{PORT}")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
