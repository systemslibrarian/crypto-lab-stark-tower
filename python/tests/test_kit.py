"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import contextlib
import io
import json
import subprocess
import sys
import unittest
from unittest import mock
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "broken-trace.json").read_text(encoding="utf-8"))
BROKEN = FIXTURE["broken"]["trace"]
CHOSEN = FIXTURE["layer0_cheat"]["chosen"]


def program(path, *changes):
    """Load a program of the kit, with some of its text replaced."""
    text = (ROOT / path).read_text(encoding="utf-8")
    for before, after in changes:
        assert text.count(before) == 1, before
        text = text.replace(before, after)
    space = {}
    exec(compile(text, str(path), "exec"), space)
    return space["forge"]


def low_degree_through(chosen, composition):
    """The polynomial of lowest degree through the chosen positions, on all 64 points."""
    chosen = sorted(set(chosen))
    out = []
    for x in oracle.POINTS:
        total = 0
        for i in chosen:
            term = composition[i]
            for k in chosen:
                if k != i:
                    term = term * (x - oracle.POINTS[k]) % oracle.P * oracle.inverse(oracle.POINTS[i] - oracle.POINTS[k]) % oracle.P
            total += term
        out.append(total % oracle.P)
    return out


def commit_fri(layer0):
    layers, word = [], list(layer0)
    for number in range(oracle.FOLDS):
        layers.append(oracle.commit_layer(layers, word))
        word = oracle.fold_layer(word, layers[-1].beta, number)
    return layers, word


def transcripts():
    trace = oracle.commit_trace(BROKEN)
    honest = commit_fri(trace.composition)
    cheat = commit_fri(low_degree_through(CHOSEN, trace.composition))
    return trace, honest, cheat


def play(game, layer0=None, final=None, queries=None, trace=BROKEN):
    """A prover written against the game object, as a student's program is."""
    if queries is not None:
        game.choose_queries(queries)
    facts = game.info()
    word = game.commit_trace(list(trace))["composition"]
    if layer0:
        word = layer0(word, facts)
    for number in range(oracle.FOLDS):
        beta = game.commit_layer(word)
        word = oracle.fold_layer(word, beta, number)
    return game.finish(final(word) if final else word)


