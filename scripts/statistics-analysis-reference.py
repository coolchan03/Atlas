#!/usr/bin/env python3
"""Independent reference values for the shared Atlantis analysis tests (A09).

The workspace used for this change had Python 3.12.3 standard library only (no numpy, scipy, statsmodels or R).
This script computes t-test, correlation, Levene and ANOVA reference values with an independent numeric
implementation:
  - The regularized incomplete beta integral uses a sin-squared substitution and composite Simpson integration.
  - t and F tail probabilities and critical values come from that integral by bisection.
  - Levene uses median centering, matching scipy.stats.levene(center="median") and car::leveneTest default.
  - Welch ANOVA follows the standard Welch/Satterthwaite formula (same as scipy.stats.f_oneway does not
    implement Welch; R onewaytests::welch.test uses this formula).

Cross-checks against published R results are asserted before writing the fixture. If scipy is later available,
the formulas are the same, so only this file needs rerunning:
    python3 scripts/statistics-analysis-reference.py
"""
import json
import math
import platform
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "__tests__" / "fixtures" / "statistics" / "analysis-reference.json"


def mean(values):
    return sum(values) / len(values)


def variance(values):
    if len(values) < 2:
        return 0.0
    avg = mean(values)
    return sum((value - avg) ** 2 for value in values) / (len(values) - 1)


def quantile(values, q):
    ordered = sorted(values)
    position = min(1.0, max(0.0, q)) * (len(ordered) - 1)
    low = int(math.floor(position))
    high = int(math.ceil(position))
    if low == high:
        return ordered[low]
    return ordered[low] + (ordered[high] - ordered[low]) * (position - low)


def beta_incomplete(x, a, b, steps=20000):
    """I_x(a, b) by Simpson integration after t = x sin^2(theta), which removes endpoint singularities."""
    if x <= 0:
        return 0.0
    if x >= 1:
        return 1.0
    if x > 0.5:
        return 1.0 - beta_incomplete(1.0 - x, b, a, steps)
    upper = math.pi / 2
    log_beta = math.lgamma(a) + math.lgamma(b) - math.lgamma(a + b)

    def integrand(theta):
        s = math.sin(theta)
        c = math.cos(theta)
        exponent = 2 * a - 1
        sin_term = (s ** exponent) if s > 0 else (1.0 if exponent == 0 else 0.0)
        return sin_term * c * ((1 - x * s * s) ** (b - 1))

    h = upper / steps
    total = integrand(0.0) + integrand(upper)
    for i in range(1, steps):
        total += integrand(i * h) * (4 if i % 2 else 2)
    return (2.0 * (x ** a) / math.exp(log_beta)) * total * h / 3.0


def t_two_sided_p(t, df):
    if not math.isfinite(t):
        return 0.0
    x = df / (df + t * t)
    return min(1.0, max(0.0, beta_incomplete(x, df / 2.0, 0.5)))


def t_cdf(t, df):
    if t >= 0:
        return 1.0 - t_two_sided_p(t, df) / 2.0
    return t_two_sided_p(t, df) / 2.0


def t_quantile(p, df):
    if not (0 < p < 1):
        raise ValueError("p must be between 0 and 1")
    if p == 0.5:
        return 0.0
    if p < 0.5:
        return -t_quantile(1 - p, df)
    low, high = 0.0, 1.0
    while t_cdf(high, df) < p:
        high *= 2
    for _ in range(100):
        mid = (low + high) / 2
        if t_cdf(mid, df) < p:
            low = mid
        else:
            high = mid
    return (low + high) / 2


def f_upper_tail(f, df1, df2):
    if f <= 0:
        return 1.0
    if not math.isfinite(f):
        return 0.0
    x = df2 / (df2 + df1 * f)
    return min(1.0, max(0.0, beta_incomplete(x, df2 / 2.0, df1 / 2.0)))


def one_way(groups):
    k = len(groups)
    n = sum(len(group) for group in groups)
    grand = mean([value for group in groups for value in group])
    ss_between = sum(len(group) * (mean(group) - grand) ** 2 for group in groups)
    ss_within = sum(sum((value - mean(group)) ** 2 for value in group) for group in groups)
    df1 = k - 1
    df2 = n - k
    ms_between = ss_between / df1
    ms_within = ss_within / df2
    f = ms_between / ms_within if ms_within > 1e-12 else (math.inf if ss_between > 1e-12 else 0.0)
    p = f_upper_tail(f, df1, df2) if ms_within > 1e-12 else (0.0 if ss_between > 1e-12 else 1.0)
    return {"k": k, "n": n, "df1": df1, "df2": df2, "ssBetween": ss_between, "ssWithin": ss_within, "f": f, "pValue": p}


