-- 対応の行は、どちらのコードも持つ。片方が空の行があると /v1/codes がエラーになる
SELECT * FROM {{ ref('code_links') }} WHERE code IS NULL OR related_code IS NULL
