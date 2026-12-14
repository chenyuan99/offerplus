import contextlib
import io
import json
from pathlib import Path
import tempfile
import unittest

from validate import MANIFEST, SOURCE, fingerprint, main


#= openspec/changes/add-interview-hub/specs/interview-hub/spec.md#requirement-publication-boundary
## Only explicitly listed, fingerprinted exercises SHALL pass the public build checks.
class PublicationTests(unittest.TestCase):
    def setUp(self):
        checkout = tempfile.TemporaryDirectory()
        self.addCleanup(checkout.cleanup)
        self.root = Path(checkout.name)
        self.folder = self.root / 'frontend/src/interview'
        self.folder.mkdir(parents=True)
        self.item = dict(slug='example', title='Example', topic='coding', difficulty='Easy',
                         minutes=10, prompt='Sort three values.', hint='Compare pairs.',
                         solution='Exchange adjacent values.', followUp='What about ties?')
        self.write([self.item])

    def write(self, items):
        (self.folder / SOURCE).write_text(json.dumps(items), encoding='utf-8')
        approved = {item['slug']: fingerprint(item) for item in items}
        (self.folder / MANIFEST).write_text(json.dumps(approved), encoding='utf-8')

    def check(self, blocked=True, *args):
        output = io.StringIO()
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
            status = main(args, self.root)
        self.assertEqual(status, int(blocked))
        self.assertNotIn('hidden-value', output.getvalue())
        return output.getvalue().strip()

    def test_fingerprints_are_independent_of_key_order(self):
        reordered = dict(reversed(list(self.item.items())))
        (self.folder / SOURCE).write_text(json.dumps([reordered]), encoding='utf-8')
        (self.folder / 'Hub.tsx').write_text('export {}', encoding='utf-8')
        self.check(False)
        self.assertEqual(self.check(False, '--fingerprint', 'example'), fingerprint(self.item))

    def test_drift_and_extra_entries_fail(self):
        for change in (dict(minutes=11), dict(solution='Another solution.'), dict(slug='another')):
            (self.folder / SOURCE).write_text(json.dumps([{**self.item, **change}]), encoding='utf-8')
            self.check()
        (self.folder / SOURCE).write_text(json.dumps([self.item]), encoding='utf-8')
        (self.folder / MANIFEST).write_text('{}', encoding='utf-8')
        self.check()
        (self.folder / MANIFEST).unlink()
        self.check()
        self.check(False, '--fingerprint', 'example')
        self.assertFalse((self.folder / MANIFEST).exists())

    def test_duplicates_and_empty_set_fail(self):
        for duplicate in (dict(prompt='Different prompt'), dict(slug='other', prompt='SORT three   values.')):
            self.write([self.item, {**self.item, **duplicate}])
            self.check()
        self.write([])
        self.check()

    def test_schema_enforced_even_with_matching_hash(self):
        for change in (dict(notes='hidden-value'), dict(minutes=True), dict(minutes=181),
                       dict(difficulty=''), dict(slug='Bad-slug'), dict(slug='../escape'),
                       dict(slug='foo--bar'), dict(topic='other'), dict(title=[]), dict(hint='   ')):
            with self.subTest(change=change):
                self.write([{**self.item, **change}])
                self.check()

    def test_redacts_inputs_and_rejects_unsafe_text_even_with_matching_hash(self):
        for value in ('https://example.invalid', '%2568ttps%253A%252F%252Fexample.invalid',
                      'person&#64;example.org', 'example.com', 'wechat: sample', '123-456-7890',
                      '(555) 555-0100', '[PRIVATE]', 'Confidential',
                      'C:\\Temp\\sample', '~/sample', '/tmp/sample', 'internal only', 'private_note',
                      'a\u200bb', 'api_key=sample', '<img src="item">', '[example](file.md)'):
            with self.subTest(value=value):
                self.write([{**self.item, 'prompt': 'hidden-value ' + value}])
                self.check()

    def test_invalid_json_is_redacted_and_duplicate_keys_do_not_override(self):
        for malformed in (b'{"hidden-value":', b'\xff', b'{"hidden-value":1,"hidden-value":2}'):
            (self.folder / SOURCE).write_bytes(malformed)
            self.check()
        self.write([self.item])
        digest = fingerprint(self.item)
        raw = '{"example":"hidden-value","example":"' + digest + '"}'
        (self.folder / MANIFEST).write_text(raw, encoding='utf-8')
        self.check()
        self.check(True, '--fingerprint', 'hidden-value')

    def test_unexpected_files_folders_and_links_fail(self):
        for name in ('hidden-value.md', 'hidden-value.pdf', 'hidden-value.json', '.env'):
            path = self.folder / name
            path.touch()
            self.check()
            path.unlink()
        child = self.folder / 'hidden-value'
        child.mkdir()
        self.check()
        child.rmdir()
        source = self.folder / SOURCE
        outside = source.rename(self.root / 'hidden-value')
        source.symlink_to(outside)
        self.check()
