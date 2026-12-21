"""Security & hardening unit tests for theater-worker cutouts, asset server, and HTTP Range handling."""
from __future__ import annotations

import http.client
import os
import pathlib
import socket
import tempfile
import threading
import unittest
from unittest import mock

from service.config import ASSETS_DIR, SERVICE_ROOT
from service.cutouts import (
    MAX_IMAGE_DOWNLOAD_BYTES,
    _NoRedirectHandler,
    _is_public_ip,
    download_cached_image,
    validate_remote_image_url,
)
from service.renderer import start_asset_server
from service.server import TheaterWorkerApp, _parse_byte_range, create_worker_server


class _FakeResponse:
    def __init__(self, chunks: list[bytes], status: int = 200, headers: dict[str, str] | None = None) -> None:
        self._chunks = list(chunks)
        self.status = status
        self.headers = headers or {}

    def read(self, _size: int = -1) -> bytes:
        return self._chunks.pop(0) if self._chunks else b""

    def __enter__(self) -> "_FakeResponse":
        return self

    def __exit__(self, *args: object) -> None:
        pass


class TestCutoutsSSRFAndLocalReadGuards(unittest.TestCase):
    def test_blocks_arbitrary_local_paths_and_traversal(self) -> None:
        for bad in (
            "/etc/passwd",
            "/etc/hosts",
            "../../.env",
            "../package.json",
            "data/jobs.db",
            "service/config.py",
            "engine/assets/cwritelite/../../../.env",
            "file:///etc/passwd",
            "file:///etc/hosts",
            "ftp://fal.media/image.png",
            "data:image/png;base64,iVBORw0KGgo=",
            "http://fal.media/image.png",
        ):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    download_cached_image(bad, allow_missing=False)
                self.assertIsNone(download_cached_image(bad, allow_missing=True))

    def test_allows_only_safe_relative_bundled_asset_inside_assets_dir(self) -> None:
        sample = ASSETS_DIR / "examples" / "park.webp"
        if sample.exists():
            rel = str(sample.relative_to(SERVICE_ROOT))
            resolved = download_cached_image(rel, allow_missing=False)
            self.assertEqual(resolved, sample.resolve())

    def test_blocks_private_loopback_linklocal_metadata_and_ipv6_ips(self) -> None:
        disallowed_ips = [
            "127.0.0.1",
            "127.255.255.254",
            "10.0.0.1",
            "172.16.0.1",
            "172.31.255.254",
            "192.168.1.1",
            "169.254.169.254",
            "0.0.0.0",
            "0.1.2.3",
            "100.64.0.1",
            "224.0.0.1",
            "::1",
            "fc00::1",
            "fd12:3456::1",
            "fe80::1",
            "fe80::1%en0",
            "::ffff:127.0.0.1",
            "::ffff:169.254.169.254",
        ]
        for ip in disallowed_ips:
            with self.subTest(ip=ip):
                self.assertFalse(_is_public_ip(ip))

        self.assertTrue(_is_public_ip("93.184.216.34"))
        self.assertTrue(_is_public_ip("2606:4700:4700::1111"))

    def test_blocks_disallowed_hosts_ip_literals_and_private_dns_resolutions(self) -> None:
        for bad_url in (
            "https://evil.example/img.png",
            "https://169.254.169.254/latest/meta-data/",
            "https://127.0.0.1/secret.png",
            "https://[::1]/secret.png",
            "https://localhost/secret.png",
            "https://user:pass@v3.fal.media/img.png",
        ):
            with self.subTest(bad_url=bad_url):
                with self.assertRaises(ValueError):
                    validate_remote_image_url(bad_url)

        # Allowlisted host resolving to private/metadata IP must still be blocked
        fake_metadata_dns = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("169.254.169.254", 443))]
        with mock.patch("service.cutouts.socket.getaddrinfo", return_value=fake_metadata_dns):
            with self.assertRaises(ValueError):
                validate_remote_image_url("https://v3.fal.media/files/avatar.png")

        fake_loopback_v6 = [(socket.AF_INET6, socket.SOCK_STREAM, 6, "", ("::1", 443, 0, 0))]
        with mock.patch("service.cutouts.socket.getaddrinfo", return_value=fake_loopback_v6):
            with self.assertRaises(ValueError):
                validate_remote_image_url("https://v3.fal.media/files/avatar.png")

    def test_respects_video_media_hosts_env_and_blocks_redirects_and_oversized_responses(self) -> None:
        handler = _NoRedirectHandler()
        with self.assertRaises(ValueError):
            handler.redirect_request(None, None, 302, "Found", {}, "http://169.254.169.254/")

        fake_public_dns = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443))]
        old_hosts = os.environ.get("VIDEO_MEDIA_HOSTS")
        os.environ["VIDEO_MEDIA_HOSTS"] = "media.trusted.example"
        try:
            with mock.patch("service.cutouts.socket.getaddrinfo", return_value=fake_public_dns):
                self.assertEqual(
                    validate_remote_image_url("https://img.media.trusted.example/cat.png"),
                    "https://img.media.trusted.example/cat.png",
                )

                # Oversized by Content-Length header
                oversized_header_resp = _FakeResponse(
                    [b"x" * 10],
                    status=200,
                    headers={"Content-Length": str(MAX_IMAGE_DOWNLOAD_BYTES + 1)},
                )
                fake_opener = mock.MagicMock()
                fake_opener.open.return_value = oversized_header_resp
                with mock.patch("service.cutouts._build_safe_opener", return_value=fake_opener):
                    with self.assertRaises(ValueError):
                        download_cached_image("https://img.media.trusted.example/huge-header.png")

                # Oversized while streaming without Content-Length
                oversized_stream_resp = _FakeResponse([b"a" * 600, b"b" * 600], status=200, headers={})
                fake_opener.open.return_value = oversized_stream_resp
                with mock.patch("service.cutouts._build_safe_opener", return_value=fake_opener):
                    with self.assertRaises(ValueError):
                        download_cached_image(
                            "https://img.media.trusted.example/huge-stream.png",
                            max_bytes=1024,
                        )
        finally:
            if old_hosts is None:
                os.environ.pop("VIDEO_MEDIA_HOSTS", None)
            else:
                os.environ["VIDEO_MEDIA_HOSTS"] = old_hosts


