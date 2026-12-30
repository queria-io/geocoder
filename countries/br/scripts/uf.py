# GeoNames administrative codes are not IBGE codes.
UF = dict(
    zip(
        "01 02 03 04 05 06 07 08 29 13 14 11 15 16 17 18 30 20 21 22 23 24 25 26 27 28 31".split(),
        "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(),
        strict=True,
    )
)
