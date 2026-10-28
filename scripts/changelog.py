#!/usr/bin/env python3
"""Changelog tooling shared by CI and the release pipeline.

There are two changelogs, kept in step and released together:

- CHANGELOG.md is the technical record, for developers.
- WHATS_NEW.md is the plain-language summary for the people who use the app. The
  app's changelog window opens on it, and its "new version" notice follows it.

Every command below except check-updated applies to both files.

The [Unreleased] section always carries the full set of Keep a Changelog headings,
even when empty. That is deliberate: the headings act as stable anchors for git's
three-way merge, so two branches adding entries under *different* headings merge
cleanly with no driver at all, and they prompt authors to file an entry in the right
place instead of appending a fresh duplicate heading. See CLAUDE.md.

Commands
--------
release <version> <date>
    Turn [Unreleased] into a released section. Empty headings are dropped (they are
    only useful while entries are being collected) along with the sentinel line.
    Called by the "Prepare and push CHANGELOG.md" task of the Snomio Maven Release
    pipeline, on the gitflow release branch.

new-unreleased
    Insert a fresh, fully seeded [Unreleased] section. Called by the "Add Unreleased
    section to CHANGELOG" task of the same pipeline, after gitflow release-finish.
    Idempotent: does nothing if [Unreleased] is already present.

    These are deliberately two commands rather than one, mirroring the two release
    tasks: the released section belongs on the release branch, while the fresh
    [Unreleased] is added afterwards on the development branch.

check-updated <base-ref>
    Fail if CHANGELOG.md was not modified relative to <base-ref>. Replaces the old
    GitHub Actions changelog-check workflow. Also warns, without failing, when
    WHATS_NEW.md was not modified: a change with nothing a user would notice (CI,
    tests, refactoring) rightly leaves it alone, so it cannot be a hard check.

check-duplicates
    Fail if any bullet under [Unreleased] also appears verbatim in an already
    released section. This catches the one way `merge=union` can go wrong: a branch
    open across a release re-resurrects bullets that were released while it was
    open, and because union never conflicts, nothing else would flag it.
"""

import re
import subprocess
import sys

CHANGELOG = "CHANGELOG.md"
WHATS_NEW = "WHATS_NEW.md"

# Each changelog, with the line written into a release that has no entries.
CHANGELOGS = {
    CHANGELOG: "- No user-facing changes.",
    WHATS_NEW: "- No changes you will notice.",
}

HEADINGS = ["Added", "Changed", "Fixed", "Security", "Deprecated", "Removed"]

UNRELEASED_TEMPLATE = "## [Unreleased]\n" + "\n".join(f"### {h}\n" for h in HEADINGS)

RELEASE_HEADING = re.compile(r"^## \[", re.M)
EMPTY_HEADING = re.compile(r"^### [A-Za-z ]+\n(?:[ \t]*\n)*(?=### |\Z)", re.M)
SENTINEL = re.compile(r"^- No updates yet\.[ \t]*\n?", re.M)
BULLET = re.compile(r"^- .*$", re.M)


def read(path):
    with open(path, encoding="utf-8") as handle:
        return handle.read()


def write(path, text):
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(text)


def split_unreleased(text):
    """Return (prefix, unreleased_block, suffix)."""
    start = text.index("## [Unreleased]")
    rest = text[start + len("## [Unreleased]") :]
    match = RELEASE_HEADING.search(rest)
    end = start + len("## [Unreleased]") + (match.start() if match else len(rest))
    return text[:start], text[start:end], text[end:]


def cmd_release(version, date):
    for path, no_changes in CHANGELOGS.items():
        release_one(path, no_changes, version, date)


