#!/usr/bin/env python3
"""External reference values for the Atlantis Statistics tests (audit F07 and F27).

Reads the committed CSV datasets, computes every case with numpy, scipy and statsmodels, and writes
__tests__/fixtures/statistics/reference.json. The app's Jest test compares its own OLS, HC3, holdout,
cross-validation and training-only mean imputation results with these values.

Re-run after a dataset or case change:
    /path/to/venv/bin/python scripts/statistics-reference.py

Requires numpy, scipy and statsmodels. This file was generated with numpy 2.5.5, scipy 1.18.1 and
statsmodels 0.15.0 on Python 3.12.19.
"""
import csv
import json
import math
import platform
from datetime import date
from pathlib import Path

import numpy as np
import scipy
from scipy import stats as scipy_stats
import statsmodels
import statsmodels.api as sm

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "__tests__" / "fixtures" / "statistics"
OUT = FIXTURES / "reference.json"


def read_rows(name):
    with open(FIXTURES / name, newline="", encoding="utf-8") as handle:
        return [{key: (value.strip() or None) for key, value in row.items()} for row in csv.DictReader(handle)]


def rows_with_target(rows):
    out = []
    for index, row in enumerate(rows, start=1):
        if row.get("y") is not None:
            out.append({"sourceIndex": index, **row})
    return out


def predictor_means(rows, predictors):
    means = {}
    for name in predictors:
        values = [float(row[name]) for row in rows if row[name] is not None]
        if not values:
            raise ValueError(f"Predictor {name} has no numeric values to fill missing cells with.")
        means[name] = sum(values) / len(values)
    return means


def filled_row(row, predictors, means):
    return [float(row[name]) if row[name] is not None else means[name] for name in predictors]


def design_matrix(rows, predictors, means, include_intercept):
    values = [filled_row(row, predictors, means) for row in rows]
    if include_intercept:
        return np.array([[1.0] + row for row in values], dtype=float)
    return np.array(values, dtype=float)


def fit_model(rows, options, means):
    y = np.array([float(row["y"]) for row in rows], dtype=float)
    include = options.get("includeIntercept", True)
    x = design_matrix(rows, options["predictors"], means, include)
    return sm.OLS(y, x).fit()


def coefficients_for(model, names, confidence, df):
    estimate = np.asarray(model.params, dtype=float)
    std_error = np.asarray(model.bse, dtype=float)
    critical = float(scipy_stats.t.ppf(0.5 + confidence / 2.0, df))
    t_value = estimate / std_error
    p_value = 2.0 * scipy_stats.t.sf(np.abs(t_value), df)
    out = []
    for index, name in enumerate(names):
        out.append({
            "name": name,
            "estimate": float(estimate[index]),
            "stdError": float(std_error[index]),
            "ciLower": float(estimate[index] - critical * std_error[index]),
            "ciUpper": float(estimate[index] + critical * std_error[index]),
            "tStatistic": float(t_value[index]),
            "pValue": float(p_value[index]),
        })
    return out


def rows_summary(model, raw_rows, df):
    y = np.asarray(model.model.endog, dtype=float)
    fitted = np.asarray(model.fittedvalues, dtype=float)
    residuals = np.asarray(model.resid, dtype=float)
    n = len(y)
    sse = float(np.sum(residuals ** 2))
    mse = sse / df
    leverage = np.asarray(model.get_influence().hat_matrix_diag, dtype=float)
    standardized = residuals / np.sqrt(mse * (1.0 - leverage))
    cooks = np.asarray(model.get_influence().cooks_distance[0], dtype=float)
    rows = []
    for index, raw in enumerate(raw_rows):
        rows.append({
            "sourceIndex": int(raw["sourceIndex"]),
            "fitted": float(fitted[index]),
            "residual": float(residuals[index]),
            "leverage": float(leverage[index]),
            "standardizedResidual": float(standardized[index]),
            "cooksDistance": float(cooks[index]),
        })
    return {
        "n": n,
        "residualStandardError": float(math.sqrt(mse)),
        "rmse": float(math.sqrt(sse / n)),
        "mae": float(np.mean(np.abs(residuals))),
        "meanObserved": float(np.mean(y)),
        "rows": rows,
    }


def prediction_metrics(predictions):
    observed = np.array([item["observed"] for item in predictions], dtype=float)
    residuals = np.array([item["residual"] for item in predictions], dtype=float)
    sse = float(np.sum(residuals ** 2))
    mean_observed = float(np.mean(observed))
    sst = float(np.sum((observed - mean_observed) ** 2))
    return {
        "rmse": float(math.sqrt(sse / len(predictions))),
        "mae": float(np.mean(np.abs(residuals))),
        "rSquared": (1.0 - sse / sst) if sst > 1e-12 else None,
    }


def split_predictions(rows, train_indexes, test_indexes, options):
    predictors = options["predictors"]
    include = options.get("includeIntercept", True)
    train_rows = [rows[index] for index in train_indexes]
    means = predictor_means(train_rows, predictors)
    model = fit_model(train_rows, options, means)
    beta = np.asarray(model.params, dtype=float)
    offset = 1 if include else 0
    out = []
    for index in test_indexes:
        row = rows[index]
        values = filled_row(row, predictors, means)
        predicted = float(beta[0]) if include else 0.0
        for column, value in enumerate(values):
            predicted += float(beta[offset + column]) * value
        observed = float(row["y"])
        out.append({
            "sourceIndex": int(row["sourceIndex"]),
            "observed": observed,
            "predicted": predicted,
            "residual": observed - predicted,
        })
    return out


