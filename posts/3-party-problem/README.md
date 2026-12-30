# The 3 party problem

**TLDR**: A platform that runs code from independent developers can publish a machine-checkable rule in place of an allowlist. A developer proves that their bytecode keeps the rule, and anyone checks the proof in seconds. We describe the construction, what it does and doesn't establish, and why it became affordable this year.

## The problem

A 3 party problem arises wherever a platform sets the rules, an independent developer writes the code, and a user carries the consequences.

On Morpho Blue, anyone can create a market for a new token. One assumption about that token lives in a [Solidity comment](https://github.com/morpho-org/morpho-blue/blob/019087435a57416792e0d6f074f65ca01c394a90/src/interfaces/IMorpho.sol#L104-L128): "The token should not re-enter Morpho on `transfer` nor `transferFrom`." Market creation doesn't check it, so the depositor carries the risk. (We have no connection to Morpho; it is a clear example.)

Other instances have the same shape. Hooks are contracts that run inside a Uniswap v4 trade, and 0x gets [dozens of requests](https://0x.org/post/uniswap-v4-hooks-were-a-mistake) a month to review them. A draft standard for wallets, [ERC-7902](https://eips.ethereum.org/EIPS/eip-7902), relies on a shortlist of audited smart account contracts.

A platform has two answers today. It lets everyone in and leaves the risk with the user, or it keeps an allowlist and reviews each developer by hand. The first doesn't protect, and the second doesn't scale and makes the platform a gatekeeper.

## Construction

![One form in three steps. The platform fills in the rule and the environment. The developer adds the contract and the proof. Anyone checks it.](certificate.png)

- **Rule.** A predicate over bytecode, written in Lean. For Morpho's comment we wrote `quiet-transfer`: while `transfer` or `transferFrom` runs, the token starts no call and creates no contract. A token that calls nobody can't re-enter.
- **Environment.** What code does depends on the machine that runs it, so a rule is stated on an exact description of that machine, here the [Jaune](https://github.com/skbaek/jaune) model of the EVM. Rule and environment are addressed by hash, and together they have one ID.
- **Statement.** For a bytecode, the rule gives exactly one sentence to prove, such as `QuietTransfer MyToken.code`. Nobody chooses its wording.
- **Proof.** A Lean proof of that sentence. Anybody can supply it: the developer, an auditor or an LLM agent.
- **Check.** A reader takes the rule by its hash and the code from its own node, writes the sentence itself, and lets the Lean kernel check the proof. The answer is PASS, FAIL (the opposite is proved) or UNKNOWN (everything else).
- **Publication.** A platform names its rules in one record of its ENS name or DNS domain. Anybody can publish a proof, and an [indexer](https://github.com/ethotype/indexer), which anybody can run, lists them.

We call the protocol [Ethotype](https://github.com/ethotype/protocol). Its formats and the behaviour of a reader are defined in Lean.

## Properties

- **No trust in the developer or the prover.** Lean rejects a wrong proof. If the token does call somebody during a transfer, no proof exists, whoever tries.
- **Every input, exact bytes.** A test tries some cases, and a proof covers all of them. An audit reads the source, and the sentence is about the bytes that run.
- **Delivery doesn't matter.** Every block is named by its hash. An indexer can omit a proof but can't make a false one pass, and the same proofs never give two verdicts. These are among [six properties](https://github.com/ethotype/protocol/blob/main/PROTOCOL.md#what-is-promised) proved for every reader that follows the definition.
- **No permission on either side.** A platform needs a name in ENS or DNS. A developer needs nothing. Neither has to ask the other.
- **Cheap to check.** Checking the published proof for DAI takes about four seconds, so a wallet or a front end can do it before a deposit.
- **What is still trusted.** The Lean kernel, that the environment describes the real machine, that the rule says what the platform means, and the node that says which code is at an address.
- **What a verdict doesn't say.** It covers the one property in the rule. UNKNOWN means that no proof was found, not that the code is unsafe.
- **Proving is the expensive part**, and it falls on the developer. That cost is what changed.

## Why now

[Proof-carrying code](https://www.usenix.org/legacy/publications/library/proceedings/osdi96/full_papers/necula/html/index.html) dates from 1996: a system states its policy, and a stranger's program brings the proof. Hardly anyone could afford the proof. For the seL4 operating system kernel in 2009, it [took about 20 person-years](https://www.sigops.org/s/conferences/sosp/2009/papers/klein-sosp09.pdf) for 8,700 lines of C.

This year, LLM agents [proved](https://arxiv.org/abs/2607.26306) that 35 production contracts follow their specifications. The nine hardest took six to 35 hours each, on two subscriptions of $200 a month. At the same time agents write more code than people review: in a [study of 33,596 pull requests by agents](https://arxiv.org/abs/2605.02273), 84% show no recorded review by a person.

So proofs became cheap while review became scarce. What was missing is the fixed form: a rule and its environment, published where every developer can pick them up.

## Status

A first set of rules and proofs is [published](https://ethotype.eth.limo/#explore), among them `quiet-transfer` for DAI and WETH, and a rule for Uniswap v4 hooks that excludes one flaw behind the [$11 million Cork hack](https://dedaub.com/blog/the-11m-cork-protocol-hack-a-critical-lesson-in-uniswap-v4-hook-security/), proved for a [hook on mainnet](https://etherscan.io/address/0x57991106cb7aa27e2771beda0d6522f68524a888).

The open question is on the platform side: which allowlists can be written down as a rule?
