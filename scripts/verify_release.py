import argparse
import json
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit


def iter_markdown_prose_lines(text: str):
    fence = None
    for number, raw in enumerate(text.splitlines(), 1):
        match = re.match(r'^\s{0,3}(`{3,}|~{3,})', raw)
        if match:
            marker = match.group(1)
            rest = raw[match.end():]
            if fence is None:
                if marker[0] != '`' or '`' not in rest:
                    fence = (marker[0], len(marker))
                    continue
            elif marker[0] == fence[0] and len(marker) >= fence[1] and not rest.strip():
                fence = None
                continue
        if fence is None:
            yield number, re.sub(r'(`+)(.+?)\1', '', raw), raw


def markdown_anchors(text: str) -> set[str]:
    anchors = set()
    counts = {}
    for _, prose, raw in iter_markdown_prose_lines(text):
        for explicit in re.findall(r'\bid\s*=\s*["\']([^"\']+)["\']', prose):
            anchors.add(explicit)
        heading = re.match(r'^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$', raw)
        if not heading:
            continue
        title = re.sub(r'!?\[([^\]]*)\]\([^)]*\)', r'\1', heading.group(1))
        title = title.replace('`', '').replace('*', '').strip().lower()
        slug = re.sub(r'[^\w -]', '', title).replace(' ', '-')
        if not slug:
            continue
        index = counts.get(slug, 0)
        counts[slug] = index + 1
        anchors.add(slug if index == 0 else f'{slug}-{index}')
    return anchors


def main():
    parser = argparse.ArgumentParser(description='核对发布清单文件及 Markdown 本地文件与锚点引用。')
    parser.add_argument('--root', required=True, type=Path, help='被检查的源码根目录')
    parser.add_argument('--manifest', required=True, type=Path, help='发布清单；相对路径按 root 解析')
    args = parser.parse_args()
    root = args.root.resolve()
    manifest = args.manifest if args.manifest.is_absolute() else root / args.manifest
    report = {'scope': '发布清单文件、根目录范围及 Markdown 本地文件与章节锚点引用',
              'root': str(root), 'manifest': str(manifest), 'release_entries': 0,
              'local_links_checked': 0, 'anchors_checked': 0, 'errors': []}
    errors = report['errors']
    exit_code = 0
    files = {}
    anchors_by_file = {}
    try:
        if not root.is_dir():
            raise OSError('源码根目录不存在或不是目录')
        lines = manifest.read_text(encoding='utf-8').splitlines()
        entries = [line.strip() for line in lines if line.strip() and not line.lstrip().startswith('#')]
        report['release_entries'] = len(entries)
        if not entries:
            errors.append({'kind': 'empty_manifest', 'source': str(manifest)})
        for entry in entries:
            path = (root / entry).resolve()
            if Path(entry).is_absolute() or not path.is_relative_to(root):
                errors.append({'kind': 'outside_root', 'source': entry})
            elif not path.is_file():
                errors.append({'kind': 'missing_file', 'source': entry})
            elif path in files:
                errors.append({'kind': 'duplicate_entry', 'source': entry})
            else:
                files[path] = entry
        for path in files:
            if path.suffix.lower() == '.md':
                anchors_by_file[path] = markdown_anchors(path.read_text(encoding='utf-8'))
        for path, entry in files.items():
            if path.suffix.lower() != '.md':
                continue
            content = path.read_text(encoding='utf-8')
            for number, line, _ in iter_markdown_prose_lines(content):
                for match in re.finditer(r'!?\[[^\]]*\]\(\s*(<[^>]+>|[^)\n]+)\)', line):
                    target = match.group(1).strip()
                    if target.startswith('<'):
                        target = target[1:-1]
                    else:
                        target = re.split(r'\s+[\"\']', target, maxsplit=1)[0]
                    url = urlsplit(target)
                    has_hash = '#' in target
                    if url.scheme or url.netloc or (not url.path and not has_hash):
                        continue
                    fragment = unquote(url.fragment)
                    if not url.path:
                        report['anchors_checked'] += 1
                        if not fragment or fragment not in anchors_by_file[path]:
                            errors.append({'kind': 'missing_anchor', 'source': entry, 'line': number, 'anchor': fragment})
                        continue
                    report['local_links_checked'] += 1
                    local = unquote(url.path)
                    resolved = (path.parent / local).resolve()
                    evidence = {'source': entry, 'line': number, 'target': local}
                    if Path(local).is_absolute() or not resolved.is_relative_to(root):
                        errors.append({'kind': 'outside_root', **evidence})
                    elif not resolved.exists():
                        errors.append({'kind': 'missing_target', **evidence})
                    elif resolved.is_file():
                        if resolved not in files:
                            errors.append({'kind': 'not_in_manifest', **evidence})
                        elif has_hash and resolved.suffix.lower() == '.md':
                            report['anchors_checked'] += 1
                            if not fragment or fragment not in anchors_by_file.get(resolved, set()):
                                errors.append({'kind': 'missing_anchor', **evidence, 'anchor': fragment})
                    elif resolved.is_dir():
                        if not any(item.is_relative_to(resolved) for item in files):
                            errors.append({'kind': 'not_in_manifest', **evidence})
                        elif has_hash:
                            readme = resolved / 'README.md'
                            report['anchors_checked'] += 1
                            if not fragment or fragment not in anchors_by_file.get(readme, set()):
                                errors.append({'kind': 'missing_anchor', **evidence, 'anchor': fragment})
    except (OSError, UnicodeError, ValueError) as exc:
        errors.append({'kind': 'read_error', 'reason': str(exc)})
        exit_code = 2
    if errors and not exit_code:
        exit_code = 1
    report['status'] = 'pass' if exit_code == 0 else 'error' if exit_code == 2 else 'fail'
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return exit_code


if __name__ == '__main__':
    raise SystemExit(main())
