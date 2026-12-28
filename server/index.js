import express from 'express'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import db from './db.js'
import { PORT, UPLOAD_DIR } from './config.js'
import authRouter from './routes/auth.js'
import recordsRouter from './routes/records.js'
import requireAuth from './middleware/requireAuth.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const app = express()

// 모바일 앱(Capacitor)에서 오는 요청 허용.
// 앱 안의 화면 주소는 iOS: capacitor://localhost, Android: https://localhost 라서 서버와 주소가 다름.
// 로그인은 쿠키가 아니라 Authorization 헤더 토큰을 쓰므로 credentials 는 허용하지 않음.
const APP_ORIGINS = new Set(['capacitor://localhost', 'https://localhost', 'http://localhost'])
app.use((req, res, next) => {
  const origin = req.headers.origin
  if (origin && APP_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type')
    res.setHeader('Access-Control-Max-Age', '600')
    if (req.method === 'OPTIONS') return res.sendStatus(204)
  }
  next()
})

app.use(express.json())
app.use(express.static(join(__dirname, 'public')))
// 기록에 올린 사진/영상. 파일 이름이 무작위라 주소를 아는 사람만 볼 수 있음 (로그인 확인은 아직 없음)
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', immutable: true }))
app.locals.db = db

app.use('/api/auth', authRouter)
app.use('/api/records', recordsRouter)

app.get('/api/hello', (req, res) => {
  res.json({ message: 'hello, chewrock' })
})

// 클라이밍장 검색 (카카오 로컬 키워드 검색 중계)
// 프론트에서 키를 노출하지 않도록 서버가 대신 카카오에 요청함
// 로그인한 사람만: 아무나 부르면 우리 카카오 사용량을 남이 써 버릴 수 있음
app.get('/api/search-gym', requireAuth, async (req, res) => {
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

// 처리 못 한 오류는 여기서 500 으로 응답 (서버가 죽지 않도록)
app.use((err, req, res, next) => {
  console.error(err)
  res.status(500).json({ error: '서버에 문제가 생겼어요. 잠시 후 다시 시도해주세요.' })
})

app.listen(PORT, () => {
  console.log(`✅  Server running → http://localhost:${PORT}`)
})
