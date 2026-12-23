# SmartCompanion Data Format

This repository holds a specification of the data format for SmartCompanion apps. In addition examples are provided to demonstrate app features. The specification is defined within the provided JSON schema files. The JSON schema specifications are versioned.

## Versioning

The schema is versioned with a `major.minor` version. The minor version is increased for additive changes, so data files complying with current schema are compatible with the minor version increase. The major version is increased for breaking changes, i.e., data which is compliant to current schema will not comply to the schema after the major version increase.

### Versions

| Version | Description | JSON schema |
| --- | --- | --- |
| v1.0 | Defines the initial schema with the core data attributes `stations`, `tours`, `assets`, `languages`, `texts` and the `checksum`. In addtion the optional attributes `pins` and `servers` are defined. | https://smartcompanion-app.github.io/data-format/v1.0/schema.json |
| v1.1 | Defines the `share` attribute to provide a URL to share the app with friends. | https://smartcompanion-app.github.io/data-format/v1.1/schema.json |
| v1.2 | Defines the `map` attribute: a map as a [PMTiles](https://docs.protomaps.com/pmtiles/) archive, listed in `assets` so it is downloaded for offline use, on which the stations are shown. A raster map is drawn as it is, a vector map with a [MapLibre style](https://maplibre.org/maplibre-style-spec/) whose fonts and icons are assets too. | https://smartcompanion-app.github.io/data-format/v1.2/schema.json |

## Examples

There are examples provided for the respective JSON schema versions:

| Example | v1.0 | v1.1 | v1.2 |
| --- | --- | --- | --- |
| AI-generated multilanguage tour of animal stations | [v1.0](https://smartcompanion-app.github.io/data-format/v1.0/animals/data.json) | [v1.1](https://smartcompanion-app.github.io/data-format/v1.1/animals/data.json) | [v1.2](https://smartcompanion-app.github.io/data-format/v1.2/animals/data.json), with a raster map of a fictional zoo |
| German language audiotour through the town "Bruck an der Großglocknerstraße" © by Leon Schwaiger | [v1.0](https://smartcompanion-app.github.io/data-format/v1.0/leon/data.json) | [v1.1](https://smartcompanion-app.github.io/data-format/v1.1/leon/data.json) | [v1.2](https://smartcompanion-app.github.io/data-format/v1.2/leon/data.json), with a vector map of OpenStreetMap data |

## Specification

A human-readable documentation of the latest version of the JSON Schema can be found [here](https://smartcompanion-app.github.io/data-format).

## Maps of the examples

The maps are built by scripts (Node 22 or later, `npm install` first):

 - `npm run map:leon` builds the vector map of Leon into `examples/v1.2/leon/assets/map-1/` and puts it into its `data.json`: the tiles around the stations, cut out of [Protomaps' daily OpenStreetMap build](https://docs.protomaps.com/basemaps/downloads) (© OpenStreetMap contributors, ODbL), the light style of [@protomaps/basemaps](https://github.com/protomaps/basemaps), and the fonts (SIL Open Font License) and icons (MIT) that style needs, from [basemaps-assets](https://github.com/protomaps/basemaps-assets). It keeps only the font ranges the names on the map need. The station positions come from OpenStreetMap.
 - `npm run map:animals` draws the raster map of the fictional zoo. `node scripts/animals-map.mjs` without an argument prints the map's bounds and the station positions.

A changed map gets new urls (`map-2/`, `map-2.pmtiles`), so apps download it again. Raise the `checksum` of the data with it.

## Inspiration

 - [XMLGuide](https://dl.acm.org/doi/abs/10.1145/1967486.1967549)
 - [TourML](https://github.com/IMAmuseum/tourml)
 - [TourJSON](https://github.com/TourJSON/tourJSON-specification)
