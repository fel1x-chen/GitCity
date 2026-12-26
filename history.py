"""Build a GitCity timeline directly from Git objects without a checkout."""

import ast
import posixpath
import re
import subprocess
from collections import defaultdict
from io import BytesIO
from pathlib import Path


def _git(repo, *args, data=None):
    return subprocess.run(
        ["git", "--no-replace-objects", "-C", repo, *args],
        input=data, capture_output=True, check=True, timeout=120,
    ).stdout


def _commits(repo, rev):
    count = _git(repo, "rev-list", "--count", "--max-count=10001", "--end-of-options", rev, "--")
    if int(count) > 10000:
        raise ValueError("该分支超过 10,000 次提交，暂不支持。")
    log = _git(
        repo, "log", "--reverse", "--topo-order",
        "--root", "--diff-merges=first-parent", "--no-renames", "--no-ext-diff",
        "--no-textconv", "--numstat", "-z", "--format=@%H%x00%cI%x00%an%x00%s",
        "--end-of-options", rev, "--",
    )
    commits = {}
    fields = iter(log.decode("utf-8", "replace").split("\0"))
    for field in fields:
        if field.startswith("@"):
            oid = field[1:]
            commit = dict(sha=oid[:7], date=next(fields), author=next(fields),
                          message=next(fields), changes=[], added=0, removed=0, edited=[])
            commits[oid] = commit
        elif field:
            plus, minus, path = field.split("\t", 2)
            commit["edited"].append(path)
            if plus.strip() != "-":
                commit["added"] += int(plus)
                commit["removed"] += int(minus)
    return commits


def _timeline(repo, commits):
    # Adjacent frames may belong to different parents of a merge. Compare
    # consecutive trees so every frame reproduces the actual commit.
    ids = list(commits)
    pairs = [ids[0], *(f"{b} {a}" for a, b in zip(ids, ids[1:]))]
    diff = _git(
        repo, "diff-tree", "--stdin", "--root", "-r", "--raw", "-z",
        "--no-renames", "--no-abbrev", data=("\n".join(pairs) + "\n").encode(),
    )
    files = {}
    blobs = defaultdict(set)
    fields = iter(diff.split(b"\0"))
    for field in fields:
        if not field:
            break
        if not field.startswith(b":"):
            changes = commits[field.decode()]["changes"]
            continue
        _, mode, _, oid, status = field.split()
        path = next(fields).decode("utf-8", "replace")
        index = files.setdefault(path, len(files))
        if len(files) > 30000:
            raise ValueError("该分支的历史文件路径超过 30,000 个，暂不支持。")
        if status == b"D":
            changes.append([index, -1])
        elif mode == b"160000":  # Submodule commit, not a blob.
            changes.append([index, 0])
        else:
            blobs[oid].add(path)
            changes.append([index, oid])
    for commit in commits.values():
        edited = [files[path] for path in commit.pop("edited")]
        if set(edited) != {index for index, _ in commit["changes"]}:
            commit["edited"] = edited
    return files, blobs


def _read_blobs(repo, blobs):
    if not blobs:
        return
    sizes = _git(repo, "cat-file", "--batch-check=%(objectsize)",
                 data=b"\n".join(blobs) + b"\n").splitlines()
    sizes = list(map(int, sizes))
    if sum(sizes) > 1024**3:
        raise ValueError("该分支的历史文件解压后超过 1 GiB，暂不支持。")
    batch = []
    total = 0
    for i, (oid, size) in enumerate(zip(blobs, sizes), start=1):
        batch.append(oid)
        total += size
        if total >= 16 * 1024**2 or i == len(blobs):
            stream = BytesIO(_git(repo, "cat-file", "--batch", data=b"\n".join(batch) + b"\n"))
            for _ in batch:
                key, _, length = stream.readline().split()
                yield key, stream.read(int(length))
                stream.read(1)
            batch.clear()
            total = 0


