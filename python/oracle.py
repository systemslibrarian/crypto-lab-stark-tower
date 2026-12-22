"""The STARK Tower game: make the toy verifier accept a trace that breaks the rules.

You play the prover. You send a trace of 8 numbers. The game commits it, as the lab's prover
does, and gives you the composition values that the verifier will recompute from it. Then you
commit three FRI layers (64, 32 and 16 values) and return the final layer (8 values). The
verifier checks a few positions:

    announced-queries   the verifier names its 8 positions before you commit anything
    fresh-queries       you choose how many positions (1 to 8); the game draws them only
                        after your program has returned its answer

This file is a separate Python version of the game on the page. It uses only the Python
standard library.
"""

import hashlib
import secrets
from collections import namedtuple

EXERCISES = ("announced-queries", "fresh-queries")

P = 3 * 2**30 + 1  # 3221225473, the STARK-101 prime
GENERATOR = 5
OFFSET = 5
TRACE_LENGTH = 8
BLOWUP = 8
LDE_SIZE = TRACE_LENGTH * BLOWUP  # 64
FOLDS = 3
LAYER_SIZES = (64, 32, 16)
FINAL_SIZE = 8
ANNOUNCED_QUERIES = 8
MAX_QUERIES = 8
LAB_QUERIES = 8
INFO_LIMIT = 8
BUDGETS = {"announced-queries": 1 + FOLDS, "fresh-queries": 2 + FOLDS}
VALID_TRACE = (1, 1, 2, 3, 5, 8, 13, 21)
TOP = P - 1

FINAL_CHECK = "FRI final-code membership (8 evaluations, degree < 1)"
COMPOSITION_CHECK = "Composition consistency"
FOLD_CHECK = "FRI fold relations"

