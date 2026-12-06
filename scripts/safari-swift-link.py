#!/usr/bin/env python3
"""Pass Xcode's Swift module registration to clang relative to its working directory.

Apple ld writes this path to an N_AST symbol. Its length can change the linked
UUID even when the Release install step removes the debug symbol table.
dsymutil later resolves the same relative path from the same project directory.
"""
import os
from pathlib import Path
import sys

arguments = sys.argv[1:]
for index in range(len(arguments) - 3):
    if arguments[index:index + 3] == ['-Xlinker', '-add_ast_path', '-Xlinker']:
        module = Path(arguments[index + 3])
        if module.is_absolute():
            arguments[index + 3] = os.path.relpath(module.resolve())

os.execv('/usr/bin/xcrun', ['xcrun', 'clang', *arguments])
