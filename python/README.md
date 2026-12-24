# STARK Tower Python kit

This kit plays the same games as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-stark-tower/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

1. Open `starters/announced_queries.py` and read it. It is a complete prover: it breaks one rule of
   the trace, commits everything honestly and returns the final layer.
2. Run it. The verifier rejects every proof, because the 8 final values differ.

   ```sh
   python3 run_game.py starters/announced_queries.py
   ```

3. Change the program until the verifier accepts. Then do the same with `starters/fresh_queries.py`,
   and measure how often it works.

On Windows, type `py` instead of `python3`.

## The game

The toy STARK works over the prime p = 3·2^30 + 1 = 3221225473. A valid trace has 8 rows:
1, 1, 2, 3, 5, 8, 13, 21 (each row is the sum of the two rows before it). Every other trace breaks
at least one rule.

Your program `def forge(oracle) -> list:` plays the prover:

- `oracle.info()` is free, up to 8 calls. It returns a dictionary: `prime`, `generator` (5),
  `offset` (5), `trace_length` (8), `blowup` (8), `lde_size` (64), `folds` (3) and `final_size` (8).
  In the first exercise it also has `queries` (8) and `positions`; in the second, `max_queries` (8).
  The 64 points are `offset * v**j % p` for j = 0 to 63, where `v = pow(generator, (p - 1) // 64, p)`.
- `oracle.commit_trace(trace)` takes your 8 trace values. The game spreads the trace over the 64
  points and commits it in a Merkle tree, as the lab's prover does. It returns a dictionary:
  `root` (the Merkle root) and `composition`, the list of 64 values that the verifier will compute
  from your trace, one for each point. An honest prover sends these values as layer 0.
- `oracle.commit_layer(values)` takes layer 0, layer 1 and layer 2 in this order: 64, 32 and 16
  numbers. It returns the folding challenge `beta` for that layer. The starter shows how one fold
  works: the pair a = `layer[i]` and b = `layer[i + half]` becomes
  `(a + b) / 2 + beta * (a - b) / (2x)` modulo p, where x is point i of this layer. Point i of
  layer r is point i of the 64 points raised to the power 2^r.
- The answer is the final layer: a list of 8 whole numbers from 0 to p − 1.

Every number you send must be a whole number from 0 to p − 1: use `% p`.

At each position g that it checks (0 to 63), the verifier computes the composition value from three
trace values, compares it with layer 0 at g, and then follows one chain of folds: from each layer to
the next one, and from layer 2 to the final value.

You win a game when all of these hold:

1. your trace differs from the valid trace;
2. the 8 final values are all equal;
3. at every checked position, layer 0 matches the composition value;
4. at every checked position, every fold matches your next layer and the final value.

The game also asks the lab's own verifier, which checks 8 positions that it takes from your
commitments with Fiat–Shamir. Its answer is part of every result, but it does not decide the game.

## The two exercises

| File | The verifier | Counted calls |
| --- | --- | --- |
| `announced_queries.py` | names its 8 positions first: `oracle.info()["positions"]` (a position can appear twice) | `commit_trace` once, `commit_layer` three times: 4 |
| `fresh_queries.py` | checks q positions, drawn at random only after your program has returned. Call `oracle.choose_queries(q)` first, with q from 1 to 8 | `choose_queries`, `commit_trace`, three `commit_layer`: 5 |

In the second exercise the q positions are drawn independently, so a position can be drawn twice.

A call over the budget, a second trace, a layer before the trace, a layer of the wrong size, a
number out of range or an answer before all three layers ends the game as an error. It is never a
win.

Predict before you run: in the second exercise, how many of the 64 positions can your layer 0 get
right while every fold still holds? What success rate follows for q = 1, 2 and 8? The lab's
Exhibit 04 computes (1/8)^q at rate 1/8 as a capacity-model query term and calls it a heuristic.

A harder question for later: each folding challenge comes from your own commitments. Can a program
that searches before it commits make more than 8 of the 64 positions pass?

`run_game.py` prints what happened in each game, then your success rate with a 95% interval.
Add `--trials 200` to play more games.

As on the page, your program runs in its own Python process and gets only the methods of the oracle.
The secret values stay in the other process. Your program may use 4 seconds for each game. An error, a
broken rule or more time than that ends the whole run, and the stopped game is not a win and not a loss.

## What is in the kit

- `starters/`: programs for you to finish.
- `solutions/`: one worked answer for each exercise. Try it yourself first.
- `oracle.py`: the prover's commitments, the verifier and the rules of the game.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: small helper functions. You do not need to read it.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`. The fixture was computed with a separate script that uses
  only Python's `hashlib`.

This verifier is a small teaching program with toy sizes. A win here shows how one cheating
prover gets through this toy when it checks few positions. It says nothing about the security of a
real STARK system.
