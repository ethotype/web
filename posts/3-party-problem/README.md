# The 3 party problem

A user trusts a platform. The platform runs code from developers it has never vetted. **Does the user have to trust all of them too?**

Morpho Blue shows the problem well (we have no connection to Morpho). Anyone can create a market for a new token, and one assumption about that token lives in a [Solidity comment](https://github.com/morpho-org/morpho-blue/blob/019087435a57416792e0d6f074f65ca01c394a90/src/interfaces/IMorpho.sol#L104-L128):

> The token should not re-enter Morpho on `transfer` nor `transferFrom`.

Market creation doesn't check this, so the depositor carries the risk. Hooks in a DEX, smart accounts behind a wallet and plugins in an app have the same shape: **the platform sets the rules, an independent developer writes the code, and the user lives with the consequences.**

A platform has two answers today. It lets everyone in, or it keeps an allowlist and reviews each developer by hand. [Ethotype](https://github.com/ethotype/protocol) is an open protocol for a third: the platform publishes a rule, developers prove that their code keeps it, and nobody stands in between.

## A certificate as a form

![One form in three steps. The platform fills in the rule and the environment. The developer adds the contract and the proof. Anyone checks it.](certificate.png)

**1. The platform writes the rule.** For Morpho's comment that is `quiet-transfer`: while `transfer` or `transferFrom` runs, the token starts no call and creates no contract. A token that calls nobody can't re-enter.

**2. The platform fixes the environment.** What code does depends on the machine that runs it, so the rule comes with an exact description of that machine, here the [Jaune](https://github.com/skbaek/jaune) model of the EVM. Both are written in Lean, a language for mathematical proofs. Together they get one ID, a hash.

**3. The developer adds the contract and the proof.** That leaves a form with two blanks. For a given bytecode, the statement is fixed:

```lean
theorem MyToken.quiet_transfer : QuietTransfer MyToken.code := by
```

Who or what writes the proof doesn't matter. Lean rejects a wrong one, and if the token does call somebody during a transfer, no proof exists.

**4. Anyone checks it.** The certificate for DAI is public:

```console
$ ethotype check lending.winterlock.app/quiet-transfer 0x6B175474E89094C44Da98b954EedeAC495271d0F
PASS
```

The check reads the bytecode from Ethereum, puts it into the rule and lets Lean check the proof, in about four seconds. A wallet or the platform's front end can run it before a deposit, for a token nobody has reviewed.

A test tries some cases, and the proof covers every input. An audit reads the source, and the proof is about the exact bytes that run. What is left to trust: that the platform chose the right rule, the description of the EVM, the checker and the Ethereum node.

## Why now

[Proof-carrying code](https://www.usenix.org/legacy/publications/library/proceedings/osdi96/full_papers/necula/html/index.html) dates from 1996: a system states its policy, and a stranger's program brings the proof. Hardly anyone could afford the proof. For the seL4 operating system kernel in 2009, it [took about 20 person-years](https://www.sigops.org/s/conferences/sosp/2009/papers/klein-sosp09.pdf) for 8,700 lines of C.

Two things changed. This year, LLM agents [proved](https://arxiv.org/abs/2607.26306) that 35 production contracts follow their specifications; the nine hardest took six to 35 hours each, on two subscriptions of $200 a month. And agents now write more code than people review: in a [study of 33,596 pull requests by agents](https://arxiv.org/abs/2605.02273), 84% show no recorded review by a person.

Proofs became cheap while review became scarce. What was missing is the form: a rule and its environment, published where every developer can pick them up. Platforms publish rules under their ENS name or domain, and anyone can add proofs. An [indexer](https://github.com/ethotype/indexer), which anybody can run, helps to find them. It can omit a proof but can't make a false one pass.

## What this could enable

- **One form for a whole market.** If 20 lending markets ask for the same rule, a token developer proves it once.
- **Listings without a queue.** 0x gets [dozens of requests](https://0x.org/post/uniswap-v4-hooks-were-a-mistake) a month to review hooks, the contracts that run inside a Uniswap trade. One flaw behind the [$11 million Cork hack](https://dedaub.com/blog/the-11m-cork-protocol-hack-a-critical-lesson-in-uniswap-v4-hook-security/) was a hook function that anybody could call. The rule `dex.winterlock.app/manager-only-entry` excludes that, and it is proved for a [hook on mainnet](https://etherscan.io/address/0x57991106cb7aa27e2771beda0d6522f68524a888).
- **Wallets that work with any smart account.** A draft standard for wallets, [ERC-7902](https://eips.ethereum.org/EIPS/eip-7902), relies on a shortlist of audited account contracts. A wallet could accept every account that proves what matters, for example that nobody is paid without the owner's signature.
- **Code outside Ethereum.** Only the environment changes. With an exact model of a plugin system, a rule could say that a spell checker never sends your text anywhere.

**If you maintain an allowlist: what would you print on the form?**

[Published rules, environments and proofs](https://ethotype.eth.limo/#explore), [the definition in Lean](https://github.com/ethotype/protocol), [commands to try](https://github.com/johba37/proof-carrying-contracts).