def levene(groups, alpha=0.05):
    spread = []
    for group in groups:
        center = quantile(group, 0.5)
        spread.append([abs(value - center) for value in group])
    sums = one_way(spread)
    return {"f": sums["f"], "df1": sums["df1"], "df2": sums["df2"], "pValue": sums["pValue"], "unequal": sums["pValue"] < alpha}


def welch(groups):
    k = len(groups)
    n_total = sum(len(group) for group in groups)
    variances = [variance(group) for group in groups]
    if any(value <= 1e-12 for value in variances):
        return {"available": False, "f": 0.0, "df1": k - 1, "df2": n_total - k, "pValue": 1.0}
    weights = [len(group) / variances[index] for index, group in enumerate(groups)]
    sum_w = sum(weights)
    means = [mean(group) for group in groups]
    weighted_mean = sum(weight * value for weight, value in zip(weights, means)) / sum_w
    numerator = sum(weight * (value - weighted_mean) ** 2 for weight, value in zip(weights, means)) / (k - 1)
    lam = sum((1 - weight / sum_w) ** 2 / (len(groups[index]) - 1) for index, weight in enumerate(weights))
    denominator = 1 + (2 * (k - 2) / (k * k - 1)) * lam
    f = numerator / denominator
    df2 = (k * k - 1) / (3 * lam)
    return {"available": True, "f": f, "df1": k - 1, "df2": df2, "pValue": f_upper_tail(f, k - 1, df2)}


def group_summary(name, values, confidence=0.95):
    n = len(values)
    avg = mean(values)
    sd = math.sqrt(variance(values))
    se = sd / math.sqrt(n)
    critical = t_quantile(1 - (1 - confidence) / 2, n - 1)
    return {
        "name": name, "n": n, "mean": avg, "sd": sd, "se": se,
        "ciLower": avg - critical * se, "ciUpper": avg + critical * se,
        "min": min(values), "q1": quantile(values, 0.25), "median": quantile(values, 0.5),
        "q3": quantile(values, 0.75), "max": max(values),
    }


def corr_coefficient(x, y):
    x_mean, y_mean = mean(x), mean(y)
    sxy = sum((a - x_mean) * (b - y_mean) for a, b in zip(x, y))
    sxx = sum((a - x_mean) ** 2 for a in x)
    syy = sum((b - y_mean) ** 2 for b in y)
    return sxy / math.sqrt(sxx * syy)


def ranks(values):
    order = sorted((value, index) for index, value in enumerate(values))
    result = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and order[j + 1][0] == order[i][0]:
            j += 1
        average = (i + j) / 2 + 1
        for k in range(i, j + 1):
            result[order[k][1]] = average
        i = j + 1
    return result


