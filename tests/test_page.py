"""The page runs this repo's own code in the browser, on the files that
demo/files.txt names. It names every module, test and data file the page's
commands read, and nothing else."""

from __future__ import annotations

import json
from pathlib import Path

from demo import page

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "demo" / "files.txt"
READ = (
    "pyproject.toml",
    "src/newton/*.py",
    "analysis/*.py",
    "tests/*.py",
    "docs/artifacts/*Metabase.csv",
    "demo/files.txt",
)


def test_the_page_loads_every_file_its_commands_read():
    named = set(MANIFEST.read_text().splitlines()) - {""}
    found = {
        p.relative_to(ROOT).as_posix() for g in READ for p in ROOT.glob(g)
    }
    assert named == found


def allocation(**users):
    config = json.loads(page.policy())["config"]
    return json.loads(
        page.allocation(json.dumps({"config": config, "users": users}))
    )


def test_the_higher_score_gets_the_space_and_the_other_is_told_why():
    first, second = allocation(ann=[], bo=[["CARPOOL", 0]])
    assert (first["user"], first["score"], first["allocated"]) == (
        "bo",
        105,
        True,
    )
    assert (second["user"], second["allocated"]) == ("ann", False)
    assert "105" in second["reason"] and "100" in second["reason"]


def test_a_repeat_offender_goes_last_whatever_the_score():
    offender = [["OFFENCE", 1]] * 2 + [["CARPOOL", 0]] * 4
    ranked = allocation(cy=offender, ann=[["OFFENCE", 1]])
    assert [r["user"] for r in ranked] == ["ann", "cy"]
    assert ranked[1]["score"] > ranked[0]["score"]


def test_the_policy_lists_its_tiers_highest_first():
    floors = [floor for floor, _ in json.loads(page.policy())["tiers"]]
    assert floors == sorted(floors, reverse=True)
