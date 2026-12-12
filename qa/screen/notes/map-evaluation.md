# How finished maps are judged, and the published lists of what can go wrong

Literature and practice survey for the automated checking suite of the Denver-region transit web map (MapLibre, phone first, eight drawings for eight zoom bands, bus and rail, dark and light themes). Written 2026-12-11. No code.

Scope: evaluation of a finished map, and catalogues of map faults. Design rules for drawing a schematic transit map are already in `qa/rules/literature.md` (28 sources) and are not repeated; where a fault below maps to one of those sources the key is given in plain words (for example "N&W 2011").

How to read the "opened" column: **opened** means I read the text of the document itself (PDF text or page text) in this survey. **not opened** means I only saw a title, an abstract, a catalogue record or a search-result summary; the reason is given and the page that described it is named. Nothing described as "not opened" is described beyond what that page said.

How coverage was judged: the last column of the fault table uses only the check names given in the brief. "Partly" means a named check plausibly catches some cases but not the whole fault. I did not read the check code.

---

## 1. Sources

### 1a. Transit map evaluation and usability

| Key | Citation | URL | Opened? | What it offers |
|---|---|---|---|---|
| R13 | Roberts, Newton, Lagattolla, Hughes, Hasler (2013), Objective versus subjective measures of metro map usability: investigating the benefits of breaking design rules, Int. J. Human-Computer Studies 71, 363-386 | https://openresearch.lsbu.ac.uk/item/93x3w | not opened (the repository PDF failed a certificate check; description is from the search-result summary) | Paris Metro study: journey planning time for an all-curves map beat the official map; subjective ratings did not track the objective measures |
| R16 | Roberts, Gray, Lesnik (2016), Preference versus performance: the dissociation between objective measures and subjective ratings of usability for schematic metro maps, Int. J. Human-Computer Studies (accepted manuscript) | https://repository.essex.ac.uk/17237/ | opened | Three experiments (Paris, London, Berlin); journey planning time as the objective measure; preference unrelated to it |
| R19 | Roberts, Us Versus Them: Ensuring Practical and Psychological Utility of Measurements of Schematic Map Usability (Schematic Mapping Workshop 2019 position paper) | https://www.ac.tuwien.ac.at/files/pub/smw19-position-3.pdf | opened | Journey planning time, errors and circuitous journeys as objective measures, the cost of testing, and why ratings cannot replace them |
| R23 | Roberts (2023), Objective and Subjective Methods for Evaluating the Usability of Schematic Maps: The Case Against Informal Expert Assessments, The Cartographic Journal, doi 10.1080/00087041.2023.2246742 | https://repository.essex.ac.uk/37720/ | opened | Four ways to evaluate: measuring performance, measuring design, specifying design, user evaluations; the task types |
| G11 | Guo (2011), Mind the map! The impact of transit maps on path choice in public transit, Transportation Research Part A 45(7), 625-639, doi 10.1016/J.TRA.2011.04.001 | https://wagner.nyu.edu/files/faculty/publications/Mind_the_Map_Guo_Zhan_2010.pdf | opened | Four kinds of information a map conveys (distortion, restoration, codification, cognition); passengers' path choice follows map distance more than travel time |
| LRR18 | Lloyd, Rodgers, Roberts, Metro Map Colour-Coding: Effect on Usability in Route Tracing, Diagrams 2018, doi 10.1007/978-3-319-91376-6_38 (author manuscript) | https://www.cs.kent.ac.uk/people/staff/pjr/Diagrams2017.pdf | opened | A named catalogue of "navigational hazards" (local map features that raise the chance of a tracing mistake), tested with 285 volunteers and 17 tracing tasks |
| WLC21 | Wang, Lonsdale, Cheung (2021), An eye-tracking study examining information search in transit maps, Information Design Journal 26(1), 53-72 (accepted version) | https://eprints.whiterose.ac.uk/164995/ | opened | Interview and user-test scoping stage, then eye tracking with gaze plots, heat maps and task time |
| WCL22 | Wang, Cheung, Lonsdale (2022), Effective colors for information design: a color-coding study of China's high-speed railway map, Information Design Journal 27(2) (accepted version) | https://eprints.whiterose.ac.uk/188914/ | opened (skimmed only) | A colour-coding test design on a transit map with station-finding tasks; I did not extract findings |
| BKW14 | Burch, Kurzhals, Weiskopf (2014), Visual Task Solution Strategies in Public Transport Maps, ET4S 2014 | https://ceur-ws.org/Vol-1241/paper07.pdf | opened | Eye-movement study of a route-finding task; the authors identify 6 visual reading sub-strategies |
| NOS17 | Netzel, Ohlhausen, Kurzhals, Woods, Burch, Weiskopf (2017), User performance and reading strategies for metro maps: an eye tracking study, Spatial Cognition and Computation 17(1-2), 39-64 | https://dblp.uni-trier.de/rec/journals/scc/NetzelOKWBW17.html | not opened (publisher text not reached; description is from a search-result summary of the dblp and Stuttgart catalogue entries) | 40-participant study of reading strategies and performance on schematic metro maps |
| GHG79 | Garland, Haynes, Grubb (1979), Transit map color coding and street detail, Environment and Behavior 11(2), 162-184 (title differs between listings) | https://timetableworld.com/product/garland-haynes-and-grubb-transit-map-color-coding-and-street-detail-1979/ | not opened (bookseller listing; description is from that listing via a search result) | Fort Worth map variants (colour, black and white, stick-route, major-streets grid) compared on trip-planning accuracy, confidence and frustration |
| B80 | Bartram (1980), Comprehending spatial information: the relative efficiency of different methods of presenting information about bus routes (journal citation differs between sources, unverified) | https://swov.nl/nl/publicatie/comprehending-spatial-information-relative-efficiency-different-methods-presenting | not opened (catalogue record only) | Road map vs schematic map vs stop lists for bus route finding; times to solution |
| C04 | Cain (2004), Design Elements of Effective Transit Information Materials, Florida DOT / National Center for Transit Research (not a TCRP report) | https://rosap.ntl.bts.gov/view/dot/38609 | not opened (download returned 403; description is from a search-result summary) | Testing of design variants of transit information materials, including road detail and legend |
| TCRP45 | Passenger Information Services: A Guidebook for Transit Systems, TCRP Report 45 (1999) | https://www.worldtransitresearch.info/research/2971 | not opened (catalogue record) | Print size, contrast, colour, symbols and legends; tested with a focus group and a peer group |
| NBS08 | Nivala, Brewster, Sarjakoski, Usability evaluation of web mapping sites, The Cartographic Journal (2008); 2007 conference version | https://icaci.org/files/documents/ICC_proceedings/ICC2007/abstracts/html/12_Oral7_2.htm | not opened (journal text not found; the conference abstract page only appeared in search results) | Expert evaluation plus usability tests of four web map sites; per later citing papers, hundreds of usability issues in interface, visualisation and map tools (counts differ between sources) |
| TRD07 | Improving the Readability of Public Transport Maps for Colorblind Travelers (Trondheim bus map study, 2007) | https://color-blindness.com/2007/11 | not opened (found in search results; the search summary says it recommends numbering lines, especially where they cross or split, and varying colour intensity) | Colour-blind guidelines for transit maps |
| BOOTH11 | Booth (2011), Transit Diagrams, Cartographic Perspectives 69 | https://cartographicperspectives.org/index.php/journal/article/download/cp69-booth/pdf/360 | opened | A designer's essay on the transit diagram. It is not a review checklist; I found no formal review criteria for the Transit Maps blog |
| MTC19 | MTC Regional Wayfinding Guidelines (2019), Exhibit A | https://nvta.ca.gov/wp-content/uploads/2024/02/EXHIBIT-A_MTC-Wayfinding-Guidelines_2019.pdf | opened (searched for map criteria only, not read end to end) | An agency specification: stroke, fill, typeface and size per map element. It states styles to follow, not a list of faults to test for |
| BART, TTC, NACTO | BART wayfinding criteria; Toronto TTC signage and wayfinding standards; NACTO Transit Street Design Guide, passenger information | https://www.bart.gov/sites/default/files/docs/Criteria%20-%20Architecture%20-%20Wayfinding%20and%20Signage.pdf ; https://www.toronto.ca/legdocs/mmis/2025/ttc/bgrd/backgroundfile-258834.pdf ; https://nacto.org/publication/transit-street-design-guide/station-stop-elements/stop-elements/passenger-information-wayfinding/ | not opened for map content (found by search; BART and TTC files were downloaded but I did not read their map sections) | Other agencies' standards exist; no evaluation method seen |

