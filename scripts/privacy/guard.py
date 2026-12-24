"""Offline referral leak checks. Never emit matching data, paths, or git diagnostics."""
import argparse
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
from urllib.parse import unquote

LIMIT = 16 * 1024 * 1024
# Exact output of the pinned SVG renderer and unmodified Fontsource WOFF files.
# Review path and bytes on dependency updates. Git objects stay text-only.
REVIEWED_ASSETS = {
    'dist/assets/noto-sans-cyrillic-400-normal-BDYvNhAR.woff': 'e199c2ac3c8bd6c99ec9e44cc3363128d86c94eed54d2f22d5b6ef9ca16bc484',
    'dist/assets/noto-sans-greek-400-normal-Be2BcUUc.woff': '4c5ed8867362c35cb02a6b29d7c62aeeb4067c60883e708a9f618ece360460aa',
    'dist/assets/noto-sans-latin-400-normal-DPpKfCgK.woff': '18e2e5b23a9bc5e8e636d6c7984b8ac6635aefc1c497ed1c5012f3c637761b91',
    'dist/assets/noto-sans-latin-ext-400-normal-CNh9dRW_.woff': '7d1342e0aff3b553fd479b7375d5d16b1c029b0ccb1f0d6077fd012ee895506a',
    'dist/assets/noto-sans-symbols-2-symbols-400-normal-1543TeiR.woff': '037f0debac96bfbae0376e70a419ddef2c0b17b12655396c89ac6d950ee2bca0',
    'dist/icons/apple-touch-icon.png': '69bb0151d5026ab78445e4fd617ba196779da55850d67d887feaa05168550cc1',
    'dist/icons/icon-192.png': '341df16b91b33daa5e18d5ebbc9e133619875b366e3da6f0893e0f1afd4c5b8e',
    'dist/icons/icon-512.png': '417df03c088c57b6e8b1b0ab832c772e61860961ff7f160f71975b177c87e9e8',
    'dist/icons/icon-maskable-512.png': '401b534c66c2544ecacf6ed3cc95ff520b7d4ee79be711806250963f89c1500a',
}
EXPORT = re.compile(
    r"(^|[._ /-])(refer|referrals?|referral[-_ ]contacts|contacts?)"
    r"([._ -](private|raw|backup|export|dump|data|contacts|[0-9]+))*"
    r"\.(md|txt|csv|tsv|jsonl?|ya?ml|xlsx?|sql|zip|vcf)$", re.I)
# Block labelled contact records even if the reference set has no entry yet.
CONTACT = re.compile(
    r"^[ \t>*#-]*(?:referr(?:al|er)[ _-]?(?:e-?mail|link|url|handle)|wechat|微信号?|内推(?:邮箱|链接))"
    r"[ \t]*:[ \t]*\S{4,}", re.MULTILINE)
OID = re.compile(r"[a-f0-9]{40}(?:[a-f0-9]{24})?")


class Blocked(Exception):
    """A rule identifier only."""


def git(*args):
    return subprocess.run(
        ['git', '--no-replace-objects', *args],
        env={**os.environ, 'GIT_NO_LAZY_FETCH': '1'},
        stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, check=True,
    ).stdout


def checkout():
    return Path(git('rev-parse', '--show-toplevel').decode().strip()).resolve()


def normalize(value):
    for _ in range(2):
        value = unquote(value)
    return ' '.join(unicodedata.normalize('NFKC', value).casefold().split())


#= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-private-matching
## The private check SHALL compare normalized and URL-encoded values against an external reference set and reject missing or invalid inputs.
def references(path):
    root = checkout()
    if not path.is_absolute() or path.is_symlink():
        raise Blocked('reference-location')
    target = path.resolve(strict=True)
    if target.is_relative_to(root) or not target.is_file() or target.stat().st_nlink != 1:
        raise Blocked('reference-location')
    values = {normalize(v) for v in target.read_text(encoding='utf-8').splitlines() if v.strip()}
    if not values or any(len(v) < 4 for v in values):
        raise Blocked('reference-content')
    return values


def check(raw, needles, *, filename=False):
    if len(raw) > LIMIT or b'\0' in raw or raw.startswith(b'version https://git-lfs.github.com/spec/'):
        raise Blocked('manual-review')
    text = raw.decode('utf-8')
    if CONTACT.search(unicodedata.normalize('NFKC', text).casefold()):
        raise Blocked('contact-field')
    value = normalize(text)
    if filename and EXPORT.search(value):
        raise Blocked('export')
    if '-'.join(('referral', 'canary', '')) in value:
        raise Blocked('private-match')
    # Query strings may encode spaces with pluses. Also retain literal pluses in addresses.
    form = value.replace('+', ' ')
    if any(needle in value or needle in form for needle in needles):
        raise Blocked('private-match')


def inspect_object(oid, needles):
    kind = git('cat-file', '-t', oid).strip()
    if int(git('cat-file', '-s', oid)) > LIMIT:
        raise Blocked('manual-review')
    if kind != b'tree':
        check(git('cat-file', '-p', oid), needles)
        return
    for entry in git('ls-tree', '-z', oid).split(b'\0'):
        if entry:
            mode, name = entry.split(b'\t', 1)
            if mode.startswith((b'160000 ', b'120000 ')):
                raise Blocked('manual-review')
            check(name, needles, filename=True)


#= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-staged-files
## The publication guard SHALL reject staged referral exports and private markers without printing their contents.
def staged(needles):
    names = git('diff', '--cached', '--name-only', '--diff-filter=ACMRT', '-z').split(b'\0')
    for name in filter(None, names):
        check(name, needles, filename=True)
        entry = git('ls-files', '--stage', '-z', '--', ':(literal)' + name.decode())
        mode, obj, _stage = entry.split(b'\t', 1)[0].decode().split()
        if mode not in ('100644', '100755'):
            raise Blocked('manual-review')
        inspect_object(obj, needles)


def require_history():
    if git('rev-parse', '--is-shallow-repository').strip() != b'false':
        raise Blocked('incomplete-history')


def inspect_range(revs, needles):
    objects = git('rev-list', '--objects', '--no-object-names', *revs).splitlines()
    if not objects:
        raise Blocked('empty-range')
    for oid in objects:
        inspect_object(oid.decode(), needles)


#= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-outgoing-history
## The publication guard SHALL check every outgoing commit, path, blob and annotated tag before transfer.
def outgoing(needles):
    require_history()
    updates = sys.stdin.buffer.readlines()
    if not updates:
        raise Blocked('missing-refs')
    for update in updates:
        _local, new, remote, old = update.decode().split()
        if not OID.fullmatch(new) or not OID.fullmatch(old):
            raise Blocked('ref-format')
        if not int(new, 16):
            continue  # Ref deletion carries no new objects.
        check(remote.encode(), needles, filename=True)
        revs = [new]
        if int(old, 16):
            revs.append('^' + old)
        elif base := os.environ.get('REFERRAL_REVIEWED_BASE'):
            # A new branch has no previous tip. Only exclude an explicitly audited ancestor.
            if not OID.fullmatch(base):
                raise Blocked('ref-format')
            git('merge-base', '--is-ancestor', base, new)
            revs.append('^' + base)
        inspect_range(revs, needles)


#= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-repository-audit
## The audit SHALL inspect reachable history across local refs and report incomplete coverage as a failure.
def history(needles):
    require_history()
    for ref in git('for-each-ref', '--format=%(refname)').splitlines():
        check(ref, needles, filename=True)
    inspect_range(['--all', 'HEAD'], needles)


#= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-artifacts
## The artifact check SHALL flag private markers in exported build output and diagnostics and reject unreadable targets.
def scan_artifacts(needles):
    # No caller-selected filenames. Only walk a dedicated export outside Git.
    root = Path(os.environ['REFERRAL_ARTIFACT_DIR'])
    if not root.is_absolute() or root.is_symlink() or not root.is_dir():
        raise Blocked('artifact-location')
    root = root.resolve(strict=True)
    repo = checkout()
    if root.is_relative_to(repo) or repo.is_relative_to(root):
        raise Blocked('artifact-location')
    artifacts(root, needles, root)


def artifacts(path, needles, root):
    check(path.name.encode(), needles, filename=True)
    if path.is_symlink():
        raise Blocked('manual-review')
    if path.is_dir():
        children = list(path.iterdir())
        if not children:
            raise Blocked('empty-target')
        for child in children:
            artifacts(child, needles, root)
    elif path.is_file() and path.stat().st_nlink == 1 and path.stat().st_size <= LIMIT:
        data = path.read_bytes()
        digest = REVIEWED_ASSETS.get(path.relative_to(root).as_posix())
        if digest is None:
            check(data, needles)
        elif hashlib.sha256(data).hexdigest() != digest:
            raise Blocked('manual-review')
    else:
        raise Blocked('manual-review')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--staged', action='store_true')
    mode.add_argument('--pre-push', action='store_true')
    mode.add_argument('--history', action='store_true')
    mode.add_argument('--artifacts', action='store_true')
    mode.add_argument('--public-range', nargs=2, metavar=('BASE', 'TIP'))
    args = parser.parse_args()
    #= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-clean-checkout
    ## The public build SHALL use only synthetic referral fixtures and require no private checkout or credentials.
    if args.public_range:
        # Public CI never receives the private reference list.
        start, end = args.public_range
        if not OID.fullmatch(start) or not OID.fullmatch(end):
            raise Blocked('ref-format')
        require_history()
        inspect_range([end, '^' + start], ())
        return
    needles = references(Path(os.environ['REFERRAL_REFERENCE_FILE']))
    if args.artifacts:
        scan_artifacts(needles)
    elif args.pre_push:
        outgoing(needles)
    elif args.history:
        history(needles)
    else:
        staged(needles)


if __name__ == '__main__':
    try:
        main()
    except Blocked as reason:
        sys.exit(f'Referral privacy blocked: {reason}')
    except (OSError, KeyError, ValueError, subprocess.CalledProcessError):
        sys.exit('Referral privacy blocked: incomplete scan')
    print('Referral privacy check passed')
