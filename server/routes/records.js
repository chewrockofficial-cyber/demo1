import { Router } from 'express'
import multer from 'multer'
import { randomUUID } from 'crypto'
import { mkdirSync, unlink } from 'fs'
import { join } from 'path'
import requireAuth from '../middleware/requireAuth.js'
import {
  UPLOAD_DIR, MAX_MEDIA_PER_RECORD, MAX_MEDIA_BYTES,
  NABI_MAX_STAGE, RECORD_MILESTONES, TIME_ZONE, RECORD_MAX_DAYS_AGO,
} from '../config.js'

mkdirSync(UPLOAD_DIR, { recursive: true })

const EXT_BY_MIME = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp',
  'image/heic': '.heic', 'image/heif': '.heif',
  'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm',
}

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, randomUUID() + (EXT_BY_MIME[file.mimetype] || '')),
  }),
  limits: { files: MAX_MEDIA_PER_RECORD, fileSize: MAX_MEDIA_BYTES },
  fileFilter: (req, file, cb) => {
    const ok = file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')
    cb(ok ? null : new BadRequest('사진이나 영상 파일만 올릴 수 있어요.'), ok)
  },
})

class BadRequest extends Error {
  constructor(message) { super(message); this.status = 400 }
}

const router = Router()
router.use(requireAuth)

// ── 도우미 ──────────────────────────────────────────────────────
const now = () => new Date().toISOString()
// 한국 시간 기준 오늘 날짜 'YYYY-MM-DD'
const todayKst = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date())
// 'YYYY-MM-DD' 에서 n일 뺀 날짜
const minusDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10)

function removeFiles(fileNames) {
  for (const name of fileNames) unlink(join(UPLOAD_DIR, name), () => {})
}

function mediaTypeOf(mimetype) {
  return mimetype.startsWith('video/') ? 'video' : 'image'
}

// 화면에서 보낸 입력값 검사 → DB에 넣을 모양으로 변환
// keepDate: 수정할 때 원래 날짜. 30일이 지난 기록도 날짜를 안 바꾸면 수정할 수 있게 한다
function parseRecordFields(body, keepDate) {
  const gym = String(body.gym || '').trim()
  if (!gym) throw new BadRequest('클라이밍장 이름을 입력해주세요!')
  if (gym.length > 100) throw new BadRequest('클라이밍장 이름이 너무 길어요.')

  const date = String(body.date || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
    throw new BadRequest('날짜를 입력해주세요!')
  }
  const today = todayKst()
  if (date !== keepDate && (date > today || date < minusDays(today, RECORD_MAX_DAYS_AGO))) {
    throw new BadRequest(`기록 날짜는 오늘부터 ${RECORD_MAX_DAYS_AGO}일 전까지만 고를 수 있어요.`)
  }

  let grades
  try { grades = JSON.parse(body.grades || '{}') } catch { throw new BadRequest('난이도 정보가 올바르지 않아요.') }
  if (!grades || typeof grades !== 'object' || Array.isArray(grades)) throw new BadRequest('난이도 정보가 올바르지 않아요.')
  const cleanGrades = {}
  for (const [key, value] of Object.entries(grades)) {
    const n = Number(value)
    if (!/^[a-z]{1,20}$/.test(key) || !Number.isInteger(n) || n < 0 || n > 999) {
      throw new BadRequest('난이도 정보가 올바르지 않아요.')
    }
    if (n > 0) cleanGrades[key] = n
  }
  const routeCount = Object.values(cleanGrades).reduce((a, b) => a + b, 0)

  const memo = String(body.memo || '').trim().slice(0, 2000) || null
  const condition = String(body.cond || '').trim().slice(0, 30) || null
  const duration = parseInt(body.duration, 10)
  const durationMin = Number.isInteger(duration) && duration > 0 ? Math.min(duration, 24 * 60) : null

  return { gym, date, grades: cleanGrades, routeCount, memo, condition, durationMin }
}

// DB 한 줄 → 화면(record.html)이 쓰는 모양
function toClient(row, media) {
  return {
    id: row.id,
    date: row.climbed_on,
    gym: row.gym_name,
    routes: row.route_count,
    grades: JSON.parse(row.grades),
    memo: row.memo || '',
    cond: row.condition || '',
    duration: row.duration_min || 0,
    favorite: !!row.favorite,
    favoritedAt: row.favorited_at ? Date.parse(row.favorited_at) : null,
    chalkReward: row.chalk_reward,
    nabiGrew: !!row.nabi_grew,
    media: media.map(m => ({ id: m.id, type: m.type, src: `/uploads/${m.file_name}` })),
  }
}

function loadRecord(db, userId, recordId) {
  const row = db.prepare('SELECT * FROM records WHERE id = ? AND user_id = ?').get(recordId, userId)
  if (!row) return null
  const media = db.prepare('SELECT * FROM record_media WHERE record_id = ? ORDER BY position').all(row.id)
  return toClient(row, media)
}