### 1b. Evaluation of map generalisation and simplification

| Key | Citation | URL | Opened? | What it offers |
|---|---|---|---|---|
| MR07 | Mackaness and Ruas (2007), Evaluation in the map generalisation process, ch. 5 of Generalisation of Geographic Information: Cartographic Modelling and Applications (Elsevier) | https://shop.elsevier.com/books/generalisation-of-geographic-information/mackaness/978-0-08-045374-3 | not opened (book chapter; the chapter exists as cited by S10 and T15; their reading of it is that evaluation serves tuning, controlling and assessing) | The standard reference on evaluation in generalisation |
| MC | Mackaness and Chaudhry, encyclopedia entries on generalisation (Edinburgh repository copies) | https://era.ed.ac.uk/bitstreams/788f097b-0c64-40db-86b6-570bfc1e01d5/download | opened (scanned for evaluation only) | Frames generalisation as analysis, synthesis and evaluation, with evaluation needed to automate |
| BARD03 | Bard, Evaluation of generalisation quality, ICA Generalisation workshop 2003 (the 2004 Transactions in GIS article is the later version and was not opened) | https://kartographie.geo.tu-dresden.de/downloads/ica-gen/workshop2003/bard_v0.pdf | opened | "Reference evolution" per property, accepted/tolerated/refused scale, aggregation from feature to class to whole map |
| BSS07 | Burghardt, Schmid, Stoter (2007), Investigations on cartographic constraint formalisation, ICA workshop | https://kartographie.geo.tu-dresden.de/downloads/ica-gen/workshop2007/Burghardt-ICAWorkshop.pdf | opened | Typology of constraints (legibility vs preservation of appearance) with the AGENT categories |
| S10 | Stoter, Baella, Blok, Burghardt, Davila, Duchene, Pla, Regnauld, Touya (2010), EuroSDR research on state-of-the-art of automated generalisation in commercial software: main findings, ICA workshop Zurich | https://repository.tudelft.nl/file/File_99e76662-5afe-4c2d-8222-c9c98b0a0f34 | opened | Three-part evaluation: automated constraint-based, visual comparison, expert scoring; the expert score headings |
| SB09 | Stoter, Burghardt et al. (2009), Methodology for evaluating automated map generalization in commercial software, Computers, Environment and Urban Systems | https://fis.tu-dresden.de/portal/en/publications/methodology-for-evaluating-automated-map-generalization-in-commercial-software(1c895eff-e76c-4775-aacc-64c9b9f2084c).html | not opened (catalogue record; paywalled) | The methodology paper behind S10 |
| ZAS08 | Zhang, Ai, Stoter (2008), The evaluation of spatial distribution density in map generalization, ISPRS | https://www.isprs.org/proceedings/XXXVII/congress/2_pdf/2_WG-II-2/03.pdf | opened (abstract and introduction only) | A density measure evaluated on generalised against original objects |
| SHD10 | Stigmar, Harrie, Djordjevic (2010), Analytical estimation of map legibility, ICA workshop extended abstract | https://kartographie.geo.tu-dresden.de/downloads/ica-gen/workshop2010/genemr2010_submission_2.pdf | opened | Four types of analytical legibility measure, thresholds tested against test persons' ratings of map samples (350 prepared) |
| SH11 | Stigmar and Harrie (2011), Evaluation of analytical measures of map legibility, The Cartographic Journal 48(1), 41-53 | https://lup.lub.lu.se/record/1985600 | not opened (catalogue record; the abstract is described in SHD10 terms) | The journal version of SHD10 |
| MISUE95 | Misue, Eades, Lai, Sugiyama (1995), Layout adjustment and the mental map, J. Visual Languages and Computing | https://typeset.io/papers/layout-adjustment-and-the-mental-map-36y8o59qtx | not opened (the paper itself not reached; secondary descriptions in search results, including https://arxiv.org/pdf/1502.03847, say it defines three models of the "mental map": orthogonal ordering, proximity relations and topology) | The mental-map preservation measures |
| MAPAN07 | Jenny, Weber, Hurni (2007), MapAnalyst, Cartographica 42(1), 89-94 | https://mail.colororacle.org/berniejenny/pdf/2007_Jenny_etal_MapAnalyst.pdf | not opened (search-result summary: distortion grids, displacement vectors, isolines of local scale and rotation from control point pairs) | A tool for visualising how far one map is distorted against a reference |
| VKS18 | van de Kerkhof, Kostitsyna, Löffler, Mirzanezhad, Wiering (2018), On Optimal Polyline Simplification using the Hausdorff and Fréchet Distance | https://arxiv.org/pdf/1803.03550 | not opened (search-result summary only) | Hausdorff and Fréchet distance as error measures for a simplified polyline; a bound between input and output |
| ICA19 | Alternate definitions of linear and areal displacement between ... (ICA generalisation 2019 abstract) | https://generalisation.icaci.org/downloads/abs2019/Abs2019_paper_8.pdf | not opened (title seen in search results) | Displacement measures |
| ISO19157 | ISO 19157:2013, Geographic information: Data quality (iTeh sample pages; revised by ISO 19157-1:2023) | https://cdn.standards.iteh.ai/samples/32575/cfc99e628ec6449c8a657df4061a0c7b/ISO-19157-2013.pdf | opened (sample pages: front matter, section 7.3 element definitions, the element diagram) | Data quality elements: completeness (commission, omission), logical consistency, positional accuracy, thematic accuracy, temporal quality, usability, metaquality |

