// Mock data taken from the CSVs in data/. Friends and reviews are made up.
// Delete this file once services/ calls the API.
import type { Artist, CatalogueStats, Friend, Museum, Painting, PaintingList, Review } from "../types";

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
    onDisplay: true,
    description:
      "Part of the Water Lilies series of around 250 canvases Monet painted over the last thirty years of his life, all of the pond he had dug and planted himself in his garden at Giverny. He painted outdoors and in a huge studio built for the purpose, returning to the same motif at different hours and seasons, and kept going even as cataracts clouded his vision, which is why the late canvases turn redder and looser. Fun fact: he cared so much about the motif that he employed a gardener whose job included rowing out to clean the lily pads.",
    tint: "#2c3532",
  },
  {
    id: "2040",
    name: "Bathing at La Grenouillère",
    artist: artists.monet,
    style: "Impressionism",
    subject: "Rivers/Lakes",
    museum: museums.nationalGallery,
    onDisplay: false,
    description:
      "Painted in 1869 at La Grenouillère, a floating café and bathing spot on the Seine near Bougival that was popular with Parisians on day trips. Monet worked side by side with his friend Renoir, both painting the same view in quick, broken strokes to catch light on moving water, an approach that would become central to Impressionism. He was nearly broke at the time and wrote to his friend Bazille that he had no money for paint or even bread. Fun fact: Monet saw these canvases as sketches for a large Salon painting, which he never finished.",
    tint: "#3a4150",
  },
  {
    id: "2400",
    name: "The Beach at Trouville",
    artist: artists.monet,
    style: "Impressionism",
    museum: museums.nationalGallery,
    onDisplay: true,
    description:
      "Painted in the summer of 1870 at the Normandy seaside resort of Trouville, where Monet spent his honeymoon with Camille Doncieux, who is likely one of the figures on the beach. He worked quickly in the open air, on a small canvas, with wind and sun on the sand. Weeks later the Franco-Prussian War broke out and he left for London. Fun fact: grains of real beach sand are stuck in the paint, blown onto the canvas while he worked.",
    tint: "#2b2f36",
  },
  {
    id: "160268",
    name: "The Overturned Bouquet",
    artist: artists.mignon,
    style: "Baroque",
    subject: "Still-Life",
    museum: museums.rijksmuseum,
    onDisplay: true,
    description:
      "Abraham Mignon trained with the still-life master Jan Davidsz. de Heem and worked in Utrecht, where flower pieces like this were luxury goods. These bouquets were usually composed in the studio from separate studies, combining flowers that bloom in different seasons and could never have stood in one vase. Fun fact: the tipped-over vase was a reminder of how quickly beauty passes, a common theme in Dutch still lifes.",
    tint: "#4b4440",
  },
  {
    id: "26480",
    name: "The Intrigue",
    artist: artists.ensor,
    style: "Expressionism",
    description:
      "Painted in 1890 in Ostend, where Ensor lived almost all his life above his family's shop, which sold seashells, curiosities and carnival masks. The masks became his signature: here a crowd of grotesque masked figures gossips around a couple, a mocking picture of bourgeois society. Critics and even fellow avant-garde artists rejected his work for years. Fun fact: Ensor was eventually made a baron by the King of Belgium, despite decades of mocking authority in paintings like this one.",
    tint: "#33302a",
  },
  {
    id: "133971",
    name: "A Street in Paris in May 1871",
    artist: artists.luce,
    style: "Post-Impressionism",
    museum: museums.orsay,
    onDisplay: true,
    description:
      "Maximilien Luce was a young man in Paris during the Paris Commune of 1871 and witnessed the \"Bloody Week\" in May, when government troops crushed the uprising and executed thousands. He painted this scene of bodies lying in a street decades later, around 1903–1905, from memory. Luce was a committed anarchist and was himself jailed in 1894 during a crackdown on anarchists. Fun fact: he made his name with the dotted technique of the Neo-Impressionists, but here he uses it for one of the darkest subjects of his career.",
    tint: "#2a3331",
  },
  {
    id: "129537",
    name: "Irises and Large Yellow and Purple Flowers",
    artist: artists.ranson,
    style: "Nabi",
    description:
      "Paul Ranson was a founding member of the Nabis, a group of young painters, including Bonnard and Vuillard, who met weekly at his studio, which they nicknamed the Temple. The Nabis favoured flat areas of colour and decorative patterns over realistic depth, and Ranson leaned especially towards curling, Art Nouveau-style plants, as in these irises. Fun fact: the Académie Ranson, the art school he and his wife France founded in 1908, kept teaching long after his death the following year.",
    tint: "#47394a",
  },
  {
    id: "23448",
    name: "Horses at the Porch",
    artist: artists.adam,
    style: "Baroque",
    subject: "Horses",
    museum: museums.hermitage,
    onDisplay: false,
    description:
      "Albrecht Adam made his career painting horses and battles, and in 1812 he followed Napoleon's army into Russia as an artist attached to Prince Eugène de Beauharnais, sketching the campaign as it happened. Back in Munich he spent years turning those sketches into paintings and prints, and horses remained the subject he was best known for. Fun fact: several of his sons also became painters, and together the Adam family specialised in horses and military scenes for most of the nineteenth century.",
    tint: "#352b2e",
  },
];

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

// Reviews from members the viewer doesn't follow.
export const popularReviewsByPainting: Record<string, Review[]> = {
  "2608": [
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
      text: "Beautiful, but I understand it better as wallpaper for a whole room than as one canvas.",
    },
  ],
  "2040": [
    {
      id: "p3",
      friend: people.sam,
      rating: 4.5,
      seenInPerson: true,
      text: "The water is a few dozen brushstrokes and it still moves.",
    },
  ],
};

// Public lists made by members.
export const publicLists: PaintingList[] = [
  { id: "l1", name: "Water, everywhere", owner: people.maya, paintingIds: ["2608", "2040", "2400"] },
  { id: "l2", name: "Worth the trip to London", owner: people.ines, paintingIds: ["2608", "2400", "2040"] },
  { id: "l3", name: "Flowers that aren't polite", owner: people.theo, paintingIds: ["160268", "129537", "2608"] },
  { id: "l4", name: "Paris, one afternoon", owner: people.sam, paintingIds: ["133971"] },
];

// The viewer's own lists.
export const myLists: PaintingList[] = [
  { id: "m1", name: "Paris trip, spring", owner: me, paintingIds: ["133971"] },
  { id: "m2", name: "Skies and water", owner: me, paintingIds: ["2040"] },
];

// Row counts of data/work.csv, artist.csv and museum.csv.
export const catalogueStats: CatalogueStats = {
  paintings: 14776,
  artists: 421,
  museums: 57,
};