def holdout_result(rows, options):
    percent = options.get("holdoutPercent", 0)
    if percent <= 0:
        return None
    n = len(rows)
    test_n = max(1, int(math.floor((n * percent) / 100.0 + 0.5)))
    train_n = n - test_n
    predictions = split_predictions(rows, list(range(train_n)), list(range(train_n, n)), options)
    predictions.sort(key=lambda item: item["sourceIndex"])
    return {
        "trainN": train_n,
        "testN": test_n,
        "mode": options.get("holdoutMode", "tail"),
        **prediction_metrics(predictions),
        "predictions": predictions,
    }


def cross_validation_result(rows, options):
    folds = options.get("folds", 5)
    if folds == 0:
        return None
    predictions = []
    for fold in range(folds):
        test_indexes = [index for index in range(len(rows)) if index % folds == fold]
        train_indexes = [index for index in range(len(rows)) if index % folds != fold]
        predictions.extend(split_predictions(rows, train_indexes, test_indexes, options))
    predictions.sort(key=lambda item: item["sourceIndex"])
    return {
        "folds": folds,
        "mode": options.get("holdoutMode", "tail"),
        **prediction_metrics(predictions),
        "predictions": predictions,
    }


def build_case(dataset, options):
    rows = rows_with_target(read_rows(dataset))
    predictors = options["predictors"]
    if options.get("missingPolicy", "complete") == "complete":
        rows = [row for row in rows if all(row[name] is not None for name in predictors)]
    means = predictor_means(rows, predictors)
    model = fit_model(rows, options, means)
    include = options.get("includeIntercept", True)
    names = (["(Intercept)"] if include else []) + predictors
    df = len(rows) - len(names)
    robust_model = model.get_robustcov_results(cov_type="HC3") if options.get("robust") else model
    confidence = options.get("confidence", 0.95)
    expected = rows_summary(model, rows, df)
    expected["dfResidual"] = df
    expected["coefficients"] = coefficients_for(robust_model, names, confidence, df)
    if include:
        expected["rSquared"] = float(model.rsquared)
        expected["adjustedRSquared"] = float(model.rsquared_adj)
    if options.get("missingPolicy", "complete") == "mean":
        counts = {}
        for name in predictors:
            count = sum(1 for row in rows if row[name] is None)
            if count:
                counts[name] = count
        expected["imputed"] = counts
    expected["holdout"] = holdout_result(rows, options)
    expected["crossValidation"] = cross_validation_result(rows, options)
    return {"dataset": dataset, "options": options, "expected": expected}


CASES = {
    "classical_ols": {
        "dataset": "clean.csv",
        "options": {
            "target": "y", "predictors": ["x1", "x2"], "includeIntercept": True, "confidence": 0.95,
            "robust": False, "folds": 5, "holdoutPercent": 10, "holdoutMode": "tail", "seed": 42,
            "missingPolicy": "complete",
        },
    },
    "hc3_robust": {
        "dataset": "clean.csv",
        "options": {
            "target": "y", "predictors": ["x1", "x2"], "includeIntercept": True, "confidence": 0.95,
            "robust": True, "folds": 0, "holdoutPercent": 0, "holdoutMode": "tail", "seed": 42,
            "missingPolicy": "complete",
        },
    },
    "no_intercept": {
        "dataset": "clean.csv",
        "options": {
            "target": "y", "predictors": ["x1", "x2"], "includeIntercept": False, "confidence": 0.90,
            "robust": False, "folds": 0, "holdoutPercent": 0, "holdoutMode": "tail", "seed": 42,
            "missingPolicy": "complete",
        },
    },
    "mean_imputation_holdout": {
        "dataset": "missing.csv",
        "options": {
            "target": "y", "predictors": ["x1", "x2"], "includeIntercept": True, "confidence": 0.95,
            "robust": False, "folds": 5, "holdoutPercent": 20, "holdoutMode": "tail", "seed": 42,
            "missingPolicy": "mean",
        },
    },
    "complete_rows": {
        "dataset": "missing.csv",
        "options": {
            "target": "y", "predictors": ["x1", "x2"], "includeIntercept": True, "confidence": 0.95,
            "robust": False, "folds": 0, "holdoutPercent": 0, "holdoutMode": "tail", "seed": 42,
            "missingPolicy": "complete",
        },
    },
}


def main():
    cases = {name: build_case(item["dataset"], item["options"]) for name, item in CASES.items()}
    payload = {
        "meta": {
            "generatedBy": "scripts/statistics-reference.py",
            "command": "python3 scripts/statistics-reference.py",
            "generatedAt": date.today().isoformat(),
            "python": platform.python_version(),
            "libraries": {
                "numpy": np.__version__,
                "scipy": scipy.__version__,
                "statsmodels": statsmodels.__version__,
            },
            "note": "External reference values from numpy/scipy/statsmodels for the Atlantis Statistics Jest comparison. Values use the app's options and split order; no app code is used here.",
        },
        "cases": cases,
    }
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)} with {len(cases)} cases.")


if __name__ == "__main__":
    main()
