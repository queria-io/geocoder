import assert from "node:assert/strict";
export async function smoke(mf) {
  const call = async (path, options, status = 200) => {
    const response = await mf.dispatchFetch(
      "http://localhost/v1/" + path,
      options,
    );
    assert.equal(response.status, status);
    return response.json();
  };
  const address = "Rue de la Loi 16, 1000 Bruxelles";
  const single = await call(
    "forward?" + new URLSearchParams({ address, include: "codes" }),
  );
  for (const variant of [
    "16, Rue de la Loi, 1000 Bruxelles",
    "16, Rue de la Loi, Bruxelles",
    "Rue de la Loi 16 bus 1234, 1000 Bruxelles",
  ]) {
    const reply = await call(
      "forward?" + new URLSearchParams({ address: variant, include: "codes" }),
    );
    assert.equal(
      reply.results[0]?.source.address_id,
      single.results[0].source.address_id,
    );
  }
  const [site] = single.results;
  assert.equal(site.match_level, "house_number");
  assert.equal(site.codes.postcode, "1000");
  const batch = await call("forward/batch?include=codes", {
    method: "POST",
    body: JSON.stringify({ addresses: [address, "Postbus 99"] }),
  });
  assert.deepEqual(batch.results[0], single);
  assert.deepEqual(batch.results[1].results, []);
  const reverse = await call(
    "reverse?latitude=" + site.latitude + "&longitude=" + site.longitude,
  );
  assert.equal(reverse.results[0].distance, 0);
  const suggestions = await call("autocomplete?address=Wetstra");
  assert(
    suggestions.results.some((x) => x.formatted_address.startsWith("Wetstra")),
  );
  await call("reverse?latitude=0", undefined, 400);
  await call("forward/batch", { method: "POST", body: "{}" }, 400);
  await call("forward?address=test&limit=22", undefined, 400);
}
