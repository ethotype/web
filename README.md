# Ethotype on the web

The page and the proof explorer of [Ethotype](https://www.npmjs.com/package/ethotype), an open protocol for contracts with proven behaviour. Static files and no build.

```sh
git clone https://github.com/ethotype/web && cd web
python3 -m http.server
```

- `read.js` goes from a name to its proofs: ENS or DNS, then IPFS. It has no dependencies, so you can use it in your own explorer.
- `app.js` and `index.html` are the pages.
- `feed.js` puts proofs, rules and publishers in order. The [indexer](https://github.com/ethotype/indexer) uses the same file.
- `data.json` says which indexers the explorer asks, and has the names it starts with.

[MIT](LICENSE). The fonts have [their own licence](fonts/LICENSE.txt).
