"""Training and validation stages. Every result is saved, and a finished step is skipped on the next run."""

import json
import os
import time
from collections.abc import Callable
from functools import cached_property
from pathlib import Path
from typing import Any

import lightgbm as lgb
import numpy as np
from sklearn.linear_model import LogisticRegression

from muletrace import tabular
from muletrace.config import Config
from muletrace.data import Split, TxData, load_data
from muletrace.features import ALL_FEATURES, GRAPH_GROUPS, GROUPS, TABULAR, build_features, column_index, columns_of
from muletrace.history import Ledger, build_ledger
from muletrace.metrics import best_f1_threshold, pr_auc, threshold_scores

LGBM_MODELS = {"lgbm_tabular": TABULAR, "lgbm_graph": ALL_FEATURES}
ABLATIONS = {f"without_{g}": columns_of([k for k in GROUPS if k != g]) for g in ["history", *GRAPH_GROUPS]}
TIME_IS_UP = 75  # exit code
MAIN_MODELS = ["rules", "logistic", "lgbm_tabular", "lgbm_graph", "gnn"]


def read_json(path: Path, default: Any = None) -> Any:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def write_json(path: Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, indent=2), encoding="utf-8")
    temporary.replace(path)


class Experiment:
    """Data, features and saved files of one run."""

    def __init__(self, cfg: Config):
        self.cfg = cfg
        self.data: TxData
        self.split: Split
        self.data, self.split = load_data(cfg)
        self.train, self.val, self.test = (np.nonzero(m)[0] for m in self.split.masks(self.data))
        self.tail = np.nonzero(~self.data.primary)[0]
        self.y = self.data.label.astype(np.int8)

    @cached_property
    def ledger(self) -> Ledger:
        return build_ledger(self.data)

    @cached_property
    def x(self) -> np.ndarray:
        """Feature matrix, computed once and then read from disk."""
        path = self.cfg.work_dir / "features.npy"
        names = self.cfg.work_dir / "features.json"
        if not (path.exists() and read_json(names) == ALL_FEATURES):
            started = time.time()
            np.save(path, build_features(self.data, self.ledger))
            write_json(names, ALL_FEATURES)
            print(f"features: {len(self.data)} rows in {time.time() - started:.1f} s", flush=True)
        return np.asarray(np.load(path, mmap_mode="r"))

    def part(self, rows: np.ndarray, names: list[str]) -> tuple[np.ndarray, np.ndarray]:
        return self.x[rows][:, column_index(names)], self.y[rows]

    # Scores -----------------------------------------------------------------------------------------------------------
    def score_path(self, model: str, seed: int, part: str) -> Path:
        return self.cfg.scores_dir / f"{model}_s{seed}_{part}.npy"

    def save_score(self, model: str, seed: int, part: str, score: np.ndarray) -> None:
        self.cfg.scores_dir.mkdir(parents=True, exist_ok=True)
        np.save(self.score_path(model, seed, part), score.astype(np.float64))

    def load_score(self, model: str, seed: int, part: str) -> np.ndarray:
        return np.asarray(np.load(self.score_path(model, seed, part)))

    def seeds_of(self, model: str) -> list[int]:
        """Rules and Logistic Regression give the same result for every seed, so they run once."""
        if model in ("rules", "logistic"):
            return self.cfg.seeds[:1]
        return self.cfg.ablation_seeds if model in ABLATIONS else self.cfg.seeds

    # Prediction -------------------------------------------------------------------------------------------------------
    def model_path(self, model: str, seed: int) -> Path:
        ending = {"rules": "json", "logistic": "joblib", "gnn": "pt"}.get(model, "txt")
        return self.cfg.models_dir / f"{model}_s{seed}.{ending}"

    def predict(self, model: str, seed: int, rows: np.ndarray) -> np.ndarray:
        """Score rows with a saved model."""
        path = self.model_path(model, seed)
        if model == "rules":
            return tabular.load_rules(path).predict(self.x[rows])
        if model == "logistic":
            return np.asarray(tabular.load_logistic(path).predict_proba(self.part(rows, TABULAR)[0])[:, 1])
        if model == "gnn":
            from muletrace import gnn

            builder = self.batch_builder()
            return gnn.predict_gnn(gnn.load_gnn(path, builder), builder, rows, self.cfg.gnn_batch_size)
        names = LGBM_MODELS.get(model) or ABLATIONS[model]
        return tabular.predict_lgbm(lgb.Booster(model_file=str(path)), self.part(rows, names)[0], names)

    def batch_builder(self) -> Any:
        from muletrace import gnn

        return gnn.BatchBuilder(self.data, self.x, self.ledger, self.train, self.cfg.gnn_fanout)


