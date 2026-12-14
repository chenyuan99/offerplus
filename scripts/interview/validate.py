"""Check the public exercise set. Offline, read only, and independent of Git."""
import hashlib
import html
import json
from pathlib import Path
import re
import sys
import unicodedata
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[2]
SOURCE = 'problems.json'
MANIFEST = 'approved.json'
FIELDS = {'slug', 'topic', 'difficulty', 'minutes', 'title', 'prompt', 'hint', 'solution', 'followUp'}
TOPICS = {'coding', 'sql', 'system-design', 'behavioral'}
DIFFICULTIES = {'Easy', 'Medium', 'Hard'}
SLUG = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')
SOURCE_FILE = re.compile(r'[A-Za-z0-9_-]+(?:\.(?:test|spec))?\.(?:tsx?|css)')
UNSAFE = (
    # Never turn course material into executable markup or external links.
    r'<\s*[/!]?[a-z][^<>\n]*>|\]\s*\(|(?:https?|ftp|file|javascript|data|mailto|tel):|://|www\.',
    r'\b[a-z0-9-]+\.(?:com|net|org|io|dev|edu|gov|co|cn|me|ai|app|test|invalid)\b',
    r'@|\b(?:wechat|weixin|e-?mail|phone|mobile|linkedin|referrer)\s*[:=]|微信号?\s*[:：]',
    r'\(\d{3}\)\s*\d{3}[-. ]\d{4}\b',
    r'(?<!\d)(?:\+?\d[(). -]?){10,15}(?!\d)|\b\d{3}-\d{2}-\d{4}\b',
    r'\\|(?:^|[\s"\'(])(?:[a-z]:|~|\.{0,2})/[a-z0-9._-]|\b[\w.-]+/[\w.-]+/[\w.-]+',
    r'\b[\w.-]+\.(?:pdf|docx?|csv|xlsx?|zip|png|jpe?g|md|pem|key)\b',
    r'\bconfidential\b|\[private\]|\bprivate\s*:|\bdo not (?:disclose|distribute)\b',
    r'\b(?:private|confidential|internal)[ _-](?:only|notes?|markers?|materials?|use|draft|canary|data|documents?)\b',
    r'\b(?:do not (?:share|publish)|not for (?:distribution|publication)|under nda|personal r[eé]sum[eé])\b',
    r'\b(?:password|api[ _-]?key|(?:access|refresh)[ _-]?token|client[ _-]?secret)\s*[:=]|begin [\w ]*private key',
    r'\b(?:gh[pousr]_|github_pat_|sk-|akia|eyj)[a-z0-9_.-]{12,}',
)
CHECKS = tuple(re.compile(rule, re.IGNORECASE | re.MULTILINE) for rule in UNSAFE)


class Rejected(ValueError):
    """Use fixed reasons only. Content and file names must stay out of CI logs."""


def unique_object(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise Rejected('duplicate JSON key')
    return result


def read_json(path):
    if not path.is_file() or path.stat().st_size > 4 * 1024 * 1024:
        raise Rejected('missing or oversized content file')
    return json.loads(path.read_text(encoding='utf-8'), object_pairs_hook=unique_object)


def check_text(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 12_000:
        raise Rejected('invalid text field')
    text = value
    for _ in range(4):
        clean = unicodedata.normalize('NFKC', html.unescape(unquote(text)))
        if any(not c.isprintable() and c != '\n' for c in clean):
            raise Rejected('unsafe character')
        if any(rule.search(clean) for rule in CHECKS):
            raise Rejected('possible private or unsafe content')
        if clean == text:
            return
        text = clean
    raise Rejected('excessive encoding')


def check_record(record):
    if not isinstance(record, dict) or record.keys() != FIELDS:
        raise Rejected('unexpected exercise schema')
    for key in FIELDS - {'minutes'}:
        check_text(record[key])
    if len(record['slug']) > 100 or not SLUG.fullmatch(record['slug']):
        raise Rejected('invalid slug')
    if record['topic'] not in TOPICS or record['difficulty'] not in DIFFICULTIES:
        raise Rejected('invalid category')
    minutes = record['minutes']
    if isinstance(minutes, bool) or not isinstance(minutes, int) or not 1 <= minutes <= 180:
        raise Rejected('invalid duration')


def fingerprint(record):
    data = json.dumps(record, sort_keys=True, ensure_ascii=False, separators=(',', ':'))
    return hashlib.sha256(data.encode('utf-8')).hexdigest()


def public_folder(root):
    folder = root
    for part in ('frontend', 'src', 'interview'):
        folder = folder / part
        if folder.is_symlink() or not folder.is_dir():
            raise Rejected('invalid public directory')
    for path in folder.iterdir():
        if path.is_symlink() or not path.is_file():
            raise Rejected('unexpected nested file or link')
        if path.name not in {SOURCE, MANIFEST} and not SOURCE_FILE.fullmatch(path.name):
            raise Rejected('unexpected file type')
    return folder


def candidates(folder):
    records = read_json(folder / SOURCE)
    if not isinstance(records, list) or not records:
        raise Rejected('expected a nonempty list')
    hashes = {}
    prompts = set()
    for record in records:
        check_record(record)
        slug = record['slug']
        prompt = ' '.join(record['prompt'].casefold().split())
        if slug in hashes or prompt in prompts:
            raise Rejected('duplicate exercise')
        prompts.add(prompt)
        hashes[slug] = fingerprint(record)
    return hashes


#= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-publication-boundary
## Only explicitly listed, fingerprinted exercises SHALL pass the public build checks.
def validate(root):
    folder = public_folder(root)
    if candidates(folder) != read_json(folder / MANIFEST):
        raise Rejected('exercise list differs from reviewed fingerprints')


def main(args, root=ROOT):
    try:
        if not args:
            validate(root)
            print('Public exercise checks passed.')
        elif len(args) == 2 and args[0] == '--fingerprint':
            # A reviewer can check one digest. Never write or auto-update the manifest.
            print(candidates(public_folder(root))[args[1]])
        else:
            raise Rejected('use no arguments or --fingerprint SLUG')
    except Rejected as reason:
        print(f'Exercise check blocked: {reason}', file=sys.stderr)
        return 1
    except (ValueError, OSError, KeyError, RecursionError):
        print('Exercise check blocked: unreadable input or unknown exercise', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
