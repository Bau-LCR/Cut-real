# Qt Real 2 — Multiplayer chess

## Implemented foundation

- Independent rules module in `src/games/chess/MultiplayerRules.ts`; it does not import or modify `chess.js` or the Stockfish 19 single-player worker.
- 4-player 14×14 cross footprint and polygon masks for 3, 5 and 6 seats.
- Per-seat king, queen, rook, bishop, knight and pawn deployment; no overlapping initial squares.
- Sliding, knight, king and pawn movement; captures; king-in-check filtering; king capture/checkmate/stalemate elimination; clockwise turn rotation; automatic queen promotion at the far rank.
- A deterministic local Moisés evaluator considers material, centrality and immediate captures by each active opponent. This is a separate heuristic engine, not Stockfish and not yet comparable to the full single-player engine.
- Multiplayer room UI with six-letter uppercase codes, creator-hosted rooms, 3–6 capacity, optional Moisés seat, presence, broadcast state and host-side move validation.
- WebRTC data-channel negotiation is scaffolded with public STUN. Supabase Realtime is used for discovery/signaling/fallback state and presence; it does not run chess calculations.

## Rules profile

The 3-, 5- and 6-seat polygon footprints and the 4-seat cross footprint are Qt Real house variants. They are not claimed to be a universal tournament standard: multi-player chess has several competing board/rule families, especially beyond three and four players. Pawns advance toward the board interior, promote after crossing to the far side, and each king is eliminated on capture or when its side has no legal move. Remaining seats continue in clockwise order. Castling, en passant and repetition/50-move draw rules are not implemented yet.

## Important operational limitations

- WebRTC currently configures STUN only. Some NAT/firewall combinations require a TURN relay; no paid TURN service or credentials are bundled.
- The current room transport is Realtime Broadcast/Presence with a peer data-channel path for state delivery. The host remains the validator, but full peer reconnection, candidate buffering, reconnect/resume, and multi-client fault-injection tests remain to be completed.
- A room is ephemeral and is not written to the database. Multiplayer results are not yet persisted to the top-10 ranking.
- The Moisés multi-player evaluator is a tactical heuristic and needs deeper multi-opponent search, benchmark positions, and playtesting before it can be described as tournament-strength.
- The board UI is functional but the 25×25 polygon boards need dedicated responsive zoom/pan controls and accessibility review.
- Initial profile setup in Single Player still needs to be unified with the new photo field; the persistent profile editor is available in Settings.

## Verification

The rules unit tests cover board uniqueness, seat setup, clockwise turn advancement and out-of-turn rejection. Browser/device/WebRTC integration testing still requires at least two authenticated devices on different networks.