def build():
    # 1. Descriptive
    describe_values = [2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0]

    # 2. Two-sample: moderate overlap, similar variances (Student), plus explicit Welch on the same data
    group_a = [5.1, 4.9, 6.2, 5.8, 6.0, 5.5]
    group_b = [4.1, 4.5, 3.9, 4.3, 4.7, 4.0]
    two_summary = [group_summary("Group A", group_a), group_summary("Group B", group_b)]
    two_levene = levene([group_a, group_b])
    two_welch_levene = levene([group_a, group_b])

    def two_stats(groups, use_welch, confidence=0.95):
        a, b = groups
        n1, n2 = len(a), len(b)
        m1, m2 = mean(a), mean(b)
        v1, v2 = variance(a), variance(b)
        difference = m1 - m2
        if use_welch:
            sa, sb = v1 / n1, v2 / n2
            se = math.sqrt(sa + sb)
            df = (sa + sb) ** 2 / (sa * sa / (n1 - 1) + sb * sb / (n2 - 1))
            pooled_sd = math.sqrt(((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2))
        else:
            pooled_var = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2)
            se = math.sqrt(pooled_var * (1 / n1 + 1 / n2))
            df = n1 + n2 - 2
            pooled_sd = math.sqrt(pooled_var)
        t = difference / se if se > 1e-12 else (0.0 if difference == 0 else math.inf)
        p = t_two_sided_p(t, df)
        critical = t_quantile(1 - (1 - confidence) / 2, df)
        return {
            "difference": difference, "statistic": t, "df": df, "pValue": p,
            "ciLower": difference - critical * se, "ciUpper": difference + critical * se,
            "cohensD": difference / pooled_sd if pooled_sd > 1e-12 else 0.0,
            "leveneF": two_levene["f"], "levenePValue": two_levene["pValue"],
        }

    two_student_stats = two_stats([group_a, group_b], False)
    two_welch_stats = two_stats([group_a, group_b], True)
    two_welch_stats["levenePValue"] = two_welch_levene["pValue"]
    two_welch_stats["leveneF"] = two_welch_levene["f"]

    # 3. Paired: R sleep dataset (group 1 before, group 2 after). Published R: t = -4.0621 (group1-group2), df=9, p=0.002833.
    sleep_before = [0.7, -1.6, -0.2, -1.2, -0.1, 3.4, 3.7, 0.8, 0.0, 2.0]
    sleep_after = [1.9, 0.8, 1.1, 0.1, -0.1, 4.4, 5.5, 1.6, 4.6, 3.4]
    diffs = [after - before for before, after in zip(sleep_before, sleep_after)]
    paired_n = len(diffs)
    paired_mean = mean(diffs)
    paired_sd = math.sqrt(variance(diffs))
    paired_se = paired_sd / math.sqrt(paired_n)
    paired_t = paired_mean / paired_se
    paired_df = paired_n - 1
    paired_p = t_two_sided_p(paired_t, paired_df)
    paired_critical = t_quantile(0.975, paired_df)
    paired_stats = {
        "statistic": paired_t, "df": paired_df, "pValue": paired_p, "meanDifference": paired_mean,
        "ciLower": paired_mean - paired_critical * paired_se, "ciUpper": paired_mean + paired_critical * paired_se,
        "cohensDz": paired_mean / paired_sd,
    }

    # 4. Pearson correlation with a linear fit and band
    corr_x = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0]
    corr_y = [2.1, 3.9, 6.2, 8.0, 10.1, 11.8, 14.2, 15.9]
    pearson_r = corr_coefficient(corr_x, corr_y)
    pearson_df = len(corr_x) - 2
    pearson_t = pearson_r * math.sqrt(pearson_df / (1 - pearson_r * pearson_r))
    pearson_p = t_two_sided_p(pearson_t, pearson_df)
    fisher = math.atanh(pearson_r)
    fisher_half = t_quantile(0.975, len(corr_x) - 3) / math.sqrt(len(corr_x) - 3)
    x_mean, y_mean = mean(corr_x), mean(corr_y)
    sxx = sum((value - x_mean) ** 2 for value in corr_x)
    slope = sum((a - x_mean) * (b - y_mean) for a, b in zip(corr_x, corr_y)) / sxx
    intercept = y_mean - slope * x_mean
    pearson_stats = {
        "statistic": pearson_r, "df": pearson_df, "pValue": pearson_p,
        "ciLower": math.tanh(fisher - fisher_half), "ciUpper": math.tanh(fisher + fisher_half),
        "slope": slope, "intercept": intercept, "rSquared": pearson_r * pearson_r,
    }

    # 5. Spearman correlation with ties
    spearman_x = [1.0, 2.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0]
    spearman_y = [2.0, 3.0, 3.0, 6.0, 5.0, 8.0, 9.0, 9.0]
    spearman_r = corr_coefficient(ranks(spearman_x), ranks(spearman_y))
    spearman_df = len(spearman_x) - 2
    spearman_t = spearman_r * math.sqrt(spearman_df / (1 - spearman_r * spearman_r))
    spearman_stats = {"statistic": spearman_r, "df": spearman_df, "pValue": t_two_sided_p(spearman_t, spearman_df)}

    # 6. One-way ANOVA on R PlantGrowth (published R: F = 4.846, df = (2, 27), p = 0.01591)
    plant_growth = [
        [4.17, 5.58, 5.18, 6.11, 4.50, 4.61, 5.17, 4.53, 5.33, 5.14],
        [4.81, 4.17, 4.41, 3.59, 5.87, 3.83, 6.03, 4.89, 4.32, 4.69],
        [6.31, 5.12, 5.54, 5.50, 5.37, 5.29, 4.92, 6.15, 5.80, 5.26],
    ]
    anova_groups = [group_summary("ctrl", plant_growth[0]), group_summary("trt1", plant_growth[1]), group_summary("trt2", plant_growth[2])]
    anova_sums = one_way(plant_growth)
    anova_levene = levene(plant_growth)
    total_ss = anova_sums["ssBetween"] + anova_sums["ssWithin"]
    ms_within = anova_sums["ssWithin"] / anova_sums["df2"]
    anova_stats = {
        "statistic": anova_sums["f"], "df1": anova_sums["df1"], "df2": anova_sums["df2"], "pValue": anova_sums["pValue"],
        "etaSquared": anova_sums["ssBetween"] / total_ss,
        "omegaSquared": max(0.0, (anova_sums["ssBetween"] - anova_sums["df1"] * ms_within) / (total_ss + ms_within)),
        "leveneF": anova_levene["f"], "levenePValue": anova_levene["pValue"],
        "welch": welch(plant_growth),
    }

    # 7. Welch ANOVA with unequal variances and unequal sizes
    unequal_groups = [
        [1.0, 2.0, 3.0, 4.0, 5.0, 6.0],
        [2.0, 4.0, 6.0, 8.0, 10.0, 12.0, 14.0],
        [10.0, 12.0, 14.0, 16.0, 18.0, 20.0, 22.0],
    ]
    welch_sums = one_way(unequal_groups)
    welch_result = welch(unequal_groups)
    welch_levene = levene(unequal_groups)
    welch_stats = {
        "welchF": welch_result["f"], "welchDf1": welch_result["df1"], "welchDf2": welch_result["df2"],
        "welchPValue": welch_result["pValue"], "leveneF": welch_levene["f"], "levenePValue": welch_levene["pValue"],
        "classicF": welch_sums["f"], "classicPValue": welch_sums["pValue"],
    }

    # Cross-check the independent implementation against published R results before writing.
    assert abs(abs(paired_stats["statistic"]) - 4.062128) < 2e-4, paired_stats
    assert abs(paired_stats["pValue"] - 0.002833) < 2e-5, paired_stats
    assert abs(anova_stats["statistic"] - 4.846) < 0.01, anova_stats
    assert abs(anova_stats["pValue"] - 0.01591) < 0.0002, anova_stats

    cases = {
        "descriptive": {
            "input": {"values": describe_values, "name": "score", "confidence": 0.95},
            "expected": group_summary("score", describe_values),
        },
        "two_sample_student": {
            "input": {"groupA": group_a, "groupB": group_b, "confidence": 0.95, "variance": "classic"},
            "expected": two_student_stats,
        },
        "two_sample_auto": {
            "input": {"groupA": group_a, "groupB": group_b, "confidence": 0.95, "variance": "auto"},
            "expected": two_student_stats,
        },
        "two_sample_welch": {
            "input": {"groupA": group_a, "groupB": group_b, "confidence": 0.95, "variance": "welch"},
            "expected": two_welch_stats,
        },
        "paired_sleep": {
            "input": {"before": sleep_before, "after": sleep_after, "confidence": 0.95},
            "expected": paired_stats,
        },
        "correlation_pearson": {
            "input": {"x": corr_x, "y": corr_y, "confidence": 0.95, "method": "pearson"},
            "expected": pearson_stats,
        },
        "correlation_spearman": {
            "input": {"x": spearman_x, "y": spearman_y, "confidence": 0.95, "method": "spearman"},
            "expected": spearman_stats,
        },
        "anova_plant_growth": {
            "input": {"groups": plant_growth, "names": ["ctrl", "trt1", "trt2"], "confidence": 0.95, "variance": "classic"},
            "expected": anova_stats,
        },
        "anova_welch_unequal": {
            "input": {"groups": unequal_groups, "names": ["small", "medium", "large"], "confidence": 0.95, "variance": "welch"},
            "expected": welch_stats,
        },
    }
    return {
        "meta": {
            "generatedBy": "scripts/statistics-analysis-reference.py",
            "command": "python3 scripts/statistics-analysis-reference.py",
            "generatedAt": date.today().isoformat(),
            "python": platform.python_version(),
            "libraries": {"numpy": None, "scipy": None, "R": None},
            "method": "Independent Python standard-library implementation: sin-squared substitution with composite Simpson integration (20,000 steps) for the incomplete beta integral, t/F tails and quantiles; median-centered Levene; standard Welch/Satterthwaite ANOVA.",
            "referenceNote": "numpy, scipy, statsmodels and R were not installed in this workspace. Published R cross-checks passed before writing: paired sleep t = -4.0621 (df 9, p = 0.002833); PlantGrowth ANOVA F = 4.846 (df 2, 27, p = 0.01591).",
            "crossChecks": [
                {"name": "R sleep paired t", "expected": {"t": -4.062128, "df": 9, "pValue": 0.002833}, "note": "Sign is flipped here because the engine computes after minus before."},
                {"name": "R PlantGrowth ANOVA", "expected": {"F": 4.846, "df1": 2, "df2": 27, "pValue": 0.01591}},
            ],
        },
        "cases": cases,
    }


def main():
    payload = build()
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)} with {len(payload['cases'])} cases.")


if __name__ == "__main__":
    main()
