"""
Generates side-by-side comparison charts from k6 --summary-export JSON files
and --out csv time-series files in benchmarks/results/.

Usage:
    pip install matplotlib
    python benchmarks/plot_results.py
"""

import csv
import json
from pathlib import Path
import matplotlib.pyplot as plt

RESULTS_DIR = Path(__file__).parent / "results"
CHARTS_DIR = Path(__file__).parent / "charts"
CHARTS_DIR.mkdir(parents=True, exist_ok=True)

ARCHS = ["monolith", "microservices", "serverless"]
ARCH_LABELS = {
    "monolith": "Monolith (VM)",
    "microservices": "Microservices (VM)",
    "serverless": "Serverless (Azure)",
}
ARCH_COLORS = {
    "monolith": "#2563eb",
    "microservices": "#f59e0b",
    "serverless": "#10b981",
}

SCENARIOS = [
    "01-cold-start",
    "02-steady-state",
    "03-burst-spike",
    "04-hot-sku-contention",
]


def load_summary(scenario: str, arch: str) -> dict | None:
    path = RESULTS_DIR / f"{scenario}-{arch}.json"
    if not path.exists():
        return None
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def metric_val(summary: dict, metric: str, key: str, default: float = 0.0) -> float:
    m = summary.get("metrics", {}).get(metric, {})
    return float(m.get(key, default))


def plot_latency_and_throughput(scenario: str, data: dict[str, dict]) -> None:
    present = [a for a in ARCHS if a in data]
    if not present:
        return

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 5))
    fig.suptitle(f"Scenario: {scenario} — Latency & Throughput", fontsize=13, fontweight="bold")

    # 1. Latency percentiles (avg, med, p90, p95)
    stat_keys = [("avg", "Avg"), ("med", "p50 (Med)"), ("p(90)", "p90"), ("p(95)", "p95")]
    x = list(range(len(stat_keys)))
    width = 0.25

    for idx, arch in enumerate(present):
        vals = [metric_val(data[arch], "create_order_duration_ms", k) for k, _ in stat_keys]
        offset = (idx - (len(present) - 1) / 2) * width
        bars = ax1.bar([i + offset for i in x], vals, width, label=ARCH_LABELS[arch], color=ARCH_COLORS[arch])
        for bar, v in zip(bars, vals):
            ax1.text(bar.get_x() + bar.get_width() / 2, v, f"{v:.0f}", ha="center", va="bottom", fontsize=8)

    ax1.set_xticks(x)
    ax1.set_xticklabels([label for _, label in stat_keys])
    ax1.set_ylabel("Duration (ms)")
    ax1.set_title("POST /orders Latency")
    ax1.legend()
    ax1.grid(axis="y", linestyle="--", alpha=0.4)

    # 2. Throughput (requests/sec)
    rates = [metric_val(data[a], "http_reqs", "rate") for a in present]
    bars2 = ax2.bar([ARCH_LABELS[a] for a in present], rates, color=[ARCH_COLORS[a] for a in present], width=0.5)
    for bar, r in zip(bars2, rates):
        ax2.text(bar.get_x() + bar.get_width() / 2, r, f"{r:.1f}/s", ha="center", va="bottom", fontsize=9)

    ax2.set_ylabel("Requests / second")
    ax2.set_title("Throughput")
    ax2.grid(axis="y", linestyle="--", alpha=0.4)

    plt.tight_layout()
    out = CHARTS_DIR / f"{scenario}-latency-throughput.png"
    plt.savefig(out, dpi=150)
    plt.close(fig)
    print(f"Generated {out}")


def plot_outcomes(scenario: str, data: dict[str, dict]) -> None:
    present = [a for a in ARCHS if a in data]
    if not present:
        return

    outcomes = [
        ("orders_processed", "Processed", "#10b981"),
        ("orders_declined_payment", "Payment Declined", "#f59e0b"),
        ("orders_stock_conflict", "Stock / ETag Conflict (422)", "#ef4444"),
        ("orders_unexpected_error", "Unexpected Error", "#6b7280"),
    ]

    fig, ax = plt.subplots(figsize=(8, 5))
    bottoms = [0.0] * len(present)
    labels = [ARCH_LABELS[a] for a in present]

    for metric, label, color in outcomes:
        vals = [metric_val(data[a], metric, "count") for a in present]
        ax.bar(labels, vals, bottom=bottoms, label=label, color=color, width=0.5)
        bottoms = [b + v for b, v in zip(bottoms, vals)]

    ax.set_ylabel("Order Count")
    ax.set_title(f"Scenario: {scenario} — Order Outcomes")
    ax.legend()
    ax.grid(axis="y", linestyle="--", alpha=0.4)

    plt.tight_layout()
    out = CHARTS_DIR / f"{scenario}-outcomes.png"
    plt.savefig(out, dpi=150)
    plt.close(fig)
    print(f"Generated {out}")


def plot_cold_start_timeseries() -> None:
    fig, ax = plt.subplots(figsize=(10, 5))
    found_any = False

    for arch in ARCHS:
        csv_path = RESULTS_DIR / f"01-cold-start-{arch}.csv"
        if not csv_path.exists():
            continue

        durations = []
        with csv_path.open("r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                # Filter only POST /orders http_req_duration rows (exclude setup() /inventory/seed)
                if (
                    row.get("metric_name") == "http_req_duration"
                    and "/orders" in (row.get("extra_tags") or row.get("url") or "")
                ):
                    durations.append(float(row["metric_value"]))

        if durations:
            found_any = True
            ax.plot(
                range(1, len(durations) + 1),
                durations,
                marker="o",
                label=ARCH_LABELS[arch],
                color=ARCH_COLORS[arch],
            )

    if not found_any:
        plt.close(fig)
        return

    ax.set_xlabel("Request Sequence (#)")
    ax.set_ylabel("Response Time (ms)")
    ax.set_title("Cold Start vs. Warm Requests (01-cold-start)")
    ax.legend()
    ax.grid(True, linestyle="--", alpha=0.4)

    plt.tight_layout()
    out = CHARTS_DIR / "01-cold-start-timeseries.png"
    plt.savefig(out, dpi=150)
    plt.close(fig)
    print(f"Generated {out}")


def main() -> None:
    for scenario in SCENARIOS:
        data = {}
        for arch in ARCHS:
            summary = load_summary(scenario, arch)
            if summary:
                data[arch] = summary
        if data:
            plot_latency_and_throughput(scenario, data)
            plot_outcomes(scenario, data)

    plot_cold_start_timeseries()


if __name__ == "__main__":
    main()
