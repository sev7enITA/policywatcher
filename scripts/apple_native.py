#!/usr/bin/env python3
"""Build or test the native Safari handler with caller-supplied Swift and link flags."""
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


if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1] not in ('build', 'test'):
        sys.exit('Usage: python3 scripts/apple_native.py build|test [swift options]')
    package = Path(__file__).resolve().parents[1] / 'browser-extension/apple'
    forwarded = [part for flag in swift_flags() for part in ('-Xswiftc', flag)]
    # The Xcode 27 Swift Build backend ignores the SWIFT_EXEC environment override.
    backend = ['--build-system', 'native'] if os.environ.get('SWIFT_EXEC') else []
    sys.exit(subprocess.call(['swift', sys.argv[1], '--package-path', str(package),
                               *backend, *forwarded, *sys.argv[2:]]))