class TestRestrictedAssetServer(unittest.TestCase):
    def test_asset_server_only_serves_explicit_allowed_directories(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            root = pathlib.Path(td).resolve()
            (root / "engine" / "web").mkdir(parents=True)
            (root / "cache" / "cutouts").mkdir(parents=True)
            (root / "jobs" / "job_allowed").mkdir(parents=True)
            (root / "jobs" / "job_other").mkdir(parents=True)
            (root / "data").mkdir(parents=True)
            (root / "service").mkdir(parents=True)

            (root / "engine" / "web" / "index.html").write_text("<h1>ok</h1>", encoding="utf-8")
            (root / "cache" / "cutouts" / "a.png").write_bytes(b"\x89PNGtest")
            (root / "jobs" / "job_allowed" / "timeline.json").write_text('{"ok":true}', encoding="utf-8")
            (root / "jobs" / "job_other" / "timeline.json").write_text('{"secret":true}', encoding="utf-8")
            (root / "data" / "jobs.db").write_bytes(b"SQLITE_SECRET")
            (root / ".env").write_text("VIDEO_WORKER_SECRET=leak\n", encoding="utf-8")
            (root / "service" / "server.py").write_text("# python source\n", encoding="utf-8")

            srv, port = start_asset_server(
                root,
                allowed_dirs=(root / "engine", root / "cache", root / "jobs" / "job_allowed"),
            )
            try:
                def raw_get(path: str) -> tuple[int, bytes]:
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                    try:
                        conn.request("GET", path)
                        resp = conn.getresponse()
                        return resp.status, resp.read()
                    finally:
                        conn.close()

                # Allowed paths succeed
                status, body = raw_get("/engine/web/index.html")
                self.assertEqual(status, 200)
                self.assertIn(b"<h1>ok</h1>", body)

                status, body = raw_get("/cache/cutouts/a.png")
                self.assertEqual(status, 200)
                self.assertTrue(body.startswith(b"\x89PNG"))

                status, body = raw_get("/jobs/job_allowed/timeline.json")
                self.assertEqual(status, 200)
                self.assertEqual(body, b'{"ok":true}')

                # Blocked sensitive paths and traversal
                for blocked_path in (
                    "/data/jobs.db",
                    "/.env",
                    "/service/server.py",
                    "/jobs/job_other/timeline.json",
                    "/engine/../data/jobs.db",
                    "/engine/%2e%2e/data/jobs.db",
                    "/engine/%2e%2e/.env",
                    "/../../etc/passwd",
                    "/",
                ):
                    with self.subTest(blocked_path=blocked_path):
                        st, _ = raw_get(blocked_path)
                        self.assertEqual(st, 403)
            finally:
                srv.shutdown()
                srv.server_close()

        # Verify default SERVICE_ROOT call serves engine/web/index.html and blocks service/server.py
        srv2, port2 = start_asset_server(SERVICE_ROOT)
        try:
            conn = http.client.HTTPConnection("127.0.0.1", port2, timeout=5)
            conn.request("GET", "/engine/web/index.html")
            self.assertEqual(conn.getresponse().status, 200)
            conn.request("GET", "/service/server.py")
            self.assertEqual(conn.getresponse().status, 403)
            conn.request("GET", "/data/jobs.db")
            self.assertEqual(conn.getresponse().status, 403)
            conn.close()
        finally:
            srv2.shutdown()
            srv2.server_close()


class TestRangeHeaderHardening(unittest.TestCase):
    def test_parse_byte_range_valid_and_edge_cases(self) -> None:
        self.assertEqual(_parse_byte_range("bytes=0-9", 36), (0, 9))
        self.assertEqual(_parse_byte_range("bytes=10-", 36), (10, 35))
        self.assertEqual(_parse_byte_range("bytes=-10", 36), (26, 35))
        self.assertEqual(_parse_byte_range("bytes=-100", 36), (0, 35))
        self.assertEqual(_parse_byte_range("bytes=0-999", 36), (0, 35))

        for bad in (
            "bytes=abc-def",
            "bytes=-",
            "bytes=10",
            "bytes=20-10",
            "bytes=36-40",
            "bytes=-0",
            "bytes=-10-20",
        ):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    _parse_byte_range(bad, 36)

        with self.assertRaises(ValueError):
            _parse_byte_range("bytes=0-0", 0)
        with self.assertRaises(ValueError):
            _parse_byte_range("bytes=-1", 0)

    def test_worker_http_server_range_edge_cases_and_empty_file(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            td_path = pathlib.Path(td)
            normal_video = td_path / "video.mp4"
            normal_video.write_bytes(b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ")
            empty_video = td_path / "empty.mp4"
            empty_video.write_bytes(b"")

            app = TheaterWorkerApp(
                db_path=td_path / "jobs.db",
                worker_secret="secret-range-test",
                max_concurrent_renders=1,
            )
            # Seed two succeeded jobs directly in SQLite
            from service.schemas import JobSubmitRequest

            req1 = JobSubmitRequest.model_validate(
                {
                    "storyId": "s1",
                    "revisionHash": "rev1111",
                    "story": {"storyId": "s1", "title": "T1"},
                }
            )
            rec1 = app.store.create_job(req1)
            app.store.update_job(rec1["job_id"], status="succeeded", stage="succeeded", video_path=str(normal_video))

            req2 = JobSubmitRequest.model_validate(
                {
                    "storyId": "s2",
                    "revisionHash": "rev2222",
                    "story": {"storyId": "s2", "title": "T2"},
                }
            )
            rec2 = app.store.create_job(req2)
            app.store.update_job(rec2["job_id"], status="succeeded", stage="succeeded", video_path=str(empty_video))

            srv, app = create_worker_server("127.0.0.1", 0, app=app)
            port = srv.server_address[1]
            th = threading.Thread(target=srv.serve_forever, daemon=True)
            th.start()
            auth = {"Authorization": "Bearer secret-range-test"}
            try:
                def req(path: str, extra_headers: dict[str, str] | None = None) -> tuple[int, dict[str, str], bytes]:
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
                    try:
                        hdrs = {**auth, **(extra_headers or {})}
                        conn.request("GET", path, headers=hdrs)
                        r = conn.getresponse()
                        return r.status, {k.lower(): v for k, v in r.getheaders()}, r.read()
                    finally:
                        conn.close()

                # Suffix range returns last 10 bytes
                st, hdrs, body = req(f"/jobs/{rec1['job_id']}/video.mp4", {"Range": "bytes=-10"})
                self.assertEqual(st, 206)
                self.assertEqual(body, b"QRSTUVWXYZ")
                self.assertEqual(hdrs.get("content-range"), "bytes 26-35/36")
                self.assertEqual(hdrs.get("x-content-type-options"), "nosniff")

                # Malformed range returns 416 instead of 500
                st, hdrs, body = req(f"/jobs/{rec1['job_id']}/video.mp4", {"Range": "bytes=not-a-number"})
                self.assertEqual(st, 416)
                self.assertEqual(hdrs.get("content-range"), "bytes */36")

                # 0-byte file with Range returns 416
                st, hdrs, body = req(f"/jobs/{rec2['job_id']}/video.mp4", {"Range": "bytes=0-0"})
                self.assertEqual(st, 416)
                self.assertEqual(hdrs.get("content-range"), "bytes */0")

                # 0-byte file without Range returns 200 with 0 bytes
                st, hdrs, body = req(f"/jobs/{rec2['job_id']}/video.mp4")
                self.assertEqual(st, 200)
                self.assertEqual(body, b"")
                self.assertEqual(hdrs.get("content-length"), "0")
            finally:
                srv.shutdown()
                srv.server_close()
                app.stop_workers()


if __name__ == "__main__":
    unittest.main()