### 1c. Multi-zoom consistency, clutter and legibility

| Key | Citation | URL | Opened? | What it offers |
|---|---|---|---|---|
| DTD16 | Dumont, Touya, Duchene (2016), Assessing the variation of visual complexity in multi-scale maps with clutter measures, AGILE/ICA workshop Helsinki | https://kartographie.geo.tu-dresden.de/downloads/ica-gen/workshop2016/genemr2016_paper_05.pdf | opened | Computes three clutter measures for each zoom level of existing multi-scale maps and looks at the variation between levels |
| DTD17 | Dumont, Touya, Duchene (2017), Alternative transitions between existing representations in multi-scale maps, ICC 2017 | https://lostinzoom.github.io/MapMuxing/pdf/ICC2017_Dumont_et_al.pdf | opened | Hypotheses for smooth zoom transitions; an inconsistency found in a national multi-scale map |
| DTD20 | Dumont, Touya, Duchene (2020), Designing multi-scale maps: lessons learned from existing practices, International Journal of Cartography | https://informahealthcare.com/doi/abs/10.1080/23729333.2020.1717832 | not opened (title seen in a search result that pointed to this and a neighbouring page; the page was not read and I could not confirm which of the two pages is this article); a search summary says it studies 16 existing multi-scale maps | Guidelines from existing multi-scale maps |
| RCLUT | Rosenholtz, Li, Mansfield, Jin (2005), Feature congestion: a measure of display clutter, CHI 2005, 761-770 (the authors are not Nakano; Nakano is on the 2007 Journal of Vision paper, Rosenholtz, Li, Nakano, Measuring visual clutter, doi 10.1167/7.2.17) | https://people.csail.mit.edu/yzli/clutter.htm | opened (project page only; neither paper) | Image-based clutter measure from colour and luminance contrast, validated against observers' rankings of maps; Matlab code offered |
| T15 | Touya, Decherf, Lalanne, Dumont (2015), Comparing image-based methods for assessing visual clutter in generalized maps, ISPRS Annals II-3/W5 | https://isprs-annals.copernicus.org/articles/II-3-W5/227/2015/ | opened | Edge density, subband entropy, quad-tree complexity and segmentation clutter applied to maps at several scales |
| HTC16 | Touya, Hoarau, Christophe (2016), Clutter and map legibility in automated cartography: a research agenda, Cartographica | https://typeset.io/pdf/clutter-and-map-legibility-in-automated-cartography-a-15urmv8n4e.pdf | not opened (403; description from a search-result summary: a review concluding one measure cannot capture all aspects of clutter) | Review of clutter measures |
| ESRI-MEG | Esri Mapping Center, Map Evaluation Guidelines (G48161, 6/11) | https://env761.github.io/assets/files/MapEvaluationGuidelines.pdf | opened (a copy hosted on a course site; the PDF names the Esri Mapping Center, not individual authors. A search summary links it to Buckley and Field, but I did not open the Esri blog page https://www.esri.com/arcgis-blog/products/arcgis-online/mapping/using-a-mapmaking-checklist-for-map-design that said so) | A one-page expert rubric |

### 1d. Label placement quality

| Key | Citation | URL | Opened? | What it offers |
|---|---|---|---|---|
| VKSW02 | van Dijk, van Kreveld, Strijk, Wolff (2002), Towards an evaluation of quality for names placement methods, Int. J. Geographical Information Science 16(7), 641-661, doi 10.1080/13658810210138742 (ICA 1999 version: "label placement methods") | https://research-portal.uu.nl/en/publications/towards-an-evaluation-of-quality-for-names-placement-methods-2/ | not opened (403). What I know of it comes from RR14, which says it is a weighted sum of f_aesthetics, f_association, f_label-visibility and f_feat-visibility | A general label-quality function |
| CMS95 | Christensen, Marks, Shieber (1995), An empirical study of algorithms for point-feature label placement, ACM Transactions on Graphics 14(3), 203-232 | https://dash.harvard.edu/bitstream/1/2032678/2/AnEmpiricalStudy.pdf | opened | Quality of a labelling as overlap with graphical features and other labels plus a priori preferences among label positions (after Yoeli 1972) |
| RR14 | Rylov and Reimer (2014), A comprehensive multi-criteria model for high cartographic quality point-feature label placement / line-feature labeling (Cartographic Perspectives 79; the file I opened is the line-labeling paper) | https://cartographicperspectives.org/index.php/journal/article/download/cp79-rylov-reimer/1374?inline=1 | opened | Nine line-labelling guidelines G1-G9 and four scored partial metrics |
| WKvKSA01 | Wolff, Knipping, van Kreveld, Strijk, Agarwal (2001), A simple and efficient algorithm for high-quality line labeling | https://dspace.library.uu.nl/bitstream/handle/1874/2561/2001-44.pdf | opened (found by mistake when searching for VKSW02; it states Imhof's hard and soft constraints for labels on lines) | Hard constraints H1-H3 and soft constraints S1-S4 |
| Y72, E96 | Yoeli (1972), The logic of automated map lettering, Cartographic Journal; Edmondson et al. (1996), A general cartographic labelling algorithm, Cartographica | none opened | not opened (known only through RR14 and CMS95 citing them) | Original objective functions |

### 1e. Data-quality tooling, accessibility and phone guidance

