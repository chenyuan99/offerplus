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
# Review path and bytes on dependency updates. These pins apply only to exported artifacts.
REVIEWED_ASSETS = {
    'dist/assets/noto-sans-cyrillic-400-normal-BDYvNhAR.woff': 'e199c2ac3c8bd6c99ec9e44cc3363128d86c94eed54d2f22d5b6ef9ca16bc484',
    'dist/assets/noto-sans-greek-400-normal-Be2BcUUc.woff': '4c5ed8867362c35cb02a6b29d7c62aeeb4067c60883e708a9f618ece360460aa',
    'dist/assets/noto-sans-latin-400-normal-DPpKfCgK.woff': '18e2e5b23a9bc5e8e636d6c7984b8ac6635aefc1c497ed1c5012f3c637761b91',
    'dist/assets/noto-sans-latin-ext-400-normal-CNh9dRW_.woff': '7d1342e0aff3b553fd479b7375d5d16b1c029b0ccb1f0d6077fd012ee895506a',
    'dist/assets/noto-sans-symbols-2-symbols-400-normal-1543TeiR.woff': '037f0debac96bfbae0376e70a419ddef2c0b17b12655396c89ac6d950ee2bca0',
    'dist/icons/owlffer-32.png': '6028334a0e72377ffa19dfd60772165c99c9f374427b219caee27c47275f805a',
    'dist/icons/owlffer-touch.png': '271cab2f17079a7735eb517dc0d1f36c919dd889b0ee258715f84a5351af5bb7',
    'dist/icons/owlffer-192.png': 'dfea403743efda98c43c4a4e7aff5f732d9dd9910123fb432b6426eb193f716c',
    'dist/icons/owlffer-512.png': '3b75876714b6e03d041cb596d5aee666ac6b9b98245e6d3e0fca5ffa7c73e567',
    'dist/icons/owlffer-maskable-512.png': '597cc8673307c503f58bc6686d25c8bd05ed70ca0f92554a65cfbf711bd6ac78',
}
# Public CI only. Re-review the source and reproduce all exports before updating.
ICON_DIR = 'mobile/OffersPlus/Assets.xcassets/AppIcon.appiconset'
REVIEWED_PUBLIC_ICONS = {
    'mobile/Assets/logo-source.png': 'fde3347323b734f99a672ff30cd28c4b9b955820ed45d5ea3ec0d74765fe46b5',
    f'{ICON_DIR}/AppIcon-1024.png': '03587a3273905303020dde15a071131c76acca266f166cf3657bc178a1d580f1',
    f'{ICON_DIR}/AppIcon-120.png': 'fe41418994f8f566977fa4ce9eeb0543d95ba8bb012b62fe8c32fd9d596ee29e',
    f'{ICON_DIR}/AppIcon-152.png': 'cabfbe5d765b02e86fb4d26e8765f53affc468799601d293507bfdbfda0cf7ad',
    f'{ICON_DIR}/AppIcon-167.png': 'c16c47cf32d33653639872af00ab748417d3dc05b676a06a87bd9270df3486d3',
    f'{ICON_DIR}/AppIcon-180.png': '3df015409f203d838ada9b5d1c7e571f3d3262d67168bee6bef7cd76c3fc4332',
    f'{ICON_DIR}/AppIcon-20.png': 'c1bdeb54cc8e2fdf6315942f2daeef9bb8ac393d00f32b927e52dc37e8b19821',
    f'{ICON_DIR}/AppIcon-29.png': '481b506fcacbec830f04ac3e02289af3ab4cb25a50ca8b64d96c7f669820ecad',
    f'{ICON_DIR}/AppIcon-40.png': '2fec6794438bae9bca29370dc4fcce0ace18d6d52a1c7bc002ceeea2f12670f6',
    f'{ICON_DIR}/AppIcon-58.png': '2ce507ff87147c65acc9daa2316d8b0275ac47bba60b281b291ec5df740ef5ad',
    f'{ICON_DIR}/AppIcon-60.png': '29e5b2fa8c4faca4946700db359c7c0aa9c5c71f1e973ea25d8fb03c072f5468',
    f'{ICON_DIR}/AppIcon-76.png': '9749e387cab97eecd6bb15832d2640a395b8671e9fddcaaac8f5fb12c6800e17',
    f'{ICON_DIR}/AppIcon-80.png': '608b3ffa255888d3998060df4399806794bb625ce7fa929bc428144b569bf6b8',
    f'{ICON_DIR}/AppIcon-87.png': 'c529e934b3724331df056358f6006b2570a22f7c93c218c82a236f121aaea847',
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


def reviewed_icon(data, entries):
    # An object can appear at more than one path, even within one commit.
    for mode, name in entries:
        digest = REVIEWED_PUBLIC_ICONS.get(name)
        if digest is None:
            continue
        if len(entries) != 1 or mode != b'100644' or hashlib.sha256(data).hexdigest() != digest:
            raise Blocked('manual-review')
        return True
    return False


def inspect_object(oid, needles, entries=()):
    kind = git('cat-file', '-t', oid).strip()
    if int(git('cat-file', '-s', oid)) > LIMIT:
        raise Blocked('manual-review')
    if kind != b'tree':
        data = git('cat-file', '-p', oid)
        if kind != b'blob' or not reviewed_icon(data, entries):
            check(data, needles)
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


#= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-reviewed-ios-icons
## Public CI SHALL accept only the reviewed bytes at each pinned iOS icon path with mode 100644 and reject unreviewed binaries throughout the proposed history.
def public_blob_entries(revs):
    # rev-list deduplicates blobs and gives at most one path. Include every
    # introduction, including copies of base blobs and changes later reverted.
    raw = git('log', '--format=', '--raw', '-z', '--no-abbrev', '--no-renames',
              '--root', '-m', '--diff-filter=AMT', *revs)
    fields = iter(raw.removesuffix(b'\0').split(b'\0') if raw else ())
    entries = {}
    for header, name in zip(fields, fields, strict=True):
        _, mode, _, oid, _ = header.split()
        if mode not in (b'100644', b'100755'):
            raise Blocked('manual-review')
        check(name, (), filename=True)
        entries.setdefault(oid.decode(), set()).add((mode, name.decode()))
    return entries


def inspect_range(revs, needles, *, public=False):
    objects = git('rev-list', '--objects', '--no-object-names', *revs).decode().splitlines()
    if not objects:
        raise Blocked('empty-range')
    entries = public_blob_entries(revs) if public else {}
    for oid in dict.fromkeys([*objects, *entries]):
        inspect_object(oid, needles, entries.get(oid, ()))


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
        inspect_range([end, '^' + start], (), public=True)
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
