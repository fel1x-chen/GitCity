"""Run GitCity locally with Python and Git."""

import argparse
import json
import os
import re
import subprocess
import tempfile
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from history import extract


PUBLIC = Path(__file__).resolve().parent / "public"


def repo_name(value):
    match = re.fullmatch(
        r"(?:https?://github\.com/)?([a-z0-9][a-z0-9-]{0,38})/([\w.-]+?)(?:\.git)?/?(?:[?#].*)?",
        value.strip(), re.IGNORECASE | re.ASCII,
    )
    if not match or match[2] in {".", ".."} or len(match[2]) > 100:
        raise ValueError("请输入 GitHub 公开仓库地址或 owner/repo。")
    return f"{match[1]}/{match[2]}"


def git(*args):
    return subprocess.run(
        ["git", "-c", "credential.helper=", "-c", "http.extraHeader=",
         "-c", "http.followRedirects=false", *args],
        env={**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_ASKPASS": "",
             "GIT_ALLOW_PROTOCOL": "https"},
        capture_output=True, check=True, timeout=120, encoding="utf-8", errors="replace",
    ).stdout.strip()


class Repositories:
    def __init__(self, folder):
        self.folder = folder
        self.repos = {}
        self.locks = {}

    def load(self, name, branch):
        key = name.lower()
        with self.locks.setdefault(key, threading.Lock()):
            if key not in self.repos:
                repo = Path(tempfile.mkdtemp(dir=self.folder))
                git("clone", "--bare", "--no-tags", "--quiet", f"https://github.com/{name}.git", repo)
                self.repos[key] = repo
            repo = self.repos[key]

        branches = git("-C", repo, "for-each-ref", "--format=%(refname:strip=2)", "refs/heads").splitlines()
        if not branches:
            raise ValueError("此仓库还没有提交。")
        if not branch:
            branch = git("-C", repo, "symbolic-ref", "--short", "HEAD")
        if branch not in branches:
            raise ValueError("仓库中没有这个分支。")
        return extract(repo, f"refs/heads/{branch}", name, branch, branches)


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
        ".woff2": "font/woff2", ".woff": "font/woff",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=PUBLIC, **kwargs)

    def reply(self, status, obj):
        data = json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path != "/api/city":
            return super().do_GET()
        port = self.server.server_port
        if (self.headers.get("Host") not in (f"localhost:{port}", f"127.0.0.1:{port}")
                or self.headers.get("Sec-Fetch-Site") not in (None, "none", "same-origin")):
            return self.reply(403, {"error": "请从本机 GitCity 页面加载仓库。"})
        params = parse_qs(url.query)
        try:
            name = repo_name(params.get("repo", [""])[0])
            city = self.server.repos.load(name, params.get("branch", [None])[0])
        except ValueError as exc:
            return self.reply(400, {"error": str(exc)})
        except FileNotFoundError:
            return self.reply(500, {"error": "未找到 Git，请先安装 Git。"})
        except subprocess.TimeoutExpired:
            return self.reply(504, {"error": "拉取或解析超时，请检查网络或选择较小的仓库。"})
        except subprocess.CalledProcessError:
            return self.reply(502, {"error": "读取失败，请确认仓库地址正确、仓库公开且网络可访问 GitHub。"})
        self.reply(200, city)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--open", action="store_true", help="Open GitCity in a browser")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="gitcity-") as folder, \
            ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.repos = Repositories(folder)
        url = f"http://127.0.0.1:{server.server_port}/"
        print(f"GitCity   {url}   (Ctrl+C to stop)", flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
