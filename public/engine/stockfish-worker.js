/* Stockfish 19 Lite is served from this same directory; no runtime CDN/network request. */
self.Module = {
  locateFile(path) {
    return new URL(path, self.location.href).toString();
  },
};
importScripts('./stockfish-19-lite-single.js');