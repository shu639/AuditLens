"""Bounded financial allocation, ported from Open Reconcile CombinationFinder.

Copyright 2024 Pravin Khandke, Apache-2.0. Upstream 99bd8d0.
See NOTICE.md and licenses/open-reconcile.txt.
Changes for AuditLens: exact positive cents, sizes 2..4, deterministic visit
budget instead of a wall clock, explicit cutoffs and original row positions.
"""

from dataclasses import dataclass
from itertools import accumulate

MAX_PARTS = 4
MAX_CANDIDATES = 60
MAX_NODES = 60_000
MAX_COLLECT = 2_000
MAX_RESULTS = 10


@dataclass(frozen=True)
class Search:
    groups: list[tuple[int, ...]]
    visited: int
    collected: int
    cutoffs: list[str]


def subsets(units: list[int], target: int) -> Search:
    """Return positions in a pre-ranked list of eligible positive amounts."""
    cutoffs = []
    if len(units) > MAX_CANDIDATES:
        cutoffs.append("pool")
    # Keep each occurrence distinct, even for equal amounts on the same day.
    order = sorted(
        (i for i, x in enumerate(units[:MAX_CANDIDATES]) if 0 < x < target),
        key=lambda i: (-units[i], i),
    )
    n = len(order)
    values = [units[i] for i in order]
    prefix = list(accumulate(values, initial=0))
    found = []
    chosen = []
    visited = 0

    def walk(start, count, total):
        """Return False on budget exhaustion, preserving all complete groups."""
        nonlocal visited
        left = count - 1
        smallest = prefix[n] - prefix[n - left]
        for i in range(start, n - left):
            if visited >= MAX_NODES:
                cutoffs.append("nodes")
                return False
            visited += 1
            subtotal = total + values[i]
            if subtotal + smallest > target:
                continue
            largest = prefix[i + count] - prefix[i + 1]
            if subtotal + largest < target:
                break  # Every later starting value has an even lower upper bound.
            if not left:
                # With no remaining positions the two bounds imply exact equality.
                found.append(tuple(sorted((*chosen, order[i]))))
                if len(found) >= MAX_COLLECT:
                    cutoffs.append("collect")
                    return False
            else:
                chosen.append(order[i])
                complete = walk(i + 1, left, subtotal)
                chosen.pop()
                if not complete:
                    return False
        return True

    for size in range(2, min(n, MAX_PARTS) + 1):
        if not walk(0, size, 0) or len(found) > MAX_RESULTS:
            break
    found.sort(key=lambda group: (len(group), sum(group), group))
    if len(found) > MAX_RESULTS:
        cutoffs.append("results")
    return Search(found[:MAX_RESULTS], visited, len(found), cutoffs)
