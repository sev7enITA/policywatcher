#!/usr/bin/env python3
"""Generate a traceable, unsigned Safari iOS candidate. Never signs or uploads."""
import argparse
import hashlib
import json
import os
import plistlib
import re
import shutil
import shlex
import subprocess
import sys
import zipfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNTIME = ['manifest.json', 'popup.html', 'popup.css', 'popup.js', 'service-worker.js',
           '_locales/en/messages.json', '_locales/it/messages.json',
           'icons/icon-16.png', 'icons/icon-32.png', 'icons/icon-48.png', 'icons/icon-128.png']
WRAPPER_VERSION = '0.1.0'
WRAPPER_BUILD = '1'
APP_ID = 'online.policywatcher.safari'
EXTENSION_ID = APP_ID + '.Extension'


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(args, log):
    result = subprocess.run(args, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=900)
    log.write_text(result.stdout)
    if result.returncode:
        raise RuntimeError(f'{Path(args[0]).name} failed ({result.returncode}); see {log.name}')
    return result.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--build', choices=['none', 'simulator', 'device', 'all'], default='none')
    args = parser.parse_args()
    output = args.output.resolve()
    if output.exists():
        raise RuntimeError('Output already exists; preserve earlier evidence and choose a new directory.')
    dirty = subprocess.check_output(['git', 'status', '--porcelain', '--untracked-files=no'], cwd=ROOT, text=True)
    if dirty.strip():
        raise RuntimeError('Commit tracked source before packaging.')
    revision = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip()
    output.mkdir(parents=True)
    logs = output / 'logs'
    logs.mkdir()
    run(['node', 'scripts/validate-browser-extension.mjs'], logs / 'runtime-validation.log')
    inputs = output / 'runtime-source'
    inputs.mkdir()
    for name in RUNTIME:
        target = inputs / name
        target.parent.mkdir(parents=True, exist_ok=True)
        source = ROOT / 'browser-extension' / name
        if source.is_symlink() or not source.is_file():
            raise RuntimeError('Runtime inputs must be ordinary reviewed files.')
        shutil.copyfile(source, target)
    manifest = json.loads((inputs / 'manifest.json').read_text())
    run(['xcrun', 'safari-web-extension-packager', str(inputs), '--project-location', str(output / 'apple-project'),
         '--app-name', 'PolicyWatcher', '--bundle-identifier', APP_ID, '--swift', '--ios-only',
         '--copy-resources', '--no-open', '--no-prompt'], logs / 'apple-packager.log')
    project_root = output / 'apple-project/PolicyWatcher'
    project = project_root / 'PolicyWatcher.xcodeproj/project.xcproj'
    if not project.is_file():
        raise RuntimeError('Unrecognized Apple project format. Review generated project rather than patching blindly.')
    text = project.read_text()
    # Xcode generates fresh IDs for the products and targets on every run.
    products = ['PolicyWatcher.app', 'PolicyWatcher Extension.appex']
    labels = {'<PRODUCTS>/' + name for name in products} | {'PolicyWatcher', 'PolicyWatcher Extension'}
    objects = re.findall(r'"(?:name|path)": "([^"]+)",\s*"id": "([A-F0-9]{24})"', text)
    if {label for label, _ in objects} != labels or len(objects) != len(labels):
        raise RuntimeError('Unexpected generated target or product IDs.')
    for label, generated_id in objects:
        stable_id = hashlib.sha256(f'{APP_ID}:{label}'.encode()).hexdigest()[:24].upper()
        text = text.replace(generated_id, stable_id)
    identities = re.findall(r'"PRODUCT_BUNDLE_IDENTIFIER": "([^"]+)"', text)
    if len(identities) != 2:
        raise RuntimeError('Expected precisely two generated bundle identifiers.')
    index = 0
    def bundle_id(match):
        nonlocal index
        value = [APP_ID, EXTENSION_ID][index]
        index += 1
        return '"PRODUCT_BUNDLE_IDENTIFIER": "' + value + '"'
    text = re.sub(r'"PRODUCT_BUNDLE_IDENTIFIER": "[^"]+"', bundle_id, text)
    text, count = re.subn(r'"MARKETING_VERSION": "[^"]+"', '"MARKETING_VERSION": "' + WRAPPER_VERSION + '"', text)
    if count != 2:
        raise RuntimeError('Expected version settings for both app and extension.')
    text = re.sub(r'"CURRENT_PROJECT_VERSION": "[^"]+"', '"CURRENT_PROJECT_VERSION": "' + WRAPPER_BUILD + '"', text)
    project.write_text(text)
    app = project_root / 'PolicyWatcher'
    extension = project_root / 'PolicyWatcher Extension'
    # The Apple template expands the current user and local calendar date in
    # these generated comments, which otherwise changes the archived source.
    for delegate_name in ['AppDelegate.swift', 'SceneDelegate.swift']:
        delegate = app / delegate_name
        lines = delegate.read_text().splitlines(keepends=True)
        for index, line in enumerate(lines[:8]):
            if line.startswith('//  Created by '):
                lines[index] = '//  Generated for PolicyWatcher.\n'
                break
        delegate.write_text(''.join(lines))
    shutil.copyfile(ROOT / 'browser-extension/apple/native/ViewController.swift', app / 'ViewController.swift')
    shutil.copyfile(ROOT / 'browser-extension/apple/native/SafariWebExtensionHandler.swift', extension / 'SafariWebExtensionHandler.swift')
    shutil.copyfile(ROOT / 'browser-extension/apple/container/Main.html', app / 'Resources/Base.lproj/Main.html')
    shutil.copyfile(ROOT / 'browser-extension/apple/container/Style.css', app / 'Resources/Style.css')
    # Use the existing official square mark, never a generated placeholder or third-party icon.
    logo = ROOT / 'public/press-kit/policywatcher-logo-square-1024.jpg'
    if not logo.is_file():
        raise RuntimeError('Missing official square logo for the Safari container.')
    icon = app / 'Assets.xcassets/AppIcon.appiconset/universal-icon-1024@1x.png'
    icon.unlink(missing_ok=True)
    run(['/usr/bin/sips', '-s', 'format', 'png', str(logo), '--out', str(icon)], logs / 'app-icon.log')
    if not icon.is_file():
        raise RuntimeError('The Safari app icon was not generated.')
    shutil.copyfile(ROOT / 'browser-extension/icons/icon-128.png', app / 'Resources/Icon.png')
    resources = extension / 'Resources'
    actual = sorted(str(f.relative_to(resources)) for f in resources.rglob('*') if f.is_file())
    if actual != sorted(RUNTIME):
        raise RuntimeError('Unexpected source/documents in extension resources.')
    for name in RUNTIME:
        if digest(resources / name) != digest(ROOT / 'browser-extension' / name):
            raise RuntimeError('Generated Safari runtime differs from reviewed shared source.')
    builds = {}
    def xcode_release(derived, arguments, log):
        # Resolve linker object references during dSYM generation from Xcode's
        # project working directory. The symlink exists only for this invocation.
        object_reference = project_root / derived.name
        object_reference.symlink_to(os.path.relpath(derived, project_root), target_is_directory=True)
        try:
            flags = {
                'CFLAGS': ('OTHER_CFLAGS', []),
                'CXXFLAGS': ('OTHER_CPLUSPLUSFLAGS', []),
                'SWIFTFLAGS': ('OTHER_SWIFT_FLAGS', [
                    '-file-compilation-dir', '.',
                    '-debug-prefix-map', '$(PROJECT_DIR)=.',
                    '-debug-prefix-map', f'$(PW_PACKAGE_ROOT)/{derived.name}/Build=../../{derived.name}/Build',
                ]),
                'LDFLAGS': ('OTHER_LDFLAGS', ['-Xlinker', '-oso_prefix', '-Xlinker', '$(PW_PACKAGE_ROOT)/']),
            }
            settings = []
            for variable, setting in [('CC', 'CC'), ('CXX', 'CPLUSPLUS'), ('SWIFT_EXEC', 'SWIFT_EXEC'),
                                      ('LD', 'LD'), ('LDPLUSPLUS', 'LDPLUSPLUS')]:
                if os.environ.get(variable):
                    settings.append(f'{setting}={os.environ[variable]}')
            for variable, (setting, defaults) in flags.items():
                value = ' '.join(filter(None, [shlex.join(defaults), os.environ.get(variable)]))
                if value:
                    settings.append(f'{setting}=$(inherited) {value}')
            run(['xcodebuild', '-project', str(project_root / 'PolicyWatcher.xcodeproj'), '-scheme', 'PolicyWatcher',
                 '-configuration', 'Release', '-jobs', '2', 'CODE_SIGNING_ALLOWED=NO', 'CODE_SIGNING_REQUIRED=NO',
                 # Xcode canonicalizes /private/tmp to /tmp. Resolve paths with
                 # its macros so compiler flags use exactly the same spelling.
                 'PW_PACKAGE_RELATIVE=$(PROJECT_DIR)/../..', 'PW_PACKAGE_ROOT=$(PW_PACKAGE_RELATIVE:standardizepath)',
                 # Both targets are executables. Keep the per-architecture Swift
                 # module for compilation and dSYM generation; no public library
                 # module needs copying into the build products.
                 'PER_ARCH_MODULE_FILE_DIR=$(PROJECT_DIR:relativeto=$(PER_ARCH_OBJECT_FILE_DIR))',
                 'SWIFT_INSTALL_MODULE=NO', 'DEPLOYMENT_POSTPROCESSING=YES',
                 *settings, '-derivedDataPath', str(derived), *arguments], log)
        finally:
            object_reference.unlink()

    if args.build in ['simulator', 'all']:
        derived = output / 'derived-simulator'
        xcode_release(derived, ['-sdk', 'iphonesimulator', '-destination', 'generic/platform=iOS Simulator', 'build'],
                      logs / 'build-simulator.log')
        builds['simulator'] = {'status': 'built_unsigned', 'app': str((derived / 'Build/Products/Release-iphonesimulator/PolicyWatcher.app').relative_to(output))}
    if args.build in ['device', 'all']:
        archive = output / 'PolicyWatcher-Safari-0.1.0-build1-unsigned.xcarchive'
        xcode_release(output / 'derived-device', ['-sdk', 'iphoneos', '-destination', 'generic/platform=iOS',
                      '-archivePath', str(archive), 'archive'], logs / 'archive-device.log')
        builds['device'] = {'status': 'archived_unsigned_not_installable', 'archive': archive.name}
    bundle_checks = []
    for flavor, bundle in [
        ('simulator', output / 'derived-simulator/Build/Products/Release-iphonesimulator/PolicyWatcher.app'),
        ('device', output / 'PolicyWatcher-Safari-0.1.0-build1-unsigned.xcarchive/Products/Applications/PolicyWatcher.app'),
    ]:
        if flavor not in builds:
            continue
        app_info = plistlib.loads((bundle / 'Info.plist').read_bytes())
        extensions = list((bundle / 'PlugIns').glob('*.appex'))
        if len(extensions) != 1:
            raise RuntimeError('Expected exactly one embedded Safari extension.')
        embedded = extensions[0]
        ext_info = plistlib.loads((embedded / 'Info.plist').read_bytes())
        if app_info['CFBundleIdentifier'] != APP_ID or ext_info['CFBundleIdentifier'] != EXTENSION_ID:
            raise RuntimeError('Built bundle identifiers do not match reviewed identifiers.')
        for info in [app_info, ext_info]:
            if info['CFBundleShortVersionString'] != WRAPPER_VERSION or info['CFBundleVersion'] != WRAPPER_BUILD:
                raise RuntimeError('Built wrapper version/build mismatch.')
        for name in RUNTIME:
            if digest(embedded / name) != digest(ROOT / 'browser-extension' / name):
                raise RuntimeError('Built Safari runtime differs from reviewed shared source.')
        if (embedded / 'docs').exists() or any((b / '_CodeSignature').exists() or (b / 'embedded.mobileprovision').exists() for b in [bundle, embedded]):
            raise RuntimeError('Unexpected documentation, signature or provisioning in unsigned output.')
        architectures = subprocess.check_output(['lipo', '-archs', str(bundle / app_info['CFBundleExecutable'])], text=True).strip().split()
        bundle_checks.append({'target': flavor, 'appMinimumOS': app_info['MinimumOSVersion'],
                              'extensionMinimumOS': ext_info['MinimumOSVersion'], 'architectures': architectures,
                              'runtimeHashesMatched': len(RUNTIME), 'noDocumentationOrSigningMaterial': True,
                              'executableSha256': digest(bundle / app_info['CFBundleExecutable']),
                              'extensionExecutableSha256': digest(embedded / ext_info['CFBundleExecutable'])})
    source_zip = output / 'PolicyWatcher-Safari-iOS-0.1.0-build1-source.zip'
    sources = [(name, ROOT / name) for name in ('LICENSE', 'NOTICE')]
    sources.extend((path.relative_to(output).as_posix(), path)
                   for path in (output / 'apple-project').rglob('*') if path.is_file())
    with zipfile.ZipFile(source_zip, 'x') as package:
        for name, path in sorted(sources):
            entry = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = (0o100755 if path.stat().st_mode & 0o111 else 0o100644) << 16
            package.writestr(entry, path.read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
    evidence = {'createdAt': datetime.now(timezone.utc).isoformat(), 'sourceRevision': revision,
                'sharedExtensionVersion': manifest['version'], 'wrapperVersion': WRAPPER_VERSION,
                'wrapperBuild': WRAPPER_BUILD, 'appBundleIdentifier': APP_ID, 'extensionBundleIdentifier': EXTENSION_ID,
                'distribution': 'local_unsigned_preview', 'signed': False, 'uploadedToApple': False,
                'minimumContainerIos': '17.0', 'builds': builds, 'bundleChecks': bundle_checks,
                'runtimeFiles': {name: digest(ROOT / 'browser-extension' / name) for name in RUNTIME},
                'packagerLogSha256': digest(logs / 'apple-packager.log'),
                'sourceProjectZip': {'file': source_zip.name, 'sha256': digest(source_zip)},
                'functionalSafariTest': 'not_executed', 'physicalDeviceTest': 'not_executed',
                'publicationBoundary': 'No production or Engine 6 deployment changes; no source approval or scans.'}
    (output / 'receipt.json').write_text(json.dumps(evidence, indent=2) + '\n')
    print(json.dumps(evidence, indent=2))


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(1)
