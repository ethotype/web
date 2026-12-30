# The 3 party problem

You trust a platform. **Do you also have to trust everyone who builds on it?**

You click *Deposit* on a lending platform you know. That same click runs code from a token developer you've never heard of. Maybe an AI agent wrote it, and nobody has ever read it.

Take Morpho Blue, a lending protocol. We're not connected to them, it's just a good example. Anyone can create a market there for a new token. One assumption about that token lives in a [Solidity comment](https://github.com/morpho-org/morpho-blue/blob/019087435a57416792e0d6f074f65ca01c394a90/src/interfaces/IMorpho.sol#L104-L128).

> The token should not re-enter Morpho on `transfer` nor `transferFrom`.

Market creation doesn't check this. You, the depositor, carry the risk.

**The platform sets the rules, an independent developer writes the code, and you live with the consequences.** Browser extensions and app plugins have the same problem.

A platform has two answers today. It lets everyone in and leaves the risk with you, or it keeps an allowlist and reviews every developer by hand.

Today we're releasing [Ethotype](https://github.com/ethotype/protocol), an open protocol for a third answer. The platform publishes a rule instead of an allowlist, developers prove that their code keeps it, and nobody stands in between.

Here is how that works, one step at a time.

## Step 1: The platform writes a rule

A comment leaves room for interpretation. A rule doesn't. Let's play the platform and turn Morpho's comment into a rule, `quiet-transfer`:

> While `transfer` or `transferFrom` runs, the token starts no call and creates no contract.

A token that calls nobody can't call back into Morpho.

## Step 2: The platform fixes the environment

What code does depends on the machine that runs it. So the rule comes with an exact description of that machine, here the [Jaune](https://github.com/skbaek/jaune) model of the EVM. Both are written in Lean, a language for mathematical proofs.

Rule and environment together get one ID, a hash. If either changes, so does the ID.

## Step 3: The developer gets a form

So far, no developer has been involved. What's left is a form with two blanks: the contract and the proof.

![One form in three steps. The platform fills in the rule and the environment. The developer adds the contract and the proof. You check it.](certificate.png)

The tool prints this form for any published rule:

```console
$ ethotype prove lending.winterlock.app/quiet-transfer MyToken.hex
```

It creates a file with the finished sentence about this one contract. The proof goes after `by`:

```lean
theorem MyToken.quiet_transfer : QuietTransfer MyToken.code := by
```

## Step 4: An LLM fills it in

An agent writes a proof, runs the command again, reads the error and improves the proof until Lean accepts it.

You don't have to trust the agent. If it makes something up, Lean rejects it. If the token does call somebody during a transfer, no proof can exist, however clever the agent is.

## Step 5: You check it

The certificate for DAI is already public. Output shortened:

```console
$ ethotype check lending.winterlock.app/quiet-transfer 0x6B175474E89094C44Da98b954EedeAC495271d0F
Reading the contract from Ethereum…
Looking for a published proof…
Checking the proof with Lean…
PASS
```

Your computer reads the bytecode from Ethereum, puts it into the rule and lets Lean check the proof. The first time takes longer, because it also downloads Lean and the EVM description from Step 2. After that, a check takes about four seconds.

This is more than a test or an audit. A test tries some cases, and the proof covers every input. An audit reads the source, and the proof is about the exact bytes that run.

In practice you'd never type that command. Your wallet or the platform runs the same check before it shows you the *Deposit* button. Nobody had to review the token first.

So do you have to trust the token developer? **For this promise, no.** You trust the platform to choose the right rule, and you rely on the EVM description, the checker and your Ethereum node.

## Why now?

**Agents write more code than people can review.** In a [study of 33,596 pull requests by agents](https://arxiv.org/abs/2605.02273) on GitHub, 84% show no recorded review by a person.

An agent could deliver its program together with a certificate, and your device would check it before running anything.

The idea isn't new. [Proof-carrying code](https://www.usenix.org/legacy/publications/library/proceedings/osdi96/full_papers/necula/html/index.html) dates from 1996: a system states its policy, and a stranger's program brings the proof. But hardly anyone could afford the proof. For the seL4 operating system kernel in 2009, it [took about 20 person-years](https://www.sigops.org/s/conferences/sosp/2009/papers/klein-sosp09.pdf) for 8,700 lines of C.

This year, LLM agents [proved](https://arxiv.org/abs/2607.26306) that 35 production contracts follow their specifications. The nine hardest took six to 35 hours each, on two subscriptions of $200 a month. For Morpho Blue, the first prompt was enough.

Now that a proof is affordable, what's missing is the form: a rule and its environment, published where every developer can pick them up. That's what Ethotype is for. Platforms publish rules under their ENS name or domain, and anyone can add proofs. An [indexer](https://github.com/ethotype/indexer), which anybody can run, helps to find them. It can omit a proof but can't make a false one pass.

## What this could enable

**One form for a whole market.** If 20 lending markets ask for the same rule, a token developer fills in one form instead of convincing 20 teams. For 500 tokens, 500 proofs could serve 10,000 integrations.

**Listings without a queue.** Hooks are contracts that run inside a Uniswap trade. 0x gets [dozens of requests](https://0x.org/post/uniswap-v4-hooks-were-a-mistake) to review them every month. A hook could arrive with its certificate instead. One flaw behind the [$11 million Cork hack](https://dedaub.com/blog/the-11m-cork-protocol-hack-a-critical-lesson-in-uniswap-v4-hook-security/) was a hook function that anybody could call. The rule `dex.winterlock.app/manager-only-entry` excludes that, and it's proved for a [hook on mainnet](https://etherscan.io/address/0x57991106cb7aa27e2771beda0d6522f68524a888).

**Wallets that work with any smart account.** A draft standard for wallets, [ERC-7902](https://eips.ethereum.org/EIPS/eip-7902), relies on a shortlist of audited account contracts. A wallet could instead accept every account that proves what matters, for example that nobody is paid without the owner's signature.

**Extensions outside Ethereum.** Only the environment changes. With an exact model of a plugin system, the rule could say: this spell checker never sends your text anywhere. Contracts come first because they're small and public, and their machine is precisely specified.

Platforms could stop approving developers and start publishing rules. **If you maintain an allowlist: what would you print on the form?** Tell us in the replies, or [open an issue](https://github.com/ethotype/protocol/issues).

[Published rules, environments and proofs](https://ethotype.eth.limo/#explore), [introduction with commands to try](https://github.com/johba37/proof-carrying-contracts).
