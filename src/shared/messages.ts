// Every error text the server can send to a player, in French.
// The server only sends texts from this list, so the client can show them as is.

export const MESSAGES = {
  roomFull: "Salle complète (4/4)",
  roomNotFound: "Code de salle inconnu.",
  nameRequired: "Choisis un nom (1 à 16 caractères).",
  notInRoom: "Tu n'es dans aucune salle.",
  notHost: "Seul l'hôte peut faire ça.",
  needFourPlayers: "Il faut quatre joueurs pour lancer la partie.",
  wrongPhase: "Ce n'est pas le moment de faire ça.",
  unknownLocation: "Ce lieu n'existe pas.",
  alreadyDone: "Tu as déjà choisi.",
  deadCannotAct: "Les morts ne peuvent plus agir.",
  invalidVictim: "Cette victime n'est pas possible.",
  invalidVote: "Ce vote n'est pas possible.",
  discussionInProgress: "Le vote s’ouvre après la discussion.",
  cannotSkip: "Impossible de passer : un joueur connecté doit encore agir.",
  notWerewolf: "Seul le loup-garou peut chasser.",
  alreadyInRoom: "Tu es déjà dans une salle.",
  invalidRequest: "Demande invalide.",
  seatTaken: "Ta place a été reprise dans un autre onglet.",
} as const;

export type MessageKey = keyof typeof MESSAGES;
