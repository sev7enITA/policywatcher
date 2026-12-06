"""Write a release ZIP with stable order, permissions and UTC source time."""
import argparse
import shutil
import stat
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stage', type=Path)
    parser.add_argument('archive', type=Path)
    parser.add_argument('source_epoch', type=int)
    args = parser.parse_args()
    timestamp = datetime.fromtimestamp(max(args.source_epoch, 315532800), timezone.utc)
    with ZipFile(args.archive, 'x') as archive:
        for path in sorted(args.stage.rglob('*')):
            mode = path.lstat().st_mode
            name = path.relative_to(args.stage).as_posix()
            is_dir = stat.S_ISDIR(mode)
            if not (is_dir or stat.S_ISREG(mode)):
                raise ValueError(f'Unsupported release entry: {name}')
            entry = ZipInfo(name + ('/' if is_dir else ''), timestamp.timetuple()[:6])
            entry.create_system = 3
            if is_dir:
                entry.external_attr = (0o40755 << 16) | 0x10
                archive.writestr(entry, b'')
            else:
                entry.external_attr = (0o100755 if mode & 0o111 else 0o100644) << 16
                entry.compress_type = ZIP_DEFLATED
                with path.open('rb') as source, archive.open(entry, 'w') as destination:
                    shutil.copyfileobj(source, destination)


if __name__ == '__main__':
    main()
