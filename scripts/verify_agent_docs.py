#!/usr/bin/env python3
# @author Pjh
"""机械校验面向智能体的文档、技能 frontmatter、锚点引用、敏感路径泄漏与大小基线。"""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit


def iter_prose_lines(text: str):
    fence = None
    for idx, raw in enumerate(text.splitlines(), 1):
        m = re.match(r'^\s{0,3}(`{3,}|~{3,})', raw)
        if m:
            marker = m.group(1)
            rest = raw[m.end():]
            if fence is None:
                if marker[0] != '`' or '`' not in rest:
                    fence = (marker[0], len(marker))
                    continue
            elif marker[0] == fence[0] and len(marker) >= fence[1] and not rest.strip():
                fence = None
                continue
        if fence is None:
            yield idx, re.sub(r'(`+)(.+?)\1', '', raw), raw


def markdown_anchors(text: str) -> set[str]:
    anchors = set()
    counts = {}
    for _, prose, raw in iter_prose_lines(text):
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
        cnt = counts.get(slug, 0)
        counts[slug] = cnt + 1
        anchors.add(slug if cnt == 0 else f'{slug}-{cnt}')
    return anchors


def parse_frontmatter(text: str) -> dict[str, str]:
    m = re.match(r'^---\s*\n(.*?)\n---\s*\n', text, re.S)
    if not m:
        return {}
    out = {}
    for line in m.group(1).splitlines():
        kv = re.match(r'^([A-Za-z0-9_-]+)\s*:\s*(.*)$', line)
        if kv:
            out[kv.group(1)] = kv.group(2).strip().strip('"\'')
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', default=str(Path(__file__).resolve().parents[1]))
    parser.add_argument('--agents-max-bytes', type=int, default=2500)
    parser.add_argument('--work-eval-max-bytes', type=int, default=6500)
    parser.add_argument('--skill-desc-max-bytes', type=int, default=450)
    parser.add_argument('--skill-md-max-bytes', type=int, default=12000)
    args = parser.parse_args()

    root = Path(args.root).resolve()
    errors = []

    agents_md = root / 'AGENTS.md'
    agents_bytes = agents_md.stat().st_size if agents_md.is_file() else 0
    if not agents_md.is_file():
        errors.append({'kind': 'missing_file', 'path': 'AGENTS.md'})
    elif agents_bytes > args.agents_max_bytes:
        errors.append({'kind': 'agents_size_exceeded', 'bytes': agents_bytes, 'limit': args.agents_max_bytes})

    skill_mds = sorted((root / 'skills').glob('*/SKILL.md'))
    if not skill_mds:
        errors.append({'kind': 'no_skills_found'})
    for sm in skill_mds:
        rel = str(sm.relative_to(root))
        sz = sm.stat().st_size
        if sz > args.skill_md_max_bytes:
            errors.append({'kind': 'skill_md_too_large', 'path': rel, 'bytes': sz, 'limit': args.skill_md_max_bytes})
        if rel == 'skills/work-eval/SKILL.md' and sz > args.work_eval_max_bytes:
            errors.append({'kind': 'work_eval_size_exceeded', 'path': rel, 'bytes': sz, 'limit': args.work_eval_max_bytes})
        fm = parse_frontmatter(sm.read_text(encoding='utf-8'))
        for req in ('name', 'description'):
            if not fm.get(req):
                errors.append({'kind': f'missing_frontmatter_{req}', 'path': rel})
        db = len(fm.get('description', '').encode('utf-8'))
        if db > args.skill_desc_max_bytes:
            errors.append({'kind': 'skill_desc_too_long', 'path': rel, 'bytes': db, 'limit': args.skill_desc_max_bytes})

    forbidden_literals = (
        '/Users/pjh',
        '/root/ikun-workbench',
        '38.244.50.194',
        'appSecret',
    )
    for sf in sorted((root / 'skills').rglob('*')):
        if not sf.is_file() or sf.suffix.lower() not in {'.md', '.py', '.cjs', '.js', '.txt'}:
            continue
        txt = sf.read_text(encoding='utf-8', errors='replace')
        for lit in forbidden_literals:
            if lit in txt:
                errors.append({'kind': 'forbidden_literal_in_distributable_skill', 'path': str(sf.relative_to(root)), 'literal': lit})

    md_targets = [
        p for p in [root / 'AGENTS.md', root / 'README.md', *(root / 'docs').glob('*.md'), *(root / 'docs/agents').glob('*.md'), *(root / 'skills').rglob('*.md')]
        if p.is_file()
    ]
    anchors = {p.resolve(): markdown_anchors(p.read_text(encoding='utf-8')) for p in md_targets}
    links_checked = 0
    for md in md_targets:
        rel = str(md.relative_to(root))
        for lineno, prose, _ in iter_prose_lines(md.read_text(encoding='utf-8')):
            for m in re.finditer(r'!?\[[^\]]*\]\(\s*(<[^>]+>|[^)\n]+)\)', prose):
                target = m.group(1).strip()
                if target.startswith('<'):
                    target = target[1:-1]
                else:
                    target = re.split(r'\s+["\']', target, maxsplit=1)[0]
                url = urlsplit(target)
                if url.scheme or url.netloc:
                    continue
                links_checked += 1
                local = unquote(url.path)
                fragment = unquote(url.fragment)
                if not local:
                    if fragment and fragment not in anchors.get(md.resolve(), set()):
                        errors.append({'kind': 'missing_anchor', 'file': rel, 'line': lineno, 'anchor': fragment})
                    continue
                resolved = (md.parent / local).resolve()
                if Path(local).is_absolute() or not resolved.is_relative_to(root):
                    errors.append({'kind': 'outside_root', 'file': rel, 'line': lineno, 'target': target})
                elif not resolved.exists():
                    errors.append({'kind': 'broken_link', 'file': rel, 'line': lineno, 'target': target})
                elif fragment and resolved.suffix.lower() == '.md':
                    if fragment not in anchors.get(resolved, markdown_anchors(resolved.read_text(encoding='utf-8', errors='replace'))):
                        errors.append({'kind': 'missing_anchor', 'file': rel, 'line': lineno, 'target': target, 'anchor': fragment})

    report = {
        'status': 'pass' if not errors else 'fail',
        'agents_bytes': agents_bytes,
        'skills_checked': len(skill_mds),
        'md_files_checked': len(md_targets),
        'links_checked': links_checked,
        'errors': errors,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))
    raise SystemExit(0 if not errors else 1)


if __name__ == '__main__':
    main()
