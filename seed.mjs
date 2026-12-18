import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { release, simplify } from './brainz.ts'
const albums = [
  ['da625a37-0cbb-4d66-bb86-e6c8caaa38c8', 'Anadolu rock'],
  ['71b3d38d-542d-46ea-b39d-d710f7388907', 'Pop'],
  ['7af6881e-8249-4824-b352-b38f642b6c85', 'Rock'],
  ['c5174cb8-6f82-4fb6-8344-332f999a5987', 'Pop'],
  ['81826783-6a97-4324-b5e5-c02864e6ece0', 'Halk'],
  ['3f42dd32-5eb4-41ae-b1d0-345b0007b9c6', 'Rock'],
  ['74cf4aca-ad71-4b98-a0df-4c53d29dbc04', 'Rock'],
  ['53c26218-0b8a-47b7-8e71-03c5640adf69', 'Sanat müziği'],
  ['e7c5711e-b178-4ec4-9808-0812fae0d1b7', 'Anadolu rock'],
  ['1164ff03-5fb0-4b53-b708-3b0e3466edf1', 'Anadolu rock'],
]
albums.push(
  ['d520df6b-1266-31f8-a431-391ec6568894', 'Pop'],
  ['2310aac8-c32b-4d8d-ba4d-4aa61c5d5484', 'Halk'],
  ['0c3b1e12-ea4a-4787-bd0b-6c4034ad456a', 'Sanat müziği'],
)
const file = 'pilot.json'
const works = existsSync(file) ? JSON.parse(readFileSync(file)) : []
for (const [id, genre] of albums) {
  if (works.some((w) => w.release === id)) continue
  try {
    await new Promise((resolve) => setTimeout(resolve, 5500))
    const r = await release(id)
    const items = simplify(r, genre)
    console.log(id, r.title, r['cover-art-archive'].front, items.map((t) => t.title).join(' / '))
    works.push(...items)
    writeFileSync(file, JSON.stringify(works, null, 2) + '\n')
  } catch (e) {
    console.log(id, e.message)
  }
}
