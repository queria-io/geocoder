const text = { type: "string" };
const limit = { type: "integer", minimum: 1, maximum: 20, default: 1 };
const include = { type: "string", enum: ["codes"] };
const address = { type: "string", minLength: 1, maxLength: 250 };
const addresses = { type: "array", items: address, minItems: 1, maxItems: 25 };
const options = { limit, include };
const coordinates = {
  latitude: { type: "number", minimum: -90, maximum: 90 },
  longitude: { type: "number", minimum: -180, maximum: 180 },
};
const result = {
  type: "object",
  required: [
    "matched_address",
    "latitude",
    "longitude",
    "match_level",
    "coordinates_level",
    "source",
  ],
  properties: {
    ...coordinates,
    matched_address: text,
    municipality_corrected: { type: "boolean" },
    match_level: { enum: ["street", "number", "kilometre"] },
    coordinates_level: {
      enum: [
        "street_sample",
        "portal",
        "kilometre",
        "interpolation",
        "census_section",
        "section_boundary",
        "street_axis",
      ],
    },
    line_radius_m: {
      type: "integer",
      description:
        "Projected distance to the farthest line envelope corner in metres. Not an address error bound.",
    },
    section_radius_m: {
      type: "integer",
      description:
        "Projected distance to the farthest section envelope corner, rounded up in metres. Not a guaranteed error bound.",
    },
    distance: { type: "number", description: "Reverse distance in metres" },
    codes: {
      type: "object",
      properties: {
        cod_postal: { type: ["string", "null"] },
        ine_mun: text,
        cusec: text,
      },
    },
    source: {
      type: "object",
      properties: {
        dataset: text,
        version: text,
        attribution: text,
        cusec: text,
        id_vial: { type: "integer" },
        road_dataset: text,
        road_version: text,
        opposite_cusec: text,
        opposite_tram_row: { type: "integer", minimum: 1 },
        tram_row: { type: "integer", minimum: 1 },
        vias_row: { type: "integer", minimum: 1 },
        id_porpk: {
          ...text,
          description: "Record ID or lower endpoint ID for interpolation",
        },
        endpoint_ids: {
          type: "array",
          items: text,
          minItems: 2,
          maxItems: 2,
          description: "Lower and upper portal IDs for interpolation",
        },
      },
    },
  },
};
const response = {
  type: "object",
  required: ["results", "ambiguous"],
  properties: {
    results: { type: "array", items: result },
    ambiguous: { type: "boolean" },
  },
};
const json = (schema: unknown) => ({ "application/json": { schema } });
const responses = (schema: unknown) => ({
  "200": { description: "Candidates", content: json(schema) },
  default: {
    description: "Request or data error",
    content: json({
      type: "object",
      properties: {
        error: { type: "object", properties: { code: text, message: text } },
      },
    }),
  },
});
function get(summary: string, fields: Record<string, unknown>, batch = false) {
  return {
    summary,
    parameters: Object.entries({ ...fields, ...options }).map(
      ([name, schema]) => ({
        name,
        in: "query",
        required: name in fields,
        schema,
      }),
    ),
    responses: responses(batch ? batchResponse : response),
  };
}
const batchResponse = {
  type: "object",
  properties: { results: { type: "array", items: response } },
};
export const spec = {
  openapi: "3.1.0",
  info: { title: "Spain address search", version: "1.0.0" },
  paths: {
    "/v1/forward": { get: get("Look up a Spanish address", { address }) },
    "/v1/forward/batch": {
      get: get(
        "Pass up to 25 repeated address fields",
        { address: addresses },
        true,
      ),
      post: {
        summary: "Up to 25 addresses in input order",
        requestBody: {
          required: true,
          content: json({
            type: "object",
            additionalProperties: false,
            required: ["addresses"],
            properties: { addresses, ...options },
          }),
        },
        responses: responses(batchResponse),
      },
    },
    "/v1/reverse": {
      get: get("Nearest portals within 150 metres", coordinates),
    },
    "/v1/autocomplete": {
      get: get(
        "Street prefix of at least three characters with locality or postcode",
        { address },
      ),
    },
  },
};
