"""Character portrait matting & SHA-256 cached cutouts + media download helper.

Uses border-connected BFS flood-fill, guarded interior-loop background removal,
edge cream decontamination, detached speck cleanup, and tight foot cropping.
"""
from __future__ import annotations

import hashlib
import ipaddress
import os
import pathlib
import socket
import urllib.parse
import urllib.request
from collections import deque
from typing import Any

import numpy as np
from PIL import Image

from .config import ASSETS_DIR, CACHE_DIR, SERVICE_ROOT, ensure_runtime_dirs

MAX_IMAGE_DOWNLOAD_BYTES = 15 * 1024 * 1024  # 15 MiB
DEFAULT_ALLOWED_MEDIA_HOSTS: tuple[str, ...] = (
    "fal.media",
    "fal.ai",
    "volces.com",
    "volccdn.com",
    "bytecdn.cn",
)
_CGNAT_NETWORK = ipaddress.ip_network("100.64.0.0/10")


class _NoRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Block all automatic HTTP redirects so redirect hops cannot bypass SSRF checks."""

    def redirect_request(self, req: Any, fp: Any, code: int, msg: str, headers: Any, newurl: str) -> Any:
        raise ValueError(f"HTTP redirects are not allowed for image downloads (status {code})")


def _normalize_allowed_host(raw: str) -> str:
    host = raw.strip().lower().strip(".")
    if not host or any(ch.isspace() for ch in host):
        return ""
    try:
        ipaddress.ip_address(host)
        return ""
    except ValueError:
        return host


def get_allowed_media_hosts() -> tuple[str, ...]:
    """Build the trusted media host allowlist from defaults, VIDEO_MEDIA_HOSTS, and APP_BASE_URL."""
    hosts: list[str] = list(DEFAULT_ALLOWED_MEDIA_HOSTS)
    for entry in os.environ.get("VIDEO_MEDIA_HOSTS", "").split(","):
        normalized = _normalize_allowed_host(entry)
        if normalized and normalized not in hosts:
            hosts.append(normalized)
    app_base = os.environ.get("APP_BASE_URL", "").strip()
    if app_base:
        parsed_base = urllib.parse.urlsplit(app_base)
        if parsed_base.scheme.lower() == "https" and parsed_base.hostname:
            normalized = _normalize_allowed_host(parsed_base.hostname)
            if normalized and normalized not in hosts:
                hosts.append(normalized)
    return tuple(hosts)


def _is_public_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str.split("%", 1)[0])
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    if isinstance(ip, ipaddress.IPv4Address) and ip in _CGNAT_NETWORK:
        return False
    if (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
        or not ip.is_global
    ):
        return False
    return True


def _resolve_safe_local_asset(raw: str) -> pathlib.Path | None:
    """Allow only relative paths strictly contained inside the bundled ASSETS_DIR."""
    if not raw or "://" in raw or raw.startswith(("file:", "data:", "/", "\\", "~")) or "\x00" in raw:
        return None
    normalized = raw.replace("\\", "/")
    pure = pathlib.PurePosixPath(normalized)
    if pure.is_absolute() or any(part in ("..", "") or part.startswith(".") for part in pure.parts):
        return None
    safe_root = ASSETS_DIR.resolve()
    for candidate in (SERVICE_ROOT / normalized, ASSETS_DIR / normalized):
        try:
            resolved = candidate.resolve(strict=True)
        except OSError:
            continue
        if resolved.is_relative_to(safe_root) and resolved.is_file():
            return resolved
    return None


def validate_remote_image_url(url: str) -> str:
    """Validate HTTPS scheme, host allowlist, and public-only DNS resolution."""
    if not url or any(ord(ch) < 32 or ord(ch) == 127 for ch in url):
        raise ValueError("Invalid image URL.")
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme.lower() != "https":
        raise ValueError(f"Only https:// image URLs are allowed (got scheme '{parsed.scheme}').")
    if parsed.username or parsed.password:
        raise ValueError("Credentials in image URLs are not allowed.")
    raw_host = (parsed.hostname or "").lower()
    if not raw_host or raw_host.endswith("."):
        raise ValueError("Image URL is missing a valid hostname.")
    if raw_host in ("localhost",) or raw_host.endswith((".localhost", ".local", ".internal")):
        raise ValueError(f"Image host '{raw_host}' is not allowed.")
    try:
        ipaddress.ip_address(raw_host)
        raise ValueError("Direct IP address image URLs are not allowed.")
    except ValueError as exc:
        if "Direct IP address" in str(exc):
            raise

    allowed_hosts = get_allowed_media_hosts()
    if not any(raw_host == h or raw_host.endswith("." + h) for h in allowed_hosts):
        raise ValueError(f"Image host '{raw_host}' is not in the allowed media hosts list.")

    port = parsed.port or 443
    try:
        addrinfos = socket.getaddrinfo(raw_host, port, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise ValueError(f"Failed to resolve image host '{raw_host}': {exc}") from exc
    if not addrinfos:
        raise ValueError(f"Image host '{raw_host}' returned no DNS records.")
    for info in addrinfos:
        ip_str = str(info[4][0])
        if not _is_public_ip(ip_str):
            raise ValueError(f"Image host '{raw_host}' resolved to disallowed IP address '{ip_str}'.")
    return url


def _build_safe_opener() -> urllib.request.OpenerDirector:
    opener = urllib.request.OpenerDirector()
    opener.add_handler(urllib.request.HTTPSHandler())
    opener.add_handler(urllib.request.HTTPDefaultErrorHandler())
    opener.add_handler(_NoRedirectHandler())
    return opener


def _read_bounded_response(resp: Any, max_bytes: int = MAX_IMAGE_DOWNLOAD_BYTES) -> bytes:
    headers = getattr(resp, "headers", None)
    if headers is not None:
        raw_cl = headers.get("Content-Length")
        if raw_cl is not None:
            try:
                content_length = int(raw_cl)
            except (TypeError, ValueError):
                content_length = None
            if content_length is not None and content_length > max_bytes:
                raise ValueError(f"Remote image exceeds maximum allowed size ({max_bytes} bytes).")

    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = resp.read(65536)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ValueError(f"Remote image exceeds maximum allowed size ({max_bytes} bytes).")
        chunks.append(chunk)
    return b"".join(chunks)


def download_cached_image(
    url: str,
    allow_missing: bool = False,
    max_bytes: int = MAX_IMAGE_DOWNLOAD_BYTES,
) -> pathlib.Path | None:
    """Download a validated remote image once (with SSRF/size guards) and cache it by URL SHA-256."""
    ensure_runtime_dirs()
    if not url or not isinstance(url, str):
        return None
    raw = url.strip()
    if not raw:
        return None

    tmp: pathlib.Path | None = None
    try:
        local_safe = _resolve_safe_local_asset(raw)
        if local_safe is not None:
            return local_safe

        safe_url = validate_remote_image_url(raw)
        key = hashlib.sha256(safe_url.encode("utf-8")).hexdigest()[:24]
        ext = pathlib.Path(urllib.parse.urlsplit(safe_url).path).suffix.lower()
        if ext not in (".png", ".webp", ".jpg", ".jpeg"):
            ext = ".webp"
        dest = CACHE_DIR / "downloads" / f"{key}{ext}"
        if dest.exists() and dest.stat().st_size > 0:
            return dest

        req = urllib.request.Request(safe_url, headers={"User-Agent": "CWriteTheaterWorker/1.0"})
        opener = _build_safe_opener()
        with opener.open(req, timeout=30) as resp:
            status = getattr(resp, "status", 200)
            if status != 200:
                raise RuntimeError(f"HTTP {status} downloading image")
            data = _read_bounded_response(resp, max_bytes=max_bytes)

        tmp = dest.with_suffix(".tmp")
        tmp.write_bytes(data)
        with Image.open(tmp) as im:
            im.verify()
        tmp.replace(dest)
        return dest
    except Exception:
        if tmp is not None:
            tmp.unlink(missing_ok=True)
        if allow_missing:
            return None
        raise


def _sample_border_bg(rgb: np.ndarray) -> np.ndarray:
    border = np.concatenate(
        [
            rgb[:4, :, :].reshape(-1, 3),
            rgb[-4:, :, :].reshape(-1, 3),
            rgb[:, :4, :].reshape(-1, 3),
            rgb[:, -4:, :].reshape(-1, 3),
        ],
        axis=0,
    )
    return np.median(border, axis=0).astype(np.float32)


def _perceptual_dist(rgb: np.ndarray, bg: np.ndarray) -> np.ndarray:
    diff = rgb.astype(np.float32) - bg[None, None, :]
    weights = np.array([0.299, 0.587, 0.114], dtype=np.float32) * 3.0
    return np.sqrt(np.sum((diff ** 2) * weights[None, None, :], axis=2))


def _flood_fill_border(dist: np.ndarray, thresh: float = 28.0) -> np.ndarray:
    h, w = dist.shape
    bg_mask = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        if dist[0, x] <= thresh:
            bg_mask[0, x] = True
            q.append((0, x))
        if dist[h - 1, x] <= thresh and not bg_mask[h - 1, x]:
            bg_mask[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(1, h - 1):
        if dist[y, 0] <= thresh and not bg_mask[y, 0]:
            bg_mask[y, 0] = True
            q.append((y, 0))
        if dist[y, w - 1] <= thresh and not bg_mask[y, w - 1]:
            bg_mask[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        y, x = q.popleft()
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and not bg_mask[ny, nx]:
                if dist[ny, nx] <= thresh:
                    bg_mask[ny, nx] = True
                    q.append((ny, nx))
    return bg_mask


def _remove_interior_bg_loops(
    rgb: np.ndarray, dist: np.ndarray, bg_mask: np.ndarray, bg_rgb: np.ndarray
) -> np.ndarray:
    h, w = dist.shape
    max_c = rgb.max(axis=2).astype(np.float32)
    min_c = rgb.min(axis=2).astype(np.float32)
    sat = (max_c - min_c) / np.maximum(max_c, 1.0)
    bg_sat = float((bg_rgb.max() - bg_rgb.min()) / max(bg_rgb.max(), 1.0))

    cand = (~bg_mask) & (dist < 14.0) & (np.abs(sat - bg_sat) < 0.08)
    visited = np.zeros((h, w), dtype=bool)
    ys, xs = np.nonzero(cand)

    for y0, x0 in zip(ys, xs):
        if visited[y0, x0]:
            continue
        comp: list[tuple[int, int]] = []
        q = deque([(int(y0), int(x0))])
        visited[y0, x0] = True
        while q:
            y, x = q.popleft()
            comp.append((y, x))
            for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and cand[ny, nx]:
                    visited[ny, nx] = True
                    q.append((ny, nx))
        if len(comp) >= 180:
            comp_set = set(comp)
            outline_hits = 0
            border_hits = 0
            for y, x in comp:
                for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and (ny, nx) not in comp_set:
                        border_hits += 1
                        lum = 0.299 * rgb[ny, nx, 0] + 0.587 * rgb[ny, nx, 1] + 0.114 * rgb[ny, nx, 2]
                        if lum < 145:
                            outline_hits += 1
            if border_hits > 0 and (outline_hits / border_hits) >= 0.45:
                for y, x in comp:
                    bg_mask[y, x] = True
    return bg_mask


def _keep_main_subject_and_clean_feet(rgba: np.ndarray, bg_rgb: np.ndarray) -> np.ndarray:
    h, w, _ = rgba.shape
    fg = rgba[:, :, 3] > 20
    visited = np.zeros((h, w), dtype=bool)
    comps: list[list[tuple[int, int]]] = []
    ys, xs = np.nonzero(fg)

    for y0, x0 in zip(ys, xs):
        if visited[y0, x0]:
            continue
        comp: list[tuple[int, int]] = []
        q = deque([(int(y0), int(x0))])
        visited[y0, x0] = True
        while q:
            y, x = q.popleft()
            comp.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    if dy == 0 and dx == 0:
                        continue
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and fg[ny, nx]:
                        visited[ny, nx] = True
                        q.append((ny, nx))
        comps.append(comp)

    if comps:
        max_len = max(len(c) for c in comps)
        for comp in comps:
            if len(comp) < max(250, max_len * 0.02):
                for y, x in comp:
                    rgba[y, x, 3] = 0

    ys2, _ = np.nonzero(rgba[:, :, 3] > 20)
    if len(ys2) > 0:
        y_bot = int(ys2.max())
        y_top = int(ys2.min())
        foot_band = int(y_bot - 0.09 * (y_bot - y_top))
        rgb = rgba[:, :, :3].astype(np.float32)
        dist = _perceptual_dist(rgb, bg_rgb)
        a = rgba[:, :, 3]
        smudge = (np.arange(h)[:, None] >= foot_band) & (a > 0) & (a < 235) & (dist < 75.0)
        rgba[smudge, 3] = 0
    return rgba


def matte_character_file(src_path: pathlib.Path, sprite_ref_path: pathlib.Path | None = None) -> pathlib.Path:
    """Matte a character image to transparent RGBA PNG, cached by source bytes SHA-256."""
    ensure_runtime_dirs()
    raw_bytes = src_path.read_bytes()
    h_obj = hashlib.sha256(raw_bytes)
    if sprite_ref_path and sprite_ref_path.exists():
        h_obj.update(sprite_ref_path.read_bytes())
    digest = h_obj.hexdigest()[:24]
    cached_png = CACHE_DIR / "cutouts" / f"{digest}.png"
    if cached_png.exists() and cached_png.stat().st_size > 0:
        return cached_png

    im = Image.open(src_path).convert("RGBA")
    arr = np.array(im, dtype=np.uint8)
    rgb = arr[:, :, :3].astype(np.float32)
    existing_alpha = arr[:, :, 3].astype(np.float32)

    # If the source image is already genuinely transparent around border, keep its alpha + clean crop
    border_alpha = np.concatenate(
        [existing_alpha[:4, :].ravel(), existing_alpha[-4:, :].ravel(), existing_alpha[:, :4].ravel(), existing_alpha[:, -4:].ravel()]
    )
    if float(np.median(border_alpha)) < 32.0:
        out_rgba = arr.copy()
    else:
        bg_rgb = _sample_border_bg(rgb)
        dist = _perceptual_dist(rgb, bg_rgb)
        bg_mask = _flood_fill_border(dist, thresh=28.0)
        bg_mask = _remove_interior_bg_loops(rgb, dist, bg_mask, bg_rgb)
        alpha = np.where(bg_mask, 0.0, 255.0).astype(np.float32)

        if sprite_ref_path and sprite_ref_path.exists():
            sp_arr = np.array(Image.open(sprite_ref_path).convert("RGBA"), dtype=np.float32)
            if sp_arr.shape[:2] == alpha.shape:
                alpha = np.minimum(alpha, sp_arr[:, :, 3])

        trans = alpha < 128
        pad = np.pad(trans, 1, mode="constant", constant_values=True)
        adj_bg = pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:]
        adj_bg2 = pad[:-2, :-2] | pad[:-2, 2:] | pad[2:, :-2] | pad[2:, 2:] | adj_bg

        rim = (~trans) & adj_bg2
        rim_blend = rim & (dist < 62.0)
        t = np.clip((dist - 22.0) / (62.0 - 22.0), 0.0, 1.0)
        alpha[rim_blend] = np.minimum(alpha[rim_blend], t[rim_blend] * 255.0)

        out_rgb = rgb.copy()
        decontam_mask = (alpha > 0) & (alpha < 250)
        if np.any(decontam_mask):
            a_norm = np.maximum(alpha[decontam_mask] / 255.0, 0.14)[:, None]
            fg_est = (rgb[decontam_mask] - (1.0 - a_norm) * bg_rgb[None, :]) / a_norm
            out_rgb[decontam_mask] = np.clip(fg_est, 0.0, 255.0)

        out_alpha = np.clip(np.round(alpha), 0, 255).astype(np.uint8)
        out_rgba = np.dstack([np.clip(np.round(out_rgb), 0, 255).astype(np.uint8), out_alpha])
        out_rgba = _keep_main_subject_and_clean_feet(out_rgba, bg_rgb)

    h, w, _ = out_rgba.shape
    ys, xs = np.nonzero(out_rgba[:, :, 3] > 8)
    if len(ys) > 0:
        y0 = max(0, int(ys.min()) - 8)
        y1 = min(h, int(ys.max()) + 9)
        x0 = max(0, int(xs.min()) - 8)
        x1 = min(w, int(xs.max()) + 9)
        out_rgba = out_rgba[y0:y1, x0:x1]

    tmp = cached_png.with_suffix(".tmp.png")
    Image.fromarray(out_rgba, mode="RGBA").save(tmp)
    tmp.replace(cached_png)
    return cached_png
