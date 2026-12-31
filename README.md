# crypto-lab-stark-tower

## What It Is

STARK Tower is an **honest, working** browser demonstration of zk-STARKs (Scalable Transparent ARguments of Knowledge; Ben-Sasson et al., 2018) — the post-quantum alternative to pairing-based SNARKs. STARKs require no trusted setup and scale quasi-linearly. Their commitments rely on hash security, FRI contributes information-theoretic proximity errors, and the non-interactive Fiat-Shamir/BCS step is analyzed in a random-oracle model; their post-quantum security is therefore conjectured, not proved. They express computation as an Arithmetic Intermediate Representation (AIR) of polynomial constraints and use FRI (Fast Reed–Solomon IOP) as a transparent low-degree test. Proof sizes depend on the system, parameters, workload and encoding.

A **Challenge** at the end of the page lets students write the cheating prover themselves in Python: make the toy verifier accept a trace that breaks the AIR, first when the verifier names its positions too early, then when it draws them after the answer, and measure how often that works for 1 to 8 checked positions.

What makes this demo different from a hand-wave: **the verifier rejects the supplied tampered fixtures without re-running the computation.** It checks authenticated openings, composition consistency, membership in the final degree-`<1` code and sampled FRI fold relations. Tampering one trace cell makes the generated constraint quotient fail polynomial division; for the transcript-derived challenges in this run, its eight final evaluations do not agree and verification rejects. A dedicated **quotient exhibit** makes that causal path visible with exact field arithmetic. This is empirical evidence for the generated fixtures, not a universal soundness experiment.

## Curve status · Dec 2026

Reviewed **31 December 2026**. These entries record policy and advisory status. They do not disclose an attack.

### OFFICIAL ACTION

