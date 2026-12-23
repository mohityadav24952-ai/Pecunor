"""Models 1 to 4: rules, Logistic Regression and two LightGBM models."""

import json
from pathlib import Path
from typing import Any

import joblib
import lightgbm as lgb
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from muletrace.data import CURRENCIES, PAYMENT_FORMATS
from muletrace.features import ALL_FEATURES, CATEGORICAL, column_index
from muletrace.metrics import pr_auc

# Rules an analyst could write. The limit of each rule is a quantile of training data; labels are not used.
RULE_QUANTILES = {
    "src_fan_out_24h": 0.99,
    "dst_fan_in_24h": 0.99,
    "src_matched_in": 0.99,
    "log_amount": 0.99,
    "common_sources": 0.999,
}


class RuleModel:
    """Score = number of rules hit, plus a small part for the amount so that ties have an order."""

    def __init__(self, limits: dict[str, float]):
        self.limits = limits

    @classmethod
    def fit(cls, x: np.ndarray) -> "RuleModel":
        return cls({n: float(np.nanquantile(x[:, ALL_FEATURES.index(n)], q)) for n, q in RULE_QUANTILES.items()})

    def predict(self, x: np.ndarray) -> np.ndarray:
        hits = np.zeros(len(x))
        for name, limit in self.limits.items():
            hits += x[:, ALL_FEATURES.index(name)] > limit
        hits += x[:, ALL_FEATURES.index("cycle_length")] > 0
        return hits + x[:, ALL_FEATURES.index("log_amount")] / 1000


def fit_logistic(x: np.ndarray, y: np.ndarray, names: list[str], seed: int) -> Any:
    numbers = [i for i, n in enumerate(names) if n not in CATEGORICAL]
    codes = [i for i, n in enumerate(names) if n in CATEGORICAL]
    levels = {"pay_currency": CURRENCIES, "recv_currency": CURRENCIES, "payment_format": PAYMENT_FORMATS}
    categories = [np.arange(len(levels[names[i]]) + 1, dtype=np.float32) for i in codes]
    prepare = ColumnTransformer(
        [
            ("number", make_pipeline(SimpleImputer(strategy="median"), StandardScaler()), numbers),
            ("code", OneHotEncoder(categories=categories), codes),
        ],
        sparse_threshold=0.0,
    )
    model = make_pipeline(prepare, LogisticRegression(class_weight="balanced", max_iter=300, random_state=seed))
    return model.fit(x, y)


def lgbm_search_space(rng: np.random.Generator) -> dict[str, float]:
    """One random setting. `scale_pos_weight` handles class imbalance."""
    return {
        "learning_rate": float(10 ** rng.uniform(-2, -0.7)),
        "num_leaves": int(rng.integers(15, 256)),
        "min_data_in_leaf": int(rng.integers(20, 500)),
        "feature_fraction": float(rng.uniform(0.5, 1.0)),
        "bagging_fraction": float(rng.uniform(0.5, 1.0)),
        "lambda_l2": float(10 ** rng.uniform(-2, 2)),
        "scale_pos_weight": float(10 ** rng.uniform(0, 1.5)),
    }


def _average_precision(pred: np.ndarray, data: lgb.Dataset) -> tuple[str, float, bool]:
    return "pr_auc", pr_auc(np.asarray(data.get_label()), pred), True


def fit_lgbm(
    train: tuple[np.ndarray, np.ndarray],
    val: tuple[np.ndarray, np.ndarray],
    names: list[str],
    params: dict[str, float],
    max_rounds: int,
    seed: int,
) -> lgb.Booster:
    """Train with early stopping on validation PR-AUC."""
    categorical = [n for n in names if n in CATEGORICAL]
    train_set = lgb.Dataset(train[0], train[1], feature_name=names, categorical_feature=categorical)
    val_set = lgb.Dataset(val[0], val[1], reference=train_set)
    fixed = {"objective": "binary", "metric": "None", "bagging_freq": 1, "seed": seed, "verbosity": -1,
             "deterministic": True, "force_row_wise": True}  # fmt: skip
    return lgb.train(
        {**fixed, **params},
        train_set,
        num_boost_round=max_rounds,
        valid_sets=[val_set],
        feval=_average_precision,
        callbacks=[lgb.early_stopping(50, verbose=False)],
    )


def predict_lgbm(model: lgb.Booster, x: np.ndarray, names: list[str]) -> np.ndarray:
    columns = x if x.shape[1] == len(names) else x[:, column_index(names)]
    return np.asarray(model.predict(columns, num_iteration=model.best_iteration))


def save_rules(model: RuleModel, path: Path) -> None:
    path.write_text(json.dumps(model.limits, indent=2), encoding="utf-8")


def load_rules(path: Path) -> RuleModel:
    return RuleModel(json.loads(path.read_text(encoding="utf-8")))


def save_logistic(model: Any, path: Path) -> None:
    joblib.dump(model, path)


def load_logistic(path: Path) -> Any:
    return joblib.load(path)
