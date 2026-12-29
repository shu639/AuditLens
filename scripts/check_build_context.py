"""Verify the AuditLens Dockerfile allowlist using tracked paths and inert fixtures."""

import argparse
import os
import subprocess
import tempfile
from pathlib import Path, PurePosixPath

ROOT = Path(__file__).resolve().parents[1]
POLICY = ROOT / "deploy/Dockerfile.dockerignore"
RUNTIME = {
    "frontend/package.json",
    "frontend/package-lock.json",
    "frontend/tsconfig.json",
    "frontend/next.config.mjs",
    "frontend/postcss.config.mjs",
    "frontend/scripts/prepare.mjs",
    "backend/requirements.txt",
    "backend/carbon/greenwashing_rules.json",
    "backend/carbon/NOTICE.md",
    "backend/carbon/licenses/climatextract.txt",
    "backend/carbon/licenses/hermetic.txt",
    "backend/carbon/licenses/deepanalyze.txt",
    "backend/carbon/licenses/quantulum3.txt",
    "backend/carbon/licenses/impact-framework.txt",
    "backend/carbon/licenses/openscm-units.txt",
    "backend/carbon/licenses/ofintech-desk.txt",
    "backend/carbon/licenses/ofintech-desk-notice.txt",
    "backend/benchmarks/results/carbon_metrics.json",
    "backend/benchmarks/results/metrics.json",
    "backend/journal/NOTICE.md",
    "backend/journal/licenses/agenticharvest.txt",
    "backend/journal/licenses/agenticharvest-notice.txt",
    "backend/workbook/NOTICE.md",
    "backend/workbook/LICENSE.txt",
    "backend/reconcile/NOTICE.md",
    "backend/reconcile/licenses/open-reconcile.txt",
    "backend/reconcile/licenses/rapidfuzz.txt",
    "backend/reconcile/licenses/rapidfuzz-cpp.txt",
}
# These are invented names, never read from the working tree.
EXCLUDED = {
    ".env",
    ".git/config",
    ".venv/bin/python",
    "artifacts/review.zip",
    "frontend/.env.local",
    "frontend/.npmrc",
    "frontend/test-results/demo.xlsx",
    "frontend/package-private.json",
    "frontend/public/local.svg",
    "frontend/public/pdf.worker.min.mjs",
    "frontend/.next/cache/local",
    "frontend/node_modules/mock/index.js",
    "frontend/out/index.html",
    "frontend/app/drop.pdf",
    "frontend/tests/reconcile.mjs",
    "frontend/shared/local.tsx",
    "frontend/features/reconcile/private.csv",
    "backend/private.py",
    "backend/reconcile/temp.xlsx",
    "backend/reconcile/licenses/local.txt",
    "backend/shared/__pycache__/sample.pyc",
    "backend/benchmarks/results/private_metrics.json",
    "backend/benchmarks/results/carbon_cases.json",
    "backend/benchmarks/reconcile_eval.py",
    "backend/tests/test_audit.py",
    "backend/manual/upload.xlsx",
    "backend/quota.db",
}


def runtime_paths():
    # Only Git's list of filenames is used. Never walk a developer's uploads.
    raw = subprocess.check_output(
        ["git", "ls-files", "-z", "--", "backend", "frontend"], cwd=ROOT
    )
    tracked = set(raw.decode().rstrip("\0").split("\0"))
    if missing := RUNTIME - tracked:
        raise SystemExit(f"Missing runtime files: {sorted(missing)}")
    wanted = set(RUNTIME)
    for name in tracked:
        path = PurePosixPath(name)
        root, module, *_ = path.parts
        if root == "frontend":
            if module in {"app", "features", "shared", "public"} and path.suffix in {
                ".svg",
                ".ts",
                ".tsx",
                ".css",
            }:
                wanted.add(name)
        elif module not in {"benchmarks", "tests"} and path.suffix == ".py":
            wanted.add(name)
    if unexpected := wanted & EXCLUDED:
        raise SystemExit(f"Review excluded paths in runtime list: {sorted(unexpected)}")
    for name in wanted:
        if (
            any(c in name for c in "*?[]!#\\\r\n")
            or not (ROOT / name).is_file()
            or (ROOT / name).is_symlink()
        ):
            raise SystemExit(f"Review unsupported file: {name!r}")
    return wanted


def policy(paths):
    return (
        "# Exact runtime paths only. Never re-include a parent directory.\n"
        "# Regenerate with python scripts/check_build_context.py --write\n"
        "**\n" + "".join(f"!{path}\n" for path in sorted(paths))
    )


def check_docker(paths, rules):
    """Use BuildKit itself to verify which paths COPY can see. No base image."""
    with tempfile.TemporaryDirectory() as directory:
        base = Path(directory)
        root, out = base / "fixture", base / "output"
        (root / "deploy").mkdir(parents=True)
        recipe = root / "deploy/Dockerfile"
        recipe.write_text("FROM scratch\nCOPY . /\n", encoding="utf-8")
        (root / "deploy/Dockerfile.dockerignore").write_text(rules, encoding="utf-8")
        for name in paths | EXCLUDED:
            dest = root / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text("fixture", encoding="utf-8")
        subprocess.run(
            [
                "docker",
                "buildx",
                "build",
                "--network=none",
                "--progress=plain",
                "--output",
                "type=local,dest=output",
                "--file",
                "fixture/deploy/Dockerfile",
                "fixture",
            ],
            cwd=base,
            env={**os.environ, "BUILDX_GIT_INFO": "false"},
            check=True,
        )
        actual = {f.relative_to(out).as_posix() for f in out.rglob("*") if f.is_file()}
        if actual != paths:
            raise SystemExit(
                f"Missing: {sorted(paths - actual)}\nUnexpected: {sorted(actual - paths)}"
            )
        print(
            f"BuildKit COPY verified {len(paths)} included and {len(EXCLUDED)} excluded fixtures."
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--write", action="store_true", help="Regenerate from reviewed Git paths"
    )
    parser.add_argument(
        "--docker", action="store_true", help="Also run a local BuildKit fixture test"
    )
    args = parser.parse_args()
    expected = runtime_paths()
    rules = policy(expected)
    if args.write:
        POLICY.write_text(rules, encoding="utf-8", newline="\n")
    current = POLICY.read_text(encoding="utf-8")
    if args.docker:
        check_docker(expected, current)
    if current != rules:
        raise SystemExit(
            "Check tracked files, run with --write and review the allowlist diff."
        )
    print(f"Verified {len(expected)} tracked runtime paths.")


if __name__ == "__main__":
    main()
