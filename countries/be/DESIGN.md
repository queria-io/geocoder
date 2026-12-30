# Belgian address lookup

The three regions share BeSt, including stable region-qualified record references and national coordinates. Separate current civic sites (street ID, municipality, postcode and full number) from boxes. Choose the base record before a unit, then the lexical ID. Do not infer unit precision. Sites without a usable position never supply coordinates. A representative point may be a building point and need not locate an entrance.

Use an SDB exact catalog of folded street names and a second SDB lookup for the selected street groups. Keep all official languages on a group. Drop accents, punctuation and spacing, expand sharp s, preserve numbers and directions. Postcodes constrain candidates. Compare locality against both administrative and postal names. Prefer full numbers. Missing numbers can only produce an explicitly labelled street representative. No interpolation without verified segments and number ranges. Retain ties.

Plan for one manifest, directory and data blocks for two dependent lookups. Budget a few hundred MB on disk for millions of grouped points. Inspect long streets and duplicate names. Bound candidate expansion and batch concurrency. Target under 128 MB per isolate. Local process memory is not isolate heap.