function loadStats(db, userId) {
  const user = db.prepare('SELECT chalk_count, nabi_stage FROM users WHERE id = ?').get(userId)
  const { total } = db.prepare('SELECT COUNT(*) AS total FROM records WHERE user_id = ?').get(userId)
  const today = db.prepare('SELECT 1 FROM records WHERE user_id = ? AND climbed_on = ? LIMIT 1').get(userId, todayKst())
  return {
    chalkCount: user.chalk_count,
    nabiStage: user.nabi_stage,
    totalRecordCount: total,
    todayRecorded: !!today,
  }
}

// ── GET /api/records : 내 기록 전체 + 나비/쵸크 상태 ───────────────
router.get('/', (req, res) => {
  const db = req.app.locals.db
  const rows = db.prepare('SELECT * FROM records WHERE user_id = ? ORDER BY climbed_on DESC, id DESC').all(req.userId)
  const mediaRows = db.prepare(`
    SELECT m.* FROM record_media m JOIN records r ON r.id = m.record_id
    WHERE r.user_id = ? ORDER BY m.record_id, m.position
  `).all(req.userId)
  const mediaByRecord = new Map()
  for (const m of mediaRows) {
    if (!mediaByRecord.has(m.record_id)) mediaByRecord.set(m.record_id, [])
    mediaByRecord.get(m.record_id).push(m)
  }
  res.json({
    records: rows.map(r => toClient(r, mediaByRecord.get(r.id) || [])),
    stats: loadStats(db, req.userId),
  })
})

