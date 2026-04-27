from __future__ import annotations

import json
import mimetypes
import re
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote
from uuid import uuid4

from pose_estimator import PoseEstimator


ROOT = Path(__file__).resolve().parent
UPLOAD_DIR = ROOT / "uploads"
MAX_UPLOAD_BYTES = 1024 * 1024 * 1024
VIDEO_EXTENSIONS = {".avi", ".m4v", ".mkv", ".mov", ".mp4", ".mpeg", ".mpg", ".webm"}


class AppHandler(BaseHTTPRequestHandler):
    estimator = PoseEstimator()

    def do_GET(self) -> None:
        request_path = unquote(self.path.split("?", 1)[0])
        if request_path == "/":
            request_path = "/index.html"

        static_path = (ROOT / request_path.lstrip("/")).resolve()
        if not static_path.is_relative_to(ROOT) or not static_path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        self.send_response(HTTPStatus.OK)
        content_type = mimetypes.guess_type(static_path.name)[0] or "application/octet-stream"
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(static_path.stat().st_size))
        self.end_headers()
        self.wfile.write(static_path.read_bytes())

    def do_POST(self) -> None:
        if self.path != "/api/pose":
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        try:
            video_name, video_bytes = self._read_video_upload()
            upload_path = self._save_video(video_name, video_bytes)
            result = self.estimator.analyze_video(upload_path).to_dict()
            result["upload"] = {
                "id": upload_path.stem,
                "fileName": video_name,
                "storedAs": upload_path.name,
                "bytes": upload_path.stat().st_size,
            }
            self._send_json(HTTPStatus.OK, result)
        except ValueError as error:
            self._send_json(HTTPStatus.BAD_REQUEST, {"status": "error", "message": str(error)})

    def log_message(self, format: str, *args: object) -> None:
        print(f"{self.address_string()} - {format % args}")

    def _send_json(self, status: HTTPStatus, payload: dict[str, object]) -> None:
        body = json.dumps(payload, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_video_upload(self) -> tuple[str, bytes]:
        content_type = self.headers.get("Content-Type", "")
        match = re.search(r"boundary=(?P<boundary>[^;]+)", content_type)
        if not content_type.startswith("multipart/form-data") or not match:
            raise ValueError("Expected a multipart video upload.")

        content_length = int(self.headers.get("Content-Length", "0"))
        if content_length <= 0:
            raise ValueError("Upload body is empty.")
        if content_length > MAX_UPLOAD_BYTES:
            raise ValueError("Video is too large. Maximum upload size is 1 GB.")

        body = self.rfile.read(content_length)
        boundary = ("--" + match.group("boundary").strip('"')).encode("utf-8")

        for part in body.split(boundary):
            if b'name="video"' not in part:
                continue

            header_bytes, _, file_bytes = part.partition(b"\r\n\r\n")
            if not file_bytes:
                continue

            file_bytes = file_bytes.rsplit(b"\r\n", 1)[0]
            disposition = header_bytes.decode("utf-8", errors="ignore")
            filename_match = re.search(r'filename="(?P<filename>[^"]+)"', disposition)
            filename = filename_match.group("filename") if filename_match else "upload.mp4"

            if not file_bytes:
                raise ValueError("Uploaded video is empty.")

            return filename, file_bytes

        raise ValueError("No video field was found in the upload.")

    def _save_video(self, filename: str, video_bytes: bytes) -> Path:
        suffix = Path(filename).suffix.lower()
        if suffix not in VIDEO_EXTENSIONS:
            raise ValueError("Unsupported video type. Use MP4, MOV, WebM, AVI, or MKV.")

        safe_stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", Path(filename).stem).strip("-") or "video"
        upload_path = UPLOAD_DIR / f"{uuid4().hex}-{safe_stem}{suffix}"

        UPLOAD_DIR.mkdir(exist_ok=True)
        upload_path.write_bytes(video_bytes)
        return upload_path


def main() -> None:
    server = ThreadingHTTPServer(("127.0.0.1", 8000), AppHandler)
    print("Serving TransForming at http://127.0.0.1:8000")
    server.serve_forever()


if __name__ == "__main__":
    main()
