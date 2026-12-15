// Made-up members, reviews and lists. Painting ids are Wikidata QIDs of the
// paintings the loader fetches (Goya), so the mocks line up with the real catalogue.
// Delete this file once the backend has ratings, reviews and lists.
import type { Friend, PaintingList, Review } from "../types";

export const people = {
  maya: { handle: "maya.k", avatarColor: "#6b5b8a" },
  jonas: { handle: "jonas", avatarColor: "#3f6e73" },
  ines: { handle: "ines.r", avatarColor: "#7a5a3c" },
  theo: { handle: "theo_paints", avatarColor: "#4d5f86" },
  sam: { handle: "samwanders", avatarColor: "#5e7350" },
} satisfies Record<string, Friend>;

/** The signed-in viewer, until auth returns a real profile. */
export const me: Friend = { handle: "you", avatarColor: "#8a6d3b" };

export const reviewsByPainting: Record<string, Review[]> = {
  "Q1091086": [
    {
      id: "r1",
      friend: { handle: "maya.k", avatarColor: "#6b5b8a" },
      rating: 4.5,
      seenInPerson: true,
      text: "Stood in front of it for twenty minutes. The reproduction doesn’t prepare you for how black the darkness is.",
    },
    {
      id: "r2",
      friend: { handle: "jonas", avatarColor: "#3f6e73" },
      rating: 4,
      seenInPerson: false,
      text: "Better next to the rest of his war pictures. Alone it shocks; together it’s an argument.",
    },
  ],
  "Q920030": [
    {
      id: "r3",
      friend: { handle: "jonas", avatarColor: "#3f6e73" },
      rating: 4,
      seenInPerson: true,
      text: "A royal family portrait that quietly mocks its sitters. Look at the faces, not the uniforms.",
    },
  ],
};

// Reviews from members the viewer doesn't follow.
export const popularReviewsByPainting: Record<string, Review[]> = {
  "Q1091086": [
    {
      id: "p1",
      friend: people.ines,
      rating: 5,
      seenInPerson: true,
      text: "Go on a grey morning when the room is empty. The painting does the rest.",
    },
    {
      id: "p2",
      friend: people.theo,
      rating: 3.5,
      seenInPerson: false,
      text: "Striking, but I understand it better in the context of the whole series than as one canvas.",
    },
  ],
  "Q152867": [
    {
      id: "p3",
      friend: people.sam,
      rating: 4.5,
      seenInPerson: true,
      text: "The skin is a few dozen brushstrokes and it still glows.",
    },
  ],
};

// Public lists made by members.
export const publicLists: PaintingList[] = [
  { id: "l1", name: "Goya, after dark", owner: people.maya, paintingIds: ["Q1091086", "Q152867", "Q1150997"] },
  { id: "l2", name: "Worth the trip to Madrid", owner: people.ines, paintingIds: ["Q1091086", "Q1150997", "Q152867"] },
  { id: "l3", name: "Portraits that aren't polite", owner: people.theo, paintingIds: ["Q920030", "Q500936", "Q1091086"] },
  { id: "l4", name: "War, one afternoon", owner: people.sam, paintingIds: ["Q2983399"] },
];

// The viewer's own lists.
export const myLists: PaintingList[] = [
  { id: "m1", name: "Madrid trip, spring", owner: me, paintingIds: ["Q2983399"] },
  { id: "m2", name: "Nudes and portraits", owner: me, paintingIds: ["Q152867"] },
];