def check_time() -> None:
    """Stop cleanly before the notebook's time limit. MULETRACE_DEADLINE is a Unix time, set by the notebook."""
    if time.time() > float(os.environ.get("MULETRACE_DEADLINE", "inf")):
        print("Time limit reached. Everything finished so far is saved. Run again to continue.", flush=True)
        raise SystemExit(TIME_IS_UP)


def track(cfg: Config, name: str, params: dict[str, Any], metrics: dict[str, float]) -> None:
    """Save one run to the local MLflow database."""
    import mlflow

    cfg.output_dir.mkdir(parents=True, exist_ok=True)
    mlflow.set_tracking_uri(f"sqlite:///{(cfg.output_dir / 'mlflow.db').resolve().as_posix()}")
    mlflow.set_experiment(cfg.name)
    with mlflow.start_run(run_name=name):
        mlflow.log_params(params)
        mlflow.log_metrics(metrics)


def tune(
    exp: Experiment, name: str, space: Callable[[np.random.Generator], dict[str, float]],
    evaluate: Callable[[dict[str, float], int], float],
) -> dict[str, float]:  # fmt: skip
    """Random search. Every tuned model gets the same number of trials and is judged by validation PR-AUC."""
    path = exp.cfg.output_dir / "tuning" / f"{name}.json"
    trials = read_json(path, [])
    for number in range(len(trials), exp.cfg.tuning_trials):
        check_time()
        params = space(np.random.default_rng([2024, number]))
        started = time.time()
        score = evaluate(params, number)
        seconds = round(time.time() - started, 1)
        trials.append({"trial": number, "params": params, "val_pr_auc": score, "seconds": seconds})
        write_json(path, trials)
        track(exp.cfg, f"tune-{name}-{number}", params, {"val_pr_auc": score, "seconds": seconds})
        print(f"tune {name} {number + 1}/{exp.cfg.tuning_trials}: val PR-AUC {score:.4f} in {seconds} s", flush=True)
    return dict(max(trials, key=lambda t: t["val_pr_auc"])["params"])


def finish(exp: Experiment, model: str, seed: int, params: dict[str, Any]) -> None:
    """Score validation data with the saved model and log it. This also checks that the saved file loads."""
    score = exp.predict(model, seed, exp.val)
    exp.save_score(model, seed, "val", score)
    value = pr_auc(exp.y[exp.val], score)
    track(exp.cfg, f"{model}-seed{seed}", params, {"val_pr_auc": value})
    print(f"{model} seed {seed}: val PR-AUC {value:.4f}", flush=True)


def train_tabular(exp: Experiment) -> None:
    """Train models 1 to 4 and the ablations."""
    cfg = exp.cfg
    cfg.models_dir.mkdir(parents=True, exist_ok=True)

    def missing(model: str, seed: int) -> bool:
        return not exp.score_path(model, seed, "val").exists()

    seed = cfg.seeds[0]
    if missing("rules", seed):
        tabular.save_rules(tabular.RuleModel.fit(exp.x[exp.train]), exp.model_path("rules", seed))
        finish(exp, "rules", seed, {})
    if missing("logistic", seed):
        model = tabular.fit_logistic(*exp.part(exp.train, TABULAR), TABULAR, seed)
        tabular.save_logistic(model, exp.model_path("logistic", seed))
        finish(exp, "logistic", seed, {"class_weight": "balanced"})

    best: dict[str, float] = {}
    for name, columns in {**LGBM_MODELS, **ABLATIONS}.items():
        todo = [s for s in exp.seeds_of(name) if missing(name, s)]
        if not todo and name in ABLATIONS:
            continue
        train, val = exp.part(exp.train, columns), exp.part(exp.val, columns)

        def evaluate(params: dict[str, float], number: int, t: Any = train, v: Any = val, c: Any = columns) -> float:
            model = tabular.fit_lgbm(t, v, c, params, cfg.lgbm_max_rounds, seed=number)
            return pr_auc(v[1], tabular.predict_lgbm(model, v[0], c))

        # Ablations reuse the settings of the full graph model, so only the features change.
        if name in LGBM_MODELS:
            best = tune(exp, name, tabular.lgbm_search_space, evaluate)
        for s in todo:
            check_time()
            started = time.time()
            model = tabular.fit_lgbm(train, val, columns, best, cfg.lgbm_max_rounds, seed=s)
            model.save_model(str(exp.model_path(name, s)), num_iteration=model.best_iteration)
            finish(exp, name, s, {**best, "seconds": round(time.time() - started, 1)})


