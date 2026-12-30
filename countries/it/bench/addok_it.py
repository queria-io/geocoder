"""Explicit query adaptation for a separate Addok run, without reference fields."""
import re


def number_first(address):
    return re.sub(r"^([^,]+?)\s+([0-9]+(?:/[A-Za-z0-9]+)*)(?=\s*,)",
                  lambda m:m[2].replace("/","")+" "+m[1],address)


def mark_civic(tokens):
    for token in tokens:
        if token.is_first and re.fullmatch("[0-9]+[a-z]+",token):
            token.kind = "housenumber"
        yield token
