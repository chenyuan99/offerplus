"""Disposable repositories only. No credential, network, or private reference needed."""
from contextlib import chdir
from io import BytesIO, TextIOWrapper
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import quote
from uuid import uuid4

import guard

GUARD = Path(__file__).resolve().with_name('guard.py')
ICON_SET = Path('mobile/OffersPlus/Assets.xcassets/AppIcon.appiconset')
SMALL_ICON = ICON_SET / 'AppIcon-20.png'
SOURCE_ICON = Path('mobile/Assets/logo-source.png')


class PublicationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.work = self.root / 'work'
        self.work.mkdir()
        self.remote = self.root / 'receiver.git'
        self.synthetic_marker = 'Résumé ' + uuid4().hex
        self.reference = self.root / 'reference'
        self.reference.write_text(self.synthetic_marker + '\n')
        self.env = dict(PATH=os.environ['PATH'], HOME=str(self.root),
                        GIT_CONFIG_NOSYSTEM='1', GIT_ALLOW_PROTOCOL='file',
                        REFERRAL_REFERENCE_FILE=str(self.reference))
        self.git('init', '-q', '-b', 'main')
        self.git('config', 'user.email', 'test@example.invalid')
        self.git('config', 'user.name', 'Test')
        self.git('init', '-q', '--bare', str(self.remote))
        self.git('remote', 'add', 'local', str(self.remote))
        self.commit('clean')
        self.git('push', '-q', 'local', 'main')
        self.base = self.git('rev-parse', 'HEAD').stdout.strip()
        self.git('config', 'core.hooksPath', str(GUARD.parent))

    def run_cmd(self, *args):
        return subprocess.run(args, cwd=self.work, env=self.env, capture_output=True, text=True)

    def git(self, *args):
        result = self.run_cmd('git', *args)
        result.check_returncode()
        return result

    def commit(self, text, message='fixture'):
        (self.work / 'sample.txt').write_text(text)
        self.git('add', 'sample.txt')
        self.git('commit', '-qm', message)

    def check_guard(self, *args, blocked=True):
        result = self.run_cmd(sys.executable, '-I', GUARD, *args)
        self.assertEqual(result.returncode, int(blocked))
        output = result.stdout + result.stderr
        self.assertIn('blocked' if blocked else 'passed', output)
        self.assertNotIn(self.synthetic_marker.split()[-1], output)
        self.assertNotIn(str(self.root), output)

    #= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-clean-checkout
    ## The public build SHALL use only synthetic referral fixtures and require no private checkout or credentials.
    def test_clean_public_build_input(self):
        del self.env['REFERRAL_REFERENCE_FILE']
        self.commit('invented@example.invalid')
        self.check_guard('--public-range', self.base, self.git('rev-parse', 'HEAD').stdout.strip(), blocked=False)
        self.assertFalse(self.git('status', '--porcelain').stdout)

    #= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-staged-files
    ## The publication guard SHALL reject staged referral exports and private markers without printing their contents.
    def test_force_added_export_renamed_file_and_comment(self):
        (self.work / '.gitignore').write_text('*.md\n')
        for name, value in [('referrals.md', 'ignored'), ('renamed.json', self.synthetic_marker),
                            ('seed.sql', self.synthetic_marker), ('code.py', '# ' + self.synthetic_marker)]:
            with self.subTest(name=name):
                (self.work / name).write_text(value)
                self.git('add', '-f', name)
                self.check_guard('--staged')
                self.git('reset', '-q')
        self.git('add', '.gitignore')
        self.check_guard('--staged', blocked=False)

    def assert_blocked_push(self, ref):
        before = self.git('ls-remote', 'local').stdout
        result = self.run_cmd('git', 'push', 'local', ref)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Referral privacy blocked: private-match', result.stderr)
        self.assertEqual(self.git('ls-remote', 'local').stdout, before)
        tip = self.git('rev-parse', ref).stdout.strip()
        self.assertNotEqual(self.run_cmd('git', '--git-dir', self.remote, 'cat-file', '-e', tip).returncode, 0)

    #= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-outgoing-history
    ## The publication guard SHALL check every outgoing commit, path, blob and annotated tag before transfer.
    def test_add_then_delete(self):
        self.commit(self.synthetic_marker)
        self.commit('clean')
        self.assertFalse(self.git('diff', self.base, 'HEAD').stdout)
        self.assert_blocked_push('main')

    def test_message_and_annotated_tag(self):
        self.git('tag', '-a', 'release', '-m', self.synthetic_marker)
        self.assert_blocked_push('release')
        self.commit('clean change', self.synthetic_marker)
        self.assert_blocked_push('main')

    def test_filename_only(self):
        self.git('mv', 'sample.txt', self.synthetic_marker)
        self.git('commit', '-qm', 'rename')
        self.assert_blocked_push('main')

    def test_new_branch_includes_intermediate_commits(self):
        self.env['REFERRAL_REVIEWED_BASE'] = self.base
        self.git('switch', '-qc', 'topic')
        self.commit(self.synthetic_marker)
        self.commit('clean')
        self.assert_blocked_push('topic')

    def test_public_check_blocks_export_and_deleted_canary(self):
        del self.env['REFERRAL_REFERENCE_FILE']
        self.commit('-'.join(('referral', 'canary', uuid4().hex)))
        self.commit('clean')
        self.check_guard('--public-range', self.base, self.git('rev-parse', 'HEAD').stdout.strip())
        clean = self.git('rev-parse', 'HEAD').stdout.strip()
        self.git('mv', 'sample.txt', 'referral-export.csv')
        self.git('commit', '-qm', 'rename')
        self.check_guard('--public-range', clean, self.git('rev-parse', 'HEAD').stdout.strip())

    def test_public_check_rejects_labelled_contact_in_unrelated_file(self):
        del self.env['REFERRAL_REFERENCE_FILE']
        self.commit('Referral email: ' + uuid4().hex + '@example.invalid')
        self.check_guard('--public-range', self.base, self.git('rev-parse', 'HEAD').stdout.strip())

    def stage_icon(self, name=SMALL_ICON):
        target = self.work / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((GUARD.parents[2] / name).read_bytes())
        self.git('add', name)
        return target

    def check_public(self, *, blocked=True, base=None):
        tip = self.git('rev-parse', 'HEAD').stdout.strip()
        self.check_guard('--public-range', base or self.base, tip, blocked=blocked)

    #= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-reviewed-ios-icons
    ## Public CI SHALL accept only the reviewed bytes at each pinned iOS icon path with mode 100644 and reject unreviewed binaries throughout the proposed history.
    def test_reviewed_icons_are_public_only(self):
        self.stage_icon(SOURCE_ICON)
        icons = list((GUARD.parents[2] / ICON_SET).glob('AppIcon-*.png'))
        self.assertEqual(len(icons), 13)
        for icon in icons:
            self.stage_icon(ICON_SET / icon.name)
        self.check_guard('--staged')
        self.git('commit', '-qm', 'reviewed artwork')
        self.check_public(blocked=False)
        self.check_guard('--history')
        self.assertNotEqual(self.run_cmd('git', 'push', 'local', 'main').returncode, 0)

    def test_icon_copy_is_blocked_even_when_blob_is_already_reachable(self):
        icon = self.stage_icon()
        self.git('commit', '-qm', 'reviewed')
        reviewed = self.git('rev-parse', 'HEAD').stdout.strip()
        (self.work / 'copy.png').write_bytes(icon.read_bytes())
        self.git('add', 'copy.png')
        self.git('commit', '-qm', 'duplicate')
        self.check_public()
        self.check_public(base=reviewed)

    def test_icon_change_reverted_before_tip_is_blocked(self):
        icon = self.stage_icon()
        icon.write_bytes(icon.read_bytes() + b'changed')
        self.git('add', SMALL_ICON)
        self.git('commit', '-qm', 'changed bytes')
        self.stage_icon()
        self.git('commit', '-qm', 'restore original')
        self.check_public()

    def test_icon_mode_and_text_substitution_are_blocked(self):
        self.stage_icon()
        self.git('update-index', '--chmod=+x', SMALL_ICON)
        self.git('commit', '-qm', 'executable')
        self.check_public()
        executable = self.git('rev-parse', 'HEAD').stdout.strip()
        (self.work / SMALL_ICON).write_text('ordinary text')
        self.git('add', '--chmod=-x', SMALL_ICON)
        self.git('commit', '-qm', 'replace artwork')
        self.check_public(base=executable)

    def test_icon_does_not_exempt_other_files(self):
        self.stage_icon()
        self.commit('-'.join(('referral', 'canary', uuid4().hex)))
        self.check_public()
        previous = self.git('rev-parse', 'HEAD').stdout.strip()
        (self.work / ICON_SET / 'extra.png').write_bytes(b'\x89PNG\0extra')
        self.git('add', ICON_SET)
        self.git('commit', '-qm', 'unknown binary')
        self.check_public(base=previous)

    def test_clean_push(self):
        self.commit('permitted')
        self.git('push', '-q', 'local', 'main')

    #= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-private-matching
    ## The private check SHALL compare normalized and URL-encoded values against an external reference set and reject missing or invalid inputs.
    def test_encoded_match_and_untrusted_references(self):
        self.commit(quote(self.synthetic_marker.upper()))
        self.check_guard('--history')
        (self.work / 'sample.txt').write_text(quote(self.synthetic_marker).replace('%20', '+'))
        self.git('add', 'sample.txt')
        self.check_guard('--staged')
        self.reference.write_text('')
        self.check_guard('--staged')
        self.env['REFERRAL_REFERENCE_FILE'] = 'sample.txt'
        self.check_guard('--staged')
        del self.env['REFERRAL_REFERENCE_FILE']
        self.check_guard('--staged')

    #= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-repository-audit
    ## The audit SHALL inspect reachable history across local refs and report incomplete coverage as a failure.
    def test_hidden_branch_and_shallow_clone(self):
        self.check_guard('--history', blocked=False)
        self.git('switch', '-qc', 'other')
        self.commit(self.synthetic_marker)
        self.git('switch', '-q', 'main')
        self.check_guard('--history')
        self.git('clone', '--depth=1', '-b', 'main', self.remote.as_uri(), str(self.root/'shallow'))
        self.work = self.root / 'shallow'
        self.check_guard('--history')

    #= openspec/changes/enforce-referral-privacy/specs/referral-privacy/spec.md#requirement-artifacts
    ## The artifact check SHALL flag private markers in exported build output and diagnostics and reject unreadable targets.
    def test_modified_install_icon_is_rejected(self):
        out = self.root / 'artifacts'
        self.env['REFERRAL_ARTIFACT_DIR'] = str(out)
        icons = out / 'dist' / 'icons'
        icons.mkdir(parents=True)
        (icons / 'owlffer-192.png').write_bytes(b'\x89PNG\r\n\x1a\n\0altered')
        self.check_guard('--artifacts')

    def test_font_review_requires_exact_path_and_bytes(self):
        out = self.root / 'export'
        assets = out / 'dist' / 'assets'
        assets.mkdir(parents=True)
        self.env['REFERRAL_ARTIFACT_DIR'] = str(out)
        target = assets / 'noto-sans-latin-400-normal-DPpKfCgK.woff'
        target.write_text('substituted')
        self.check_guard('--artifacts')
        target.unlink()
        (assets / 'unexpected.woff').write_bytes(b'wOFF\0')
        self.check_guard('--artifacts')

    def test_artifacts_and_scan_failures(self):
        out = self.root / 'artifacts'
        self.check_guard('--artifacts')
        self.env['REFERRAL_ARTIFACT_DIR'] = str(self.work)
        self.check_guard('--artifacts')
        self.env['REFERRAL_ARTIFACT_DIR'] = str(out)
        self.check_guard('--artifacts')
        out.mkdir()
        self.check_guard('--artifacts')
        for name in ['bundle.js', 'app.js.map', 'build.log', 'trace.json', 'page.html', 'review.txt']:
            target = out / name
            target.write_text(self.synthetic_marker)
            self.check_guard('--artifacts')
            target.write_text('clean')
        self.check_guard('--artifacts', blocked=False)
        link = out / 'redirect'
        link.symlink_to(self.work)
        self.check_guard('--artifacts')
        link.unlink()
        (out / 'archive').write_bytes(b'\0')
        self.check_guard('--artifacts')

    def run_local_check(self, *args, refs=b''):
        # Keep CLI isolation tests above. Exercise rule-specific failures here so
        # a generic failure (bad input or unavailable Git) cannot pass as a match.
        with chdir(self.work), patch.dict(os.environ, self.env, clear=True), \
                patch.object(sys, 'argv', [str(GUARD), *args]), \
                patch.object(sys, 'stdin', TextIOWrapper(BytesIO(refs))):
            guard.main()

    def test_normalized_staged_match_recovers_only_after_replacing_the_index_entry(self):
        sample = self.work / 'sample.txt'
        sample.write_text(quote(quote(self.synthetic_marker.upper())))
        self.git('add', 'sample.txt')
        sample.write_text('replacement')
        with self.assertRaisesRegex(guard.Blocked, 'private-match'):
            self.run_local_check('--staged')
        self.git('add', 'sample.txt')
        self.run_local_check('--staged')
        self.reference.write_text('   ')
        with self.assertRaisesRegex(guard.Blocked, 'reference-content'):
            self.run_local_check('--staged')

    def test_public_scan_and_private_history_distinguish_a_reverted_private_match(self):
        self.commit(self.synthetic_marker)
        self.commit('clean again')
        tip = self.git('rev-parse', 'HEAD').stdout.strip()
        self.run_local_check('--public-range', self.base, tip)
        with self.assertRaisesRegex(guard.Blocked, 'private-match'):
            self.run_local_check('--history')
        update = f'HEAD {tip} refs/heads/main {self.base}\n'.encode()
        with self.assertRaisesRegex(guard.Blocked, 'private-match'):
            self.run_local_check('--pre-push', refs=update)
        with self.assertRaisesRegex(guard.Blocked, 'missing-refs'):
            self.run_local_check('--pre-push')
        with self.assertRaisesRegex(guard.Blocked, 'empty-range'):
            self.run_local_check('--public-range', tip, tip)

    def test_export_diagnostics_distinguish_unsafe_paths_binary_and_content(self):
        export = self.root / 'outputs'
        export.mkdir()
        self.env['REFERRAL_ARTIFACT_DIR'] = str(export)
        with self.assertRaisesRegex(guard.Blocked, 'empty-target'):
            self.run_local_check('--artifacts')
        file = export / 'app.js'
        for data, reason in [(b'\x00', 'manual-review'), (self.synthetic_marker.encode(), 'private-match')]:
            file.write_bytes(data)
            with self.assertRaisesRegex(guard.Blocked, reason):
                self.run_local_check('--artifacts')
        file.write_text('reviewed')
        self.run_local_check('--artifacts')
        self.env['REFERRAL_ARTIFACT_DIR'] = str(self.work)
        with self.assertRaisesRegex(guard.Blocked, 'artifact-location'):
            self.run_local_check('--artifacts')

    def test_outgoing_new_branch_requires_valid_reviewed_ancestor_and_accepts_deletion(self):
        self.commit('second')
        tip = self.git('rev-parse', 'HEAD').stdout.strip()
        zero = '0' * len(tip)
        branch = f'HEAD {tip} refs/heads/topic {zero}\n'.encode()
        delete = f'(delete) {zero} refs/heads/old {self.base}\n'.encode()
        self.run_local_check('--pre-push', refs=delete + branch)
        self.env['REFERRAL_REVIEWED_BASE'] = 'invalid'
        with self.assertRaisesRegex(guard.Blocked, 'ref-format'):
            self.run_local_check('--pre-push', refs=branch)
        self.env['REFERRAL_REVIEWED_BASE'] = self.base
        self.run_local_check('--pre-push', refs=branch)
        with self.assertRaisesRegex(guard.Blocked, 'ref-format'):
            self.run_local_check('--pre-push', refs=b'HEAD invalid refs/heads/topic invalid\n')
        with self.assertRaisesRegex(guard.Blocked, 'ref-format'):
            self.run_local_check('--public-range', self.base, 'HEAD')

    def test_private_references_and_exported_artifacts_must_not_be_links(self):
        marker = self.root / 'alias'
        marker.symlink_to(self.reference)
        duplicate = self.root / 'copy'
        duplicate.hardlink_to(self.reference)
        for path in [marker, duplicate, Path('relative'), self.work / 'sample.txt']:
            self.env['REFERRAL_REFERENCE_FILE'] = str(path)
            with self.assertRaisesRegex(guard.Blocked, 'reference-location'):
                self.run_local_check('--staged')
        duplicate.unlink()
        self.env['REFERRAL_REFERENCE_FILE'] = str(self.reference)
        out = self.root / 'export'
        self.env['REFERRAL_ARTIFACT_DIR'] = str(out)
        with self.assertRaisesRegex(guard.Blocked, 'artifact-location'):
            self.run_local_check('--artifacts')
        out.mkdir()
        asset = out / 'bundle'
        asset.symlink_to(self.reference)
        with self.assertRaisesRegex(guard.Blocked, 'manual-review'):
            self.run_local_check('--artifacts')
        asset.unlink()
        asset.hardlink_to(self.work / 'sample.txt')
        with self.assertRaisesRegex(guard.Blocked, 'manual-review'):
            self.run_local_check('--artifacts')
        asset.unlink()
        asset.write_text('clean')
        self.run_local_check('--artifacts')
