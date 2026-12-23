"""Acceptance test A6."""

import numpy as np

from muletrace.config import Config
from muletrace.data import choose_split, load_data
from muletrace.features import ALL_FEATURES


def test_split_is_closest_to_60_20_20() -> None:
    split = choose_split([10] * 10)
    assert (split.val_start, split.test_start) == (6, 8)


def test_split_is_by_time_without_overlap_or_tail(clean_config: Config) -> None:
    data, split = load_data(clean_config)
    train, val, test = split.masks(data)
    assert data.minute[train].max() < data.minute[val].min()
    assert data.minute[val].max() < data.minute[test].min()
    assert not np.any(train & val) and not np.any(val & test)
    assert np.array_equal(train | val | test, data.primary)
    assert (~data.primary).sum() > 0 and data.day[data.primary].max() == 9


def test_no_feature_is_a_date_or_an_account() -> None:
    banned = ("day", "date", "week", "timestamp", "account", "bank_id", "label")
    assert not [n for n in ALL_FEATURES if any(word in n for word in banned)]


def test_currency_rates_use_training_days(clean_config: Config) -> None:
    import json

    load_data(clean_config)
    rates = json.loads((clean_config.output_dir / "split.json").read_text(encoding="utf-8"))["usd_rates"]
    assert abs(rates["Euro"] - 1.17) < 0.02
