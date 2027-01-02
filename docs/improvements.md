# Improvements over Python YAKE

By default Yaket returns what Python YAKE returns, including its mistakes.
Set `improvements: true`, or pass `--improvements` to the CLI, to fix the
mistakes listed here. One option controls all of them.

```ts
extractKeywords(text, { improvements: true });
```

Every example shows the first keywords for the given text and default options
unless it says otherwise. `test/improvements.test.ts` checks both results, and
checks the Python result against Python YAKE itself. An improvement needs an
example here before it is added. Scores and ranks change with the option, so
do not compare them with scores from Python.

## Headings and paragraphs

Python replaces every newline with a space, so a heading runs into the text
below it. The same happens to the title and body of a document passed to
`extractFromDocument`. The improvement ends a sentence at a blank line, and at
a newline before a line that starts with a capital A to Z.

Text: `Edge Runtimes`, a blank line, then `Cloudflare deploys workers globally.`

- Python: `Edge Runtimes Cloudflare`, `Runtimes Cloudflare deploys`, `Cloudflare deploys workers`
- Improved: `Edge Runtimes`, `Runtimes`, `Edge`

## Links and email addresses

When an email address follows a link, Python treats everything between them as
one link and loses the text.

Text: `Visit https://example.com for cloud pricing and storage discounts or mail joe@example.com today.`

- Python: `Visit`, `today`
- Improved: `Visit`, `today`, `discounts or mail`, `cloud pricing`

Python does not recognize a link that starts with `www.`, and ranks its path.

Text: `Read www.example.com/pricing for cheap flights.`

- Python: `Read`, `pricing for cheap`, `cheap flights`
- Improved: `Read`, `cheap flights`, `flights`

Python does not recognize an address that is followed by punctuation.

Text: `Mail joe.bloggs@example.com, the billing contact.`

- Python: `Mail joe.bloggs`, `example.com`, `billing contact`
- Improved: `Mail`, `billing contact`, `contact`

## Curly apostrophes and quotes

Python's stopwords and suffix rule only know the straight apostrophe. With a
curly one, half of `don’t` becomes a keyword.

Text: `We don’t ship on Fridays because teams don’t test releases. Customers don’t wait.`

- Python: `n’t test releases`, `ship on Fridays`, `Fridays because teams`
- Improved: `ship on Fridays`, `Fridays because teams`, `test releases`

Python drops a straight `'s` but keeps a curly one.

Text: `The company’s customers like the team’s plan.`

- Python: `team ’s plan`, `company ’s customers`
- Improved: `team plan`, `company customers`

A closing single quote sticks to the last word.

Text: `Critics praised the ‘quiet revolution’ in farming.`

- Python: `Critics praised`, `quiet revolution’`, `revolution’ in farming`
- Improved: `quiet revolution`, `Critics praised`, `Critics`

## Combining accents

An accent can be stored as a separate character after its letter. Python splits
the word there and loses the accent.

Text, with `e` and U+0301: `The café culture in Paris attracts café owners.`

- Python: `Paris attracts cafe`, `culture in Paris`, `Paris attracts`, `attracts cafe`
- Improved: `Paris attracts café`, `attracts café owners`, `culture in Paris`, `Paris attracts`

## Stopwords with stray spaces

Some entries in the bundled lists end with a space, and Python never matches
them. In Italian this affects `città`, `dovrà`, `già`, `là` and `sarà`. The
Dutch, Hindi, Latvian, Romanian and Swedish lists have such entries too.

Text, with `language: "it"`: `La città di Roma ospita musei. La città cresce.`

- Python: `Roma ospita musei`, `Roma ospita`, `ospita musei`, `città di Roma`
- Improved: `Roma ospita musei`, `Roma ospita`, `ospita musei`, `Roma`

Seven lists start with an invisible byte order mark, which has the same effect
on their first entry. In Estonian that entry is `aga` ("but").

Text, with `language: "et"`: `Poiss magas, aga tüdruk luges.`

- Python: `aga tüdruk luges`, `Poiss magas`, `aga tüdruk`
- Improved: `Poiss magas`, `tüdruk luges`, `Poiss`

## Misread stopword files

The Lithuanian and Slovak files are stored as Windows-1257 and Windows-1250.
Python reads them as Latin-1, so `turėjo` becomes `turëjo` and never matches.

Text, with `language: "lt"`: `Jis turėjo ieškoti naujo darbo, nes turėjo mažiau laiko.`

- Python: `ieškoti naujo darbo`, `Jis turėjo ieškoti`, `nes turėjo mažiau`
- Improved: `naujo darbo`, `Jis`, `darbo`

## Stopwords that end in s

Python removes a final `s` to join plurals with singulars. That also joins the
stopword `does` with the noun `doe`, and the first of them in the text decides
for both. Here `does` comes first, so the doe disappears.

Text: `She does research. The doe crossed the road and the doe slept.`

- Python: `research`, `crossed the road`, `slept`
- Improved: `research`, `doe slept`, `doe`

Here `doe` comes first, so the stopword `does` becomes a keyword.

Text: `The doe crossed the road. She does research and does teaching.`

- Python: `crossed the road`, `doe crossed`, `road`, `does teaching`
- Improved: `crossed the road`, `doe crossed`, `road`, `doe`

## Negative scores

Lower scores rank higher. Each stopword inside a phrase can lower the
denominator of its score by up to one, so two stopwords can make the score zero
or negative. So can a `windowSize` above one. The phrase then ranks first
whatever its words are worth. The improvement limits the total reduction.

Text, with `n: 4`: `Theory of the mind, theory, mind, theory, mind, theory, mind.`

- Python: `Theory of the mind`, `Theory`, `mind`
- Improved: `Theory`, `mind`, `Theory of the mind`

Python scores the phrase at -0.875. The improved score is 0.288.

## Lowercase results without deduplication

With a `dedupLim` of 1 or more, Python returns every keyword in lowercase.

Text, with `dedupLim: 1`: `Google Cloud beats AWS pricing`

- Python: `cloud beats aws`, `beats aws pricing`, `google cloud beats`, `google cloud`
- Improved: `Cloud beats AWS`, `beats AWS pricing`, `Google Cloud beats`, `Google Cloud`

## Empty results for some feature sets

If `features` contains neither `wfreq` nor `wspread`, Python can divide by
zero. It then logs a warning and returns nothing. The improvement divides by
one instead.

Text, with `features: ["wpos"]`: `plain words here matter`

- Python: nothing
- Improved: `plain words`, `words here matter`, `plain`

## Not covered

- Your own `stopwords`, `stopwordProvider`, `textProcessor`, `tokenizer` and
  `sentenceSplitter` replace the built-in ones with or without the option.
- [Known differences](algorithm-drift.md) lists the few cases in which Yaket
  cannot match Python even by default.
