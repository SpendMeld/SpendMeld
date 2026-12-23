// Portable bootstrap for a new, empty PostgreSQL database, with adoption metadata.
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
const dir=new URL('../apps/api/migrations/',import.meta.url)
let out='-- SpendMeld • empty PostgreSQL schema. Run once as the schema owner in a new database.\nBEGIN;\nSET LOCAL search_path TO public;\nREVOKE CREATE ON SCHEMA public FROM PUBLIC;\nCREATE TABLE migrations(name text PRIMARY KEY,digest text NOT NULL);\n'
for(const file of readdirSync(dir).filter(n=>/^\d+_[a-z_]+\.sql$/.test(n)).sort()){
 const sql=readFileSync(new URL(file,dir),'utf8')
 const digest=createHash('sha256').update(sql).digest('hex')
 out+='\n-- '+file+'\n'+sql+"\nINSERT INTO migrations VALUES('"+file+"','"+digest+"');\n"
}
writeFileSync(new URL('../deploy/SpendMeld-Schema.sql',import.meta.url),out+'COMMIT;\n')
