import express from 'express'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import Database from 'better-sqlite3'
import authRouter from './routes/auth.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = 3000

const db = new Database(join(__dirname, 'db.sqlite'))

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    email       TEXT    UNIQUE NOT NULL,
    password    TEXT    NOT NULL,
    nickname    TEXT    NOT NULL,
    profile_img TEXT,
    created_at  TEXT    NOT NULL
  );
  CREATE TABLE IF NOT EXISTS records (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL,
    gym_name    TEXT    NOT NULL,
    route_name  TEXT,
    color       TEXT,
    grade       TEXT,
    result      TEXT    NOT NULL,
    memo        TEXT,
    photo_url   TEXT,
    climbed_at  TEXT    NOT NULL,
    created_at  TEXT    NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );
`)

app.use(express.json())
app.use(express.static(join(__dirname, 'public')))
app.locals.db = db

app.use('/api/auth', authRouter)

app.get('/api/hello', (req, res) => {
  res.json({ message: 'hello, chewrock' })
})

// 클라이밍장 검색 (카카오 로컬 키워드 검색 중계)
// 프론트에서 키를 노출하지 않도록 서버가 대신 카카오에 요청함
app.get('/api/search-gym', async (req, res) => {
  const query = (req.query.q || '').trim()
  if (!query) return res.json({ gyms: [] })

  const KAKAO_KEY = process.env.KAKAO_REST_KEY
  if (!KAKAO_KEY) {
    console.error('KAKAO_REST_KEY 환경변수가 설정되지 않았습니다')
    return res.status(500).json({ gyms: [], error: 'no_key' })
  }

  try {
    // "클라이밍" 키워드를 붙여 검색 정확도를 높임
    const params = new URLSearchParams({ query: query + ' 클라이밍', size: '10' })
    const url = `https://dapi.kakao.com/v2/local/search/keyword.json?${params.toString()}`
    const r = await fetch(url, {
      headers: { Authorization: `KakaoAK ${KAKAO_KEY}` }
    })
    if (!r.ok) {
      console.error('카카오 API 오류:', r.status)
      return res.status(502).json({ gyms: [], error: 'kakao_error' })
    }
    const data = await r.json()
    // 필요한 필드만 추려서 반환 (이름, 주소, 도로명주소)
    const gyms = (data.documents || []).map(d => ({
      name: d.place_name,
      address: d.road_address_name || d.address_name || '',
    }))
    res.json({ gyms })
  } catch (e) {
    console.error('검색 중계 실패:', e)
    res.status(500).json({ gyms: [], error: 'server_error' })
  }
})

app.listen(PORT, () => {
  console.log(`✅  Server running → http://localhost:${PORT}`)
})
