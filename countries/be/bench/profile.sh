#!/usr/bin/env bash
set -euo pipefail
node -e 'const samples=require("./.cache/dev.json").filter(x=>x.kind==="standard"); console.log(JSON.stringify(Array.from({length:102},(_,i)=>samples[(i%3)*500+Math.floor(i/3)])))' >.cache/profile.json
for country in be jp; do
 for lag in 0 100; do
  PROFILE=.cache/profile.json SINGLES=100 node bench/local.mjs "$country" "$lag" >".cache/$country-$lag.json"
 done
done
