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

## How it works

Follow that DAI check through the three parties.

![The asker publishes a rule, the builder or anybody else publishes a proof, and the user checks both against the bytes on Ethereum](three-parties.png)

1. **The asker turns the comment into a rule.** Here that's `quiet-transfer`, written in the proof language Lean 4: while `transfer` or `transferFrom` runs, no instruction starts a call or creates a contract, whoever the caller is and whatever the state. The rule's ID is a hash that also covers its model of the EVM, so nobody can change the promise unnoticed.
2. **The builder proves the rule for the exact bytecode.** Anyone else can do it too, and you don't have to know them. DAI's proof is only 195 bytes, because it builds on shared theorems from [Blanc](https://github.com/skbaek/blanc) and the [Jaune](https://github.com/skbaek/jaune) EVM model.
3. **The user checks it.** Your wallet or command line reads the bytecode at DAI's address and puts it into the rule. That gives the sentence to prove. [Lean's kernel](https://lean-lang.org/doc/reference/latest/Elaboration-and-Compilation/) then checks whether the proof proves exactly this sentence, so a proof of something easier doesn't pass. For DAI this took four seconds here.

Now take a token that notifies the recipient with a call during a transfer. Its developer can promise whatever they like, but a proof of `quiet-transfer` can't exist. If somebody proves the opposite, the check says FAIL. Until then it says UNKNOWN.

So how much trust does the token developer inherit? For this promise, none. You trust the platform to choose the right rule, and you rely on the EVM model, the checker and your Ethereum node.

## One proof for every platform

DAI's proof isn't tied to one lending market. If 20 markets share one rule for 500 tokens, **500 proofs could serve 10,000 integration decisions.**

Producing that many is becoming practical. Language model agents [proved](https://arxiv.org/abs/2607.26306) that the bytecode of 35 production contracts, including core contracts of Safe, Morpho, Compound and Uniswap, follows a specification.

[Ethotype](https://github.com/ethotype/format) is an open protocol for publishing, finding and checking these certificates. To publish, you point an ENS name or DNSSEC domain to an IPFS document. An [indexer](https://github.com/ethotype/indexer), which anybody can run, helps others to find it. It can omit a proof but can't make a false one pass.

## Where else could this help?

**Uniswap v4 hooks.** [0x](https://0x.org/post/uniswap-v4-hooks-were-a-mistake) gets dozens of requests to review hooks every month. It classified just 19.4% of 84,163 hooks across six chains as safe. [Uniswap Labs](https://developers.uniswap.org/hook-allowlist) reviews hooks for its own routing. Which checks could they share?

When Cork Protocol [lost about $11 million](https://dedaub.com/blog/the-11m-cork-protocol-hack-a-critical-lesson-in-uniswap-v4-hook-security/), one flaw was a `beforeSwap` that anybody could call. Under `dex.winterlock.app/manager-only-entry`, only the named pool manager can make a callback succeed. It's proved for [WETHHook](https://etherscan.io/address/0x57991106cb7aa27e2771beda0d6522f68524a888) with Uniswap's mainnet pool manager.

**Smart accounts.** With [EIP-7702](https://eips.ethereum.org/EIPS/eip-7702), an ordinary account can use the code of a contract. The draft standard [ERC-7902](https://eips.ethereum.org/EIPS/eip-7902) requires wallets to maintain a shortlist of audited implementations for this. Could a future revision express some admission criteria as rules? One such rule, no payment without the signer's signature, is proved for a 117-byte demo account.

[Published rules and proofs](https://ethotype.eth.limo), [introduction with commands to try](https://github.com/johba37/proof-carrying-contracts).

If you maintain an allowlist: which sentence does it stand for?
