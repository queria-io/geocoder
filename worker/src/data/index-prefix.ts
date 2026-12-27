/**
 * バケットの中で、SDB の索引を置くフォルダ。FDL v2 のバージョンから作った索引だけを置く。
 * v1 から作った索引はバケットの直下にあり、v1 を読む Worker が使う
 */
export const INDEX_PREFIX = "v2/";
