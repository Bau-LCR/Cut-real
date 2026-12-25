# Qt Real 2 — Multiplayer chess

## Implemented foundation

- Independent rules module in `src/games/chess/MultiplayerRules.ts`; it does not import or modify `chess.js` or the Stockfish 19 single-player worker.
- 4-player 14×14 cross footprint and separate triangular, pentagonal and hexagonal house-board masks for 3, 5 and 6 seats; these are not exact copies of every published commercial/variant board.
- Per-seat king, queen, rook, bishop, knight and pawn deployment; no overlapping initial squares.
- Sliding, knight, king and pawn movement; captures; king-in-check filtering; king capture/checkmate/stalemate elimination; clockwise turn rotation; automatic queen promotion at the far rank.
- A deterministic local Moisés evaluator considers material, centrality and immediate captures by each active opponent. This is a separate heuristic engine, not Stockfish and not yet comparable to the full single-player engine.
- Multiplayer room UI with six-letter uppercase codes, creator-hosted rooms, 3–6 capacity, optional Moisés seat, presence, broadcast state and host-side move validation.
- WebRTC data-channel negotiation is scaffolded with public STUN. Supabase Realtime is used for discovery/signaling/fallback state and presence; it does not run chess calculations.

## Rules profile

The 3-, 5- and 6-seat polygon footprints and the 4-seat cross footprint are Qt Real house variants. They are not claimed to be a universal tournament standard: multi-player chess has several competing board/rule families, especially beyond three and four players. Pawns advance toward the board interior, promote after crossing to the far side, and each king is eliminated on capture or when its side has no legal move. Remaining seats continue in clockwise order. Castling, en passant and repetition/50-move draw rules are not implemented yet.

## Research references and compatibility

The reference study confirms that there is no single official ruleset shared by all multiplayer chess variants:

- 3 players: Green Chess describes a three-part board with special center movement and elimination rules: https://greenchess.net/en/rules.php?v=three-player . Triple S also documents the three-player board's center/rosette and moat interactions: https://www.youtube.com/watch?v=_LwSsqFrlvQ . The current Qt Real three-seat polygon is a separate house layout; it does **not** yet reproduce those special center transitions.
- 4 players: Chess.com documents teams and free-for-all rules, clockwise turns, checkmate and elimination: https://support.chess.com/en/articles/8614233-4-player-chess-4pc . The familiar 14×14 cross footprint is also documented at https://japanesechess.net/guide/four-player-chess/rules/ . Qt Real uses this cross footprint, with its own free-for-all elimination policy.
- 5 players: published layouts differ. Stronghold is one 18×18 five-army design with a central fifth army: https://4playerchess.plus/boards/stronghold-18 . Qt Real's current five-seat pentagonal board is a house variant, not a reproduction of Stronghold.
- 6 players: Chexs is a hex-cell family with 217 cells for a side-length-nine board: https://en.wikipedia.org/wiki/Hexagonal_chess . Other six-seat layouts also exist: https://4playerchess.plus/boards . Qt Real currently uses a square-lattice hexagonal mask, not the exact Chexs hex-cell geometry.

## Important operational limitations

- WebRTC currently configures STUN only. Some NAT/firewall combinations require a TURN relay; no paid TURN service or credentials are bundled.
- The current room transport uses authenticated private Realtime Broadcast/Presence channels with a peer data-channel path for state delivery. The host remains the validator, but full peer reconnection, candidate buffering, reconnect/resume, and multi-client fault-injection tests remain to be completed. Aggregate results are submitted by each authenticated client; because there is no trusted game server, this statistic path is idempotent but not cryptographically fraud-proof.
- A room and its board/move history are ephemeral and are not written to the database. Only aggregate multiplayer results are persisted (games, wins, losses and wins in games where Moisés participated); an idempotent receipt prevents the same participant/match from being counted twice. Abandoned rooms do not award wins.
- The Moisés multi-player evaluator is a deterministic one-ply tactical heuristic (material, centrality and opponent exposure) and needs deeper multi-opponent search, benchmark positions, and playtesting before it can be described as tournament-strength.
- The board UI is functional but the 25×25 polygon boards need dedicated responsive zoom/pan controls and accessibility review.
- Initial profile setup in Single Player still needs to be unified with the new photo field; the persistent profile editor is available in Settings.

## Verification

The rules unit tests cover board uniqueness, seat setup, clockwise turn advancement and out-of-turn rejection. Browser/device/WebRTC integration testing still requires at least two authenticated devices on different networks.
