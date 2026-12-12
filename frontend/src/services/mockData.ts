// Mock data taken from the CSVs in data/. Friends and reviews are made up.
// Delete this file once services/ calls the API.
import type { Artist, CatalogueStats, Museum, Painting, Review } from "../types";

const artists = {
  monet: { id: "550", fullName: "Claude Monet", nationality: "French", birth: 1840, death: 1926 },
  ensor: { id: "502", fullName: "James Ensor", nationality: "Belgian", birth: 1860, death: 1949 },
  luce: { id: "503", fullName: "Maximilien Luce", nationality: "French", birth: 1858, death: 1941 },
  mignon: { id: "615", fullName: "Abraham Mignon", nationality: "Dutch", birth: 1640, death: 1679 },
  adam: { id: "757", fullName: "Albrecht Adam", nationality: "German", birth: 1786, death: 1862 },
  ranson: { id: "858", fullName: "Paul Ranson", nationality: "French", birth: 1864, death: 1909 },
} satisfies Record<string, Artist>;

const museums = {
  nationalGallery: { id: "47", name: "National Gallery", city: "London", country: "UK" },
  rijksmuseum: { id: "43", name: "Rijksmuseum", city: "Amsterdam", country: "Netherlands" },
  orsay: { id: "49", name: "Musée d'Orsay", city: "Paris", country: "France" },
  hermitage: { id: "34", name: "The State Hermitage Museum", city: "Saint Petersburg", country: "Russia" },
} satisfies Record<string, Museum>;

export const paintings: Painting[] = [
  {
    id: "2608",
    name: "Water Lilies 13",
    artist: artists.monet,
    style: "Impressionism",
    subject: "Water Lilies",
    museum: museums.nationalGallery,
    tint: "#2c3532",
  },
  {
    id: "2040",
    name: "Bathing at La Grenouillère",
    artist: artists.monet,
    style: "Impressionism",
    subject: "Rivers/Lakes",
    museum: museums.nationalGallery,
    tint: "#3a4150",
  },
  {
    id: "2400",
    name: "The Beach at Trouville",
    artist: artists.monet,
    style: "Impressionism",
    museum: museums.nationalGallery,
    tint: "#2b2f36",
  },
  {
    id: "160268",
    name: "The Overturned Bouquet",
    artist: artists.mignon,
    style: "Baroque",
    subject: "Still-Life",
    museum: museums.rijksmuseum,
    tint: "#4b4440",
  },
  {
    id: "26480",
    name: "The Intrigue",
    artist: artists.ensor,
    style: "Expressionism",
    tint: "#33302a",
  },
  {
    id: "133971",
    name: "A Street in Paris in May 1871",
    artist: artists.luce,
    style: "Post-Impressionism",
    museum: museums.orsay,
    tint: "#2a3331",
  },
  {
    id: "129537",
    name: "Irises and Large Yellow and Purple Flowers",
    artist: artists.ranson,
    style: "Nabi",
    tint: "#47394a",
  },
  {
    id: "23448",
    name: "Horses at the Porch",
    artist: artists.adam,
    style: "Baroque",
    subject: "Horses",
    museum: museums.hermitage,
    tint: "#352b2e",
  },
];

export const reviewsByPainting: Record<string, Review[]> = {
  "2608": [
    {
      id: "r1",
      friend: { handle: "maya.k", avatarColor: "#6b5b8a" },
      rating: 4.5,
      seenInPerson: true,
      text: "Stood in front of it for twenty minutes. The reproduction doesn’t prepare you for how much violet is in the water.",
    },
    {
      id: "r2",
      friend: { handle: "jonas", avatarColor: "#3f6e73" },
      rating: 4,
      seenInPerson: false,
      text: "Better as a series. Seen alone it’s pretty; seen next to 12 and 14 it’s about time passing.",
    },
  ],
  "160268": [
    {
      id: "r3",
      friend: { handle: "jonas", avatarColor: "#3f6e73" },
      rating: 4,
      seenInPerson: true,
      text: "A still life that refuses to sit still. The tipped vase is the whole joke.",
    },
  ],
};

// Row counts of data/work.csv, artist.csv and museum.csv.
export const catalogueStats: CatalogueStats = {
  paintings: 14776,
  artists: 421,
  museums: 57,
};
