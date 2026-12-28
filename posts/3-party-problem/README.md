# The 3 party problem

You trust a platform. **How much of that trust should an extension developer inherit?**

You click *Deposit* on a lending platform you know. That same click runs code from a token developer you've never heard of.

On Morpho Blue, anyone can create a market for a new token. One assumption about that token lives in a [Solidity comment](https://github.com/morpho-org/morpho-blue/blob/019087435a57416792e0d6f074f65ca01c394a90/src/interfaces/IMorpho.sol#L104-L128).

> The token should not re-enter Morpho on `transfer` nor `transferFrom`.

Market creation doesn't check this. You, the depositor, carry the risk.

## The same problem elsewhere

A browser extension checks your spelling. Does your draft leave your laptop? You let a photo app crop a picture. Does it keep a copy?

Granting access leaves those questions unanswered. The same problem arises whenever a platform lets others extend what it does.

**The platform sets the rules, an independent developer writes the code, and you live with the consequences.**

## A certificate of behaviour

In simple cases, a developer can produce a **certificate of behaviour** linking one precise promise to the exact code, with a mathematical proof anyone can check.

Whole apps and browser extensions are too complex for our tool today. Morpho's question is within reach.

For DAI and WETH9 we proved `quiet-transfer`. Neither transfer function can start a call or create a contract, so neither can call back into Morpho.

DAI on Ethereum mainnet, output shortened.

```console
$ ethotype check lending.winterlock.app/quiet-transfer 0x6B175474E89094C44Da98b954EedeAC495271d0F
Reading the contract from Ethereum…
Looking for a published proof…
Checking the proof with Lean…
PASS
```

PASS rules out that callback. Who can mint DAI is a separate question.

## What the three parties share

If 20 lending markets share one rule for 500 tokens, **500 proofs could serve 10,000 integration decisions.**

[Ethotype](https://github.com/ethotype/format) is an open protocol for publishing, finding and checking these certificates.

1. **The asker** publishes the **rule** its platform relies on.
2. **The builder**, or anyone else, publishes a **proof** for the exact bytecode.
3. **The user** chooses the rule. Their wallet reads the bytecode from Ethereum and checks the proof locally.

![The asker publishes a rule, the builder or anybody else publishes a proof, and the user checks both against the bytes on Ethereum](three-parties.png)

You can trust the platform to choose the rule without taking the developer's word that the code follows it. You still rely on the EVM model, checker and Ethereum node.

## How it works

In Lean 4, a proof is data. The [kernel](https://lean-lang.org/doc/reference/latest/Elaboration-and-Compilation/) checks whether it proves a given statement.

- **A rule** takes runtime bytecode and, if needed, parameters such as a signer's address. Its ID is a hash that covers both the rule and its model of how the EVM executes code.
- **A proof** names the rule and the SHA-256 hash of the bytecode. Deployments with identical bytes can reuse the proof. If the rule depends on configuration, the verdict can differ between deployments.
- **The checker** constructs the statement from the chosen rule, the bytecode it reads and any parameters. The proof's author can't substitute a different question.

PASS means proved. FAIL means the opposite is proved. Otherwise the answer is UNKNOWN. A warning about the model or its fork coverage can also make a verdict UNKNOWN.

Both contracts accept both keys together. Are those keys necessary and sufficient?

```solidity
return phone && laptop;             // PASS
return (phone && laptop) || admin;  // FAIL
```

Producing proofs is becoming practical. Language model agents [proved](https://arxiv.org/abs/2607.26306) that the bytecode of 35 production contracts, including core contracts of Safe, Morpho, Compound and Uniswap, follows a specification.

DAI's 195-byte proof block references several megabytes of reusable theorems built on [Blanc](https://github.com/skbaek/blanc) and the [Jaune](https://github.com/skbaek/jaune) EVM model. With dependencies cached, the check took four seconds here.

Publish by pointing an ENS name or DNSSEC domain to an IPFS document. An [indexer](https://github.com/ethotype/indexer), which anybody can run, can omit a proof but can't make a false one pass.

## Where else could this help?

**Uniswap v4 hooks.** [0x](https://0x.org/post/uniswap-v4-hooks-were-a-mistake) gets dozens of requests to review hooks every month. It classified just 19.4% of 84,163 hooks across six chains as safe. [Uniswap Labs](https://developers.uniswap.org/hook-allowlist) reviews hooks for its own routing. Which checks could they share?

When Cork Protocol [lost about $11 million](https://dedaub.com/blog/the-11m-cork-protocol-hack-a-critical-lesson-in-uniswap-v4-hook-security/), one flaw was a `beforeSwap` that anybody could call. Under `dex.winterlock.app/manager-only-entry`, only the named pool manager can make a callback succeed. It's proved for [WETHHook](https://etherscan.io/address/0x57991106cb7aa27e2771beda0d6522f68524a888) with Uniswap's mainnet pool manager.

**Smart accounts.** Draft [ERC-7902](https://eips.ethereum.org/EIPS/eip-7902) requires wallets to maintain a shortlist of audited implementations for [EIP-7702](https://eips.ethereum.org/EIPS/eip-7702) delegation. Could a future revision express some admission criteria as rules? One such rule, no payment without the signer's signature, is proved for a 117-byte demo account.

## Prior work

In [Necula and Lee's 1996 work on proof-carrying code](https://www.usenix.org/legacy/publications/library/proceedings/osdi96/full_papers/necula/html/index.html), an operating system sets a safety policy and checks the proof that comes with a binary. Here the operating system is both asker and user.

[Proof-Carrying Smart Contracts](https://www.paulgazzillo.com/papers/wtsc18.pdf) lets validators check upgrades, and [Theorem-Carrying Transactions](https://arxiv.org/abs/2408.06478) lets each transaction carry a theorem that is checked before it runs. [ERC-7512](https://eips.ethereum.org/EIPS/eip-7512), a draft for audit reports on chain, and the [Ethereum Attestation Service](https://github.com/ethereum-attestation-service/eas-contracts) record who vouches for something. [Certora](https://docs.certora.com/en/latest/docs/user-guide/index.html), [Kontrol](https://github.com/runtimeverification/kontrol) and [Halmos](https://github.com/a16z/halmos) help a team to verify its own properties.

## Open questions

1. **Who decides that a rule says what people think it says?** Jaune's author had agents write proofs about eight deployed contracts and [found](https://arxiv.org/abs/2610.19764) that "the bottleneck was not writing proofs but knowing that their statements mean what they should".
2. **How do askers end up with the same rule?** Two rules that differ in one definition need two proofs.
3. **What should survive a fork?** A fork that changes the model means new rules and proofs, also for code that never uses the change. And who should say which model describes a fork? Today it is the rule's publisher or the protocol's own name, `ethotype.eth`.

[Published rules and proofs](https://ethotype.eth.limo), [introduction with commands to try](https://github.com/johba37/proof-carrying-contracts).

If you maintain an allowlist: which sentence does it stand for?