| Key | Citation | URL | Opened? | What it offers |
|---|---|---|---|---|
| GTFSV | MobilityData GTFS Validator, rules reference | https://gtfs-validator.mobilitydata.org/rules.html | opened (first 200,000 of about 252,000 characters; some detail sections on the page are labelled deprecated while the main tables list them as active) | 196 notices: 114 errors, 63 warnings, 19 info; many about shapes and stops, with numeric thresholds |
| OSMQA | OpenStreetMap wiki, Quality assurance | https://wiki.openstreetmap.org/wiki/Quality_assurance | opened | Catalogue of QA tools and what each flags (Keep Right, Osmose, JOSM validator and others) |
| JOSM | JOSM validator help page | https://josm.openstreetmap.de/wiki/Help/Validator | not opened (page text did not load); the validator is only known here through OSMQA | Rule list not seen |
| WCAG143 | WCAG 2.2, Understanding SC 1.4.3 Contrast (Minimum) | https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html | opened | Text contrast ratios |
| WCAG1411 | WCAG 2.2, Understanding SC 1.4.11 Non-text Contrast | https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html | opened | Contrast for graphical objects |
| WCAG258 | WCAG 2.2, Understanding SC 2.5.8 Target Size (Minimum) | https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html | opened | Minimum pointer target size |
| APPLE | Apple Human Interface Guidelines, Accessibility (read from the page's published JSON data) | https://developer.apple.com/design/human-interface-guidelines/accessibility | opened | Default and minimum control size per platform |
| GMP-DC | Google Maps Platform, Cloud-based map styling design checklist | https://developers.google.com/maps/documentation/maps-static/cloud-customization/design-resources-leg | opened | Four checklist items: contrast, zoom levels, colour-blind users, night mode |
| MATERIAL | Material Design 3 target size guidance | https://m3.material.io/foundations/designing/structure | not opened (the page returned no body text to my reader) | Touch target guidance |
| DARK | Stamen, dark map materials; HERE style editor, advanced map styling; Springer article on dark-mode map colour schemes (doi 10.1007/s42489-024-00171-z) | https://stamen.com/stamens-dark-map-materials/ ; https://docs.here.com/style-editor/docs/advanced-map-styling ; https://link.springer.com/article/10.1007/s42489-024-00171-z | not opened (search-result summaries only; they say: a map for low light should be lower contrast than a dark map for daytime; test both extremes) | Dark-theme map guidance |

---

## 2. How others judge a map

Each method names its source keys and says whether it can run on a rendered web map.

**2.1 Task tests with time and error measures (R13, R16, R19, R23, LRR18, GHG79, B80, C04).**
Participants do tasks on the map and the study records mean time and the share of errors. R23 lists the task types as station finding, journey planning, route discriminability (the time to identify the best route among several highlighted options) and network learning (how easily the overall structure is learned). R19 and R23 also count errors and inefficient (circuitous) journeys. R23 reports journey planning up to 50 percent faster on a curvilinear Paris map than on the official octolinear one (citing R13 and a 2017 paper); R19's "20 percent" is a hypothetical example (50 s against 40 s) used to ask whether such a difference matters. LRR18 uses route tracing and counts accuracy per kind of hazard (see the fault list). The consistent finding in R16, R19 and R23 is that people's preferences and ratings do not predict performance: the people making the errors do not notice the map is causing them. Cost: R19 and R23 both cite a Docklands Light Railway study that tested 240 people individually (about 20 minutes each, per R19) on a network of under 50 stations (per R23). Automation: not directly. A scripted "tracing" task (can a path be followed from A to B along drawn lines without a choice that is ambiguous in pixels?) is a plausible proxy, but no source validates a proxy against people.

**2.2 Hazard catalogues from tracing errors (LRR18).**
A navigational hazard is "an identifiable local feature of map that increases the likelihood of a user's making a mistake" in assembling or choosing a path. LRR18 names route slips (flipping, Slip F: two or more routes switch places; joining, Slip J: routes converge into one trunk on a shared segment; underpassing, Slip U: one trunk passes underneath another; Slip T: flipping on an underpass; parallel running, Slip P: two or more routes have a long run together), branch jumps (Jump R: the rider jumps across a branched route; Jump T: across a branched trunk) and the phantom transfer (Trans P: the user believes a transfer is needed when it is not). Each of its 17 test journeys was chosen to present one main hazard. Route colouring's advantage was more pronounced for slips; for branch jumps the effect was inverted and trunk colouring performed best. This is the closest published match to "a list of faults, each with a way to tell". The way to tell is an error rate in a tracing task; the faults themselves are local geometry and could be found by geometry. Automation: the hazard itself, yes (geometry from the drawn lines); its effect on riders, no.

**2.3 Measuring design against a written rule list (R23, N&W 2011 and others in `literature.md`).**
R23 separates "measuring design" (scoring the layout against quantified criteria; the computer-science route) from "specifying design" (qualitative criteria such as Ovenden's list). It cautions that such lists mix heuristics from logic, testing, intuition and prejudice, and that quantifiable criteria miss the subtler aspects of design. Automation: yes for the quantifiable ones, which is what the suite does.

**2.4 Informal expert review (R23, ESRI-MEG, BOOTH11).**
R23's title argues against relying on informal expert assessment in place of performance data, and notes there is not yet agreement on design criteria. ESRI-MEG is the typical rubric: figure-ground, visual hierarchy, emphasis on the important theme, symbology fits purpose, font size and colour, "Are the symbols and labels legible?", "Are the symbols intuitive and easy to decipher or do they have good explanation?", legend symbols that "appear exactly as they do on the map (size, color, etc)", and a closing "four point plan" of four improvements with an action each. Automation: a vision model can be asked these questions (that is the suite's vision stage); nothing here is measured.

**2.5 Constraint-based evaluation of generalisation (BSS07, BARD03, S10, MR07, MC).**
The generalisation field evaluates a derived map by stating constraints and scoring each. BSS07 splits constraints into two groups. Legibility constraints (minimal dimensions; removal or emphasis) are "violated through the scale changes and the applied symbolisation" and can be checked on the target alone. Preservation-of-appearance constraints (topology, position and orientation, shape, pattern, distribution and statistics) always have to be computed against the source. It records the earlier AGENT categories: graphic, topological, structural, gestalt, procedural. BARD03 scores each property against an expected "evolution reference": for position the reference is that generalised position equals initial position; for a building's size, enlargement up to the legibility threshold. A variation under an acceptance value is "accepted", over a refusal value "refused", between them "tolerated"; scores aggregate from feature to class to whole map; in its worked example (section 4.3) a theoretical building size of 425 m2 against an observed 380 m2 differs by 45 m2, which lies between the user's tolerance of 30 m2 and the refusal value of 60 m2, so the generalisation is judged tolerated. S10 reports the EuroSDR design: automated constraint-based evaluation, a visual comparison of outputs, and scoring by cartographic experts. The expert score headings were information reduction, deviation from the original map, preservation of geographic characteristics, legibility, manual editing required, number of main detected errors and number of main positive aspects. S10 also records that fuzzy or incomplete constraints led to very different outputs, so the constraints themselves have to be exact. Automation: yes for geometry, because both the drawn map and the true geometry exist as data. This is the thread closest to the project rule that a simplification may leave things out but must not show something untrue: the constraints that matter are the topology and position/orientation preservation ones, while "removal" is explicitly allowed under legibility.

**2.6 Distance and similarity measures for simplified lines (VKS18, ICA19, MAPAN07, MISUE95; all not opened).**
Per the search-result pages that described them: Hausdorff distance is the largest separation between two point sets, Fréchet distance compares polylines by moving along both and is "generally considered a better measure of polyline similarity", and a turning function describes an outline by its direction along the perimeter so two outlines can be compared. MapAnalyst shows distortion as grids, displacement vectors and isolines of scale and rotation. MISUE95 is described as defining orthogonal ordering (relative above/below and left/right preserved), proximity relations and topology as the three things a "mental map" keeps. Automation: yes, all are geometry on data. I did not read these papers, so I give no threshold from them.

**2.7 The data-quality element model (ISO19157).**
ISO 19157 organises quality into completeness (commission: excess data present; omission: data absent), logical consistency (conceptual, domain, format, topological), positional accuracy, thematic accuracy, temporal quality, with a usability element and metaquality. For this project the commission/omission split is useful: the rule "may leave things out but must not show something untrue" is "omission allowed, commission not allowed". Automation: yes, each element has measures defined against a reference.

**2.8 Validator rule catalogues (GTFSV, OSMQA).**
GTFSV groups 196 notices by severity (errors for "must" violations, warnings for "should", info for unexpected findings) and states numeric limits for many geometry rules (see section 5). OSMQA lists what tools flag: non-closed areas, dead-ended one-ways, almost junctions, floating islands, wrong stop order in routes, stop positions not linked to stations, coarse highways drawn with too few points, and others. Automation: yes, and the GTFS rules apply to the same feed this map is drawn from.

**2.9 Clutter and legibility measures from images or vectors (RCLUT, T15, DTD16, SHD10, HTC16).**
RCLUT's feature congestion works on an image, uses colour and luminance contrast, was validated by asking observers to rank maps by clutter, and produces a clutter map; Matlab code is offered. T15 tested four image techniques (edge density, subband entropy, quad-tree complexity, segmentation clutter) on maps at several scales and concluded, as does HTC16 per its summary, that a single measure will not capture all aspects of clutter. DTD16 define clutter as a level above which more visual complexity degrades performance on a task, say a significance threshold "may be very hard" to set and depends on the task, and use three measures together for that reason. SHD10 uses four types of vector measure (amount of information, spatial distribution, object complexity, graphical resolution) and reports that its threshold values classified 85 percent of the maps the way test persons did (36 of 49 non-legible maps found; 14 of 126 legible maps wrongly flagged). Automation: yes on screenshots (image measures) and on rendered features (vector measures). All were validated on topographic maps, not transit maps.

**2.10 Multi-scale consistency (DTD16, DTD17).**
DTD16 computes clutter at each zoom level of 16 existing multi-scale maps and treats the variation between levels as the quantity of interest, on the stated assumption that smooth zooming needs "regular and small variations of map complexity across scales"; they present it as an assumption to test. DTD17 reports an inconsistency found in a national mapping agency's multi-scale map: "a salient highway which changes color across scales", which arises because the levels derive from different databases, and the authors corrected it before testing so it would not affect task results. Automation: yes, by capturing the same camera at adjacent zooms and comparing.

**2.11 Eye tracking (BKW14, WLC21, NOS17).**
Gaze plots, heat maps, fixation durations and task time are recorded while participants do route-finding or free viewing. BKW14 found 6 visual reading sub-strategies. WLC21 first collected interviews and a scoping test and reports the problems participants named: legibility, the layout of lines and stations, and the transfer system; it screened participants for colour blindness with the Ishihara test. Automation: no, it needs people. A saliency or clutter model (RCLUT) is the only automated cousin and no source tests it for transit maps.

**2.12 Label quality functions (CMS95, VKSW02, RR14, WKvKSA01).**
A label placement is scored by overlap (with other labels and with graphical features), by a-priori preference among candidate positions, and by association with its feature. For lines, WKvKSA01 gives hard constraints (distance from the line, bounded curvature, no self-intersection or crossing the line) and soft ones (close to the line, few inflection points, and further aesthetic preferences). RR14 scores baseline offset, fit to the line, horizontal tilt and even distribution as a weighted sum. Automation: yes, the suite already measures most of these from pixels and boxes.

**2.13 Accessibility conformance tests (WCAG143, WCAG1411, WCAG258, APPLE, GMP-DC).**
Numeric pass or fail tests for text contrast, graphic contrast and target size, plus a short vendor checklist (contrast, check zoom levels, colour-blind users, night mode). Automation: yes, from pixels and element boxes.

---

## 3. Fault list

Families: truth, simplification, lines, labels, symbols, colour, legibility and clutter, across zooms, controls and phone use, data. "How measured": **geometry** (from map or feed data), **pixels** (from a screenshot), **vision** (a vision model answering a question), **person** (only a person). A fault with no source key in the table is one named in the project's own `fault-classes.md` and not found in the published sources I read; those are not repeated here.

| # | Fault in plain words | Family | Source keys | How it could be measured | Covered now |
|---|---|---|---|---|---|
| 1 | A line, station or connection is drawn that is not in the feed (data present that should not be: "commission") | truth | ISO19157 | geometry vs feed | truth-feed, truth-line, truth-station, truth-bus |
| 2 | A served line or station is missing ("omission"). Allowed in a simplification only when consistent and not misleading | truth | ISO19157, BSS07 (removal), S10 | geometry vs feed | partly: truth-line, truth-station (presence). No rule says which omissions are allowed |
| 3 | Stations shown in the wrong order along a line | truth | ISO19157 (topological consistency), GTFSV (stops_match_shape_out_of_order) | geometry vs feed | truth-order |
| 4 | A line ends short of, or runs past, its true end | truth | GTFSV (trip_distance_exceeds_shape_distance) | geometry | truth-drawn, end-detached |
| 5 | Drawn path is away from the true route (position error) | simplification | ISO19157 (positional accuracy), BARD03, BSS07 (position), VKS18 (Hausdorff, Fréchet), GTFSV (stop_too_far_from_shape) | geometry | shape-off |
| 6 | Drawn path runs the wrong way, or on the wrong side of a corridor | simplification | BSS07 (orientation), GTFSV (decreasing_shape_distance) | geometry | shape-direction, shape-side |
| 7 | Drawn path jumps between consecutive points | simplification | GTFSV (fast_travel_between_consecutive_stops) | geometry | shape-jump |
| 8 | Drawn relative positions of stations (left/right, above/below, which is nearest) differ from the real ones, so a wrong route looks sensible | truth | G11 (the map puts Notting Hill Gate west of Paddington although it lies south), R23 (citing G11: around 30% of journeys between Paddington and Bond Street go via Notting Hill Gate), MISUE95 (not opened), BSS07 (position) | geometry: compare order and nearest-neighbour sets drawn vs real at each zoom | partly: shape-kept |
| 9 | Lines drawn crossing, touching or merging where the real ones do not (or kept apart where they join): a change of topology | simplification | BSS07 (topology: point, line and area relations), ISO19157 (topological consistency) | geometry: compare intersection graphs drawn vs real | partly: shape-join |
| 10 | A rider is led to believe a transfer is needed when it is not (phantom transfer) | truth | LRR18 (Trans P) | geometry + feed; vision | no |
| 11 | Route drawn in a colour or text colour different from the feed's route colour | truth | ISO19157 (domain consistency), GTFSV (route_color_contrast) | geometry vs feed | no |
| 12 | A bus line drawn on a street it does not use | truth | GTFSV (stop_too_far_from_shape), BSS07 | geometry | truth-bus, shape-off |
| 13 | A gap or break in a line | lines | OSMQA (almost junctions, floating islands) | geometry or pixels | line-gap |
| 14 | A line stops short of its end badge or name | lines | none beyond `fault-classes.md` | geometry | end-detached |
| 15 | Wobble, zig-zag, needless bends | lines | RR14 (G3 avoid extreme curvature), WKvKSA01 (S2 few inflection points) | geometry | line-wobble |
| 16 | A loop or self-crossing created by simplifying a line | simplification | BSS07 (topology constraints) | geometry | no |
| 17 | A fragment connected to nothing | lines | OSMQA (floating islands, dead ends) | geometry | partly: end-detached, line-gap |
| 18 | Parallel lines so close that they touch, overlap or leave a sliver | legibility and clutter | SHD10 (proximity indicator, degree of overlap), BSS07 (minimal dimensions, graphic constraints) | geometry from projected line widths; pixels | no |
| 19 | Two routes swap places inside a bundle (flipping) | lines | LRR18 (Slip F) | geometry: order of lines along a bundle | no |
| 20 | A route joins or leaves a bundle where the join is hard to follow | lines | LRR18 (Slip J) | geometry | no |
| 21 | One trunk passes underneath another (underpass), or lines flip on an underpass | lines | LRR18 (Slip U, Slip T) | geometry: crossings of separate trunks with no station | no |
| 22 | A rider traces from one branch to another across a branched route or branched trunk (branch jump) | lines | LRR18 (Jump R, Jump T; trunk colouring performed best here) | geometry; vision | no |
| 23 | Station spacing, repeated patterns and local density are lost by simplification | simplification | BSS07 (pattern, distribution/statistic), ZAS08 | geometry | no |
| 24 | A label is covered by a line, a mark or another label | labels | CMS95 (overlap term), VKSW02 via RR14 (label visibility), WKvKSA01 (H3) | pixels | label-covered |
| 25 | Two labels overlap | labels | CMS95 | geometry (boxes) | label-overlap |
| 26 | A label is nearer another feature than its own, or too far from its own (association) | labels | VKSW02 via RR14 (association) | geometry | label-far |
| 27 | A label is cut by the screen edge, or lies under a control | labels | none (`fault-classes.md` I2) | pixels | label-cut, label-under-control |
| 28 | A label is too faint against what is behind it | labels | WCAG143 | pixels | label-faint |
| 29 | A station is unnamed while its neighbours are named | labels | none | geometry | name-missing, names-uneven |
| 30 | A label is not horizontal, or is tilted | labels | RR14 (G7 horizontal preferred, tilt metric) | geometry | number-rotated (route numbers); partly for station names |
| 31 | A label crosses the line it names | labels | RR14 (G9), WKvKSA01 (H3) | geometry | partly: label-covered |
| 32 | A route number or letter appears too seldom along a long line | labels | RR14 (G5 repeat at intervals) | geometry | number-sparse |
| 33 | A label bends round a tight curve | labels | RR14 (G3), WKvKSA01 (H2) | geometry | no |
| 34 | Label position is inconsistent: the same kind of name sits on different sides of its mark with no reason | labels | CMS95 (a-priori position preference), RR14 | geometry | no |
| 35 | A route short name is too long for its badge (the validator flags more than 12 characters) | data | GTFSV (route_short_name_too_long) | data | no |
| 36 | A station mark, rail letter or badge is partly hidden | symbols | none | pixels | mark-covered |
| 37 | A mark is off its line | symbols | GTFSV (stop_too_far_from_shape) | geometry | mark-off-line |
| 38 | Marks for the same kind of station look different | symbols | ESRI-MEG (symbols must look as they do in the legend) | pixels | no |
| 39 | Symbols or line styles are not explained, or not intuitive | symbols | ESRI-MEG | vision; person | partly: vision-model stage |
| 40 | The legend or key does not match what is drawn on the map | symbols | ESRI-MEG | geometry (styles in use vs legend entries) plus pixels | no |
| 41 | Two stops drawn on top of each other (stops under 2 m apart in the data) | data | GTFSV (stops_too_close) | data | no |
| 42 | Line colours too alike (normal vision or colour-blind view) | colour | LRR18, GMP-DC, TRD07 (not opened) | pixels | colour-close |
| 43 | A line colour too weak against the ground in one theme | colour | WCAG1411 | pixels | no |
| 44 | Text on a coloured badge has low contrast with the badge | colour | GTFSV (route_color_contrast), WCAG143 | pixels | partly: label-faint |
| 45 | Identity carried by colour alone, with no letter or number | colour | GMP-DC, TRD07 (not opened) | geometry + pixels | partly: number-sparse |
| 46 | A line changes colour between zooms or between themes | across zooms | DTD17 (highway changing colour across scales) | pixels: sample line colour per zoom and theme | no |
| 47 | Too much on the screen (clutter) | legibility and clutter | RCLUT, T15, SHD10 | pixels (image measures); geometry (vector measures) | no |
| 48 | Too little reduction: a zoom is under-generalised | legibility and clutter | S10 ("information reduction" is one of the expert score headings) | pixels; geometry | no |
| 49 | The basemap competes with the network (figure-ground, hierarchy) | legibility and clutter | ESRI-MEG, RCLUT, GHG79 (not opened) | pixels | no (vision stage may catch) |
| 50 | A symbol is below its minimum dimension (line width, mark size, gap) | legibility and clutter | BSS07 (minimal dimensions), SHD10 (brightness difference measure) | geometry from style at the zoom | no |
| 51 | Large empty areas, or very uneven density | legibility and clutter | none found beyond T15 naming blank space reduction | pixels | no |
| 52 | Clutter jumps between neighbouring zooms or at a drawing hand-off | across zooms | DTD16 | pixels at z and z+step | no |
| 53 | A line, station or name vanishes or changes style abruptly between zooms | across zooms | DTD17 | geometry and pixels at adjacent zooms | no |
| 54 | The same place is hard to recognise across zooms (position or shape drift between drawings) | across zooms | DTD17 | geometry | partly: shape-kept (each drawing vs truth, not drawing vs drawing) |
| 55 | The view differs depending on how you arrive at it | across zooms | none | pixels | arrival-differs |
| 56 | Controls cover network content | controls and phone use | none | pixels | chrome-covers, label-under-control |
| 57 | Text in a control has low contrast | controls and phone use | WCAG143 | pixels | chrome-faint |
| 58 | A control or tappable mark is smaller than the minimum target, or too close to its neighbour | controls and phone use | WCAG258, APPLE | geometry (element boxes) | no |
| 59 | A theme (dark or night) was not checked | controls and phone use | GMP-DC (check night mode) | run both themes | covered by running both themes |
| 60 | Usability problems of the web map interface itself | controls and phone use | NBS08 (not opened) | person | no |
| 61 | The feed breaks a validator rule (shape distance decreases, stops too far from a shape, and so on) | data | GTFSV | data | partly: truth-feed |
| 62 | A stop is placed where the vehicle could not have travelled between stops | data | GTFSV (fast_travel_between_consecutive_stops, fast_travel_between_far_stops) | data | no |
| 63 | The map shows service that is out of date | data | ISO19157 (temporal quality, temporal validity) | data | partly: truth-feed |

---

## 4. Gaps that matter most

Ranking is my judgement of how much each matters for a multi-zoom phone transit map, given the project rule that a simplified map may omit things but must not show something untrue. Each item names the published source and a one-line idea.

1. **Drawn relative positions that suggest a wrong route (fault 8).** Source: R23, citing G11 (around 30 percent of journeys between Paddington and Bond Street go via Notting Hill Gate, which R23 reads as an effect of the official map's layout; G11 notes the map puts Notting Hill Gate west of Paddington although it lies south); MISUE95 (not opened) for the measures; BSS07 for the position constraint. Idea: at every zoom, for each pair or triple of stations, compare the drawn left/right and above/below order, and the nearest-neighbour set, with the real ones; flag any change that alters which station looks nearer or on the way.
2. **Phantom transfer (fault 10) and underpass (fault 21).** Source: LRR18 (Trans P, its test journey from 168 St to 157 St; Slip U). Idea: for each through service, flag a drawn connection that passes a junction or interchange mark of another line, so the drawing reads as needing a change; and list every place two separate trunks cross with no station, to be checked as underpasses.
3. **Flipping and joining in a bundle (faults 19, 20).** Source: LRR18 (Slip F, Slip J); in its results route colouring's advantage was more pronounced for slips. Idea: order the lines in each bundle at several cross-sections; flag an order change that is not at a junction.
4. **Topology changes from simplification (faults 9, 16).** Source: BSS07 (topology), ISO19157 (topological consistency). Idea: build the intersection graph of the drawn rail lines per drawing and compare it with the true one; flag extra or missing crossings and any self-crossing of one line.
5. **Identity and style consistency across zooms (faults 46, 53).** Source: DTD17 (highway changing colour across scales). Idea: sample each line's colour, width rank and presence at z and z + a small step, in both themes; flag a colour change or a disappearance with no replacement.
6. **Clutter level and clutter jumps between drawings (faults 47, 52).** Source: RCLUT, T15, DTD16. Idea: compute subband entropy and edge density on the map-only capture for every view; track the change across each of the eight hand-offs.
7. **Line colour against ground, both themes (fault 43).** Source: WCAG1411. Idea: sample the line colour against the adjacent basemap pixels and require at least 3:1 (the threshold in section 5).
8. **Tap target size and spacing (fault 58).** Source: WCAG258, APPLE. Idea: measure the box of each control and each tappable station mark in CSS pixels; apply the 24 px rule and flag anything under the iOS minimum.
9. **Network against basemap in weight (fault 49).** Source: ESRI-MEG, RCLUT. Idea: ink area times contrast for network layers vs basemap layers, per view, from the A and B captures.
10. **Minimum dimensions of marks, lines and gaps per view (faults 18, 50).** Source: BSS07, SHD10. Idea: read each layer's rendered width at the zoom, then the nearest-neighbour edge-to-edge gap, and flag values under the minimum chosen from the Ledermann thresholds already in `literature.md`.
11. **Legend or key against what is drawn (fault 40).** Source: ESRI-MEG. Idea: list every distinct line style and mark style in the rendered features and require each to appear in the key.
12. **Station spacing and density preserved (fault 23).** Source: BSS07 (pattern, distribution), ZAS08. Idea: compare the ratio of drawn to real spacing between consecutive stations along each line; flag a change of order or a spread larger than the rest of the line.
13. **Feed rules as an input gate (faults 41, 61, 62).** Source: GTFSV. Idea: run the validator's stop and shape rules (section 5 values) on the feed before drawing, and report a drawn mark that sits on a stop flagged by it.
14. **Colour as the only cue (fault 45).** Source: GMP-DC, TRD07 (not opened). Idea: for each line in a view, require a letter or number mark within a set distance, and check the pair under colour-vision simulation.
15. **Label side consistency (fault 34).** Source: CMS95 (position preference), RR14. Idea: per line, count the share of station names on each side of their marks; flag mixed sides without a collision reason.

Not on the list because I found no published method: how stable the set of labels is from one zoom to the next. The project's own rules CZ-04 and CZ-05 in `literature.md` have no published source either, and I did not find one.

---

## 5. Published thresholds worth adopting

Only numbers a source states. Each rests on the single source named.

| Number | Where it applies | Source and place |
|---|---|---|
| 4.5:1 contrast for normal text; 3:1 for large text (at least 18 point, or 14 point bold; the page gives 1 point as 1.333 px, so 24 px and about 18.7 px) | station names, route numbers, control text | WCAG143, success criterion text and glossary |
| 3:1 contrast for parts of graphics required to understand the content; a computed 2.999:1 does not pass | line colour against ground, mark against ground, icons in controls | WCAG1411, success criterion and notes |
| 24 by 24 CSS px minimum pointer target, with exceptions (a 24 px circle around an undersized target not touching another target's circle; an equivalent control elsewhere; inline text; browser-controlled; essential) | controls and tappable station marks | WCAG258, success criterion text |
| Default control size 44 by 44 pt on iOS and iPadOS, minimum 28 by 28 pt | controls on phone | APPLE, the table "Default control size / Minimum control size" on the Accessibility page |
| A stop more than 100 m from its trip's shape raises a warning | station mark vs drawn line, and feed pre-check | GTFSV (stop_too_far_from_shape) |
| Stops (or stations) less than 2 m apart raise a warning | marks drawn on top of each other | GTFSV (stops_too_close, stations_too_close) |
| Trip stop distance exceeding the shape's total length by 11.1 m or more is an error; under 11.1 m a warning | a drawn line ending short of its last stop | GTFSV (trip_distance_exceeds_shape_distance) |
| Equal shape distance on consecutive points more than 1.11 m apart is an error | feed pre-check | GTFSV (equal_shape_distance_diff_coordinates) |
| Speed limits for "fast travel" between consecutive stops by route type, from 30 km/h (cable tram) to 500 km/h (rail); a separate check for stops more than 10 km apart | feed pre-check for misplaced stops | GTFSV (fast_travel_between_consecutive_stops, fast_travel_between_far_stops) |
| A route short name longer than 12 characters raises a warning | route-number badges | GTFSV (route_short_name_too_long) |
| Two-threshold scheme: a variation under an acceptance value is "accepted", over a refusal value "refused", between them "tolerated" (structure only: its worked example, a building of theoretical size 425 m2 observed at 380 m2, with tolerance 30 m2 and refusal value 60 m2, is for building size and does not carry over) | the shape-* checks: a pass band, a warn band and a fail band | BARD03, section 4.3 |

Numbers I saw and did not adopt: SHD10's cut of 2.5 on its linear legibility index and its 85 percent classification rate (its parameters were fitted to its own map samples of one symbology); the 50 percent planning-time difference in R23 (an effect size between two map designs, not a pass mark).

---

## 6. Found but not opened

| What | URL | Why not opened, and what the page that pointed to it said |
|---|---|---|
| R13 Roberts et al. 2013 | https://openresearch.lsbu.ac.uk/item/93x3w | Certificate failure on the PDF host. The search summary said the all-curves Paris map gave faster planning with effect sizes 0.48 to 1.12 and that subjective ratings did not correlate with objective measures |
| NOS17 Netzel et al. 2017 | https://dblp.uni-trier.de/rec/journals/scc/NetzelOKWBW17.html | Publisher text not reached. Search summary: 40 participants, reading strategies and performance on schematic metro maps, colour or grey encoding did not change strategy choice |
| GHG79 Garland et al. 1979 | https://timetableworld.com/product/garland-haynes-and-grubb-transit-map-color-coding-and-street-detail-1979/ | Bookseller listing, not the paper. The listing's summary said 77 students, four Fort Worth map types, accuracy affected by map type, black-and-white detailed map worst, reduced-detail major-streets grid nearly as good as colour |
| B80 Bartram 1980 | https://swov.nl/nl/publicatie/comprehending-spatial-information-relative-efficiency-different-methods-presenting | Catalogue record. Search summary: 32 undergraduates, schematic map fastest of four formats |
| C04 Cain 2004 | https://rosap.ntl.bts.gov/view/dot/38609 | Download returned 403. Search summary: Florida DOT report, 16 design variants, most did not significantly change trip-planning ability |
| TCRP45 | https://www.worldtransitresearch.info/research/2971 | Catalogue record only |
| NBS08 Nivala et al. | https://icaci.org/files/documents/ICC_proceedings/ICC2007/abstracts/html/12_Oral7_2.htm | Only the conference abstract surfaced; the journal text was not found |
| TRD07 Trondheim colour-blind bus map | https://color-blindness.com/2007/11 | Search summary only |
| MR07 Mackaness and Ruas 2007 chapter | https://shop.elsevier.com/books/generalisation-of-geographic-information/mackaness/978-0-08-045374-3 | Book chapter behind a publisher; not in any open copy I found |
| Bard 2004 (Transactions in GIS) | not located | The 2003 workshop paper by the same author was opened instead (BARD03) |
| SB09 Stoter and Burghardt 2009 methodology paper | https://fis.tu-dresden.de/portal/en/publications/methodology-for-evaluating-automated-map-generalization-in-commercial-software(1c895eff-e76c-4775-aacc-64c9b9f2084c).html | Catalogue record; paywalled |
| SH11 Stigmar and Harrie 2011 | https://lup.lub.lu.se/record/1985600 | Catalogue record. Search summary: measures of amount of information, spatial distribution and object complexity; expert users evaluated |
| MISUE95 | https://typeset.io/papers/layout-adjustment-and-the-mental-map-36y8o59qtx | Original paper not reached |
| MAPAN07, 2011 follow-up | https://mail.colororacle.org/berniejenny/pdf/2007_Jenny_etal_MapAnalyst.pdf ; https://mail.colororacle.org/berniejenny/pdf/2011_Jenny_etal_GeometricDistortions.pdf | Listed by search; not fetched for lack of calls |
| VKS18 line simplification with Hausdorff and Fréchet | https://arxiv.org/pdf/1803.03550 | Search summary only |
| Displacement measures, Quality evaluation of generalization algorithms | https://generalisation.icaci.org/downloads/abs2019/Abs2019_paper_8.pdf ; https://www.isprs.org/proceedings/XXXVII/congress/2_pdf/7_WG-II-7/05.pdf | Titles seen in search results only |
| DTD20 Designing multi-scale maps | https://informahealthcare.com/doi/abs/10.1080/23729333.2020.1718914 ; https://informahealthcare.com/doi/abs/10.1080/23729333.2020.1717832 | Two pages the search returned for it; I could not tell which is the article and did not read either. Related: Dumont, Touya, Duchene, "More is less", Journal of Spatial Information Science |
| RCLUT papers (CHI 2005 doi 10.1145/1054972.1055078; Journal of Vision 2007 doi 10.1167/7.2.17) | https://doi.org/10.1145/1054972.1055078 | Only the project page was opened |
| HTC16 Touya, Hoarau, Christophe | https://typeset.io/pdf/clutter-and-map-legibility-in-automated-cartography-a-15urmv8n4e.pdf | 403 |
| VKSW02 van Dijk et al. | https://research-portal.uu.nl/en/publications/towards-an-evaluation-of-quality-for-names-placement-methods-2/ | 403. The criterion names come from RR14 |
| Yoeli 1972; Edmondson et al. 1996 | none | Not tried; known through CMS95 and RR14 |
| Esri blog on the map-making checklist | https://www.esri.com/arcgis-blog/products/arcgis-online/mapping/using-a-mapmaking-checklist-for-map-design | Not opened; a search summary tied the evaluation guidelines to Buckley and Field |
| Swiss Society of Cartography, Topographic maps: map graphics and generalisation | none found | Two searches found no copy; swisstopo's symbol brochures appeared instead and were not read |
| Dent's checklist; Penn State and other course critique rubrics | none found | Not found by the one combined search; I did not search further |
| Harrie and Weibel on modelling the overall generalisation process | none | Not searched |
| Agency standards (BART, Toronto TTC, NACTO, Honolulu TOD map guidelines, MTC regional mapping) | https://www.honolulu.gov/tod/wp-content/uploads/sites/73/2025/02/TOD_WayfindingMasterPlan-P2_sect-5.pdf ; https://mtc.ca.gov/operations/transit-regional-network-management/regional-mapping-wayfinding | Found by search; map sections not read (MTC's 2019 guidelines were opened and are a specification, not an evaluation method) |
| Sound Transit, TriMet, TransLink, MTA map standards | none found | One search returned none |
| JOSM validator help; Osmose and Keep Right test lists | https://josm.openstreetmap.de/wiki/Help/Validator | JOSM page did not load text; Keep Right and Osmose were known only through the OSM wiki QA page |
| Material Design target size | https://m3.material.io/foundations/designing/structure | Page returned no body text |
| Dark-theme map guidance (Stamen, HERE, a Springer article) | see DARK in section 1e | Search summaries only |
| Ledermann minimum-dimension numbers from ICA abstracts (for example a 1.25 mm discrimination figure in one search summary) | https://ica-abs.copernicus.org/articles/5/110/2022/ica-abs-5-110-2022.pdf | Not opened; Ledermann's thesis is already used in `literature.md` |
| Vario-scale and smooth zooming (van Kreveld 2001; van Wijk and Nuij 2003) | none | Named in DTD17 only; neither opened |
| Mapbox or MapLibre documentation on label and feature consistency across zooms | none | Not searched in this pass; I found no vendor material on it in the dark-theme search either |

### Leads from the brief that turned out different

- Guo 2011 exists, but the title is "Mind the map! The impact of transit maps on path choice in public transit" and it studies path choice from ridership data, not map-reading performance or fault lists.
- Cain "Design elements of effective transit information materials" exists but is a 2004 Florida DOT and National Center for Transit Research report, not a TCRP report. TCRP Report 45 is a separate guidebook.
- Bartram 1980 exists, but the journal citation differs between the sources I saw, so I give no journal.
- The CHI 2005 feature congestion paper is by Rosenholtz, Li, Mansfield and Jin; Nakano is on the 2007 Journal of Vision paper.
- Buckley and Field "Map evaluation guidelines": the document I opened is the Esri Mapping Center's Map Evaluation Guidelines and does not name authors; the link to Buckley and Field rests on a search summary of an Esri blog page I did not open.
- Transit Maps blog review criteria: I found no formal list. The only item opened from that author is an essay in Cartographic Perspectives.
- The "Swiss Society of Cartography" guide, Dent's checklist and Harrie and Weibel were not found online in the searches made.
- The lead for MapAnalyst, Hausdorff and Fréchet, and mental-map measures exist, but I did not open the originals, so no number from them is used.
