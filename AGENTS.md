# Loup Garou

## Context

Loup Garou is an original browser game for four friends: a social deduction
"murder mystery" set on a small low-poly village square at night. One player
is secretly the werewolf, the other three are villagers. The werewolf kills a
villager during the night; at dawn the survivors find the body, compare what
they saw, argue on Discord, then vote in the game. The verdict ends the round
and reveals every role.

Audience: a fixed group of four friends who already talk on Discord.
Why: play one quick, tense round together without cards or a game master.

## MVP features (observable behaviour)

- A player creates a room and gets a short room code to share.
- Three other players join with that code from their own browsers; a fifth
  player is refused with a clear message.
- When four players are in the room, the host starts the round. The server
  secretly assigns one werewolf and three villagers; each browser only learns
  its own player's role.
- One night, one dawn, one vote, one verdict, following the rules below.
- The village square shows a few clickable locations; characters move between
  them in 3D.
- The verdict screen reveals all roles, night locations, the victim choice and
  every vote.

## Non-goals (do not propose unless asked)

- No in-game chat: discussion happens on Discord.
- No accounts, login, leaderboard or public matchmaking.
- No open world: one square, a handful of fixed locations.
- No chained rounds: one round per room; a new game means a new room.
- No extra roles (seer, witch, hunter...): one werewolf, three villagers.
- No persistence or database: everything lives in server memory.
- No copied assets, card art, role names or texts from commercial editions of
  the werewolf party game; all art is built from simple primitives.
