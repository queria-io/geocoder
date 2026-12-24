-- DuckDB から Queria Geocoder を呼ぶマクロ。住所の一覧を渡すと、住所ごとに 1 行返す
-- 例: SELECT * FROM geocode(['東京都千代田区紀尾井町1-3', '東京都千代田区千代田1-1']);
-- 表の列から渡すときは: SET VARIABLE a = (SELECT list(address) FROM 表); SELECT * FROM geocode(getvariable('a'));
-- API キーは HTTP のシークレットに入れる: CREATE SECRET queria (TYPE http, BEARER_TOKEN 'qa_...', SCOPE 'https://geocoder.queria.io/');
-- 10 件ずつ GET の /v1/forward/batch で送る (URL が長くなりすぎないよう 25 件より少なくする)。
-- 無料のキーは 1 分 300 回の上限なので、1 回に渡すのは 3,000 件まで
INSTALL httpfs;
LOAD httpfs;

-- 住所の一覧を、10 件ずつの呼び出しの URL にする。渡す住所が 1 つも無いと read_json が落ちるので、
-- そのときは住所「-」を 1 つ送って、下で外す
CREATE OR REPLACE MACRO geocode_urls(a) AS list_transform(
  range(0, len(a), 10),
  lambda i: 'https://geocoder.queria.io/v1/forward/batch?include=ids,codes,small_area&'
    || array_to_string(list_transform(a[i + 1:i + 10], lambda x: 'address=' || url_encode(x)), '&')
);

CREATE OR REPLACE MACRO geocode(addresses) AS TABLE
SELECT
  item.address,
  item.results[1].full_address AS full_address,
  item.results[1].latitude AS latitude,
  item.results[1].longitude AS longitude,
  item.results[1].match_level AS match_level,
  item.results[1].coordinates_level AS coordinates_level,
  item.results[1].local_government_code AS local_government_code,
  item.results[1].ids.street_address_id AS street_address_id,
  item.results[1].codes.postal_code AS postal_code,
  item.results[1].small_area_code AS small_area_code,
  item.results[1].ambiguous AS ambiguous,
  item.results[1].candidates AS candidates
FROM (
  SELECT unnest(results) AS item
  FROM read_json(
    geocode_urls(coalesce(nullif(list_distinct(list_filter(addresses, lambda a: a IS NOT NULL)), []), ['-'])),
    columns = {results: 'STRUCT(address VARCHAR, results STRUCT(full_address VARCHAR, latitude DOUBLE, longitude DOUBLE, match_level VARCHAR, coordinates_level VARCHAR, local_government_code VARCHAR, ids STRUCT(street_address_id VARCHAR), codes STRUCT(postal_code VARCHAR), small_area_code VARCHAR, ambiguous BOOLEAN, candidates INTEGER)[])[]'}
  )
)
WHERE item.address <> '-';