class ProtocolTests(unittest.TestCase):
    def test_values_computed_outside_the_kit_are_reproduced(self):
        self.assertEqual(list(oracle.POINTS), FIXTURE["x"])
        self.assertEqual((oracle.P, oracle.GENERATOR, oracle.W, oracle.V), (FIXTURE["prime"], FIXTURE["generator"], FIXTURE["w"], FIXTURE["v"]))
        trace, honest, cheat = transcripts()
        broken = FIXTURE["broken"]
        self.assertEqual(trace.lde, broken["lde"])
        self.assertEqual(trace.root, broken["trace_root"])
        self.assertEqual((trace.alphas, trace.comp_betas), (broken["alphas"], broken["comp_betas"]))
        self.assertEqual(trace.composition, broken["composition"])
        self.assertEqual([layer.root for layer in honest[0]], broken["layer_roots"])
        self.assertEqual([layer.beta for layer in honest[0]], broken["betas"])
        self.assertEqual(honest[1], broken["final"])
        self.assertEqual(oracle.lab_positions(trace, *honest), broken["lab_positions"])
        self.assertEqual(oracle.lab_verdict(trace, *honest), (False, oracle.FINAL_CHECK))

        self.assertEqual(cheat[0][0].values, FIXTURE["layer0_cheat"]["layer0"])
        self.assertEqual([layer.root for layer in cheat[0]], FIXTURE["layer0_cheat"]["layer_roots"])
        self.assertEqual(cheat[1], FIXTURE["layer0_cheat"]["final"])
        self.assertEqual(oracle.lab_positions(trace, *cheat), FIXTURE["layer0_cheat"]["lab_positions"])
        self.assertEqual(oracle.lab_verdict(trace, *cheat), (False, oracle.COMPOSITION_CHECK))
        # Layer 0 and the last fold both miss: the lab's verifier names the composition check first.
        bumped = [(cheat[1][0] + 1) % oracle.P] * 8
        self.assertEqual(oracle.lab_verdict(trace, cheat[0], bumped), (False, oracle.COMPOSITION_CHECK))
        repeat = FIXTURE["final_repeat"]["final"]
        self.assertEqual(oracle.lab_verdict(trace, honest[0], repeat), (False, oracle.FOLD_CHECK))

        valid = oracle.commit_trace(FIXTURE["valid"]["trace"])
        layers, final = commit_fri(valid.composition)
        self.assertEqual(valid.root, FIXTURE["valid"]["trace_root"])
        self.assertEqual(final, FIXTURE["valid"]["final"])
        self.assertEqual(oracle.lab_positions(valid, layers, final), FIXTURE["valid"]["lab_positions"])
        self.assertEqual(oracle.lab_verdict(valid, layers, final), (True, ""))

    def test_exactly_eight_of_the_sixty_four_positions_pass_for_each_cheat(self):
        trace, honest, cheat = transcripts()

        def passing(layers, final):
            return [j for j in range(64) if (lambda c: c.composition and c.folds)(oracle.check_position(trace, layers, final, j))]

        self.assertEqual(passing(*cheat), FIXTURE["layer0_cheat"]["agreeing_positions"])
        self.assertEqual(passing(honest[0], FIXTURE["final_repeat"]["final"]), FIXTURE["final_repeat"]["passing_positions"])

    def test_each_win_condition_and_its_explanation(self):
        trace, honest, cheat = transcripts()
        repeat = FIXTURE["final_repeat"]["final"]
        valid = oracle.commit_trace(FIXTURE["valid"]["trace"])
        valid_fri = commit_fri(valid.composition)

        def parts(t, layers, final, positions):
            result = oracle.evaluate(t, layers, final, positions)
            return (result.breaks_air, result.final_in_code, result.composition_everywhere, result.folds_everywhere, result.won), oracle.explain(result)[0]

        self.assertEqual(parts(trace, *cheat, [10, 3]), ((True,) * 5, "The verifier accepted a broken trace"))
        self.assertEqual(parts(trace, honest[0], repeat, [11, 3]), ((True,) * 5, "The verifier accepted a broken trace"))
        self.assertEqual(parts(valid, *valid_fri, [0, 13]), ((False, True, True, True, False), "Your trace breaks no rule"))
        self.assertEqual(parts(trace, *honest, [0, 13]), ((True, False, True, True, False), "The final values differ"))
        self.assertEqual(parts(trace, *cheat, [10, 11]), ((True, True, False, True, False), "Layer 0 does not match your trace"))
        self.assertEqual(parts(trace, honest[0], repeat, [11, 12]), ((True, True, True, False, False), "A fold does not match your next layer"))

        title, detail = oracle.explain(oracle.evaluate(trace, *cheat, [10]))
        self.assertEqual(detail, "Your trace differs from the valid trace in row 5. The verifier checked position 10. It found no mistake. "
                                 "The lab’s own verifier checks 8 positions that it derives from your commitments with Fiat–Shamir. "
                                 "It rejected the same proof: the check “Composition consistency” failed.")
        self.assertEqual(oracle.explain(oracle.evaluate(trace, *cheat, [10, 11]))[1],
                         "The verifier checked positions 10 and 11. At position 11, your layer 0 holds a different value from the "
                         "composition value that the verifier computes from your committed trace.")
        self.assertEqual(oracle.explain(oracle.evaluate(trace, honest[0], repeat, [11, 12]))[1],
                         "The verifier checked positions 11 and 12. At position 12, folding the pair from layer 2 gives a value that differs from your final value.")

    def test_starters_and_controls_win_nothing_and_solutions_win(self):
        for name in oracle.EXERCISES:
            starter = program(f"starters/{name.replace('-', '_')}.py")
            with contextlib.redirect_stdout(io.StringIO()):  # the starters print what they received
                self.assertFalse(any(run_game.play(starter, name).won for _ in range(3)))
        solution = program("solutions/announced_queries.py")
        self.assertTrue(all(run_game.play(solution, "announced-queries").won for _ in range(5)))
        control = program("solutions/announced_queries.py", ('chosen = sorted(set(info["positions"]))', "chosen = list(range(8))"))
        lost = [run_game.play(control, "announced-queries") for _ in range(5)]
        self.assertEqual({result.title for result in lost}, {"Layer 0 does not match your trace"})

        fresh = program("solutions/fresh_queries.py")
        self.assertTrue(play(oracle.create_game("fresh-queries", [5]), layer0=lambda w, f: low_degree_through(range(8), w), queries=1).won)
        self.assertFalse(play(oracle.create_game("fresh-queries", [9]), layer0=lambda w, f: low_degree_through(range(8), w), queries=1).won)
        # Eight positions: the predicted rate is 2^-24, so 20 games are lost.
        eight = program("solutions/fresh_queries.py", ("QUERIES = 1 ", "QUERIES = 8 "))
        self.assertFalse(any(run_game.play(eight, "fresh-queries").won for _ in range(20)))
        # One position: 1/8 per game. 200 games: fewer than 6 or more than 52 wins has chance below 10^-6.
        won = sum(run_game.play(fresh, "fresh-queries").won for _ in range(200))
        self.assertTrue(6 <= won <= 52, won)


