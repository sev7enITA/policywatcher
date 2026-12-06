import contextlib
import io
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

import apple_native


class NativeOptionsTest(unittest.TestCase):
    def test_build_uses_the_project_package(self):
        with patch.object(sys, 'argv', ['apple_native.py', 'build']), \
                patch.dict(os.environ, {}, clear=True), \
                patch('apple_native.subprocess.call', return_value=0) as run:
            self.assertEqual(apple_native.main(), 0)
        package = Path(apple_native.__file__).resolve().parents[1] / 'browser-extension/apple'
        run.assert_called_once_with(['swift', 'build', '--package-path', str(package)])

    def test_user_flags_and_path_are_distinct_arguments(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            scratch = Path(temp_dir, 'Swift build').resolve()
            argv = ['apple_native.py', 'test', '--scratch-path', str(scratch), '-v',
                    '--enable-code-coverage']
            settings = {'SWIFT_EXEC': '/toolchain/swiftc', 'SWIFTFLAGS': '-D FEATURE_CHECK',
                        'LDFLAGS': '-Wl,-dead_strip'}
            with patch.object(sys, 'argv', argv), patch.dict(os.environ, settings, clear=True), \
                    patch('apple_native.subprocess.call', return_value=3) as run:
                self.assertEqual(apple_native.main(), 3)
        args = run.call_args.args[0]
        self.assertEqual(args[:2], ['swift', 'test'])
        self.assertEqual(args[4:], ['--build-system', 'native', '--scratch-path', str(scratch),
                                    '--enable-code-coverage', '--verbose', '-Xswiftc', '-D',
                                    '-Xswiftc', 'FEATURE_CHECK', '-Xswiftc', '-Xclang-linker',
                                    '-Xswiftc', '-Wl,-dead_strip'])

    def test_rejects_unsupported_actions_options_and_scratch_paths(self):
        with tempfile.NamedTemporaryFile() as existing_file:
            cases = [['run'], ['build', '--enable-code-coverage'], ['test', '--skip-build'],
                     ['test', '--scratch-p', 'somewhere'], ['test', '--scratch-path=-v'],
                     ['test', '--scratch-path', existing_file.name]]
            for case in cases:
                with self.subTest(case=case), patch.object(sys, 'argv', ['apple_native.py', *case]), \
                        contextlib.redirect_stderr(io.StringIO()), \
                        patch('apple_native.subprocess.call') as run, self.assertRaises(SystemExit) as error:
                    apple_native.main()
                self.assertEqual(error.exception.code, 2)
                run.assert_not_called()


if __name__ == '__main__':
    unittest.main()