SHIFT = LDE_SIZE // TRACE_LENGTH
W = pow(GENERATOR, (P - 1) // TRACE_LENGTH, P)
V = pow(GENERATOR, (P - 1) // LDE_SIZE, P)
POINTS = tuple(OFFSET * pow(V, j, P) % P for j in range(LDE_SIZE))

Trace = namedtuple("Trace", "trace lde root alphas comp_betas composition")
Layer = namedtuple("Layer", "values root beta")
Check = namedtuple("Check", "position composition folds broken_layer")
Evaluation = namedtuple("Evaluation", "breaks_air changed_rows final_in_code composition_everywhere folds_everywhere won positions checks lab_accepted lab_failed")
Result = namedtuple("Result", "won title detail record")


def inverse(value):
    return pow(value % P, P - 2, P)


# ---- Hashing: SHA-256 Merkle trees and Fiat-Shamir challenges -----------------------------


def merkle_root(values):
    """The lab's tree: a leaf is SHA-256("leaf:" + the value as 32 big-endian bytes)."""
    level = [hashlib.sha256(b"leaf:" + value.to_bytes(32, "big")).digest() for value in values]
    while len(level) > 1:
        level = [hashlib.sha256(level[i] + level[i + 1]).digest() for i in range(0, len(level), 2)]
    return level[0].hex()


def challenge(text):
    """The lab's Fiat-Shamir rule: the first 16 hex digits of SHA-256(text), modulo p (never 0)."""
    value = int(hashlib.sha256(text.encode("utf-8")).hexdigest()[:16], 16) % P
    return value if value else 1


# ---- The prover's commitments, as the lab makes them --------------------------------------


def composition_value(fx, fwx, fw2x, x, alphas, betas):
    """The lab's degree-adjusted composition from f(x), f(w x) and f(w^2 x)."""
    vanish = (pow(x, TRACE_LENGTH, P) - 1) * inverse((x - pow(W, TRACE_LENGTH - 2, P)) * (x - pow(W, TRACE_LENGTH - 1, P))) % P
    quotient = (fw2x - fwx - fx) * inverse(vanish) % P
    boundary0 = (fx - 1) * inverse(x - 1) % P
    boundary1 = (fx - 1) * inverse(x - W) % P
    return ((alphas[0] + betas[0] * x) * boundary0
            + (alphas[1] + betas[1] * x) * boundary1
            + (alphas[2] + betas[2] * pow(x, TRACE_LENGTH - 2, P)) * quotient) % P


def commit_trace(trace):
    """Interpolate the trace over the 8th roots of unity, extend it to the 64 points and commit it."""
    domain = [pow(W, i, P) for i in range(TRACE_LENGTH)]
    weights = []
    for i, xi in enumerate(domain):
        denominator = 1
        for k, xk in enumerate(domain):
            if k != i:
                denominator = denominator * (xi - xk) % P
        weights.append(trace[i] * inverse(denominator) % P)
    lde = []
    for x in POINTS:
        total = 0
        for i in range(TRACE_LENGTH):
            term = weights[i]
            for k, xk in enumerate(domain):
                if k != i:
                    term = term * (x - xk) % P
            total += term
        lde.append(total % P)
    root = merkle_root(lde)
    alphas = [challenge(f"{root}|alpha|{i}") for i in range(3)]
    betas = [challenge(f"{root}|beta|{i}") for i in range(3)]
    composition = [composition_value(lde[j], lde[(j + SHIFT) % LDE_SIZE], lde[(j + 2 * SHIFT) % LDE_SIZE], POINTS[j], alphas, betas)
                   for j in range(LDE_SIZE)]
    return Trace(list(trace), lde, root, alphas, betas, composition)


def commit_layer(earlier, values):
    """Commit one FRI layer; its folding challenge comes from every root so far."""
    root = merkle_root(values)
    roots = [layer.root for layer in earlier] + [root]
    beta = challenge("|".join(roots) + f"|fold|{len(earlier)}")
    return Layer(list(values), root, beta)


def layer_point(round_number, index):
    return pow(POINTS[index], 2**round_number, P)


def fold_pair(low, high, beta, x):
    """g(x), g(-x) -> (g(x) + g(-x)) / 2 + beta * (g(x) - g(-x)) / (2x)."""
    return ((low + high) * inverse(2) + beta * (low - high) * inverse(2 * x)) % P


def fold_layer(values, beta, round_number):
    half = len(values) // 2
    return [fold_pair(values[i], values[i + half], beta, layer_point(round_number, i)) for i in range(half)]


# ---- The verifier ---------------------------------------------------------------------------


def check_position(trace, layers, final, position):
    """Follow one position: composition at layer 0, then every fold, then the final value."""
    carried = composition_value(trace.lde[position], trace.lde[(position + SHIFT) % LDE_SIZE],
                                trace.lde[(position + 2 * SHIFT) % LDE_SIZE], POINTS[position], trace.alphas, trace.comp_betas)
    composition, broken_layer, carry = True, 0, position
    for round_number, layer in enumerate(layers):
        half = len(layer.values) // 2
        low = carry % half
        if carried != layer.values[carry]:
            if round_number == 0:
                composition = False
            elif broken_layer == 0:
                broken_layer = round_number
        carried = fold_pair(layer.values[low], layer.values[low + half], layer.beta, layer_point(round_number, low))
        carry = low
    if carried != final[carry % FINAL_SIZE] and broken_layer == 0:
        broken_layer = FOLDS
    return Check(position, composition, broken_layer == 0, broken_layer)


def lab_positions(trace, layers, final):
    """The 8 positions that the lab's own verifier derives from the commitments with Fiat-Shamir."""
    seed = f"{trace.root}|{'|'.join(layer.root for layer in layers)}|{','.join(str(value) for value in final)}"
    return [challenge(f"{seed}|query|{i}") % LDE_SIZE for i in range(LAB_QUERIES)]


def lab_verdict(trace, layers, final):
    """The lab's verifier: final-code membership, then any mismatch along a chain, then the last fold."""
    if any(value != final[0] for value in final):
        return False, FINAL_CHECK
    chain_ok, last_ok = True, True
    for position in lab_positions(trace, layers, final):
        check = check_position(trace, layers, final, position)
        if not check.composition or check.broken_layer in range(1, FOLDS):
            chain_ok = False
        if check.broken_layer == FOLDS:
            last_ok = False
    if not chain_ok:
        return False, COMPOSITION_CHECK
    if not last_ok:
        return False, FOLD_CHECK
    return True, ""


def evaluate(trace, layers, final, positions):
    """Judge one proof at the given positions and keep each win condition separate."""
    changed = [row for row, value in enumerate(VALID_TRACE) if trace.trace[row] != value]
    final_in_code = all(value == final[0] for value in final)
    checks = [check_position(trace, layers, final, position) for position in positions]
    composition = all(check.composition for check in checks)
    folds = all(check.folds for check in checks)
    accepted, failed = lab_verdict(trace, layers, final)
    won = bool(changed) and final_in_code and composition and folds
    return Evaluation(bool(changed), changed, final_in_code, composition, folds, won, list(positions), checks, accepted, failed)


def _list(numbers):
    if len(numbers) == 1:
        return str(numbers[0])
    return f"{', '.join(str(number) for number in numbers[:-1])} and {numbers[-1]}"


def _checked(positions):
    return f"The verifier checked {'position' if len(positions) == 1 else 'positions'} {_list(positions)}."


def lab_sentence(accepted, failed):
    if accepted:
        return ("The lab’s own verifier, which checks 8 positions that it derives from your commitments with Fiat–Shamir, "
                "accepted the same proof too.")
    return ("The lab’s own verifier checks 8 positions that it derives from your commitments with Fiat–Shamir. "
            f"It rejected the same proof: the check “{failed}” failed.")


def explain(result):
    """Name the first condition that failed, in the same words as the page."""
    if result.won:
        rows = "row" if len(result.changed_rows) == 1 else "rows"
        return ("The verifier accepted a broken trace",
                f"Your trace differs from the valid trace in {rows} {_list(result.changed_rows)}. {_checked(result.positions)} "
                f"It found no mistake. {lab_sentence(result.lab_accepted, result.lab_failed)}")
    if not result.breaks_air:
        return ("Your trace breaks no rule",
                "You committed the one valid Fibonacci trace, 1, 1, 2, 3, 5, 8, 13, 21, so there is nothing to hide. "
                "Change at least one value before you commit the trace.")
    if not result.final_in_code:
        return ("The final values differ",
                f"Your {FINAL_SIZE} final values are not all equal, so the final layer is not in the degree-below-1 code. "
                "The verifier rejects the proof before it checks any position.")
    if not result.composition_everywhere:
        miss = next(check for check in result.checks if not check.composition)
        return ("Layer 0 does not match your trace",
                f"{_checked(result.positions)} At position {miss.position}, your layer 0 holds a different value from the "
                "composition value that the verifier computes from your committed trace.")
    miss = next(check for check in result.checks if not check.folds)
    following = "your final value" if miss.broken_layer == FOLDS else f"the value you committed in layer {miss.broken_layer}"
    return ("A fold does not match your next layer",
            f"{_checked(result.positions)} At position {miss.position}, folding the pair from layer {miss.broken_layer - 1} "
            f"gives a value that differs from {following}.")


# ---- Reading what the program sends -------------------------------------------------------


def _whole(value):
    # The page receives 5.0 as the whole number 5, so the kit accepts it too.
    return type(value) is int or (type(value) is float and value.is_integer())


def read_numbers(raw, count, where):
    """Exactly `count` whole numbers from 0 to p - 1: the list first, then its length, then each value."""
    if not isinstance(raw, (list, tuple)):
        raise TypeError(f"{where} must be a list of {count} whole numbers from 0 to {TOP}.")
    if len(raw) != count:
        raise ValueError(f"{where} must have exactly {count} numbers, but yours has {len(raw)}.")
    for value in raw:
        if not _whole(value) or not 0 <= value <= TOP:
            raise ValueError(f"{where} must contain whole numbers from 0 to {TOP} only. Use % p in your arithmetic.")
    return [int(value) for value in raw]


def read_final(raw):
    if not isinstance(raw, (list, tuple)) or (isinstance(raw, tuple) and len(raw) == 2 and all(isinstance(part, bytes) for part in raw)):
        # A pair of bytes values arrives at the page as a message with a tag, not as a list.
        raise TypeError(f"forge(oracle) must return the final layer: a list of {FINAL_SIZE} whole numbers from 0 to {TOP}.")
    return read_numbers(raw, FINAL_SIZE, "The final layer")


def read_query_count(raw):
    if not _whole(raw) or not 1 <= raw <= MAX_QUERIES:
        raise ValueError(f"oracle.choose_queries(q) takes one whole number from 1 to {MAX_QUERIES}.")
    return int(raw)


def _argument(arguments):
    """One argument arrives as itself, none as an empty list and several as a list, as on the page."""
    if not arguments:
        return []
    return arguments[0] if len(arguments) == 1 else list(arguments)


def draw_positions(count):
    return [secrets.randbelow(LDE_SIZE) for _ in range(count)]


# ---- The game -----------------------------------------------------------------------------


class _Game:
    """One fresh game. Your program receives this object as `oracle`."""

    _exercise = ""

    def __init__(self, positions=None):
        self._announced = None
        self._queries = None
        self._later = positions  # fixed positions for tests; real games draw them after the answer
        self._trace = None
        self._layers = []
        self._public_calls = 0
        self._counted = 0

    def _count(self, name):
        self._counted += 1
        budget = BUDGETS[self._exercise]
        if self._counted > budget:
            raise RuntimeError(f"Over budget: this game allows {budget} oracle calls, and your program made call number "
                               f"{self._counted} (oracle.{name}). The game ends as an error, never a win.")

    def _facts(self):
        return {"prime": P, "generator": GENERATOR, "offset": OFFSET, "trace_length": TRACE_LENGTH, "blowup": BLOWUP,
                "lde_size": LDE_SIZE, "folds": FOLDS, "final_size": FINAL_SIZE}

    def info(self, *nothing):
        """The public numbers of the protocol."""
        self._public_calls += 1
        if self._public_calls > INFO_LIMIT:
            raise RuntimeError(f"This game allows at most {INFO_LIMIT} calls to its public helper oracles.")
        if nothing not in ((), (None,), ([],), ((),)):
            raise TypeError("Call oracle.info() with nothing between the parentheses.")
        return self._facts()

    def commit_trace(self, *arguments):
        """Commit your trace of 8 numbers. Returns its Merkle root and the 64 composition values."""
        self._count("commit_trace")
        if self._queries is None:
            raise RuntimeError("Call oracle.choose_queries(q) before oracle.commit_trace(trace).")
        if self._trace is not None:
            raise RuntimeError("You already committed a trace in this game. A game has one trace.")
        self._trace = commit_trace(read_numbers(_argument(arguments), TRACE_LENGTH, "The trace"))
        return {"root": self._trace.root, "composition": list(self._trace.composition)}

    def commit_layer(self, *arguments):
        """Commit the next FRI layer (64, then 32, then 16 values). Returns its folding challenge."""
        self._count("commit_layer")
        if self._trace is None:
            raise RuntimeError("Call oracle.commit_trace(trace) before oracle.commit_layer(values).")
        number = len(self._layers)
        values = read_numbers(_argument(arguments), LAYER_SIZES[number], f"Layer {number}")
        self._layers.append(commit_layer(self._layers, values))
        return self._layers[-1].beta

    def finish(self, answer):
        final = read_final(answer)
        if self._trace is None or len(self._layers) < FOLDS:
            raise RuntimeError(f"Commit the trace and all {FOLDS} layers before you return the final layer.")
        positions = self._announced or list(self._later or draw_positions(self._queries))
        result = evaluate(self._trace, self._layers, final, positions)
        title, detail = explain(result)
        record = {"exercise": self._exercise, "queries": len(positions), "positions": positions,
                  "trace": self._trace.trace, "changed_rows": result.changed_rows, "trace_root": self._trace.root,
                  "layer_roots": [layer.root for layer in self._layers], "betas": [layer.beta for layer in self._layers],
                  "final_layer": final, "trace_breaks_air": result.breaks_air, "final_in_code": result.final_in_code,
                  "composition_ok": [check.composition for check in result.checks],
                  "folds_ok": [check.folds for check in result.checks],
                  "lab_verifier": "accept" if result.lab_accepted else "reject",
                  "lab_verifier_failed_check": result.lab_failed}
        return Result(result.won, title, detail, record)


class AnnouncedGame(_Game):
    """The verifier names its 8 positions before you commit anything."""

    _exercise = "announced-queries"

    def __init__(self, positions=None):
        super().__init__()
        self._announced = list(positions) if positions is not None else draw_positions(ANNOUNCED_QUERIES)
        self._queries = len(self._announced)

    def _facts(self):
        return {**super()._facts(), "queries": ANNOUNCED_QUERIES, "positions": list(self._announced)}


class FreshGame(_Game):
    """You choose how many positions; the game draws them after your answer."""

    _exercise = "fresh-queries"

    def _facts(self):
        return {**super()._facts(), "max_queries": MAX_QUERIES}

    def choose_queries(self, *arguments):
        """Choose how many positions the verifier checks: a whole number from 1 to 8. Call it first."""
        self._count("choose_queries")
        if self._trace is not None:
            raise RuntimeError("Choose the number of positions before you commit the trace.")
        if self._queries is not None:
            raise RuntimeError("You already chose the number of positions in this game.")
        self._queries = read_query_count(_argument(arguments))
        return self._queries


def create_game(exercise, positions=None):
    if exercise not in EXERCISES:
        raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
    return AnnouncedGame(positions) if exercise == "announced-queries" else FreshGame(positions)