def _python_links(path, source, files):
    try:
        tree = ast.parse(source)
    except (SyntaxError, RecursionError):
        return
    directory = posixpath.dirname(path)
    bindings = {}
    for node in ast.walk(tree):
        if not isinstance(node, (ast.Import, ast.ImportFrom)):
            continue
        roots = ["", "src", directory]
        if isinstance(node, ast.ImportFrom) and node.level:
            root = directory
            for _ in range(node.level - 1):
                root = posixpath.dirname(root)
            roots = [root]
        for alias in node.names:
            modules = [alias.name]
            if isinstance(node, ast.ImportFrom) and node.module:
                modules = [node.module + "." + alias.name, node.module]
            matches = (
                posixpath.join(root, module.replace(".", "/")) + suffix
                for module in modules for root in roots for suffix in (".py", "/__init__.py")
            )
            targets = tuple(files[p] for p in matches if p in files)
            if targets:
                yield targets, "import"
                bindings[alias.asname or alias.name] = targets
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            func = node.func
            parts = []
            while isinstance(func, ast.Attribute):
                parts.append(func.attr)
                func = func.value
            if isinstance(func, ast.Name):
                name = func.id
                for attr in reversed(parts):
                    if name in bindings:
                        break
                    name += "." + attr
                if name in bindings:
                    yield bindings[name], "call"


_JS_EXTENSIONS = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")
_JS_IMPORT = re.compile(
    r"""\bimport\s*(?:([\w${*][\w${},*\s]*?)\bfrom\s*)?["'](\.[^"'\n]+)["']"""
)


def _js_links(path, source, files):
    calls = set(re.findall(r"\b([\w$]+)(?:\.\w+)?\s*\(", source))
    for bindings, spec in _JS_IMPORT.findall(source):
        base = posixpath.normpath(posixpath.join(posixpath.dirname(path), spec))
        candidates = [base] + [stem + ext for stem in (base, base + "/index") for ext in _JS_EXTENSIONS]
        targets = tuple(files[p] for p in candidates if p in files)
        if targets:
            yield targets, "import"
            for binding in bindings.replace("{", "").replace("}", "").split(","):
                name = binding.strip().split(" as ")[-1]
                if name in calls:
                    yield targets, "call"
                    break


def _versions(repo, files, blobs):
    versions = {}
    incoming = defaultdict(set)
    for oid, content in _read_blobs(repo, blobs):
        binary = b"\0" in content[:8000]
        lines = 0 if binary else content.count(b"\n") + int(bool(content) and not content.endswith(b"\n"))
        source = "" if binary or len(content) > 1024**2 else content.decode("utf-8", "replace")
        marks = len(re.findall(r"\b(?:TODO|FIXME|HACK)\b", source))
        for path in blobs[oid]:
            index = files[path]
            refs = ()
            if source and path.endswith(".py"):
                refs = set(_python_links(path, source, files))
            elif source and path.endswith(_JS_EXTENSIONS):
                refs = set(_js_links(path, source, files))
            versions[index, oid] = lines, marks, refs
            for targets, _ in refs:
                for target in targets:
                    incoming[target].add(index)
    return versions, incoming


def _playback(commits, versions, incoming):
    active = {}
    outgoing = {}
    debt = {}
    for commit in commits:
        affected = set()
        marks = []
        for change in commit["changes"]:
            index, oid = change
            lines, count, refs = versions[index, oid] if isinstance(oid, bytes) else (oid, 0, ())
            change[1] = lines
            affected.add(index)
            # Resolving imports can also change when only their target appears or disappears.
            if index not in active or lines == -1:
                affected.update(incoming.get(index, ()))
            if lines == -1:
                del active[index]
            else:
                active[index] = refs
            if count != debt.get(index, 0):
                marks.append([index, count])
                debt[index] = count
        edges = []
        for src in sorted(affected):
            old = outgoing.get(src, set())
            new = set()
            for targets, kind in active.get(src, ()):
                dst = next((i for i in targets if i in active), None)
                if dst is not None and src != dst:
                    new.add((src, dst, kind))
            edges.extend((*edge, 0) for edge in sorted(old - new))
            edges.extend((*edge, 1) for edge in sorted(new - old))
            outgoing[src] = new
        if edges:
            commit["edges"] = edges
        if marks:
            commit["marks"] = marks
    links = sorted(edge for edges in outgoing.values() for edge in edges)
    return links, sorted([i, n] for i, n in debt.items() if n)


def extract(repo: str | Path, rev: str, name: str, branch: str, branches: list[str]) -> dict:
    commits = _commits(repo, rev)
    files, blobs = _timeline(repo, commits)
    versions, incoming = _versions(repo, files, blobs)
    links, debt = _playback(commits.values(), versions, incoming)
    return dict(name=name, branch=branch, branches=branches, files=list(files),
                commits=list(commits.values()), links=links, debt=debt)
