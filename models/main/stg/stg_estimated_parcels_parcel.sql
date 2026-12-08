-- estimated_parcels.chizu.parcel を読む。任意座標系の登記所備付地図の筆を、建物と道路に合わせて置いた推定位置。
-- Queria の公開データセットの表をこのデータセットの raw とみなす
SELECT * RENAME (lng AS longitude, lat AS latitude)
FROM estimated_parcels.chizu.parcel