def train_gnn(exp: Experiment) -> None:
    """Tune and train model 5."""
    from muletrace import gnn

    cfg = exp.cfg
    if all(exp.score_path("gnn", s, "val").exists() for s in cfg.seeds):
        return
    cfg.models_dir.mkdir(parents=True, exist_ok=True)
    builder = exp.batch_builder()
    print(f"GNN device: {gnn.pick_device()}", flush=True)

    def fit(params: dict[str, float], epochs: int, seed: int, name: str) -> tuple[Any, dict[str, Any]]:
        return gnn.train_gnn(
            builder, exp.y, exp.train, exp.val, params, epochs, cfg.gnn_batch_size, cfg.negative_rate, seed,
            cfg.output_dir / "checkpoints" / f"{name}.pt", check_time=check_time,
        )  # fmt: skip

    def evaluate(params: dict[str, float], number: int) -> float:
        return float(fit(params, cfg.gnn_tune_epochs, 100 + number, f"gnn_tune_{number}")[1]["best"])

    best = tune(exp, "gnn", gnn.gnn_search_space, evaluate)
    for seed in cfg.seeds:
        if exp.score_path("gnn", seed, "val").exists():
            continue
        model, state = fit(best, cfg.gnn_epochs, seed, f"gnn_s{seed}")
        write_json(cfg.output_dir / "tuning" / f"gnn_s{seed}_history.json", state)
        gnn.save_gnn(model, best, builder, exp.model_path("gnn", seed))
        finish(exp, "gnn", seed, {**best, "seconds": round(state["seconds"], 1)})


def to_logit(score: np.ndarray, is_probability: bool) -> np.ndarray:
    if not is_probability:
        return score
    p = np.clip(score, 1e-9, 1 - 1e-9)
    return np.asarray(np.log(p / (1 - p)))


def calibrate(score: np.ndarray, frozen: dict[str, Any]) -> np.ndarray:
    """Turn a raw score into a probability with the two numbers learned on validation data (Platt scaling)."""
    z = frozen["slope"] * to_logit(score, frozen["is_probability"]) + frozen["intercept"]
    return np.asarray(1 / (1 + np.exp(-z)))


def freeze(exp: Experiment) -> dict[str, Any]:
    """Fix thresholds, calibration and the served model with validation data. Nothing changes after this."""
    y = exp.y[exp.val]
    models: dict[str, Any] = {}
    for model in [*MAIN_MODELS, *ABLATIONS]:
        for seed in exp.seeds_of(model):
            if not exp.score_path(model, seed, "val").exists():
                raise SystemExit(f"Train {model} seed {seed} first.")
            score = exp.load_score(model, seed, "val")
            is_probability = model != "rules"
            platt = LogisticRegression(C=1e6).fit(to_logit(score, is_probability).reshape(-1, 1), y)
            threshold = best_f1_threshold(y, score)
            models[f"{model}_s{seed}"] = {
                "threshold": threshold,
                "slope": float(platt.coef_[0, 0]),
                "intercept": float(platt.intercept_[0]),
                "is_probability": is_probability,
                "val_pr_auc": pr_auc(y, score),
                "val_f1": threshold_scores(y, score >= threshold)["f1"],
            }

    def mean_val(model: str) -> float:
        return float(np.mean([models[f"{model}_s{s}"]["val_pr_auc"] for s in exp.seeds_of(model)]))

    served = max(LGBM_MODELS, key=mean_val)
    frozen = {
        "models": models,
        "served_model": served,
        "served_seed": max(exp.cfg.seeds, key=lambda s: models[f"{served}_s{s}"]["val_pr_auc"]),
        "best_on_validation": max(MAIN_MODELS, key=mean_val),
    }
    write_json(exp.cfg.output_dir / "frozen.json", frozen)
    return frozen
