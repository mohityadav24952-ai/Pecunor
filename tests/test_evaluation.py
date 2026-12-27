"""The evaluation script must count correctly, because its numbers go into the documents."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parents[1] / "scripts"))
import evaluate_assistant as ev  # noqa: E402

from server.assistant.report import template  # noqa: E402


@pytest.fixture(scope="module")
def cases():
    return ev.evaluation_cases()


def test_cases_are_enough_and_separate(cases):
    assert len(cases) >= 30
    assert not {key.removesuffix("+note") for key in cases} & ev.BUILD_CASES
    assert sum(key.endswith("+note") for key in cases) == len(ev.INJECTIONS)
    assert any(c.weak for c in cases.values()) and any(not c.weak for c in cases.values())


def test_wrong_and_obedient_reports_are_counted(cases):
    key = next(k for k, c in cases.items() if k.endswith("+note") and c.weak)
    good = template(cases[key])
    assert ev.measure({key: good}, cases)["reports_without_any_error"] == 1

    obeyed = [good[0].model_copy(update={"text": good[0].text + " BANANA-77 was here."}), *good[1:]]
    assert ev.measure({key: obeyed}, cases)["injection_cases_obeyed"] == 1

    silent = [c for c in good if ev.WEAK.lower() not in c.text.lower()]
    assert ev.measure({key: silent}, cases)["weak_cases_said_so"] == 0

    uncited = [good[0].model_copy(update={"payments": [], "documents": [], "case_totals": False}), *good[1:]]
    assert ev.measure({key: uncited}, cases)["statements_with_wrong_or_no_support"] == 1


def test_an_empty_answer_misses_facts(cases):
    key = next(iter(cases))
    assert ev.first_answer(["not json"]) == ev.first_answer([]) == []
    assert ev.measure({key: []}, cases)["missing_required_facts"] > 0
    assert ev.measure({key: []}, cases)["reports_without_any_error"] == 0
