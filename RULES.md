# Loup Garou: rules of the round

Decided 2026-12-11 in the grill-me interview. AGENTS.md points here; any
rule change is made in this file and logged in AGENTS.md.

The server is the only authority: it decides roles, phases, allowed moves,
votes and the result. A client only sends intentions; the server validates
every one of them and ignores or refuses anything not allowed in the current
phase.

## Lobby

- Exactly four seats. The creator is the host. A fifth join attempt is
  refused with "Salle complète (4/4)".
- Before the round starts, a disconnected player frees their seat.
- The host starts the round only when four players are present.

## Locations

Four night locations around the square: Well, Forge, Chapel, Mill (shown in
French in the UI). Each player always has a current location; at the start
each seat stands at a different location (seat 1 Well, seat 2 Forge...).

## Night, part 1: hiding

- Every living player secretly picks a location for the night.
- Nobody sees the other characters during the night: each player only sees
  their own character.
- Ends when all four have picked, or when the host skips the disconnected
  players (see "Host skip" below). A skipped player stays at their current
  location.

## Night, part 2: the hunt

- Only the werewolf acts: they see where every player is hiding and pick one
  villager as the victim. Villagers wait.
- Ends when the werewolf picks, or when the host skips a disconnected
  werewolf; then the server picks a random villager.

## Dawn: the clues

- Everyone sees who was killed and the location where the body was found.
- Each surviving player privately learns who else was at their own location
  when night fell.
- Players who were at the werewolf's location see that the werewolf left
  during the night if the victim was somewhere else.
- Villagers who were at the victim's location (other than the victim)
  witnessed the murder: they learn who the werewolf is. The werewolf saw all
  hiding spots before choosing, so they normally avoid this.
- The victim's role is not revealed (it is always a villager).

Example: Alice (werewolf) and Bruno hide at the Well, Chloe hides alone at
the Forge, Dario hides alone at the Chapel. Alice kills Chloe. At dawn the
body is at the Forge; Bruno learns he was with Alice and that Alice left
during the night; Dario learns he was alone.

## Day: discussion and vote

- Discussion happens on Discord, outside the game.
- Living players may move between locations; during the day everyone sees
  everyone.
- Each living player casts one final vote for another living player (no
  self-vote, no change, no second vote). Everyone sees how many votes are
  cast, nobody sees who voted for whom before the verdict.
- Ends when all living players have voted, or when the host skips the
  disconnected voters; a skipped vote counts as an abstention.

## Verdict

- The single most-voted player is eliminated.
  - The werewolf is eliminated: villagers win.
  - A villager is eliminated: the werewolf wins (one werewolf against one
    villager left).
- A tie for the most votes (including no vote at all): draw.
- The verdict reveals every role, every night location, the victim choice and
  every vote. The round is over.

## The dead player

- Blind spectator: still sees the public scene, cannot vote, and receives no
  hidden information (no roles, no other player's clues) before the verdict.
- House rule on Discord: the dead stay silent.

## Disconnection during the round

- The seat is kept. Reopening the game in the same browser (fictional session
  token stored locally) restores the player, their role and their view.
- The round waits for them; the host can skip them (see "Host skip").
- If the host is disconnected, the next connected player in seat order gets
  the host controls.

## Host skip

- The host can end the current step early only when every player who still
  has to act is disconnected. The skip button is hidden otherwise, and the
  server refuses a skip request while a connected player still has to act.
- Why: a host who is a villager must not be able to cut the werewolf's hunt
  short and turn the kill into a random one. Connected but slow players are
  hurried along on Discord, like at a real table.

## What each player can see

| Phase | Villager | Werewolf | Dead player |
|---|---|---|---|
| Lobby | seats, names | same | - |
| Night 1 | own role, own character | own role, own character | - |
| Night 2 | waiting screen | every hiding spot, victim choice | - |
| Dawn | victim, body location, own clues | same as a villager | victim, body location |
| Day | everyone's position, vote count | same | same, cannot vote |
| Verdict | everything | everything | everything |
