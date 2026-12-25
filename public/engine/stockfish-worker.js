/* Pinned Stockfish 19 lite single-threaded browser worker.
   The engine and matching WASM are fetched from the same versioned CDN directory. */
const STOCKFISH_BASE = 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/';
self.Module = {
  locateFile(path) {
    return new URL(path, STOCKFISH_BASE).toString();
  },
};
importScripts(STOCKFISH_BASE + 'stockfish-19-lite-single.js');
