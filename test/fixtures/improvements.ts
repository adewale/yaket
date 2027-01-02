import type { KeywordExtractorOptions } from "../../src/index.js";

export interface Improvement {
  /** Heading of the matching section in docs/improvements.md. */
  title: string;
  text: string;
  options: KeywordExtractorOptions & { top: number };
  /** Output of Python YAKE, and of Yaket by default. */
  python: string[];
  /** Output with `improvements: true`. */
  improved: string[];
}

/** One entry per example in docs/improvements.md. */
export const improvements: Improvement[] = [
  {
    title: "Headings and paragraphs",
    text: "Edge Runtimes\n\nCloudflare deploys workers globally.",
    options: { top: 3 },
    python: ["Edge Runtimes Cloudflare", "Runtimes Cloudflare deploys", "Cloudflare deploys workers"],
    improved: ["Edge Runtimes", "Runtimes", "Edge"],
  },
  {
    title: "Links and email addresses",
    text: "Visit https://example.com for cloud pricing and storage discounts or mail joe@example.com today.",
    options: { top: 4 },
    python: ["Visit", "today"],
    improved: ["Visit", "today", "discounts or mail", "cloud pricing"],
  },
  {
    title: "Links and email addresses",
    text: "Read www.example.com/pricing for cheap flights.",
    options: { top: 3 },
    python: ["Read", "pricing for cheap", "cheap flights"],
    improved: ["Read", "cheap flights", "flights"],
  },
  {
    title: "Links and email addresses",
    text: "Mail joe.bloggs@example.com, the billing contact.",
    options: { top: 3 },
    python: ["Mail joe.bloggs", "example.com", "billing contact"],
    improved: ["Mail", "billing contact", "contact"],
  },
  {
    title: "Curly apostrophes and quotes",
    text: "We don’t ship on Fridays because teams don’t test releases. Customers don’t wait.",
    options: { top: 3 },
    python: ["n’t test releases", "ship on Fridays", "Fridays because teams"],
    improved: ["ship on Fridays", "Fridays because teams", "test releases"],
  },
  {
    title: "Curly apostrophes and quotes",
    text: "The company’s customers like the team’s plan.",
    options: { top: 2 },
    python: ["team ’s plan", "company ’s customers"],
    improved: ["team plan", "company customers"],
  },
  {
    title: "Curly apostrophes and quotes",
    text: "Critics praised the ‘quiet revolution’ in farming.",
    options: { top: 3 },
    python: ["Critics praised", "quiet revolution’", "revolution’ in farming"],
    improved: ["quiet revolution", "Critics praised", "Critics"],
  },
  {
    title: "Combining accents",
    text: "The cafe\u0301 culture in Paris attracts cafe\u0301 owners.",
    options: { top: 4 },
    python: ["Paris attracts cafe", "culture in Paris", "Paris attracts", "attracts cafe"],
    improved: ["Paris attracts cafe\u0301", "attracts cafe\u0301 owners", "culture in Paris", "Paris attracts"],
  },
  {
    title: "Stopwords with stray spaces",
    text: "La città di Roma ospita musei. La città cresce.",
    options: { language: "it", top: 4 },
    python: ["Roma ospita musei", "Roma ospita", "ospita musei", "città di Roma"],
    improved: ["Roma ospita musei", "Roma ospita", "ospita musei", "Roma"],
  },
  {
    title: "Stopwords with stray spaces",
    text: "Poiss magas, aga tüdruk luges.",
    options: { language: "et", top: 3 },
    python: ["aga tüdruk luges", "Poiss magas", "aga tüdruk"],
    improved: ["Poiss magas", "tüdruk luges", "Poiss"],
  },
  {
    title: "Misread stopword files",
    text: "Jis turėjo ieškoti naujo darbo, nes turėjo mažiau laiko.",
    options: { language: "lt", top: 3 },
    python: ["ieškoti naujo darbo", "Jis turėjo ieškoti", "nes turėjo mažiau"],
    improved: ["naujo darbo", "Jis", "darbo"],
  },
  {
    title: "Stopwords that end in s",
    text: "She does research. The doe crossed the road and the doe slept.",
    options: { top: 3 },
    python: ["research", "crossed the road", "slept"],
    improved: ["research", "doe slept", "doe"],
  },
  {
    title: "Stopwords that end in s",
    text: "The doe crossed the road. She does research and does teaching.",
    options: { top: 4 },
    python: ["crossed the road", "doe crossed", "road", "does teaching"],
    improved: ["crossed the road", "doe crossed", "road", "doe"],
  },
  {
    title: "Negative scores",
    text: "Theory of the mind, theory, mind, theory, mind, theory, mind.",
    options: { n: 4, top: 3 },
    python: ["Theory of the mind", "Theory", "mind"],
    improved: ["Theory", "mind", "Theory of the mind"],
  },
  {
    title: "Lowercase results without deduplication",
    text: "Google Cloud beats AWS pricing",
    options: { dedupLim: 1, top: 4 },
    python: ["cloud beats aws", "beats aws pricing", "google cloud beats", "google cloud"],
    improved: ["Cloud beats AWS", "beats AWS pricing", "Google Cloud beats", "Google Cloud"],
  },
  {
    title: "Empty results for some feature sets",
    text: "plain words here matter",
    options: { features: ["wpos"], top: 3 },
    python: [],
    improved: ["plain words", "words here matter", "plain"],
  },
];
