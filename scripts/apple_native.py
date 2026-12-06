#!/usr/bin/env python3
"""Build or test the native Safari handler with caller-supplied Swift and link flags."""
import argparse
import os
from pathlib import Path
import shlex
import subprocess
import sys


def swift_flags():
    flags = shlex.split(os.environ.get('SWIFTFLAGS', ''))
    for argument in shlex.split(os.environ.get('LDFLAGS', '')):
        flags.extend(['-Xclang-linker', argument])
    return flags


def scratch_directory(value):
    if not value or value.startswith('-') or not value.isprintable():
        raise argparse.ArgumentTypeError('expected a directory path')
    path = Path(value).expanduser().resolve()
    if path.exists() and not path.is_dir():
        raise argparse.ArgumentTypeError('scratch path must name a directory')
    return path


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument('action', choices=('build', 'test'))
    parser.add_argument('--scratch-path', type=scratch_directory)
    parser.add_argument('--enable-code-coverage', action='store_true')
    parser.add_argument('-v', '--verbose', action='store_true')
    options = parser.parse_args()
    if options.enable_code_coverage and options.action != 'test':
        parser.error('--enable-code-coverage requires the test action')

    command = ['swift', 'build'] if options.action == 'build' else ['swift', 'test']
    package = Path(__file__).resolve().parents[1] / 'browser-extension/apple'
    command.extend(['--package-path', str(package)])
    # The Xcode 27 Swift Build backend ignores the SWIFT_EXEC environment override.
    if os.environ.get('SWIFT_EXEC'):
        command.extend(['--build-system', 'native'])
    if options.scratch_path is not None:
        command.extend(['--scratch-path', str(options.scratch_path)])
    if options.enable_code_coverage:
        command.append('--enable-code-coverage')
    if options.verbose:
        command.append('--verbose')
    for flag in swift_flags():
        command.extend(['-Xswiftc', flag])
    return subprocess.call(command)


if __name__ == '__main__':
    sys.exit(main())