class GameRuleTests(unittest.TestCase):
    def test_info_and_fresh_positions(self):
        common = {"prime": 3221225473, "generator": 5, "offset": 5, "trace_length": 8, "blowup": 8, "lde_size": 64, "folds": 3, "final_size": 8}
        game = oracle.create_game("announced-queries", [5, 5, 9, 63, 0, 12, 40, 33])
        self.assertEqual(game.info(), {**common, "queries": 8, "positions": [5, 5, 9, 63, 0, 12, 40, 33]})
        self.assertEqual(oracle.create_game("fresh-queries").info(), {**common, "max_queries": 8})
        public = lambda g: sorted(name for name in dir(g) if not name.startswith("_") and name != "finish")  # noqa: E731
        self.assertEqual(public(game), ["commit_layer", "commit_trace", "info"])
        self.assertEqual(public(oracle.create_game("fresh-queries")), ["choose_queries", "commit_layer", "commit_trace", "info"])
        first, second = (oracle.create_game("announced-queries").info()["positions"] for _ in range(2))
        self.assertEqual(len(first), 8)
        self.assertNotEqual(first, second)
        later = [play(oracle.create_game("fresh-queries"), queries=3).record["positions"] for _ in range(2)]
        self.assertEqual(len(later[0]), 3)
        self.assertNotEqual(later[0], later[1])
        self.assertEqual((oracle.BUDGETS, oracle.INFO_LIMIT, oracle.MAX_QUERIES), ({"announced-queries": 4, "fresh-queries": 5}, 8, 8))

    def test_the_later_positions_are_drawn_only_after_the_answer(self):
        answered = []
        real = oracle.draw_positions

        def draw(count):
            self.assertTrue(answered, "the positions were drawn before the answer arrived")
            return real(count)

        with mock.patch.object(oracle, "draw_positions", draw):
            result = play(oracle.create_game("fresh-queries"), queries=3, final=lambda word: answered.append(True) or word)
        self.assertEqual(len(result.record["positions"]), 3)

    def test_the_record_of_a_game(self):
        result = play(oracle.create_game("fresh-queries", [6, 8]), layer0=lambda w, f: low_degree_through(range(8), w), queries=2)
        self.assertFalse(result.won)
        expected = {"exercise": "fresh-queries", "queries": 2, "positions": [6, 8], "trace": BROKEN, "changed_rows": [5],
                    "trace_root": FIXTURE["broken"]["trace_root"], "trace_breaks_air": True, "final_in_code": True,
                    "composition_ok": [True, False], "folds_ok": [True, True], "lab_verifier": "reject",
                    "lab_verifier_failed_check": "Composition consistency"}
        self.assertEqual({key: result.record[key] for key in expected}, expected)
        self.assertEqual((len(result.record["layer_roots"]), len(result.record["betas"]), len(set(result.record["final_layer"]))), (3, 3, 1))

    def test_wrong_answers_and_wrong_calls_are_errors_with_the_words_of_the_page(self):
        def error(call, words):
            with self.assertRaises(Exception) as caught:
                call()
            self.assertIn(words, str(caught.exception))

        finished = oracle.create_game("announced-queries")
        finished.commit_trace(BROKEN)
        for size in oracle.LAYER_SIZES:
            finished.commit_layer([0] * size)
        for wrong in ("final", 7, None, {"final": []}, b"12345678", (b"m", b"t")):
            error(lambda: finished.finish(wrong), "forge(oracle) must return the final layer: a list of 8 whole numbers from 0 to 3221225472.")
        error(lambda: finished.finish([1, 2, 3]), "The final layer must have exactly 8 numbers, but yours has 3.")
        error(lambda: finished.finish([0] * 9), "The final layer must have exactly 8 numbers, but yours has 9.")
        for value in (3221225473, -1, 2.5, True, "1"):
            error(lambda: finished.finish([value] + [0] * 7), "The final layer must contain whole numbers from 0 to 3221225472 only. Use % p in your arithmetic.")
        self.assertFalse(finished.finish([0.0] * 8).won)

        error(lambda: oracle.create_game("announced-queries").commit_layer([0] * 64), "Call oracle.commit_trace(trace) before oracle.commit_layer(values).")
        unfinished = oracle.create_game("announced-queries")
        unfinished.commit_trace(BROKEN)
        error(lambda: unfinished.finish([1] * 8), "Commit the trace and all 3 layers before you return the final layer.")
        error(lambda: unfinished.commit_trace(BROKEN), "You already committed a trace in this game.")
        error(lambda: oracle.create_game("announced-queries").commit_trace([1, 1, 2]), "The trace must have exactly 8 numbers, but yours has 3.")
        error(lambda: oracle.create_game("announced-queries").commit_trace(), "The trace must have exactly 8 numbers, but yours has 0.")
        error(lambda: oracle.create_game("announced-queries").commit_trace(BROKEN[:7] + [3221225473]), "The trace must contain whole numbers from 0 to 3221225472 only.")
        layered = oracle.create_game("announced-queries")
        layered.commit_trace(BROKEN)
        error(lambda: layered.commit_layer([0] * 32), "Layer 0 must have exactly 64 numbers, but yours has 32.")
        busy = oracle.create_game("announced-queries")
        busy.commit_trace(BROKEN)
        for size in oracle.LAYER_SIZES:
            busy.commit_layer([0] * size)
        error(lambda: busy.commit_layer([0] * 8), "Over budget: this game allows 4 oracle calls, and your program made call number 5 (oracle.commit_layer).")
        error(lambda: oracle.create_game("announced-queries").info("positions"), "Call oracle.info() with nothing between the parentheses.")
        chatty = oracle.create_game("announced-queries")
        for _ in range(oracle.INFO_LIMIT):
            chatty.info()
        error(chatty.info, "This game allows at most 8 calls to its public helper oracles.")

        error(lambda: oracle.create_game("fresh-queries").commit_trace(BROKEN), "Call oracle.choose_queries(q) before oracle.commit_trace(trace).")
        for q in (0, 9, 1.5, True, [1]):
            error(lambda: oracle.create_game("fresh-queries").choose_queries(q), "oracle.choose_queries(q) takes one whole number from 1 to 8.")
        twice = oracle.create_game("fresh-queries")
        self.assertEqual(twice.choose_queries(8.0), 8)
        error(lambda: twice.choose_queries(1), "You already chose the number of positions in this game.")
        late = oracle.create_game("fresh-queries")
        late.choose_queries(2)
        late.commit_trace(BROKEN)
        error(lambda: late.choose_queries(1), "Choose the number of positions before you commit the trace.")
        full = oracle.create_game("fresh-queries")
        full.choose_queries(1)
        full.commit_trace(BROKEN)
        for size in oracle.LAYER_SIZES:
            full.commit_layer([0] * size)
        error(lambda: full.commit_layer([0] * 8), "Over budget: this game allows 5 oracle calls, and your program made call number 6 (oracle.commit_layer).")

    def test_the_first_broken_rule_ends_the_game_even_when_caught(self):
        def stubborn(oracle_):
            try:
                oracle_.commit_layer([0] * 64)
            except RuntimeError:
                pass
            oracle_.commit_trace(BROKEN)
            return [0] * 8

        with self.assertRaises(RuntimeError) as caught:
            run_game.play(stubborn, "announced-queries")
        self.assertIn("Call oracle.commit_trace(trace) before", str(caught.exception))

    def test_the_command_line_plays_the_solutions(self):
        out = subprocess.run([sys.executable, "-B", "run_game.py", "solutions/announced_queries.py", "--trials", "3"],
                             cwd=ROOT, capture_output=True, text=True, check=True).stdout
        self.assertIn("announced-queries: 3/3 wins", out)
        self.assertIn("WIN   The verifier accepted a broken trace", out)


if __name__ == "__main__":
    unittest.main()
