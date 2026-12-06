"""Check added executable lines in the modules instrumented by Vitest."""
import re
import subprocess
import sys
from pathlib import Path


def changed_lines(base, filename):
    diff = subprocess.check_output(
        ["git", "diff", "--no-ext-diff", "--no-color", "--unified=0",
         base, "HEAD", "--", filename], text=True,
    )
    lines = set()
    for start, count in re.findall(r"^@@ -[\d,]+ \+(\d+)(?:,(\d+))? @@", diff, re.M):
        lines.update(range(int(start), int(start) + int(count or 1)))
    return lines


def main():
    if len(sys.argv) != 2 or not re.fullmatch(r"[0-9a-f]{40}", sys.argv[1]):
        raise SystemExit("Expected the full GitHub base commit SHA.")
    report = Path("coverage/lcov.info").read_text()
    measured = covered = files = 0
    for record in report.split("end_of_record"):
        source = re.search(r"^SF:(.+)$", record, re.M)
        if not source:
            continue
        files += 1
        path = Path(source[1]).resolve().relative_to(Path.cwd().resolve())
        changes = changed_lines(sys.argv[1], str(path))
        for line, hits in re.findall(r"^DA:(\d+),(\d+)", record, re.M):
            if int(line) in changes:
                measured += 1
                covered += int(hits) > 0
    if not files:
        raise SystemExit("No instrumented files in coverage/lcov.info")
    print(f"Critical modules: {covered}/{measured} changed executable lines covered.")
    if covered * 2 < measured:
        raise SystemExit("Changed-line coverage is below 50%.")


if __name__ == "__main__":
    main()
