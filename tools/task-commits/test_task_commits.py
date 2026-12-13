import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

MODULE_PATH = Path(__file__).with_name("task_commits.py")
spec = importlib.util.spec_from_file_location("task_commits", MODULE_PATH)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

SHA = "a" * 40
STAMP = "2026-12-11T10:00:00Z"
LEGACY = '---\nid: T-1\ntype: Task\ncommits:\n  - "old entry"\n---\n```comments\nDiscussion stays.\n```\n```work-history\nOld work.\n```\n'
COMBINED = '---\nid: T-1\ntype: Task\n---\n```comments\nDiscussion stays.\n```\n```task-history\n- 2026-12-10: Existing work.\n```\n'


class TaskCommits(unittest.TestCase):
    def link(self, sha=SHA, title='T-1: Keep caf\u00e9 "quotes" and \\paths'):
        return module.entry("example/repo", sha, title)

    def test_legacy_property_preserved_and_idempotent(self):
        link = self.link()
        result = module.add_commits(LEGACY, [(link, STAMP)])
        self.assertIn('  - "old entry"', result)
        self.assertIn('  - ' + link, result)
        self.assertIn('```work-history\nOld work.', result)
        self.assertEqual(module.add_commits(result, [(link, STAMP)]), result)
        self.assertEqual(module.add_commits(LEGACY, [link, link]).count(SHA), 1)

    def test_combined_gets_dated_plain_markdown_not_yaml(self):
        result = module.add_commits(COMBINED, [(self.link(), STAMP)])
        self.assertNotIn('commits:', result)
        self.assertIn('- ' + STAMP + ': ' + json.loads(self.link()), result)
        self.assertIn('Existing work.', result)
        self.assertTrue(result.endswith('```\n'))
        self.assertEqual(module.add_commits(result, [(self.link(), STAMP)]), result)
        self.assertNotIn('\r', result)

    def test_preserves_legacy_property_on_combined_note(self):
        source = COMBINED.replace('type: Task', 'type: Task\ncommits:\n  - "keep legacy"')
        result = module.add_commits(source, [(self.link(), STAMP)])
        self.assertIn('  - "keep legacy"', result)
        self.assertEqual(result.count(SHA), 1)
        existing = source.replace('"keep legacy"', self.link())
        self.assertEqual(module.add_commits(existing, [(self.link(), STAMP)]), existing)

    def test_sha_in_prose_is_not_a_recorded_commit(self):
        source = COMBINED.replace('Existing work.', 'Mention ' + SHA + ' in prose.')
        result = module.add_commits(source, [(self.link(), STAMP)])
        self.assertEqual(result.count('https://github.com/example/repo/commit/' + SHA), 1)

    def test_fenced_examples_are_not_source_blocks(self):
        source = LEGACY + '\n~~~~markdown\n```task-history\n```\n~~~~\n'
        result = module.add_commits(source, [(self.link(), STAMP)])
        self.assertIn('  - ' + self.link(), result)
        self.assertNotIn('- ' + STAMP + ': ', result)
        with self.assertRaises(ValueError):
            module.add_commits(COMBINED.rsplit('```', 1)[0], [(self.link(), STAMP)])

    def test_reference_history_is_not_a_place_to_record_this_tasks_commits(self):
        source = LEGACY + '\n```task-history\ntask: T-2\n```\n'
        result = module.add_commits(source, [(self.link(), STAMP)])
        self.assertIn('  - ' + self.link(), result)
        self.assertTrue(result.endswith('```task-history\ntask: T-2\n```\n'))
        own = source + '\n```task-history\nExisting own history.\n```\n'
        result = module.add_commits(own, [(self.link(), STAMP)])
        self.assertIn('Existing own history.\n- ' + STAMP + ': ', result)

    def test_literal_task_lines_and_nested_code_are_own_history(self):
        source = COMBINED.replace('```task-history\n- 2026-12-10: Existing work.\n```',
                                  '~~~~task-history\n- 2026-12-10: Existing work.\ntask: prose\n```text\ntask: example\n```\n~~~~')
        result = module.add_commits(source, [(self.link(), STAMP)])
        self.assertIn('```\n- ' + STAMP + ': ', result)
        self.assertNotIn('\ncommits:', result)

    def test_yaml_examples_are_not_source_blocks(self):
        source = LEGACY.replace('\nid:', '\nexample: |\n  ---\n  ```task-history\n  ```\nid:')
        result = module.add_commits(source, [(self.link(), STAMP)])
        self.assertIn('  - ' + self.link(), result)
        self.assertNotIn('- ' + STAMP + ': ', result)

    def test_blank_or_missing_frontmatter_is_unchanged(self):
        self.assertEqual(module.add_commits('no front matter', [(self.link(), STAMP)]), 'no front matter')

    def test_event_uses_commit_timestamp_and_falls_back_to_git(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'event.json'
            path.write_text(json.dumps({"commits": [{"id": SHA, "message": "T-1: title", "timestamp": STAMP}]}))
            self.assertEqual(module.push_commits(path), [(SHA, 'T-1: title', STAMP)])
            path.write_text(json.dumps({"commits": [{"id": SHA, "message": "T-1: title"}]}))
            with patch.object(module.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, stdout=STAMP)) as run:
                self.assertEqual(module.push_commits(path)[0][2], STAMP)
                self.assertEqual(run.call_args.args[0], ['git', 'show', '-s', '--format=%cI', SHA])

    def test_command_writes_both_formats_and_repeated_push_is_noop(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'Tasks').mkdir()
            (root / 'Tasks' / 'Old.md').write_text(LEGACY, encoding='utf-8')
            (root / 'Tasks' / 'New.md').write_text(COMBINED.replace('id: T-1', 'id: T-2'), encoding='utf-8')
            event = root / 'push.json'
            event.write_text(json.dumps({"commits": [
                {"id": SHA, "message": 'T-1, T-2: Real work', "timestamp": STAMP},
                {"id": 'b' * 40, "message": 'T-2: field from Commonplace.md', "timestamp": STAMP}
            ]}), encoding='utf-8')
            import sys
            command = [sys.executable, '-B', str(MODULE_PATH), '--event', str(event), '--repo', 'example/repo']
            first = subprocess.run(command, cwd=root, capture_output=True, text=True, check=True)
            self.assertEqual(set(first.stdout.splitlines()), {'Tasks/Old.md', 'Tasks/New.md'})
            new = (root / 'Tasks' / 'New.md').read_text(encoding='utf-8')
            old = (root / 'Tasks' / 'Old.md').read_text(encoding='utf-8')
            self.assertIn('- ' + STAMP + ': ', new)
            self.assertNotIn('commits:', new)
            self.assertIn('commits:', old)
            self.assertNotIn('b' * 40, new)
            second = subprocess.run(command, cwd=root, capture_output=True, text=True, check=True)
            self.assertEqual(second.stdout, '')

    def test_writer_output_is_read_as_a_dated_commit_by_the_app(self):
        source = module.add_commits(COMBINED, [(self.link(), STAMP)])
        reader = MODULE_PATH.resolve().parents[2] / 'src/task-history.js'
        script = """import fs from 'node:fs';
const { storedTaskHistory } = await import(process.argv[1]);
process.stdout.write(JSON.stringify(storedTaskHistory(fs.readFileSync(0, 'utf8'))));"""
        result = subprocess.run(['node', '--input-type=module', '-e', script, reader.as_uri()],
                                input=source, capture_output=True, text=True, encoding='utf-8', check=True)
        rows = json.loads(result.stdout)
        commits = [row for row in rows if row['kind'] == 'commit']
        self.assertEqual(len(commits), 1)
        self.assertEqual(commits[0]['date'], STAMP)
        self.assertEqual(commits[0]['url'], 'https://github.com/example/repo/commit/' + SHA)
        self.assertEqual(commits[0]['sha'], SHA[:7])
        self.assertEqual(rows[0]['kind'], 'commit')
        self.assertIn('Existing work.', rows[1]['markdown'])

    def test_all_uses_each_git_commit_date_and_full_first_line_only(self):
        log = (SHA + '\0' + STAMP + '\0T-1: title\nBody stays out.\1').encode()
        with patch.object(module.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, stdout=log)):
            self.assertEqual(module.all_commits(), [(SHA, 'T-1: title\nBody stays out.', STAMP)])
        self.assertNotIn('Body stays out.', json.loads(module.entry('example/repo', SHA, 'T-1: title\nBody stays out.')))
        with self.assertRaises(ValueError):
            module.commit_timestamp(SHA, '2026-12-11T10:00:00')


if __name__ == '__main__':
    unittest.main()
