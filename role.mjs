import pg from 'pg'
process.loadEnvFile('.env.local')
const [name, role] = process.argv.slice(2)
if (!name || !['member', 'editor', 'admin'].includes(role))
  throw Error('node role.mjs kullanıcı_adı member|editor|admin')
const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
try {
  const { rowCount } = await client.query('update members set role=$2 where name=$1 and not suspended', [
    name,
    role,
  ])
  if (rowCount !== 1) throw Error('Etkin hesap bulunamadı.')
  console.log('Rol güncellendi. Uygulamayı yenileyin.')
} finally {
  await client.end()
}
