import type { MultilingualCase } from "./multilingual.js";

/** Space-joined leading excerpts from the public dataset rows used by the
 * benchmark. These pin punctuation/abbreviation handling, not annotation quality.
 * Outputs captured from the YAKE commit pinned in setup-python-parity.sh.
 */
export const datasetRegressionCases: readonly (MultilingualCase & { readonly source: string })[] = [
  {
    name: "inspec-1949-opening-excerpt",
    language: "en",
    text: "A new graphical user interface for fast construction of computation phantoms and MCNP calculations : application to calibration of in vivo measurement systems Reports on a new utility for development of computational phantoms for Monte Carlo calculations and data analysis for in vivo measurements of radionuclides deposited in tissues . The individual properties of each",
    top: 10,
    source: "https://datasets-server.huggingface.co/rows?dataset=midas%2Finspec&config=extraction&split=test&offset=0&length=1",
    expected: [
      "Monte Carlo calculations",
      "measurement systems Reports",
      "vivo measurement systems",
      "graphical user interface",
      "Monte Carlo",
      "systems Reports",
      "MCNP calculations",
      "Carlo calculations",
      "vivo measurement",
      "vivo measurements",
    ],
    expectedScores: [
      0.0003780162321233551,
      0.0005398215884279873,
      0.0006996347355450172,
      0.0010183770339462022,
      0.003228328582432213,
      0.005685950082687191,
      0.006603197288286626,
      0.006603197288286626,
      0.006911781000157197,
      0.006911781000157197,
    ]
  },
  {
    name: "semeval2010-C-20-opening-excerpt",
    language: "en",
    text: "Live Data Center Migration across WANs: A Robust Cooperative Context Aware Approach K.K. Ramakrishnan, Prashant Shenoy , Jacobus Van der Merwe AT&T Labs-Research / University of Massachusetts ABSTRACT A significant concern for Internet-based service providers is the continued operation and availability of services in the face of outages, whether planned or unplanned. In this paper",
    top: 10,
    source: "https://datasets-server.huggingface.co/rows?dataset=midas%2Fsemeval2010&config=extraction&split=test&offset=0&length=1",
    expected: [
      "Data Center Migration",
      "Robust Cooperative Context",
      "Cooperative Context Aware",
      "Context Aware Approach",
      "Live Data Center",
      "Data Center",
      "Center Migration",
      "Robust Cooperative",
      "Cooperative Context",
      "Context Aware",
    ],
    expectedScores: [
      0.0006133430972328427,
      0.0006133430972328427,
      0.0006133430972328427,
      0.0006133430972328427,
      0.0009161591051481463,
      0.007172582802120712,
      0.007172582802120712,
      0.007172582802120712,
      0.007172582802120712,
      0.007172582802120712,
    ]
  },
];
