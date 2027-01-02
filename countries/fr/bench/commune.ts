// DVF still labels the two collectivities with their former Guadeloupe
// commune codes. INSEE COG 2026, v_commune_depuis_1943 and v_commune_comer_2026.
// Keep the raw input and returned code for provenance.
export function currentCommune(code: string | undefined) {
  if (code === "97123") return "97701";
  if (code === "97127") return "97801";
  return code;
}
