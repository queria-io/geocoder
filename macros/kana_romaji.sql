{#
  Romaji of a katakana reading, in the style of the romaji columns of the Address Base Registry:
  Hepburn without long vowels (チュウオウ → Chuo) and with m before b, m and p (サンバンチョウ → Sambancho).
  Used only where the registry has the reading but no romaji. The reading has no word breaks, so the result
  is one word (サムライハマチョウヨコヌマ → Samuraihamachoyokonuma).
  name is the written name: its leading 大字 or 字 is read in kana but not written in romaji
#}
{% macro kana_romaji(col, name) -%}
{%- set roma = {
  'キャ': 'kya', 'キュ': 'kyu', 'キョ': 'kyo', 'シャ': 'sha', 'シュ': 'shu', 'ショ': 'sho',
  'チャ': 'cha', 'チュ': 'chu', 'チョ': 'cho', 'ニャ': 'nya', 'ニュ': 'nyu', 'ニョ': 'nyo',
  'ヒャ': 'hya', 'ヒュ': 'hyu', 'ヒョ': 'hyo', 'ミャ': 'mya', 'ミュ': 'myu', 'ミョ': 'myo',
  'リャ': 'rya', 'リュ': 'ryu', 'リョ': 'ryo', 'ギャ': 'gya', 'ギュ': 'gyu', 'ギョ': 'gyo',
  'ジャ': 'ja', 'ジュ': 'ju', 'ジョ': 'jo', 'ヂャ': 'ja', 'ヂュ': 'ju', 'ヂョ': 'jo',
  'ビャ': 'bya', 'ビュ': 'byu', 'ビョ': 'byo', 'ピャ': 'pya', 'ピュ': 'pyu', 'ピョ': 'pyo',
  'ファ': 'fa', 'フィ': 'fi', 'フェ': 'fe', 'フォ': 'fo', 'ティ': 'ti', 'ディ': 'di',
  'ウィ': 'wi', 'ウェ': 'we', 'ウォ': 'wo', 'ヴァ': 'va', 'ヴィ': 'vi', 'ヴェ': 've', 'ヴォ': 'vo',
  'ア': 'a', 'イ': 'i', 'ウ': 'u', 'エ': 'e', 'オ': 'o',
  'カ': 'ka', 'キ': 'ki', 'ク': 'ku', 'ケ': 'ke', 'コ': 'ko', 'サ': 'sa', 'シ': 'shi', 'ス': 'su', 'セ': 'se', 'ソ': 'so',
  'タ': 'ta', 'チ': 'chi', 'ツ': 'tsu', 'テ': 'te', 'ト': 'to', 'ナ': 'na', 'ニ': 'ni', 'ヌ': 'nu', 'ネ': 'ne', 'ノ': 'no',
  'ハ': 'ha', 'ヒ': 'hi', 'フ': 'fu', 'ヘ': 'he', 'ホ': 'ho', 'マ': 'ma', 'ミ': 'mi', 'ム': 'mu', 'メ': 'me', 'モ': 'mo',
  'ヤ': 'ya', 'ユ': 'yu', 'ヨ': 'yo', 'ラ': 'ra', 'リ': 'ri', 'ル': 'ru', 'レ': 're', 'ロ': 'ro',
  'ワ': 'wa', 'ヰ': 'i', 'ヱ': 'e', 'ヲ': 'o', 'ン': 'N', 'ッ': 'Q', 'ー': '',
  'ガ': 'ga', 'ギ': 'gi', 'グ': 'gu', 'ゲ': 'ge', 'ゴ': 'go', 'ザ': 'za', 'ジ': 'ji', 'ズ': 'zu', 'ゼ': 'ze', 'ゾ': 'zo',
  'ダ': 'da', 'ヂ': 'ji', 'ヅ': 'zu', 'デ': 'de', 'ド': 'do', 'バ': 'ba', 'ビ': 'bi', 'ブ': 'bu', 'ベ': 'be', 'ボ': 'bo',
  'パ': 'pa', 'ピ': 'pi', 'プ': 'pu', 'ペ': 'pe', 'ポ': 'po', 'ヴ': 'vu',
  'ァ': 'a', 'ィ': 'i', 'ゥ': 'u', 'ェ': 'e', 'ォ': 'o', 'ャ': 'ya', 'ュ': 'yu', 'ョ': 'yo'
} -%}
{%- set pairs = [] -%}
{%- for k, v in roma.items() -%}{%- do pairs.append("'" ~ k ~ "': '" ~ v ~ "'") -%}{%- endfor -%}
{#- Drop the reading of a leading 大字・字. Some readings write ョ・ュ large (チヨウ); the registry reads them as チョウ -#}
{%- set kana = "regexp_replace(regexp_replace(regexp_replace(" ~ half_width(col) ~ ", CASE WHEN " ~ name ~ " LIKE '大字%' THEN '^オオアザ' WHEN " ~ name ~ " LIKE '字%' THEN '^アザ' ELSE '^$' END, ''), '([キシチニヒミリギジビピ])ヨウ', '\\1ョウ', 'g'), '([キシチニヒミリギジビピ])ユウ', '\\1ュウ', 'g')" -%}
{%- set tokens = "array_to_string(list_transform(regexp_extract_all(" ~ kana
  ~ ", '[キシチニヒミリギジヂビピ][ャュョ]|[フテデウヴ][ァィェォ]|.'), t -> coalesce(MAP {" ~ pairs | join(', ') ~ "}[t], t)), '')" -%}
{#- ッ doubles the next consonant (ッチ → tchi); ン is m before b, m and p; long vowels are not written -#}
{%- set s = "regexp_replace(regexp_replace(" ~ tokens ~ ", 'Qch', 'tch', 'g'), 'Q([a-z])', '\\1\\1', 'g')" -%}
{%- set s = "replace(regexp_replace(replace(" ~ s ~ ", 'Q', ''), 'N([bmp])', 'm\\1', 'g'), 'N', 'n')" -%}
{%- set s = "replace(regexp_replace(" ~ s ~ ", 'ou|oo', 'o', 'g'), 'uu', 'u')" -%}
nullif(upper(left({{ s }}, 1)) || substr({{ s }}, 2), '')
{%- endmacro %}