def release_one(path, no_changes, version, date):
    prefix, block, suffix = split_unreleased(read(path))

    block = block.replace("## [Unreleased]", f"## [{version}] - {date}", 1)
    block = SENTINEL.sub("", block)
    # Repeat: removing one empty heading can leave the previous one empty-looking
    # to the regex only after the first pass, so run to a fixed point.
    while True:
        stripped = EMPTY_HEADING.sub("", block)
        if stripped == block:
            break
        block = stripped

    released = block.rstrip()
    if not BULLET.search(released):
        released += "\n" + no_changes

    write(path, prefix + released + "\n\n" + suffix)
    print(f"{path}: [Unreleased] released as [{version}] - {date}.")


def cmd_new_unreleased():
    for path in CHANGELOGS:
        new_unreleased_one(path)


def new_unreleased_one(path):
    text = read(path)
    if "## [Unreleased]" in text:
        print(f"{path} already has an [Unreleased] section; nothing to do.")
        return

    # Same anchor the release pipeline used before this script existed: the preamble
    # line listing the section names, immediately above the first release section.
    anchor = re.search(r"^The following sections.*Removed\*\*$", text, re.M)
    if not anchor:
        sys.exit(
            "Could not find the 'The following sections ... **Removed**' preamble "
            f"line in {path}; refusing to guess where [Unreleased] belongs."
        )

    insert_at = anchor.end()
    updated = text[:insert_at] + "\n\n" + UNRELEASED_TEMPLATE.rstrip() + "\n" + text[insert_at:]
    write(path, updated)
    print(f"{path}: fresh [Unreleased] section added.")


def changed_since(base, path):
    return subprocess.run(
        ["git", "diff", "--name-only", f"{base}", "HEAD", "--", path],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()


def cmd_check_updated(base):
    if not changed_since(base, CHANGELOG):
        sys.exit(
            f"{CHANGELOG} was not updated in this change.\n"
            "Add an entry under the appropriate heading in [Unreleased]. If this "
            "change genuinely has no user-facing effect, say so in a one-line entry "
            "rather than skipping it."
        )
    print(f"{CHANGELOG} was updated.")

    if not changed_since(base, WHATS_NEW):
        # Azure Pipelines turns this line into a warning on the build summary.
        print(
            f"##vso[task.logissue type=warning]{WHATS_NEW} was not updated. If users "
            "will notice this change, add a plain-language entry to [Unreleased] in "
            f"{WHATS_NEW} (see CHANGELOG in CLAUDE.md). CI, test-only and internal "
            "changes need no entry."
        )
    else:
        print(f"{WHATS_NEW} was updated.")


def cmd_check_duplicates():
    found = []
    for path in CHANGELOGS:
        _, block, suffix = split_unreleased(read(path))
        pending = {b.strip() for b in BULLET.findall(block)}
        released = {b.strip() for b in BULLET.findall(suffix)}
        # The "nothing changed" line is legitimately repeated across releases.
        released -= set(CHANGELOGS.values())
        found += [f"  {path}: {b[:120]}" for b in sorted(pending & released)]
    if found:
        listing = "\n".join(found)
        sys.exit(
            "These entries appear under [Unreleased] *and* in an already released "
            f"section:\n{listing}\n\n"
            "This usually means a branch was open across a release and the merge "
            "re-added entries that had already shipped (merge=union never conflicts, "
            "so nothing else flags it). Delete them from [Unreleased]."
        )
    print("No released entries duplicated under [Unreleased].")


def main(argv):
    if len(argv) < 2:
        sys.exit(__doc__)
    command, args = argv[1], argv[2:]
    if command == "release":
        if len(args) != 2:
            sys.exit("usage: changelog.py release <version> <date>")
        cmd_release(*args)
    elif command == "new-unreleased":
        cmd_new_unreleased()
    elif command == "check-updated":
        if len(args) != 1:
            sys.exit("usage: changelog.py check-updated <base-ref>")
        cmd_check_updated(*args)
    elif command == "check-duplicates":
        cmd_check_duplicates()
    else:
        sys.exit(f"unknown command: {command}\n{__doc__}")


if __name__ == "__main__":
    main(sys.argv)
