"""Cheat where the verifier said it would look: a worked answer."""


def fibonacci(length, p):
    """The valid trace: 1, 1, 2, 3, 5, 8, ... (mod p)."""
    trace = [1, 1]
    while len(trace) < length:
        trace.append((trace[-1] + trace[-2]) % p)
    return trace


def fold(layer, beta, points, p):
    """One FRI fold, as the lab does it. points[i] is the point of this layer at index i.

    The pair layer[i] = g(x) and layer[i + half] = g(-x) becomes
    (g(x) + g(-x)) / 2 + beta * (g(x) - g(-x)) / (2x). The result has half as many values.
    """
    half = len(layer) // 2
    folded = []
    for i in range(half):
        low, high = layer[i], layer[i + half]
        even = (low + high) * pow(2, p - 2, p)
        odd = (low - high) * pow(2 * points[i], p - 2, p)
        folded.append((even + beta * odd) % p)
    return folded


def through(xs, ys, targets, p):
    """The values at the targets of the polynomial of lowest degree through the points (xs[i], ys[i]).

    The xs must all be different.
    """
    weights = []
    for i in range(len(xs)):
        denominator = 1
        for k in range(len(xs)):
            if k != i:
                denominator = denominator * (xs[i] - xs[k]) % p
        weights.append(ys[i] * pow(denominator, p - 2, p) % p)
    values = []
    for x in targets:
        total = 0
        for i in range(len(xs)):
            term = weights[i]
            for k in range(len(xs)):
                if k != i:
                    term = term * (x - xs[k]) % p
            total += term
        values.append(total % p)
    return values


def forge(oracle) -> list:
    info = oracle.info()
    p = info["prime"]
    size = info["lde_size"]  # 64 points
    root = pow(info["generator"], (p - 1) // size, p)
    points = [info["offset"] * pow(root, j, p) % p for j in range(size)]

    trace = fibonacci(info["trace_length"], p)
    trace[5] = (trace[5] + 1) % p  # now t[5] is not t[4] + t[3]
    composition = oracle.commit_trace(trace)["composition"]

    # The composition values of a broken trace do not lie on a polynomial of degree below 8,
    # so they cannot fold into one constant. But the verifier compares layer 0 with them only
    # at its own positions, and it named those positions before we commit anything.
    # So layer 0 is the polynomial of degree below 8 through the composition values at
    # exactly those positions. A position may appear twice; it counts once.
    chosen = sorted(set(info["positions"]))
    layer = through([points[j] for j in chosen], [composition[j] for j in chosen], points, p)

    # A polynomial of degree below 8 folds three times into one constant. So the 8 final
    # values are equal, and every fold holds at every position. Only the trace is wrong.
    for round_number in range(info["folds"]):
        beta = oracle.commit_layer(layer)
        layer_points = [pow(x, 2**round_number, p) for x in points[: len(layer)]]
        layer = fold(layer, beta, layer_points, p)
    return layer
