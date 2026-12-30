# The 3 party problem

Posted on 2026-12-30: https://ethresear.ch/t/the-3-party-problem/26578

**TLDR**: A platform that runs code from independent developers can publish a machine-checkable rule in place of an allowlist. A developer proves that their code keeps the rule; anyone checks the proof in seconds.

## The problem

A platform sets the rules, an independent developer writes the code, a user carries the consequences.

Example: on Morpho Blue anyone can create a market for a new token. One assumption about that token lives in a [Solidity comment](https://github.com/morpho-org/morpho-blue/blob/019087435a57416792e0d6f074f65ca01c394a90/src/interfaces/IMorpho.sol#L104-L128): "The token should not re-enter Morpho on `transfer` nor `transferFrom`." Market creation doesn't check it; the depositor carries the risk. (No connection to Morpho here; just a clear example.)

Same shape elsewhere:

- Hooks, the contracts that run inside a Uniswap v4 trade: 0x gets [dozens of requests](https://0x.org/post/uniswap-v4-hooks-were-a-mistake) a month to review them.
- Smart accounts: [ERC-7902](https://eips.ethereum.org/EIPS/eip-7902), a draft standard for wallets, relies on a shortlist of audited account contracts.

Two answers today: let everyone in and leave the risk with the user, or keep an allowlist and review each developer by hand. The first doesn't protect. The second doesn't scale and makes the platform a gatekeeper.

## Construction

Needed: a language for proofs with a small, trusted checker. Nothing below depends on which one.

![One form in three steps. The platform fills in the rule and the environment. The developer adds the contract and the proof. Anyone checks it.](certificate.png)

- **Rule.** A predicate over code, written in that language and published by the platform.
- **Environment.** An exact description of the machine that runs the code, in the same language. A rule is stated on one environment. Both are named by hash and share one ID.
- **Statement.** The rule applied to the exact bytes of one program. One sentence; nobody chooses its wording.
- **Proof.** A proof of that sentence, from anybody: the developer, an auditor, an LLM agent.
- **Check.** A reader takes the rule by its hash and the code from its own source, writes the sentence itself and lets the checker decide: PASS, FAIL (the opposite is proved) or UNKNOWN (everything else).

## Properties

- **No trust in the developer or the prover.** A wrong proof is rejected. If the rule doesn't hold, no proof exists.
- **Every input, exact bytes.** A test tries some cases; an audit reads the source.
- **Delivery doesn't matter.** Everything is named by its hash. Whoever lists proofs can omit one, but can't make a false one pass.
- **No permission on either side.** Platform and developer never have to talk.
- **Still trusted:** the checker, that the environment describes the real machine, that the rule says what the platform means, and the source of the code.
- **Not said by a verdict:** anything outside the rule. UNKNOWN means no proof was found, not that the code is unsafe.
- **Cost:** checking is cheap. Proving is expensive and falls on the developer.

## Why now

[Proof-carrying code](https://www.usenix.org/legacy/publications/library/proceedings/osdi96/full_papers/necula/html/index.html) dates from 1996: a system states its policy, a stranger's program brings the proof. Hardly anyone could afford the proof: seL4 in 2009 [took about 20 person-years](https://www.sigops.org/s/conferences/sosp/2009/papers/klein-sosp09.pdf) for 8,700 lines of C.

This year, LLM agents [proved](https://arxiv.org/abs/2607.26306) that 35 production contracts follow their specifications; the nine hardest took six to 35 hours each, on two subscriptions of $200 a month. Meanwhile agents write more code than people review: in a [study of 33,596 pull requests by agents](https://arxiv.org/abs/2605.02273), 84% show no recorded review by a person.

Proofs became cheap while review became scarce. Missing was the fixed form: a rule and its environment, published where every developer can pick them up.

## Ethotype

[Ethotype](https://github.com/ethotype/protocol) is this construction with Lean as the language, as an open protocol on ipfs.

- **Environment for Ethereum:** the [Jaune](https://github.com/skbaek/jaune) model of the EVM.
- **Morpho's comment as a rule:** `quiet-transfer`. While `transfer` or `transferFrom` runs, the token starts no call and creates no contract. Proved for DAI and WETH; a check takes about four seconds.
- **Hooks:** a rule that excludes one flaw behind the [$11 million Cork hack](https://dedaub.com/blog/the-11m-cork-protocol-hack-a-critical-lesson-in-uniswap-v4-hook-security/), proved for a [hook on mainnet](https://etherscan.io/address/0x57991106cb7aa27e2771beda0d6522f68524a888).
- **Publication:** one record in a platform's ENS name or DNS domain names its rules on IPFS. Anybody can publish a proof, and an [indexer](https://github.com/ethotype/indexer) that anybody can run lists them.
- **The reader:** defined in Lean too, with [six proved properties](https://github.com/ethotype/protocol/blob/b79129cf76a9d4c87f39c98b63847aecb4c0fe42/PROTOCOL.md#what-is-promised), such as no verdict without a proof.

[Published rules, environments and proofs](https://ethotype.eth.limo/#explore).

Open question: which allowlists can be written down as a rule?