// ── POST /api/records : 새 기록 저장 (multipart, 파일 필드 이름 "media") ──
router.post('/', upload.array('media', MAX_MEDIA_PER_RECORD), (req, res, next) => {
  const files = req.files || []
  try {
    const f = parseRecordFields(req.body)
    if (files.length === 0) throw new BadRequest('사진이나 영상을 1개 이상 추가해주세요! 📸')

    const db = req.app.locals.db
    const userId = req.userId
    const createRecord = db.transaction(() => {
      const ts = now()
      const user = db.prepare('SELECT nabi_stage FROM users WHERE id = ?').get(userId)
      const alreadyToday = db.prepare('SELECT 1 FROM records WHERE user_id = ? AND climbed_on = ? LIMIT 1').get(userId, f.date)

      // 나비 성장: 오늘 날짜 기록을 그날 처음 남기면 한 단계 성장 (최대 5단계)
      const nabiGrew = f.date === todayKst() && !alreadyToday && user.nabi_stage < NABI_MAX_STAGE

      const { lastInsertRowid: recordId } = db.prepare(`
        INSERT INTO records (user_id, gym_name, climbed_on, grades, route_count, memo, condition, duration_min,
                             nabi_grew, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(userId, f.gym, f.date, JSON.stringify(f.grades), f.routeCount, f.memo, f.condition, f.durationMin,
        nabiGrew ? 1 : 0, ts, ts)

      const insertMedia = db.prepare('INSERT INTO record_media (record_id, position, type, file_name, created_at) VALUES (?, ?, ?, ?, ?)')
      files.forEach((file, i) => insertMedia.run(recordId, i, mediaTypeOf(file.mimetype), file.filename, ts))

      if (nabiGrew) db.prepare('UPDATE users SET nabi_stage = nabi_stage + 1 WHERE id = ?').run(userId)

      // 쵸크 보상: 누적 기록 5/10/20개째에 한 번씩 +1
      const { total } = db.prepare('SELECT COUNT(*) AS total FROM records WHERE user_id = ?').get(userId)
      if (RECORD_MILESTONES.includes(total)) {
        const key = `total_record_${total}`
        const { changes } = db.prepare('INSERT OR IGNORE INTO reward_history (user_id, reward_key, created_at) VALUES (?, ?, ?)').run(userId, key, ts)
        if (changes === 1) {
          db.prepare('UPDATE users SET chalk_count = chalk_count + 1 WHERE id = ?').run(userId)
          db.prepare('UPDATE records SET chalk_reward = 1 WHERE id = ?').run(recordId)
        }
      }
      return recordId
    })

    const recordId = createRecord()
    res.status(201).json({ record: loadRecord(db, userId, recordId), stats: loadStats(db, userId) })
  } catch (err) {
    removeFiles(files.map(f => f.filename))
    next(err)
  }
})

// ── PUT /api/records/:id : 기록 수정 ─────────────────────────────
// mediaOrder: 화면에 보이는 순서대로 [{ existing: 미디어id } | { new: 새 파일 순번 }]
router.put('/:id', upload.array('media', MAX_MEDIA_PER_RECORD), (req, res, next) => {
  const files = req.files || []
  try {
    const db = req.app.locals.db
    const recordId = Number(req.params.id)
    const record = db.prepare('SELECT id, climbed_on FROM records WHERE id = ? AND user_id = ?').get(recordId, req.userId)
    if (!record) {
      removeFiles(files.map(f => f.filename))
      return res.status(404).json({ error: '기록을 찾을 수 없어요.' })
    }

    const f = parseRecordFields(req.body, record.climbed_on)
    let order
    try { order = JSON.parse(req.body.mediaOrder || '[]') } catch { throw new BadRequest('사진 순서 정보가 올바르지 않아요.') }
    if (!Array.isArray(order) || order.length === 0) throw new BadRequest('사진이나 영상을 1개 이상 추가해주세요! 📸')
    if (order.length > MAX_MEDIA_PER_RECORD) throw new BadRequest(`사진/영상은 최대 ${MAX_MEDIA_PER_RECORD}개까지 올릴 수 있어요.`)

    const existing = db.prepare('SELECT * FROM record_media WHERE record_id = ?').all(recordId)
    const existingById = new Map(existing.map(m => [m.id, m]))
    const keptIds = new Set()
    const usedNew = new Set()
    // 각 항목을 "기존 사진 유지" 또는 "새 파일" 중 정확히 하나로만 해석한다
    const plan = order.map(item => {
      const isObj = item && typeof item === 'object'
      if (isObj && Number.isInteger(item.existing) && !('new' in item)
          && existingById.has(item.existing) && !keptIds.has(item.existing)) {
        keptIds.add(item.existing)
        return { existing: item.existing }
      }
      if (isObj && Number.isInteger(item.new) && !('existing' in item)
          && item.new >= 0 && item.new < files.length && !usedNew.has(item.new)) {
        usedNew.add(item.new)
        return { file: files[item.new] }
      }
      throw new BadRequest('사진 순서 정보가 올바르지 않아요.')
    })
    const removed = existing.filter(m => !keptIds.has(m.id))
    const unusedNewFiles = files.filter((_, i) => !usedNew.has(i))

    db.transaction(() => {
      const ts = now()
      db.prepare(`
        UPDATE records SET gym_name = ?, climbed_on = ?, grades = ?, route_count = ?, memo = ?, condition = ?,
                           duration_min = ?, updated_at = ?
        WHERE id = ?
      `).run(f.gym, f.date, JSON.stringify(f.grades), f.routeCount, f.memo, f.condition, f.durationMin, ts, recordId)

      const del = db.prepare('DELETE FROM record_media WHERE id = ?')
      removed.forEach(m => del.run(m.id))
      // 위치 번호가 겹치지 않게 남은 것들을 잠시 비켜둔 뒤 다시 매긴다
      db.prepare('UPDATE record_media SET position = position + 1000 WHERE record_id = ?').run(recordId)
      const setPos = db.prepare('UPDATE record_media SET position = ? WHERE id = ?')
      const insert = db.prepare('INSERT INTO record_media (record_id, position, type, file_name, created_at) VALUES (?, ?, ?, ?, ?)')
      plan.forEach((item, pos) => {
        if (item.existing) setPos.run(pos, item.existing)
        else insert.run(recordId, pos, mediaTypeOf(item.file.mimetype), item.file.filename, ts)
      })
    })()

    removeFiles([...removed.map(m => m.file_name), ...unusedNewFiles.map(f => f.filename)])
    res.json({ record: loadRecord(db, req.userId, recordId), stats: loadStats(db, req.userId) })
  } catch (err) {
    removeFiles(files.map(f => f.filename))
    next(err)
  }
})

// ── PATCH /api/records/:id/favorite : 즐겨찾기 켜기/끄기 ──────────
router.patch('/:id/favorite', (req, res) => {
  const db = req.app.locals.db
  const favorite = req.body && req.body.favorite === true
  const { changes } = db.prepare('UPDATE records SET favorite = ?, favorited_at = ? WHERE id = ? AND user_id = ?')
    .run(favorite ? 1 : 0, favorite ? now() : null, Number(req.params.id), req.userId)
  if (!changes) return res.status(404).json({ error: '기록을 찾을 수 없어요.' })
  res.json({ record: loadRecord(db, req.userId, Number(req.params.id)) })
})

// ── 오류 응답 (입력 오류, 업로드 제한 초과) ────────────────────────
router.use((err, req, res, next) => {
  if (err instanceof BadRequest) return res.status(400).json({ error: err.message })
  if (err instanceof multer.MulterError) {
    const msg = {
      LIMIT_FILE_SIZE: `파일 1개는 ${Math.round(MAX_MEDIA_BYTES / 1024 / 1024)}MB까지 올릴 수 있어요.`,
      LIMIT_FILE_COUNT: `사진/영상은 최대 ${MAX_MEDIA_PER_RECORD}개까지 올릴 수 있어요.`,
    }[err.code] || '파일 업로드에 실패했어요.'
    return res.status(400).json({ error: msg })
  }
  next(err)
})

export default router
