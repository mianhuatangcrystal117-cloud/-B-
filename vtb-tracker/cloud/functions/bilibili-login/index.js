const cloud = require('wx-server-sdk')
cloud.init({ env: 'cloud1-d3gn5toks019cecfa' })
const https = require('https')

const BILI_HOST = 'passport.bilibili.com'

function generateBuvid3() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let b = ''
  for (let i = 0; i < 8; i++) b += chars[Math.floor(Math.random() * chars.length)]
  let d = ''
  for (let i = 0; i < 5; i++) d += chars[Math.floor(Math.random() * chars.length)]
  return `${b}${d}${Date.now()}infoc`
}

function httpsGet(hostname, path, cookie) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname,
      path,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://passport.bilibili.com/login',
        'Cookie': cookie || ''
      }
    }, (res) => {
      let body = ''
      res.on('data', chunk => body += chunk)
      res.on('end', () => {
        try { resolve({ headers: res.headers, body: JSON.parse(body) }) }
        catch (e) { resolve({ headers: res.headers, body }) }
      })
    })
    req.on('error', reject)
    req.setTimeout(10000, () => { req.destroy(); reject(new Error('timeout')) })
    req.end()
  })
}

function httpsPost(hostname, path, cookie, postData) {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname,
      path,
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://passport.bilibili.com/login',
        'Cookie': cookie || ''
      }
    }, (res) => {
      let body = ''
      res.on('data', chunk => body += chunk)
      res.on('end', () => {
        try { resolve({ headers: res.headers, body: JSON.parse(body) }) }
        catch (e) { resolve({ headers: res.headers, body }) }
      })
    })
    req.on('error', reject)
    req.setTimeout(10000, () => { req.destroy(); reject(new Error('timeout')) })
    req.end()
  })
}

function extractCookies(headers) {
  const result = {}
  const cookies = headers['set-cookie'] || []
  for (const c of cookies) {
    for (const name of ['SESSDATA', 'DedeUserID', 'bili_jct', 'DedeUserID__ckMd5']) {
      const m = c.match(new RegExp(`${name}=([^;]+)`))
      if (m) result[name] = decodeURIComponent(m[1])
    }
  }
  return result
}

function buildCookie(cookies) {
  return Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ')
}

async function getQRCode(buvid3) {
  const res = await httpsGet(BILI_HOST, '/x/passport-login/web/qrcode/generate?source=main-fe-header', `buvid3=${buvid3}`)
  if (res.body.code === 0) {
    return { url: res.body.data.url, qrcode_key: res.body.data.qrcode_key }
  }
  throw new Error('获取二维码失败')
}

async function pollAndLogin(qrcode_key, buvid3) {
  const res = await httpsGet(
    BILI_HOST,
    `/x/passport-login/web/qrcode/poll?qrcode_key=${encodeURIComponent(qrcode_key)}&source=main-fe-header`,
    `buvid3=${buvid3}`
  )

  const cookies = extractCookies(res.headers)
  const code = res.body.code

  console.log('poll code:', code, 'cookies:', Object.keys(cookies).join(','))

  if (code === 0 && cookies.SESSDATA) {
    const fullCookies = { ...cookies, buvid3 }

    const navRes = await httpsGet('api.bilibili.com', '/x/web-interface/nav', buildCookie(fullCookies))
    if (navRes.body.code === 0) {
      return {
        success: true,
        status: 'success',
        data: {
          sessdata: cookies.SESSDATA,
          dedeUserId: cookies.DedeUserID || '',
          biliJct: cookies.bili_jct || '',
          mid: navRes.body.data.mid,
          uname: navRes.body.data.uname,
          face: navRes.body.data.face
        }
      }
    }

    return {
      success: true,
      status: 'success',
      data: {
        sessdata: cookies.SESSDATA,
        dedeUserId: cookies.DedeUserID || '',
        biliJct: cookies.bili_jct || ''
      }
    }
  }

  return { success: true, status: mapStatus(code), code }
}

function mapStatus(code) {
  if (code === 0) return 'success'
  if (code === 86038) return 'expired'
  if (code === 86090) return 'scanned'
  if (code === 86101) return 'waiting'
  return 'unknown'
}

exports.main = async (event) => {
  const { action, qrcode_key, buvid3: clientBuvid3 } = event
  const buvid3 = clientBuvid3 || generateBuvid3()

  try {
    if (action === 'generate') {
      const qr = await getQRCode(buvid3)
      return { success: true, data: { ...qr, buvid3 } }
    }

    if (action === 'poll') {
      if (!qrcode_key) return { success: false, message: '缺少qrcode_key' }
      return await pollAndLogin(qrcode_key, buvid3)
    }

    return { success: false, message: '未知操作' }
  } catch (err) {
    console.error('错误:', err.message)
    return { success: false, message: err.message }
  }
}
