"""Explicit query adaptation for a separate Addok run, without reference fields."""
import re


def encode(number,keep_slash=False):
    return number.replace("/","slash" if keep_slash else "")


def number_first(address,keep_slash=False):
    return re.sub(r"^([^,]+?)\s+([0-9]+(?:/[A-Za-z0-9]+)*)(?=\s*,)",
                  lambda m:encode(m[2],keep_slash)+" "+m[1],address)


def mark_civic(tokens):
    for token in tokens:
        if token.is_first and re.fullmatch("[0-9]+[a-z][a-z0-9]*",token):
            token.kind = "housenumber"
        yield token
