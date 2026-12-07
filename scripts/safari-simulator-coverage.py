"""Measure both shipped Swift files on an iPhone simulator with LLVM coverage."""
import argparse
import json
from pathlib import Path
import subprocess
import tempfile


def output(*args):
    return subprocess.check_output(args, text=True)


def simulator():
    runtimes = json.loads(output('xcrun', 'simctl', 'list', 'devices', 'available', '-j'))['devices']
    for runtime, devices in reversed(list(runtimes.items())):
        if '.iOS-' in runtime:
            for device in devices:
                if device['name'].startswith('iPhone') and device['isAvailable']:
                    return device['udid']
    raise RuntimeError('No available iPhone simulator')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--device', help='Available iPhone simulator UUID')
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    package = Path(__file__).resolve().parents[1] / 'browser-extension/apple'
    sources = sorted((package / 'native').glob('*.swift'))
    device = args.device or simulator()
    with tempfile.TemporaryDirectory(prefix='safari-simulator-coverage-') as scratch:
        derived = Path(scratch)
        subprocess.run(['xcodebuild', '-scheme', 'PolicyWatcherNative', '-destination',
                        f'platform=iOS Simulator,id={device}', '-derivedDataPath', scratch,
                        '-parallel-testing-enabled', 'NO', '-enableCodeCoverage', 'YES', 'test'],
                       cwd=package, check=True)
        executable, = (derived / 'Build/Products').glob('*/PolicyWatcherNativeTests.xctest/PolicyWatcherNativeTests')
        profile, = (derived / 'Build/ProfileData').glob('*/Coverage.profdata')
        report = json.loads(output('xcrun', 'llvm-cov', 'export', str(executable), '--summary-only',
                                   '-instr-profile', str(profile), *map(str, sources)))
    files = {Path(item['filename']).name: item['summary'] for item in report['data'][0]['files']}
    if set(files) != {source.name for source in sources}:
        raise RuntimeError('Incomplete native Swift coverage inventory')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(files, indent=2) + '\n')
    regions = sum(item['regions']['count'] for item in files.values())
    covered = sum(item['regions']['covered'] for item in files.values())
    print(f'Swift native code regions: {covered}/{regions}')
    if not regions or covered * 5 < regions * 4:
        raise SystemExit('Native Swift region coverage below 80%')
