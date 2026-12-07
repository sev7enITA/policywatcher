"""Measure both shipped Swift files on an iPhone simulator with LLVM coverage."""
import json
from pathlib import Path
import subprocess
import tempfile
from uuid import UUID


def output(*args):
    return subprocess.check_output(args, text=True)


def simulator():
    runtimes = json.loads(output('xcrun', 'simctl', 'list', 'devices', 'available', '-j'))['devices']
    for runtime, devices in reversed(list(runtimes.items())):
        if '.iOS-' not in runtime:
            continue
        phones = [device for device in devices if device['isAvailable'] and
                  (device['name'].startswith('iPhone') or device['name'].startswith('PolicyWatcher Safari iPhone'))]
        if phones:
            chosen = next((phone for phone in phones if phone['name'].startswith('PolicyWatcher Safari iPhone')), phones[0])
            return str(UUID(chosen['udid'])).upper()
    raise RuntimeError('No available iPhone simulator')


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[1]
    package = root / 'browser-extension/apple'
    sources = sorted((package / 'native').glob('*.swift'))
    device = simulator()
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
    destination = root / 'coverage/safari-native/summary.json'
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(files, indent=2) + '\n')
    regions = sum(item['regions']['count'] for item in files.values())
    covered = sum(item['regions']['covered'] for item in files.values())
    print(f'Swift native code regions: {covered}/{regions}')
    if not regions or covered * 5 < regions * 4:
        raise SystemExit('Native Swift region coverage below 80%')
