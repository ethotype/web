# Ethotype on the web

The page and the proof explorer of [Ethotype](https://www.npmjs.com/package/ethotype), an open protocol for contracts with proven behaviour. Static files, no build and no server.

```sh
git clone https://github.com/ethotype/web && cd web
python3 -m http.server
```

- `read.js` goes from a name to its proofs: ENS or DNS, then IPFS. It has no dependencies, so you can use it in your own explorer.
- `app.js` and `index.html` are the pages.
- `data.json` has the names the explorer starts with.

[MIT](LICENSE). The fonts have [their own licence](fonts/LICENSE.txt).
