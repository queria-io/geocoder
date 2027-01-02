import {defineConfig} from 'static-db-builder/config'
import {local} from 'static-db-builder/host/local'
import {exact} from 'static-db-builder/engine/sstable'
import {parquet} from 'static-db-builder/source/parquet'
export default defineConfig({
 source:parquet({entries:'.cache/entries.parquet'}),
 indexes:{entries:{lookup:exact('k')}},
 host:{...local('./public/'+process.env.REGION),range:true,maxFile:536870912},
 limits:{buildMemoryBytes:3000000000,maxReadBytes:524288}
})