- **U.S. joint statement · 30 December:** ODNI, ONCD, NSA, CISA and NIST list what to move to post-quantum cryptography first. **Mitigate immediately:** DSA, deprecated Diffie–Hellman groups (such as IKE groups 22, 23 and 24) and **pairing-based cryptography**. **Transition quickly:** prime-field elliptic curves other than **P-384 and P-521**, such as P-256 and Ed25519. The statement publishes no attack, cost, or security level, and does not mention RSA. [Joint statement](https://www.nist.gov/news-events/news/2026/12/usg-follow-joint-statement-post-quantum-cryptography)
- **NIST transition dates · 30 December:** These replace the dates in SP 800-131A and IR 8547. Elliptic curves smaller than 384 bits, including P-256 and Ed25519, are **deprecated now** and **disallowed after 2027**, except to verify signatures and recompute keys for information already protected. RSA, P-384 and P-521 are **deprecated after 2028**. NIST plans to disallow quantum-vulnerable public-key algorithms generally **after 2032**. The tables do not list X25519, secp256k1, pairings or hybrids by name. [NIST overview](https://csrc.nist.gov/projects/crypto-transitions) · [timelines](https://csrc.nist.gov/projects/crypto-transitions/timelines)
- **NSA · 2 December:** National Security Systems must accelerate their move to post-quantum cryptography. The advisory's inventory step flags elliptic curves other than **P-384 and P-521** for ECDH or ECDSA, and separately flags EdDSA and pairing-based cryptography. Those two exceptions apply to that inventory wording; they are not post-quantum protection. **RSA-3072 or P-384** are named as interim classical roots. [NSA press release][nsa] · [advisory, §§1–3][nsa-pdf]
- **Chrome · 3 December, clarified 11 December:** From **15 March 2027**, Chrome intends to reject chains to a **Chrome Root Store** root if **any CA key**, including an intermediate, uses **ECDSA P-256 (secp256r1)**. Affected sites will show a full-page certificate warning. Replacement chains must have no P-256 CA key; CNSA 1.0 compliance is preferred. **Leaf P-256 keys are encouraged to migrate but are not blocked by this rule. Locally trusted private PKIs are excluded.** Chrome recommends hybrid **X25519MLKEM768** and plans Merkle Tree Certificate support in early 2027. It identifies no specific finding behind this policy. [Chrome announcement][chrome] · [Root Program scope][chrome-scope]
- **Ethereum Foundation · 6 December:** “BN254 should now be treated as insecure, including against classical, non-quantum attackers.” The warning publishes no attack, cost, or security level. It states that Ethereum L1 and ordinary wallets are unaffected. [EF warning][ef]

### REPORTED

The **New York Times** reported on 7 December that an unnamed source described a weakness in a weaker form of elliptic-curve cryptography. The curve was not named. Neither AI lab has confirmed that detail. [Original report][nyt] · [NYT reporting republished by the Inquirer, 8 December][nyt-copy]

### NOT NAMED

**Anthropic and OpenAI's 5 December joint statement** says tests of unreleased models found weaknesses in some internet cryptography. It names no affected curve or algorithm. **secp256k1 and BLS12-381 are not named as affected curves in that statement or the EF warning.** The 30 December statement names neither, but its categories cover both: BLS12-381 is a pairing curve, and secp256k1 is a prime-field curve other than P-384 or P-521. “Not named” is not a security guarantee. [Joint statement][joint]

[nsa]: https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/
[nsa-pdf]: https://media.defense.gov/2026/Dec/01/2004039413/-1/-1/0/CSA_Immediate_Actions_Push_Toward_PQC.PDF
[chrome]: https://blog.google/security/keeping-https-connections-safe-in-chrome/
[chrome-scope]: https://groups.google.com/a/ccadb.org/g/public/c/E4M_IG6VT_o
[ef]: https://blog.ethereum.org/2026/12/06/bn254-security-warning
[nyt]: https://www.nytimes.com/2026/12/07/us/politics/nsa-encryption-ai.html
[nyt-copy]: https://www.inquirer.com/news/nation-world/ai-national-security-break-encryption-elliptic-curve-cryptography-anthropic-openai-china-20261208.html
[joint]: https://www.anthropic.com/news/joint-statement-cryptography

## When to Use It

- ✅ When a trusted setup ceremony is not feasible or acceptable
- ✅ When post-quantum security is required for long-term proof validity
- ✅ For large-scale computations where STARK proving time beats SNARKs
- ✅ When proving general RISC-V or VM execution (Risc Zero, Miden VM)
- ✅ Off-chain integrity proofs where proof size is not a constraint
- Compare proof sizes and verification costs for the same workload, security target, implementation and encoding. For an on-chain deployment, measure verifier gas on the intended chain separately.
- ❌ As a production proving system — this is a toy-parameter teaching demo with short traces and Lagrange interpolation instead of an NTT; it does not establish a numeric end-to-end soundness bound

## Live Demo

**[systemslibrarian.github.io/crypto-lab-stark-tower](https://systemslibrarian.github.io/crypto-lab-stark-tower/)**

The demo presents an orientation comparing STARKs and SNARKs; an interactive AIR exhibit with a single-column Fibonacci trace where tampering a row makes a residual nonzero; a **quotient exhibit** that divides `C(x)` by `Z(x)` on that same trace; a FRI exhibit with even/odd coset folding and per-layer SHA-256 Merkle roots; an illustrative proof-size comparison with a query-model/error ledger; a full prove-and-verify exhibit with independently visible checks; a zero-knowledge masking mode; and a production survey. Generate an honest proof, inspect all eight final evaluations, verify it, then build the fixed tampered fixture and observe its actual rejection without a trace recomputation.

Any length-n trace can be interpolated by a polynomial of degree below n. The Fibonacci transition and boundary constraints distinguish valid traces. In the masking exhibit, an exact match with the unmasked value is a possible draw (probability 1/p at the displayed off-domain point). Its counter and the histogram describe this sample.

## What Can Go Wrong

- **Comparing costs** — the table’s sizes and verification times are illustrative. A Groth16 proof contains three group elements, with byte counts determined by the curve and encoding. RISC Zero distinguishes [several receipt formats](https://dev.risczero.com/proof-system/), so a receipt type is part of any meaningful size comparison.
- **Query arithmetic is not protocol soundness** — at rate `ρ=1/8` and eight queries, `−log₂(ρ⁸)=24` is exact arithmetic for a capacity-level sampling model. It is displayed as a **heuristic query term**, never as FRI or STARK security. The unique-decoding-radius query-only reference is about 6.64 bits only when both the actual distance and `θ` reach `(1−ρ)/2`. If the actual distance is at least the Johnson radius and `θ` approaches `1−√ρ` from below, the query-only value approaches 12 bits as a strict limit. Neither includes fold-round MCA errors or surrounding protocol terms.
- **The complete bounds are not established here** — applying the Garreta–Mohnblatt–Wagner FRI soundness theorem ([ePrint 2025/1993](https://eprint.iacr.org/2025/1993)) requires the actual initial-word distance `δ`, a tradeoff `θ`, and every fold's MCA error. An end-to-end non-interactive STARK analysis must additionally justify AIR/composition algebraic errors, Merkle/hash binding and Fiat-Shamir/BCS loss. The executable ledger leaves both results `NOT ESTABLISHED` rather than treating missing terms as zero.
- **Field choice matters** — this exhibit’s multiplicative-domain FRI uses a large power-of-two subgroup of the base field. Circle STARKs use a different domain construction.
- **Toy simplifications** — short traces and Lagrange interpolation (instead of NTT) keep the demo legible but are not how a production STARK scales; the ZK property here is shown empirically, not via a full simulator proof.

## Real-World Usage

- **StarkNet and StarkEx** — StarkWare's L2s use STARK proofs to scale Ethereum with validity proofs.
- **Risc Zero** — a general-purpose zkVM proving RISC-V execution with STARKs.
- **Miden** (formerly Polygon Miden; spun out of Polygon Labs' Agglayer Breakout Program in April 2025) — a STARK-based zk-rollup and virtual machine.
- **Transparent, post-quantum proof systems** — STARKs are chosen where a trusted setup is unacceptable and long-term quantum resistance matters.

**Sources reviewed 15 November 2026:** the project now presents itself as Miden ([miden.xyz](https://miden.xyz/)). Polygon Labs, which had announced it as Polygon Miden ([Polygon blog](https://polygon.technology/blog/polygon-announces-polygon-miden-a-stark-based-ethereum-compatible-rollup)), said on 29 April 2025 that "Miden has been successfully incubated from the Agglayer Breakout Program, spinning off into a $25 million seed round" ([Polygon blog](https://polygon.technology/blog/miden-raises-25m-from-a16z-crypto-1kx-and-hackvc-to-build-the-edge-blockchain)).

## December 2026 curve context

**Reviewed 12 December 2026.** The comparison table describes pairing-based SNARK examples. Its [Shor’s-algorithm](https://arxiv.org/abs/quant-ph/9508027) row is conditional on a sufficiently capable quantum computer; it is not an account of a disclosed classical attack.

**OFFICIAL ACTION:** the Ethereum Foundation’s 6 December advisory says BN254 should be treated as insecure even against classical attackers. It provides no attack, cost or security level. That specific curve warning belongs alongside the future-quantum comparison. **NOT NAMED:** BLS12-381 is not named in the EF warning. On 30 December 2026, U.S. agencies put pairing-based cryptography, which includes BLS12-381, in the group to mitigate immediately. Do not generalize the advisory to every SNARK construction or treat an unnamed curve as guaranteed protection. See the [EF warning][ef].

The STARK demonstration still uses hash commitments, FRI and its stated Fiat-Shamir/BCS assumptions. Its toy parameters, executable soundness ledger and unestablished end-to-end bound are unchanged. The dated notice discloses published facts; it does not reproduce or infer the undisclosed attack.

## Curve status sources

- [Curve status · Dec 2026](https://github.com/systemslibrarian/crypto-lab/blob/main/docs/curve-status-2026-12.md) — the shared dated notice and source record.
- [Ethereum Foundation BN254 warning][ef] — the classical advisory and its stated limits.

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-stark-tower
cd crypto-lab-stark-tower
npm install
npm run dev
```

## Why the STARK-101 Field

Arithmetic is over `p = 3·2^30 + 1 = 3221225473`, the field from StarkWare’s STARK-101 tutorial. Its multiplicative group has a subgroup of order `2^30`, supplying the large power-of-two domains used by this implementation. For the Mersenne prime `2^31 − 1`, the base-field multiplicative group has 2-adicity 1 and its largest power-of-two subgroup has order 2. [Circle STARKs](https://starkware.co/blog/circle-starks/) use a circle group over M31 to obtain larger domains.

## The Exhibits

1. **Orientation** — STARK vs SNARK comparison table (setup, assumptions, post-quantum posture, size).
2. **AIR** — interactive single-column Fibonacci trace; check constraints; tamper a row and watch a residual become nonzero.
2·5. **Quotient (the missing middle step)** — takes the same trace, forms the constraint polynomial `C(x) = f(w²x) − f(wx) − f(x)`, and divides it by the vanishing polynomial `Z(x)` with exact field arithmetic. Honest ⇒ zero remainder and a low-degree quotient `Q`; the fixed tampered fixture ⇒ nonzero remainder and `Q`'s degree explodes toward the domain size. This is the interactive converter from "constraint violated" to "not low degree"; Exhibit 3 then computes that fixture's actual FRI outcome.
3. **FRI** — real even/odd coset folding (`f(x), f(−x) → f′(x²)`) with SHA-256 Merkle roots per layer, plus an **SVG visualization** of the domain halving. The final code has degree below one and eight evaluations; agreement of all eight is one acceptance condition. The fixed honest and tampered fixtures show their actual outcomes without generalizing one run into a probability claim.
4. **Proof size and query models** — illustrative comparison table, the demo’s measured UTF-8 JSON size, a 32-byte-word estimate, and an interactive ledger. It classifies capacity arithmetic as heuristic, unique-radius and Johnson values as conditional query-only references, and leaves incomplete FRI/end-to-end bounds not established. Its separate byte estimate counts only FRI authentication hashes along the actual shrinking paths.
5. **Prove & verify** — the implemented toy protocol end to end. Generate a proof, inspect a query's decommitment and all verifier checks, then **Corrupt trace** and observe this generated fixture fail final-code membership without trace recomputation. Includes a **zero-knowledge mode** toggle and masking experiments. A disclosure panel states what a production STARK still adds.
6. **In production** — StarkNet, StarkEx, Risc Zero, Miden (formerly Polygon Miden).
7. **Challenge** — write a cheating prover in Python against the same toy verifier and measure its success rate. See [Challenge: make the verifier accept a broken trace](#challenge-make-the-verifier-accept-a-broken-trace).

## Architecture

| File | Responsibility |
| --- | --- |
| `src/field.ts` | `F_p` arithmetic, roots of unity, Lagrange interpolation, polynomial eval/degree, exact polynomial division |
| `src/merkle.ts` | SHA-256 Merkle commitments, openings, verification |
| `src/stark.ts` | AIR, prover, verifier, real FRI; plus `airAnalysis` / `quotientAnalysis` / `friDemo` / `friFromTrace` for the exhibits |
| `src/soundness.ts` | Pure, fail-closed FRI query references and error ledger |
| `src/main.ts` | DOM wiring only (no cryptography) |
| `src/challenge/broken-trace.ts` | The Challenge game: commits the student's trace and layers with the lab's own functions and judges the checked positions |
| `src/student-challenge.ts`, `src/challenge-main.ts` | The Challenge panel and its mount below the exhibits |
| `python/` | The take-home Python kit for the Challenge |

### What is real vs simplified

- **Real:** the field, polynomial interpolation, SHA-256 Merkle commitments, even/odd FRI folding, Fiat-Shamir challenges, query decommitments, final-code membership, sampled fold checks, **per-constraint degree adjustment** (`αᵢ + βᵢ·x^(D−dᵢ)`), and an **optional zero-knowledge masking** mode (`f′ = f + (xᴺ−1)·r`) whose witness-hiding is demonstrated empirically.
- **Simplified for clarity (clearly labeled in-app):** toy parameters (short traces, blowup 8, 8 queries), Lagrange interpolation instead of NTT, and no claimed numeric FRI or end-to-end soundness bound. The ZK property is shown empirically, not via a full-transcript simulator proof.

## Soundness Sources and Limits

- [Ben-Sasson et al., ITCS 2020](https://doi.org/10.4230/LIPIcs.ITCS.2020.5), Sections 4 and 5, distinguish DEEP-FRI proximity testing from DEEP-ALI trace/composition consistency. The browser illustrates ordinary FRI folding.

- **Christos Skatharoudis (2026):** *SoK: Hash-Based Polynomial Commitments and Low-Degree Tests: From FRI to Basefold, STIR, and WHIR*, [ePrint 2026/1367](https://eprint.iacr.org/2026/1367), current 27-page ePrint version retrieved 2026-10-25. Sections 2.1–2.5 define rate, distance and decoding radii; Sections 4.1–4.3 cover FRI, DEEP-FRI and proximity gaps; Sections 5.4–5.5 distinguish conjectures, IOP soundness and non-interactive security; Section 7 records remaining small-field questions.
- **Giacomo Fenzi and Antonio Sanso (2025):** *Small-field hash-based SNARGs are less sound than conjectured*, [ePrint 2025/2197](https://eprint.iacr.org/2025/2197), revision 2 dated 2026-04-09. Sections 3–4 explain the list-size-dependent attack. Its concrete example uses a sextic extension over a 31-bit base field, rate 1/2 and much larger parameters. This lab uses one prime field directly at rate 1/8, so the paper is context for cautious labels—not a demonstrated attack on this implementation.
- **Albert Garreta, Nicolas Mohnblatt and Benedikt Wagner (2025):** *A Simplified Round-by-round Soundness Proof of FRI*, [ePrint 2025/1993](https://eprint.iacr.org/2025/1993), v4 dated 2026-08-25 (current ePrint revision posted 2026-09-25). Lemma 2.4 bounds the cited Reed–Solomon MCA term only for `θ < 1−√ρ`; Sections 3.1–3.2 distinguish IOP, round-by-round and BCS requirements; Construction 4.4 fixes the FRI model; Theorem 5.2 gives every fold error plus query error `(1−min{θ,δ})^t`; Section 5.4 discusses the resulting parameters and limits.

## Challenge: make the verifier accept a broken trace

The page ends with a Challenge for students (Forge, Advanced). The student's Python program `def forge(oracle) -> list:` plays the prover against this lab's toy verifier, with a trace of 8 rows, 64 points (rate 1/8) and 3 folds:

- `oracle.info()` (free, up to 8 calls) gives the prime `p = 3221225473`, the generator and offset 5 and the sizes.
- `oracle.commit_trace(trace)` takes 8 trace values. The game interpolates, extends and commits them exactly as `prove()` does, and returns the Merkle root and the 64 composition values that the verifier will recompute.
- `oracle.commit_layer(values)` takes FRI layers 0, 1 and 2 (64, 32 and 16 values) in order and returns each folding challenge from the lab's Fiat–Shamir rule.
- The program returns the final layer: a list of 8 whole numbers from 0 to p − 1.

A game is won when (1) the trace differs from the one valid trace 1, 1, 2, 3, 5, 8, 13, 21, (2) the 8 final values are equal, and at every checked position (3) layer 0 matches the composition value and (4) every fold lands on the next committed value. The positions are judged with the lab's own `compositionValue` and `friFold` along the verifier's chain. Every result also reports what the lab's real `verify()` says about the same commitments at its own 8 Fiat–Shamir positions.

| Exercise | The verifier | Predicted success of the worked program |
| --- | --- | --- |
| The verifier names its positions too early | announces its 8 positions in `info()` before anything is committed | 100%: layer 0 is the polynomial of degree below 8 through the composition values at exactly those positions |
| The verifier chooses after you commit | checks q positions (the program calls `oracle.choose_queries(q)` first, q from 1 to 8), drawn with fresh randomness after the answer | (1/8)^q: 12.5% for q = 1, about 1.6% for q = 2, about 1 in 16.8 million for q = 8 |

The worked program agrees with the composition values at exactly 8 of the 64 positions while every fold holds, so one checked position passes with chance 8/64. Cheating in a later layer gives the same share. That rate equals the capacity-model term ρ^q that Exhibit 4 classifies as a heuristic query term. It is not a limit for every program: each folding challenge comes from the prover's own commitments, so a program that changes one spare value of layer 0 until the first challenge puts 5 folded values on a polynomial of degree below 4 passes 10 of the 64 positions (one test needed 11,589 tries). The worked solution of the second exercise explains this. The Challenge measures one cheating program on this toy; it does not establish a soundness bound. The starters are honest provers of a broken trace and win no game; a program that interpolates through positions other than the announced ones wins with chance (1/8)^8.

The downloadable Python kit (`stark-tower-python-kit.zip`, built from `python/`) plays the same games offline: two starters, two worked solutions, a separate standard-library version of the game in `oracle.py`, `run_game.py`, and tests against a fixture that an independent `hashlib` script computed. Run `python3 run_game.py starters/announced_queries.py` inside the kit.

## Testing

```bash
npm test           # crypto self-test + jsdom UI smoke test
npm run typecheck  # tsc --noEmit
```

`npm test` asserts that honest proofs are accepted, the fixed tampered fixtures are rejected through their observed final-code failure (not recomputation), flipped Merkle leaves are rejected, public protocol parameters and malformed scalar encodings fail closed, structurally malformed proofs fail closed, the soundness ledger validates inputs and refuses incomplete bounds, stale interactive evidence is retired, and every exhibit behaves correctly in a headless DOM. `npm run test:mutations` verifies that the gates catch removed heuristic labels, the wrong query formula, omitted fold-error completeness and final-membership-only acceptance.

## Build & Verify

```bash
npm ci
npm run typecheck                  # tsc --noEmit
npm test                           # 17 Python kit tests, the crypto self-test, the jsdom smoke test,
                                   # the claim-language checks, then 9 Vitest tests of the Challenge
npm run test:mutations             # 4 focused soundness mutations, each caught by its owning assertion
npm run test:challenge-mutations   # 61 deliberate mistakes in the Challenge game, each caught by its named test
npm run build                      # reading-list, publish-request and maintenance checks, then vite build
npm run test:a11y                  # Playwright: 2 accessibility gates, 23 claims tests, 16 Challenge tests
```

`npm test` first runs `python3 -B -m unittest discover -s python/tests` for the kit, then `scripts/test.mjs` (unchanged), then `vitest run src/challenge`. The accessibility gate also scans a finished and a stopped Challenge. The Challenge panel is mounted by `src/challenge-main.ts`, a second module entry, because `scripts/test.mjs` bundles `src/main.ts` with esbuild for the jsdom test.

---

*Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **SHA-2 component.** National Institute of Standards and Technology (US). Secure Hash Standard (SHS). FIPS 180-4, NIST, 2015. [doi:10.6028/NIST.FIPS.180-4](https://doi.org/10.6028/NIST.FIPS.180-4). The defining SHA-256 and SHA-512 function specification for the hash component.
- **Original FRI low-degree test.** Eli Ben-Sasson, Iddo Bentov, Yinon Horesh, Michael Riabzev. Fast Reed-Solomon Interactive Oracle Proofs of Proximity. ICALP 2018, LIPIcs 107, Article 14, 2018. [doi:10.4230/LIPIcs.ICALP.2018.14](https://doi.org/10.4230/LIPIcs.ICALP.2018.14). The original FRI construction supplies the low-degree proximity-test background used by the proof lesson. The lab’s finite parameters and particular transcript are separately scoped.
- **DEEP-FRI follow-on proof construction.** Eli Ben-Sasson, Lior Goldberg, Swastik Kopparty, Shubhangi Saraf. DEEP-FRI: Sampling Outside the Box Improves Soundness. ITCS 2020, LIPIcs 151, Article 5, 2020. [doi:10.4230/LIPIcs.ITCS.2020.5](https://doi.org/10.4230/LIPIcs.ITCS.2020.5). DEEP-FRI is the primary follow-on reading for the FRI proximity-test design. It is an extension reading; the browser’s stated FRI teaching model does not implement the complete DEEP-FRI protocol.
- **Merkle hash-tree foundation.** Ralph C. Merkle. A Digital Signature Based on a Conventional Encryption Function. Advances in Cryptology — CRYPTO ’87, LNCS 293, pp. 369–378, 1988. [doi:10.1007/3-540-48184-2_32](https://doi.org/10.1007/3-540-48184-2_32). Merkle’s original hash-tree construction supplies the commitment and authentication-path layer used for queried trace and FRI values. It is distinct from the polynomial proximity test.
- **Original Fiat–Shamir approach.** Amos Fiat, Adi Shamir. How To Prove Yourself: Practical Solutions to Identification and Signature Problems. Advances in Cryptology — CRYPTO ’86, LNCS 263, pp. 186–194, 1987. [doi:10.1007/3-540-47721-7_12](https://doi.org/10.1007/3-540-47721-7_12). The original Fiat–Shamir approach supplies the historical challenge-from-hash background. The complete STARK transcript and modern non-interactive proof analysis require their own encodings and arguments; this reference does not certify the toy composition.
- **Transparent proof construction.** Eli Ben-Sasson, Iddo Bentov, Yinon Horesh, Michael Riabzev. Scalable, transparent, and post-quantum secure computational integrity. Cryptology ePrint Archive, Report 2018/046, 2018. [Author-hosted report](https://starkware.co/wp-content/uploads/2022/05/STARK-paper.pdf). Original STARK construction report for the overall proof-system context; the separate FRI and hash-tree references address individual layers.
- **List-size attack on hash-based SNARG soundness.** Giacomo Fenzi, Antonio Sanso. Small-field hash-based SNARGs are less sound than conjectured. IACR Communications in Cryptology, vol. 3, no. 3, 2026. [doi:10.62056/akdkmpxqi](https://doi.org/10.62056/akdkmpxqi). Gives a toy protocol whose analysis captures most of the complexity of state-of-the-art hash-based SNARGs, and a generic attack whose success depends on the code's list size, and shows that for codes over an extension of a small base field the toy protocol's soundness error exceeds what capacity-style conjectures predict. Exhibit 4 cites its ePrint version as context for calling the capacity arithmetic a heuristic query term and not a security level; this lab's single prime field is not the small-field setting the paper attacks.
- **Weak Fiat–Shamir attacks on deployed proof systems.** Quang Dao, Jim Miller, Opal Wright, Paul Grubbs. Weak Fiat-Shamir Attacks on Modern Proof Systems. 2023 IEEE Symposium on Security and Privacy (SP), pp. 199–216, 2023. [doi:10.1109/sp46215.2023.10179408](https://doi.org/10.1109/sp46215.2023.10179408). Finds 30 open-source implementations that apply Fiat–Shamir in its weak form, across 12 proof systems, and gives knowledge-soundness attacks on Bulletproofs, Plonk, Spartan and Wesolowski's VDF. The first Challenge exercise, where the verifier names its positions before anything is committed, shows in its simplest form why every challenge must depend on what the prover has already sent.

<!-- END GENERATED FURTHER READING -->

The page and these lists share `src/reading.json` and `src/related.json`. Run `npm run reading:write` after editing either; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [SNARK Arena](https://systemslibrarian.github.io/crypto-lab-snark-arena/)
- [ZK Arena](https://systemslibrarian.github.io/crypto-lab-zk-arena/)
- [Bulletproofs](https://systemslibrarian.github.io/crypto-lab-bulletproofs/)
- [MPCitH Sign](https://systemslibrarian.github.io/crypto-lab-mpcith-sign/)
- [ZK Proof Lab](https://systemslibrarian.github.io/crypto-lab-zk-proof-lab/)

<!-- END GENERATED RELATED DEMOS -->
